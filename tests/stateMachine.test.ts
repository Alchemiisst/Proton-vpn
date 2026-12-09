import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveSession } from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import { resetApiThrottles } from '../src/background/apiClient';
import { clearMemoryFallback, writeStored } from '../src/shared/storage';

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

  it('supports Guest Mode with local privacy shield, public server explorer, and clean upgrade', async () => {
    const badgeSpy = vi.fn(async () => undefined);
    const mockFetch = vi.fn(async () => jsonResponse({ Error: 'Unauthorized' }, 401));

    const machine = createVpnStateMachine({
      fetchImpl: mockFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: badgeSpy,
    });

    await machine.hydrate();
    const guest = await machine.enterGuestMode();
    expect(guest.guestMode).toBe(true);
    expect(guest.guestShieldActive).toBe(true);
    expect(guest.status).toBe('logged_out');
    expect(badgeSpy).toHaveBeenLastCalledWith('logged_out', undefined, true);

    // Public server explorer gracefully falls back to bundled catalog when unauthenticated API returns 401
    const catalog = await machine.getServers();
    expect(catalog.servers.length).toBeGreaterThan(10);

    // Pausing local privacy shield updates badge & state without leaving Guest Mode
    const paused = await machine.toggleGuestShield(false);
    expect(paused.guestMode).toBe(true);
    expect(paused.guestShieldActive).toBe(false);
    expect(badgeSpy).toHaveBeenLastCalledWith('logged_out', undefined, false);

    // Exiting Guest Mode resets cleanly
    const exited = await machine.exitGuestMode();
    expect(exited.guestMode).toBe(false);
    expect(exited.guestShieldActive).toBe(false);
  });

  it('gives a guest a real tunnel through the first reachable local relay', async () => {
    const probed: number[] = [];
    const machine = createVpnStateMachine({
      fetchImpl: vi.fn(async () => jsonResponse({ Error: 'Unauthorized' }, 401)),
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
      probeRelay: vi.fn(async (target) => {
        probed.push(target.proxyPort);
        // Orbot and Tor Browser are closed; WARP is running.
        return target.proxyPort === 40000
          ? { ok: true, latencyMs: 42, ip: '104.28.0.1' }
          : { ok: false, latencyMs: 0, error: 'connection refused', hint: 'Start the daemon.' };
      }),
    });

    await machine.hydrate();
    await machine.updateSettings({ autoConnectGuest: false });
    await machine.enterGuestMode();
    const state = await machine.connect();

    expect(probed).toEqual([9050, 9150, 40000]);
    expect(state.status).toBe('connected');
    expect(state.guestMode).toBe(true);
    expect(state.guestShieldActive).toBe(true);
    expect(state.activeTarget?.proxyPort).toBe(40000);
    expect(state.session).toBeNull();
  });

  it('is honest when no guest relay is running instead of faking protection', async () => {
    const machine = createVpnStateMachine({
      fetchImpl: vi.fn(async () => jsonResponse({ Error: 'Unauthorized' }, 401)),
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
      probeRelay: vi.fn(async () => ({
        ok: false,
        latencyMs: 0,
        error: 'connection refused',
        hint: 'Start the daemon.',
      })),
    });

    await machine.hydrate();
    await machine.updateSettings({ autoConnectGuest: false });
    await machine.enterGuestMode();
    const state = await machine.connect();

    expect(state.status).toBe('error');
    expect(state.guestMode).toBe(true);
    expect(state.guestShieldActive).toBe(false);
    expect(state.activeTarget).toBeNull();
    expect(state.lastError).toContain('Orbot');
  });

  it('starts the tunnel at browser launch only when it was protected last time', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('vpn/v2/logicals')) {
        return jsonResponse({ StatusID: 'st', LogicalServers: [] });
      }
      return jsonResponse({ Error: 'Unauthorized' }, 401);
    });

    // 1. Last session ended with the user turning the VPN off: no auto-connect.
    await writeStored('proton_vpn_state_v1', { status: 'disconnected' }, 'local');
    const idle = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await idle.handleBrowserStartup();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await idle.getPublicState()).status).toBe('logged_out');

    // 2. Last session ended protected: the launch path dials out by itself.
    await saveSession({
      uid: 'uid-boot',
      accessToken: 'access-boot',
      refreshToken: 'refresh-boot',
      username: 'pilot',
      planName: 'Proton VPN Plus',
      maxTier: 2,
      savedAt: Date.now(),
    });
    await writeStored('proton_vpn_state_v1', { status: 'connected' }, 'local');
    const booting = createVpnStateMachine({
      fetchImpl,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await booting.handleBrowserStartup();
    const state = await booting.getPublicState();
    expect(fetchImpl).toHaveBeenCalled();
    // No server came back from the stub, so it lands on an explicit error — the
    // point is that it tried, without a tap and without a signed-out state.
    expect(state.session).not.toBeNull();
    expect(state.status).not.toBe('logged_out');
  });
});
