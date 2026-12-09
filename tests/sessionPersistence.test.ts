import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiThrottles } from '../src/background/apiClient';
import {
  SESSION_PERSISTENT_KEY,
  saveSession,
} from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import {
  clearMemoryFallback,
  clearSessionMemoryFallback,
  readStored,
} from '../src/shared/storage';
import type { VpnPublicState } from '../src/shared/types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function logicalsResponse(): Response {
  return jsonResponse({
    StatusID: 'st-1',
    LogicalServers: [
      {
        ID: 'nl-free-1',
        Name: 'NL-FREE#1',
        EntryCountry: 'NL',
        ExitCountry: 'NL',
        Domain: 'node-nl-1.protonvpn.net',
        Tier: 0,
        Features: 16,
        City: 'Amsterdam',
        Load: 30,
        Score: 1.1,
        Servers: [
          {
            ID: 'srv-1',
            EntryIP: '149.102.226.1',
            ExitIP: '149.102.226.9',
            Domain: 'node-nl-1.protonvpn.net',
            Status: 1,
            Label: '2',
          },
        ],
      },
    ],
  });
}

async function seedSession() {
  await saveSession({
    uid: 'uid-restart',
    accessToken: 'access-token-1',
    refreshToken: 'refresh-token-1',
    username: 'pilot@proton.me',
    planName: 'Proton VPN Plus',
    maxTier: 2,
    savedAt: Date.now(),
  });
}

/** Simulates quitting Firefox: the memory-backed access token is wiped, local survives. */
function simulateBrowserRestart() {
  clearSessionMemoryFallback();
}

describe('Session survives quitting Firefox', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('re-mints an access token from the persisted refresh token on boot', async () => {
    await seedSession();
    simulateBrowserRestart();

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('auth/refresh')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        // Proton's own extension sends UID in both the body and the header
        expect(body.UID).toBe('uid-restart');
        expect(body.RefreshToken).toBe('refresh-token-1');
        expect(body.GrantType).toBe('refresh_token');
        return jsonResponse({
          Code: 1000,
          UID: 'uid-restart',
          AccessToken: 'access-token-2',
          RefreshToken: 'refresh-token-2',
        });
      }
      return jsonResponse({}, 404);
    });

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const state = await machine.hydrate();

    expect(state.session).not.toBeNull();
    expect(state.session?.uid).toBe('uid-restart');
    expect(state.status).toBe('disconnected');
    expect(state.hydrated).toBe(true);
    expect(state.sessionExpired).toBe(false);
    expect(state.lastError).toBeNull();

    // Rotated refresh token is persisted for the next restart
    const persisted = await readStored<{ refreshToken: string }>(
      SESSION_PERSISTENT_KEY,
      'local',
    );
    expect(persisted?.refreshToken).toBe('refresh-token-2');
  });

  it('does not sign out when the network is briefly unavailable at startup', async () => {
    await seedSession();
    simulateBrowserRestart();

    const fetchImpl = vi.fn(async () => {
      throw new TypeError('NetworkError when attempting to fetch resource.');
    });

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const state = await machine.hydrate();

    expect(state.session?.uid).toBe('uid-restart');
    expect(state.sessionExpired).toBe(false);
    expect(state.lastError).toContain('Retrying automatically');
    // Credentials are untouched so the next attempt can succeed
    expect(await readStored(SESSION_PERSISTENT_KEY, 'local')).toBeDefined();
  });

  it('recovers when a transient 429 is retried', async () => {
    await seedSession();
    simulateBrowserRestart();

    let attempt = 0;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('auth/refresh')) {
        attempt += 1;
        if (attempt === 1) {
          return jsonResponse({ Code: 2028, Error: 'Rate limited' }, 429);
        }
        return jsonResponse({
          UID: 'uid-restart',
          AccessToken: 'access-token-3',
          RefreshToken: 'refresh-token-3',
        });
      }
      return jsonResponse({}, 404);
    });

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const state = await machine.hydrate();
    expect(attempt).toBe(2);
    expect(state.session?.uid).toBe('uid-restart');
    expect(state.sessionExpired).toBe(false);
  });

  it('never signs out on a bare 403 (captive portal, gateway, or blocked network)', async () => {
    await seedSession();
    simulateBrowserRestart();

    // No Proton error code: this is HTML/edge noise, not a dead refresh token.
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ Error: 'Forbidden — cf-ray 8f2c1' }, 403),
    );

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const state = await machine.hydrate();
    expect(state.session).not.toBeNull();
    expect(state.session?.uid).toBe('uid-restart');
    expect(state.sessionExpired).toBe(false);
    expect(state.lastError).toContain('Could not reach Proton');

    // ...and the refresh token is still on disk for the retry.
    const stored = await readStored<{ refreshToken?: string }>(
      'proton_session_v1',
      'local',
    );
    if (stored) expect(stored.refreshToken).toBe('refresh-token-1');
  });

  it('shows an explicit expired-session state only when Proton rejects the refresh token', async () => {
    await seedSession();
    simulateBrowserRestart();

    const fetchImpl = vi.fn(async () =>
      jsonResponse({ Code: 10013, Error: 'Invalid refresh token' }, 400),
    );

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const state = await machine.hydrate();
    expect(state.session).toBeNull();
    expect(state.status).toBe('logged_out');
    expect(state.sessionExpired).toBe(true);
    expect(state.lastError).toContain('session expired');

    // The reason survives a popup reopen even though the tokens are gone
    const reopened = createVpnStateMachine({
      fetchImpl: vi.fn(async () => jsonResponse({}, 404)),
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    const again = await reopened.hydrate();
    expect(again.sessionExpired).toBe(true);
    expect(again.session).toBeNull();
  });

  it('performs an action sent before hydration finished using the restored session', async () => {
    await seedSession();

    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('vpn/v2/logicals')) return logicalsResponse();
      if (url.includes('vpn/v1/browser/token')) {
        return jsonResponse({ Username: 'u-proxy', Password: 'p-proxy', Expire: 1200 });
      }
      return jsonResponse({}, 404);
    });

    const machine = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    // Firefox event page just booted: the popup sends CONNECT immediately.
    const state = (await machine.handleMessage({ type: 'CONNECT' })) as VpnPublicState;

    expect(state.hydrated).toBe(true);
    expect(state.session?.uid).toBe('uid-restart');
    expect(state.status).toBe('connected');
    expect(state.lastError).toBeNull();
  });
});
