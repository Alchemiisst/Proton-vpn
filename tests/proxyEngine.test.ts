import { describe, expect, it, vi } from 'vitest';
import { createProxyEngine, WAITER_PROXY_INFO } from '../src/background/proxyEngine';
import { DEFAULT_SETTINGS, type ProxyCredentials, type ProxyTarget, type VpnStatus } from '../src/shared/types';

const TARGET: ProxyTarget = {
  logicalId: 'ch-1',
  name: 'CH#1',
  entryCountry: 'CH',
  exitCountry: 'CH',
  city: 'Zurich',
  exitIp: '149.102.226.2',
  proxyHost: 'node-ch-01.protonvpn.net',
  proxyPort: 4443,
  secureCore: false,
  tier: 2,
  load: 15,
  score: 1.0,
  features: 8,
};

const CREDS: ProxyCredentials = {
  username: 'user123',
  password: 'secret-token',
  expiresAt: Date.now() + 600_000,
  renewAt: Date.now() + 300_000,
  sessionUid: 'uid-1',
};

describe('Firefox proxyEngine', () => {
  it('routes connected traffic over HTTPS with proxyAuthorizationHeader and bypasses Proton API + LAN', () => {
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status: 'connected',
        activeTarget: TARGET,
        settings: DEFAULT_SETTINGS,
      }),
      getCredentialsSync: () => CREDS,
      fetchCredentialsAsync: async () => CREDS,
      onCredentialsFailure: vi.fn(),
    });
    engine.markHydrated();

    const proxied = engine.handleProxyRequest({ url: 'https://mozilla.org/' });
    expect(proxied).toEqual({
      type: 'https',
      host: 'node-ch-01.protonvpn.net',
      port: 4443,
      proxyAuthorizationHeader: `Basic ${btoa('user123:secret-token')}`,
      failoverTimeout: 10,
    });

    // Must return null (not {type:'direct'}) for Proton API & localhost
    expect(engine.handleProxyRequest({ url: 'https://account.proton.me/api/vpn/v1/browser/token' })).toBeNull();
    expect(engine.handleProxyRequest({ url: 'http://127.0.0.1:8080/health' })).toBeNull();
  });

  it('fails closed to 127.0.0.1:9 when Kill Switch is active, while keeping Proton API reachable', () => {
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status: 'kill_switch',
        activeTarget: null,
        settings: { ...DEFAULT_SETTINGS, killSwitch: true },
      }),
      getCredentialsSync: () => null,
      fetchCredentialsAsync: async () => CREDS,
      onCredentialsFailure: vi.fn(),
    });
    engine.markHydrated();

    expect(engine.handleProxyRequest({ url: 'https://example.com/' })).toEqual(WAITER_PROXY_INFO);
    expect(engine.handleProxyRequest({ url: 'https://account.proton.me/api/auth/refresh' })).toBeNull();
  });

  it('holds startup traffic until hydration finishes, and fails closed if hydration times out', async () => {
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status: 'connected',
        activeTarget: TARGET,
        settings: DEFAULT_SETTINGS,
      }),
      getCredentialsSync: () => CREDS,
      fetchCredentialsAsync: async () => CREDS,
      onCredentialsFailure: vi.fn(),
      hydrationTimeoutMs: 40,
    });

    const pending = engine.handleProxyRequest({ url: 'https://example.org/' });
    expect(pending).toBeInstanceOf(Promise);
    const timedOutResult = await pending;
    expect(timedOutResult).toEqual(WAITER_PROXY_INFO);
  });

  it('fails closed on credential renewal failure during sleep wake', async () => {
    let status: VpnStatus = 'connected';
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status,
        activeTarget: status === 'connected' ? TARGET : null,
        settings: { ...DEFAULT_SETTINGS, killSwitch: true },
      }),
      getCredentialsSync: () => null,
      fetchCredentialsAsync: async () => {
        throw new Error('TimeoutError');
      },
      onCredentialsFailure: () => {
        status = 'kill_switch';
      },
    });
    engine.markHydrated();

    const result = await engine.handleProxyRequest({ url: 'https://example.com/' });
    expect(result).toEqual(WAITER_PROXY_INFO);
  });

  it('caps 407 onAuthRequired retries per requestId to avoid infinite loops', async () => {
    const fetchCreds = vi.fn(async () => CREDS);
    const engine = createProxyEngine({
      getSnapshot: () => ({
        status: 'connected',
        activeTarget: TARGET,
        settings: DEFAULT_SETTINGS,
      }),
      getCredentialsSync: () => CREDS,
      fetchCredentialsAsync: fetchCreds,
      onCredentialsFailure: vi.fn(),
    });
    engine.markHydrated();

    const r1 = await engine.handleAuthRequired({ requestId: 'req-1', isProxy: true, url: 'https://a.test' });
    const r2 = await engine.handleAuthRequired({ requestId: 'req-1', isProxy: true, url: 'https://a.test' });
    const r3 = await engine.handleAuthRequired({ requestId: 'req-1', isProxy: true, url: 'https://a.test' });
    const r4 = await engine.handleAuthRequired({ requestId: 'req-1', isProxy: true, url: 'https://a.test' });

    expect(r1.authCredentials?.username).toBe('user123');
    expect(r2.authCredentials?.username).toBe('user123');
    expect(r3.authCredentials?.username).toBe('user123');
    expect(r4).toEqual({ cancel: true });
    expect(fetchCreds).toHaveBeenCalledTimes(2);
  });
});
