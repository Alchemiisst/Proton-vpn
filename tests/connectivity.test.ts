import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVpnStateMachine } from '../src/background/stateMachine';
import { resetApiThrottles } from '../src/background/apiClient';
import { BUILT_IN_RELAYS } from '../src/shared/relays';
import {
  formatPlanLabel,
  groupByCountry,
  isLogicalOnline,
  pickFastestTarget,
  toProxyTarget,
  VPN_FEATURE,
} from '../src/shared/serverScore';
import { clearMemoryFallback } from '../src/shared/storage';
import type { LogicalServer, MaskedIpResult } from '../src/shared/types';

/** Shape actually returned by `/vpn/v2/logicals`: no `Status`, optional `Servers`. */
const V2_FREE_LOGICAL: LogicalServer = {
  ID: 'nl-free-900',
  Name: 'NL-FREE#900',
  EntryCountry: 'NL',
  ExitCountry: 'NL',
  Domain: 'node-nl-900.protonvpn.net',
  Tier: 0,
  Features: VPN_FEATURE.IPV6,
  City: 'Amsterdam',
  Servers: [
    {
      ID: 'srv-900',
      EntryIP: '149.102.226.90',
      ExitIP: '149.102.226.91',
      Domain: 'node-nl-900.protonvpn.net',
      Status: 1,
      Label: '2',
    },
  ],
};

const V2_LOGICAL_WITHOUT_SERVERS: LogicalServer = {
  ID: 'us-free-901',
  Name: 'US-FREE#901',
  EntryCountry: 'US',
  ExitCountry: 'US',
  Domain: 'node-us-901.protonvpn.net',
  Tier: 0,
  Features: VPN_FEATURE.IPV6,
  Servers: [],
};

const V2_LOGICAL_ALL_SERVERS_DOWN: LogicalServer = {
  ID: 'jp-free-902',
  Name: 'JP-FREE#902',
  EntryCountry: 'JP',
  ExitCountry: 'JP',
  Domain: 'node-jp-902.protonvpn.net',
  Tier: 0,
  Features: VPN_FEATURE.IPV6,
  Servers: [
    {
      ID: 'srv-902',
      EntryIP: '138.199.21.90',
      ExitIP: '138.199.21.91',
      Domain: 'node-jp-902.protonvpn.net',
      Status: 0,
      Label: '4',
    },
  ],
};

const RESTRICTED_LOGICAL: LogicalServer = {
  ID: 'restricted-903',
  Name: 'XX-RESTRICTED#1',
  EntryCountry: 'XX',
  ExitCountry: 'XX',
  Domain: 'node-xx-903.protonvpn.net',
  Tier: 0,
  Features: VPN_FEATURE.RESTRICTED,
  Servers: [
    {
      ID: 'srv-903',
      EntryIP: '203.0.113.9',
      ExitIP: '203.0.113.10',
      Domain: 'node-xx-903.protonvpn.net',
      Status: 1,
      Label: '0',
    },
  ],
};

describe('Proton v2 logicals availability (empty server list regression)', () => {
  it('treats a missing Status field as online instead of hiding every server', () => {
    expect(isLogicalOnline(V2_FREE_LOGICAL)).toBe(true);

    const groups = groupByCountry([V2_FREE_LOGICAL], { maxTier: 0, secureCore: false });
    expect(groups).toHaveLength(1);
    expect(groups[0].countryCode).toBe('NL');

    const target = pickFastestTarget([V2_FREE_LOGICAL], { maxTier: 0, secureCore: false });
    expect(target?.logicalId).toBe('nl-free-900');
    expect(target?.proxyHost).toBe('node-nl-900.protonvpn.net');
    expect(target?.proxyPort).toBe(4445);
  });

  it('still routes when Servers is omitted and falls back to the logical domain on port 4443', () => {
    expect(isLogicalOnline(V2_LOGICAL_WITHOUT_SERVERS)).toBe(true);

    const target = toProxyTarget(V2_LOGICAL_WITHOUT_SERVERS);
    expect(target?.proxyHost).toBe('node-us-901.protonvpn.net');
    expect(target?.proxyPort).toBe(4443);
    expect(target?.exitIp).toBe('node-us-901.protonvpn.net');

    expect(
      groupByCountry([V2_LOGICAL_WITHOUT_SERVERS], { maxTier: 0, secureCore: false }),
    ).toHaveLength(1);
  });

  it('keeps a logical usable when every physical server reports Status 0, like Proton own client', () => {
    expect(isLogicalOnline(V2_LOGICAL_ALL_SERVERS_DOWN)).toBe(true);
    const target = pickFastestTarget([V2_LOGICAL_ALL_SERVERS_DOWN], {
      maxTier: 0,
      secureCore: false,
    });
    expect(target?.proxyPort).toBe(4447);
  });

  it('prefers healthy servers and never auto-picks RESTRICTED circumvention logicals', () => {
    const target = pickFastestTarget(
      [RESTRICTED_LOGICAL, V2_LOGICAL_ALL_SERVERS_DOWN, V2_FREE_LOGICAL],
      { maxTier: 0, secureCore: false },
    );
    expect(target?.logicalId).toBe('nl-free-900');

    const restrictedOnly = groupByCountry([RESTRICTED_LOGICAL], {
      maxTier: 0,
      secureCore: false,
    });
    expect(restrictedOnly).toHaveLength(0);
  });

  it('formats Proton plan slugs for the header', () => {
    expect(formatPlanLabel('free')).toBe('Proton VPN Free');
    expect(formatPlanLabel('vpn.free')).toBe('Proton VPN Free');
    expect(formatPlanLabel('plus')).toBe('Proton VPN Plus');
    expect(formatPlanLabel(undefined)).toBe('Proton VPN');
  });
});

describe('Relay tunnel verification & automatic recovery', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('drops back to direct traffic with a fix hint when the local relay is not listening', async () => {
    const notify = vi.fn(async () => undefined);
    const machine = createVpnStateMachine({
      notify,
      updateActionBadge: vi.fn(async () => undefined),
      probeRelay: vi.fn(async () => ({
        ok: false,
        latencyMs: 9,
        error: 'Firefox could not reach the relay (proxy connection refused).',
        hint: 'Nothing is listening on 127.0.0.1:9050 yet. Open Orbot (Android) or start Tor (Desktop).',
      })),
    });

    await machine.hydrate();
    const state = await machine.connectRelay(BUILT_IN_RELAYS[0]);

    // Browser must never stay pinned to a dead proxy
    expect(state.status).toBe('logged_out');
    expect(state.activeTarget).toBeNull();
    expect(state.connectedSince).toBeNull();
    expect(state.lastError).toContain('not reachable');
    expect(state.lastError).toContain('Orbot');

    // Last target kept so the user can retry the same relay in one tap
    expect(state.lastTarget?.relayId).toBe('builtin-tor-orbot');
    expect(notify).toHaveBeenCalledWith('Relay not reachable', expect.any(String));
  });

  it('keeps the tunnel when the relay probe succeeds', async () => {
    const machine = createVpnStateMachine({
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
      probeRelay: vi.fn(async () => ({
        ok: true,
        ip: '185.220.101.42',
        country: 'Germany',
        latencyMs: 210,
      })),
    });

    await machine.hydrate();
    const state = await machine.connectRelay(BUILT_IN_RELAYS[1]);
    expect(state.status).toBe('connected');
    expect(state.activeTarget?.proxyPort).toBe(9150);
    expect(state.lastError).toBeNull();
  });

  it('recovers a relay that dies mid-session when the IP check or proxy errors fire', async () => {
    const probe = vi.fn(async (): Promise<MaskedIpResult> => ({
      ok: true,
      ip: '185.220.101.42',
      latencyMs: 120,
    }));
    const machine = createVpnStateMachine({
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
      probeRelay: probe,
    });

    await machine.hydrate();
    const connected = await machine.connectRelay(BUILT_IN_RELAYS[2]);
    expect(connected.status).toBe('connected');

    probe.mockResolvedValueOnce({
      ok: false,
      latencyMs: 5,
      error: 'Firefox could not reach the relay (proxy connection refused).',
      hint: 'Nothing is listening on 127.0.0.1:40000 yet.',
    });

    const result = await machine.checkMaskedIp();
    expect(result.ok).toBe(false);

    const recovered = machine.getPublicState();
    expect(recovered.status).toBe('logged_out');
    expect(recovered.activeTarget).toBeNull();
    expect(recovered.lastError).toContain('Cloudflare WARP');
  });
});

describe('Logicals cache resilience', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('never overwrites a good server cache with an empty truncation artefact', async () => {
    const { saveSession } = await import('../src/background/authService');
    const { clearLogicalsCache, fetchLogicalServers } = await import(
      '../src/background/serverService'
    );

    await saveSession({
      uid: 'uid-cache',
      accessToken: 'token-cache',
      refreshToken: 'refresh-cache',
      planName: 'Proton VPN Free',
      maxTier: 0,
      savedAt: Date.now(),
    });
    await clearLogicalsCache();

    const payload = (logicals: unknown[]) =>
      new Response(JSON.stringify({ StatusID: 'st', LogicalServers: logicals }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Last-Modified': 'Wed, 02 Dec 2026 10:00:00 GMT' },
      });

    const fetchImpl = vi.fn(async () => payload([V2_FREE_LOGICAL]));
    const first = await fetchLogicalServers({ fetchImpl });
    expect(first.logicals).toHaveLength(1);

    const emptyFetch = vi.fn(async () => payload([]));
    const second = await fetchLogicalServers({ forceRefresh: true, fetchImpl: emptyFetch });
    expect(second.logicals).toHaveLength(1);
    expect(second.logicals[0].ID).toBe('nl-free-900');
  });
});
