import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProxyEngine, WAITER_PROXY_INFO } from '../src/background/proxyEngine';
import { createVpnStateMachine } from '../src/background/stateMachine';
import {
  BUILT_IN_RELAYS,
  CUSTOM_RELAYS_STORAGE_KEY,
  RELAY_AUTH_SESSION_KEY,
  relayToProxyTarget,
  validateRelayInput,
  verifyMaskedIp,
} from '../src/shared/relays';
import {
  clearMemoryFallback,
  clearSessionMemoryFallback,
  readStored,
} from '../src/shared/storage';
import { DEFAULT_SETTINGS, type RelayPreset } from '../src/shared/types';

describe('Built-in no-account relays, custom proxy routing & masked IP verification', () => {
  beforeEach(() => {
    clearMemoryFallback();
  });

  it('ships four zero-config built-in relays with remote DNS enabled', () => {
    expect(BUILT_IN_RELAYS).toHaveLength(4);
    expect(BUILT_IN_RELAYS.map((r) => r.id)).toEqual([
      'builtin-tor-orbot',
      'builtin-tor-browser',
      'builtin-cloudflare-warp',
      'builtin-local-socks',
    ]);
    for (const relay of BUILT_IN_RELAYS) {
      expect(relay.builtIn).toBe(true);
      expect(relay.proxyType).toBe('socks');
      expect(relay.proxyDNS).toBe(true);
      expect(relay.hasAuth).toBe(false);
    }
  });

  it('validates custom relay host, port, protocol, and uniqueness', () => {
    const ok = validateRelayInput(
      { name: 'Home VPS', proxyType: 'https', host: 'vps.example.com', port: 8443, hasAuth: true },
      [],
    );
    expect(ok.valid).toBe(true);
    expect(ok.relay?.proxyType).toBe('https');
    expect(ok.relay?.proxyDNS).toBe(false);

    expect(
      validateRelayInput(
        { name: 'Bad Scheme', proxyType: 'https', host: 'https://vps.example.com', port: 443 },
        [],
      ).valid,
    ).toBe(false);

    expect(
      validateRelayInput(
        { name: 'Bad Port', proxyType: 'socks', host: '127.0.0.1', port: 70000 },
        [],
      ).valid,
    ).toBe(false);

    expect(
      validateRelayInput(
        { name: 'home vps', proxyType: 'socks', host: '127.0.0.1', port: 1080 },
        [ok.relay!],
      ).valid,
    ).toBe(false);
  });

  it('routes built-in SOCKS5 relay with proxyDNS: true without Proton credentials and honors split tunnel + kill switch', async () => {
    const torRelay = BUILT_IN_RELAYS[0];
    const target = relayToProxyTarget(torRelay);
    const fetchCreds = vi.fn();

    let status: 'connected' | 'kill_switch' = 'connected';
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status,
        activeTarget: status === 'connected' ? target : null,
        settings: {
          ...DEFAULT_SETTINGS,
          splitTunnel: {
            enabled: true,
            mode: 'exclude',
            rules: [{ domain: 'bypass.example.com', includeSubdomains: true }],
          },
        },
      }),
      getCredentialsSync: () => null,
      fetchCredentialsAsync: fetchCreds,
      onCredentialsFailure: vi.fn(),
    });
    engine.markHydrated();

    // Normal site routed through Tor SOCKS5 + remote DNS without touching Proton token service
    const proxied = await engine.handleProxyRequest({ url: 'https://check.torproject.org/' });
    expect(proxied).toMatchObject({
      type: 'socks',
      host: '127.0.0.1',
      port: 9050,
      proxyDNS: true,
    });
    expect(fetchCreds).not.toHaveBeenCalled();

    // Split-tunneled domain bypasses proxy
    expect(await engine.handleProxyRequest({ url: 'https://bypass.example.com/page' })).toBeNull();

    // Proton API & local network always bypass
    expect(await engine.handleProxyRequest({ url: 'https://account.proton.me/api/core/v4' })).toBeNull();

    // Kill switch still blocks via 127.0.0.1:9
    status = 'kill_switch';
    expect(await engine.handleProxyRequest({ url: 'https://example.org/' })).toEqual(
      WAITER_PROXY_INFO,
    );
  });

  it('connects built-in relay with no Proton account, resumes on restart, and fails closed when custom relay session auth is lost', async () => {
    const machine1 = createVpnStateMachine({
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await machine1.hydrate();

    // Built-in Tor / Orbot connects with zero Proton session
    const torState = await machine1.connectRelay(BUILT_IN_RELAYS[0]);
    expect(torState.session).toBeNull();
    expect(torState.status).toBe('connected');
    expect(torState.activeTarget?.source).toBe('relay');
    expect(torState.activeTarget?.proxyPort).toBe(9050);

    // Survives browser restart (session cleared) because built-in relay needs no session auth
    clearSessionMemoryFallback();
    const machine2 = createVpnStateMachine({
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    const resumed = await machine2.hydrate();
    expect(resumed.status).toBe('connected');
    expect(resumed.activeTarget?.relayId).toBe('builtin-tor-orbot');

    // Custom authenticated HTTPS relay keeps credentials in storage.session ONLY
    const customHttps: RelayPreset = {
      id: 'custom-https-1',
      name: 'My HTTPS Proxy',
      builtIn: false,
      proxyType: 'https',
      host: 'proxy.example.net',
      port: 443,
      proxyDNS: false,
      badge: 'HTTPS · Custom',
      description: 'Custom HTTPS',
      hasAuth: true,
    };
    const customConnected = await machine2.connectRelay(customHttps, {
      username: 'alice',
      password: 'secret',
    });
    expect(customConnected.status).toBe('connected');
    expect(await readStored(RELAY_AUTH_SESSION_KEY, 'local')).toBeUndefined();
    expect(await readStored(RELAY_AUTH_SESSION_KEY, 'session')).toBeDefined();
    expect(await readStored(CUSTOM_RELAYS_STORAGE_KEY, 'local')).toBeUndefined();

    // Simulate browser restart wiping storage.session -> authenticated relay enters kill_switch
    clearSessionMemoryFallback();
    const machine3 = createVpnStateMachine({
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    const afterRestart = await machine3.hydrate();
    expect(afterRestart.status).toBe('kill_switch');
  });

  it('verifies masked IP on success and returns actionable startup hint when local relay is offline', async () => {
    const torTarget = relayToProxyTarget(BUILT_IN_RELAYS[0]);
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          ip: '185.220.101.42',
          country: 'Germany',
          country_code: 'DE',
          connection: { org: 'Tor Exit' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const ok = await verifyMaskedIp(torTarget, okFetch);
    expect(ok.ok).toBe(true);
    expect(ok.ip).toBe('185.220.101.42');
    expect(ok.country).toBe('Germany');

    const failFetch = vi.fn(async () => {
      throw new Error('NS_ERROR_PROXY_CONNECTION_REFUSED');
    });
    const fail = await verifyMaskedIp(torTarget, failFetch);
    expect(fail.ok).toBe(false);
    expect(fail.hint).toContain('127.0.0.1:9050');
    expect(fail.hint).toContain('Orbot');
  });
});
