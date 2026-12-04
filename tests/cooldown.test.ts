import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiThrottles } from '../src/background/apiClient';
import { saveSession } from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import { FREE_SERVER_CHANGE_COOLDOWN_MS, getRemainingCooldownMs } from '../src/shared/cooldown';
import { clearMemoryFallback } from '../src/shared/storage';

function makeFreeMockFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.includes('vpn/v2/logicals')) {
      return new Response(
        JSON.stringify({
          LogicalServers: [
            {
              ID: 'nl-free',
              Name: 'NL-FREE#1',
              EntryCountry: 'NL',
              ExitCountry: 'NL',
              Domain: 'node-nl-free.protonvpn.net',
              Tier: 0,
              Features: 0,
              City: 'Amsterdam',
              Score: 1.0,
              Load: 25,
              Status: 1,
              Servers: [
                { ID: 's1', EntryIP: '1.1.1.1', ExitIP: '1.1.1.2', Domain: 'node-nl-free.protonvpn.net', Status: 1, Label: '0' },
              ],
            },
            {
              ID: 'us-free',
              Name: 'US-FREE#1',
              EntryCountry: 'US',
              ExitCountry: 'US',
              Domain: 'node-us-free.protonvpn.net',
              Tier: 0,
              Features: 0,
              City: 'New York',
              Score: 1.1,
              Load: 30,
              Status: 1,
              Servers: [
                { ID: 's2', EntryIP: '2.2.2.1', ExitIP: '2.2.2.2', Domain: 'node-us-free.protonvpn.net', Status: 1, Label: '1' },
              ],
            },
            {
              ID: 'jp-free',
              Name: 'JP-FREE#1',
              EntryCountry: 'JP',
              ExitCountry: 'JP',
              Domain: 'node-jp-free.protonvpn.net',
              Tier: 0,
              Features: 0,
              City: 'Tokyo',
              Score: 1.2,
              Load: 35,
              Status: 1,
              Servers: [
                { ID: 's3', EntryIP: '3.3.3.1', ExitIP: '3.3.3.2', Domain: 'node-jp-free.protonvpn.net', Status: 1, Label: '2' },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ Username: 'u', Password: 'p', Expire: 1200 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

describe('Server-change delay toggle & Free-tier cooldown', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('allows three consecutive switches with zero wait when ignoreServerChangeDelay is true (default)', async () => {
    await saveSession({
      uid: 'free-user',
      accessToken: 'acc',
      refreshToken: 'ref',
      maxTier: 0,
      savedAt: Date.now(),
    });

    const machine = createVpnStateMachine({
      fetchImpl: makeFreeMockFetch(),
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await machine.hydrate();

    const s1 = await machine.connect({ country: 'NL' });
    const s2 = await machine.connect({ country: 'US' });
    const s3 = await machine.connect({ country: 'JP' });

    expect(s1.activeTarget?.exitCountry).toBe('NL');
    expect(s2.activeTarget?.exitCountry).toBe('US');
    expect(s3.activeTarget?.exitCountry).toBe('JP');
    expect(s3.lastError).toBeNull();
  });

  it('enforces cooldown countdown and blocks switching when ignoreServerChangeDelay is false', async () => {
    await saveSession({
      uid: 'free-user',
      accessToken: 'acc',
      refreshToken: 'ref',
      maxTier: 0,
      savedAt: Date.now(),
    });

    const machine = createVpnStateMachine({
      fetchImpl: makeFreeMockFetch(),
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await machine.hydrate();
    await machine.updateSettings({ ignoreServerChangeDelay: false });

    await machine.connect({ country: 'NL' });
    const switched = await machine.connect({ country: 'US' });
    expect(switched.activeTarget?.exitCountry).toBe('US');

    // Immediate next switch must be blocked by cooldown
    const blocked = await machine.connect({ country: 'JP' });
    expect(blocked.activeTarget?.exitCountry).toBe('US');
    expect(blocked.lastError).toMatch(/cooldown/i);

    const remaining = getRemainingCooldownMs({
      maxTier: 0,
      ignoreServerChangeDelay: false,
      cooldownStartByTier: blocked.cooldownStartByTier,
    });
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(FREE_SERVER_CHANGE_COOLDOWN_MS);
  });
});
