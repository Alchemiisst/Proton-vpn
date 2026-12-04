import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiThrottles } from '../src/background/apiClient';
import {
  LEGACY_SESSION_STORAGE_KEY,
  SESSION_ACCESS_KEY,
  SESSION_PERSISTENT_KEY,
  saveSession,
} from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import { CREDS_STORAGE_KEY } from '../src/background/tokenService';
import {
  clearMemoryFallback,
  clearSessionMemoryFallback,
  readStored,
} from '../src/shared/storage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Token storage hardening (storage.session vs storage.local)', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('keeps accessToken and proxy credentials out of storage.local while preserving refreshToken', async () => {
    await saveSession({
      uid: 'uid-hardened',
      accessToken: 'secret-access-token',
      refreshToken: 'persisted-refresh-token',
      maxTier: 2,
      savedAt: Date.now(),
    });

    const localRecord = await readStored<Record<string, unknown>>(SESSION_PERSISTENT_KEY, 'local');
    const legacyRecord = await readStored<Record<string, unknown>>(LEGACY_SESSION_STORAGE_KEY, 'local');
    const sessionRecord = await readStored<Record<string, unknown>>(SESSION_ACCESS_KEY, 'session');

    expect(localRecord).toBeDefined();
    expect(localRecord?.refreshToken).toBe('persisted-refresh-token');
    expect(localRecord?.accessToken).toBeUndefined();
    expect(legacyRecord).toBeUndefined();
    expect(sessionRecord?.accessToken).toBe('secret-access-token');
  });

  it('reconnects without re-auth on browser restart when refreshToken is valid', async () => {
    await saveSession({
      uid: 'uid-restart',
      accessToken: 'initial-access',
      refreshToken: 'valid-refresh',
      maxTier: 2,
      savedAt: Date.now(),
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.endsWith('/auth/refresh')) {
        return jsonResponse({
          UID: 'uid-restart',
          AccessToken: 'rehydrated-access',
          RefreshToken: 'rotated-refresh',
        });
      }
      if (u.includes('vpn/v2/logicals')) {
        return jsonResponse({
          LogicalServers: [
            {
              ID: 'ch-1',
              Name: 'CH#1',
              EntryCountry: 'CH',
              ExitCountry: 'CH',
              Domain: 'node-ch-01.protonvpn.net',
              Tier: 2,
              Features: 8,
              City: 'Zurich',
              Score: 0.7,
              Load: 15,
              Status: 1,
              Servers: [
                { ID: 's1', EntryIP: '1.1.1.1', ExitIP: '9.9.9.9', Domain: 'node-ch-01.protonvpn.net', Status: 1, Label: '0' },
              ],
            },
          ],
        });
      }
      if (u.includes('vpn/v1/browser/token')) {
        return jsonResponse({ Username: 'u-fresh', Password: 'p-fresh', Expire: 1200 });
      }
      return jsonResponse({}, 404);
    });

    // Boot 1: connect and verify credentials are stored in session, NOT local
    const boot1 = createVpnStateMachine({
      fetchImpl: mockFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await boot1.hydrate();
    const conn = await boot1.connect();
    expect(conn.status).toBe('connected');
    expect(await readStored(CREDS_STORAGE_KEY, 'local')).toBeUndefined();
    expect(await readStored(CREDS_STORAGE_KEY, 'session')).toBeDefined();

    // Simulate browser restart: wipe storage.session completely, keep storage.local
    clearSessionMemoryFallback();

    // Boot 2: hydrate must refresh token before proxy decision and resume connected
    const boot2 = createVpnStateMachine({
      fetchImpl: mockFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    const resumed = await boot2.hydrate();
    expect(resumed.status).toBe('connected');
    expect(resumed.activeTarget?.name).toBe('CH#1');
    expect(resumed.credentialsExpiresAt).not.toBeNull();
  });

  it('lands in kill_switch (never direct) on browser restart when refreshToken is revoked', async () => {
    await saveSession({
      uid: 'uid-revoked',
      accessToken: 'initial-access',
      refreshToken: 'revoked-refresh',
      maxTier: 2,
      savedAt: Date.now(),
    });

    const connectFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('vpn/v2/logicals')) {
        return jsonResponse({
          LogicalServers: [
            {
              ID: 'ch-1',
              Name: 'CH#1',
              EntryCountry: 'CH',
              ExitCountry: 'CH',
              Domain: 'node-ch-01.protonvpn.net',
              Tier: 2,
              Features: 8,
              City: 'Zurich',
              Score: 0.7,
              Load: 15,
              Status: 1,
              Servers: [
                { ID: 's1', EntryIP: '1.1.1.1', ExitIP: '9.9.9.9', Domain: 'node-ch-01.protonvpn.net', Status: 1, Label: '0' },
              ],
            },
          ],
        });
      }
      return jsonResponse({ Username: 'u1', Password: 'p1', Expire: 1200 });
    });

    const boot1 = createVpnStateMachine({
      fetchImpl: connectFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await boot1.hydrate();
    expect((await boot1.connect()).status).toBe('connected');

    // Simulate browser restart with revoked refresh token
    clearSessionMemoryFallback();
    const revokedFetch = vi.fn(async () => jsonResponse({ Error: 'Invalid refresh token' }, 401));

    const boot2 = createVpnStateMachine({
      fetchImpl: revokedFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    const afterRestart = await boot2.hydrate();
    expect(afterRestart.status).toBe('kill_switch');
    expect(afterRestart.activeTarget).toBeNull();
  });
});
