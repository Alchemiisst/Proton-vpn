import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveSession } from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import { resetApiThrottles } from '../src/background/apiClient';
import { clearMemoryFallback } from '../src/shared/storage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('VpnStateMachine lifecycle & fail-closed Kill Switch', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('connects, enters Kill Switch on unexpected drop, and lifts only on explicit disconnect', async () => {
    await saveSession({
      uid: 'uid-1',
      accessToken: 'token-1',
      refreshToken: 'ref-1',
      username: 'pilot',
      planName: 'Proton VPN Plus',
      maxTier: 2,
      savedAt: Date.now(),
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('vpn/v2/logicals')) {
        return jsonResponse({
          StatusID: 'st-1',
          LogicalServers: [
            {
              ID: 'ch-10',
              Name: 'CH#10',
              EntryCountry: 'CH',
              ExitCountry: 'CH',
              Domain: 'node-ch-10.protonvpn.net',
              Tier: 2,
              Features: 8,
              City: 'Zurich',
              Score: 0.7,
              Load: 12,
              Status: 1,
              Servers: [
                {
                  ID: 'srv-10',
                  EntryIP: '1.1.1.1',
                  ExitIP: '149.102.226.10',
                  Domain: 'node-ch-10.protonvpn.net',
                  Status: 1,
                  Label: '2',
                },
              ],
            },
          ],
        });
      }
      if (u.includes('vpn/v1/browser/token')) {
        return jsonResponse({ Username: 'u-proxy', Password: 'p-proxy', Expire: 1200 });
      }
      return jsonResponse({}, 404);
    });

    const machine = createVpnStateMachine({
      fetchImpl: mockFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });

    const initial = await machine.hydrate();
    expect(initial.status).toBe('disconnected');

    const connected = await machine.connect();
    expect(connected.status).toBe('connected');
    expect(connected.activeTarget?.proxyPort).toBe(4445);
    expect(connected.activeTarget?.name).toBe('CH#10');

    // Simulate sleep/network error while protected -> must activate kill switch
    const blocked = await machine.handleConnectionError(new Error('Network timeout'));
    expect(blocked.status).toBe('kill_switch');
    expect(blocked.activeTarget).toBeNull();

    // Explicit disconnect must lift kill switch cleanly
    const off = await machine.disconnect();
    expect(off.status).toBe('disconnected');
    expect(off.wasProtectedBeforeError).toBe(false);
  });
});
