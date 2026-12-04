import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authenticatedFetch,
  consumeFork,
  createAuthorizeUrl,
  readSession,
  saveSession,
} from '../src/background/authService';
import { resetApiThrottles } from '../src/background/apiClient';
import { clearMemoryFallback } from '../src/shared/storage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('authService session fork & token refresh', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('generates CSRF state and consumes valid session fork once', async () => {
    const { url, state } = await createAuthorizeUrl();
    expect(url).toContain('https://account.proton.me/authorize');
    expect(url).toContain('app=proton-vpn-browser-extension');
    expect(url).toContain(`state=${encodeURIComponent(state)}`);

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/auth/sessions/forks/sel123')) {
        return jsonResponse({
          UID: 'uid-abc',
          AccessToken: 'acc-1',
          RefreshToken: 'ref-1',
        });
      }
      if (u.includes('/vpn/v2')) {
        return jsonResponse({ VPN: { MaxTier: 2, PlanTitle: 'Proton VPN Plus' } });
      }
      if (u.includes('/core/v4/users')) {
        return jsonResponse({ User: { Name: 'ada.lovelace' } });
      }
      return jsonResponse({}, 404);
    });

    const session = await consumeFork({ selector: 'sel123', state }, mockFetch);
    expect(session.uid).toBe('uid-abc');
    expect(session.maxTier).toBe(2);
    expect(session.username).toBe('ada.lovelace');

    // Replay with same state must fail (single-use CSRF token)
    await expect(consumeFork({ selector: 'sel123', state }, mockFetch)).rejects.toThrow(
      /expired or invalid/i,
    );
  });

  it('deduplicates concurrent 401 token refreshes and retries cleanly', async () => {
    await saveSession({
      uid: 'uid-1',
      accessToken: 'expired-token',
      refreshToken: 'ref-1',
      maxTier: 2,
      savedAt: Date.now(),
    });

    let refreshCalls = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (u.endsWith('/auth/refresh')) {
        refreshCalls++;
        return jsonResponse({
          UID: 'uid-1',
          AccessToken: 'fresh-token',
          RefreshToken: 'ref-2',
        });
      }
      if (authHeader === 'Bearer expired-token') {
        return jsonResponse({ Error: 'Invalid access token' }, 401);
      }
      return jsonResponse({ ok: true });
    });

    const [r1, r2] = await Promise.all([
      authenticatedFetch<{ ok: boolean }>('vpn/v1/loads', { fetchImpl: mockFetch }),
      authenticatedFetch<{ ok: boolean }>('vpn/v1/loads', { fetchImpl: mockFetch }),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1.data.ok).toBe(true);
    expect(r2.data.ok).toBe(true);
    expect((await readSession())?.accessToken).toBe('fresh-token');
  });
});
