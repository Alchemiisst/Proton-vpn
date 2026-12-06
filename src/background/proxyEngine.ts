import {
  MAX_AUTH_RETRIES_PER_REQUEST,
  PROXY_SCHEME,
  STARTUP_HYDRATION_TIMEOUT_MS,
  WAITER_HOST,
  WAITER_PORT,
} from '../config';
import { isPrivateOrLocalHost, isProtonApiUrl, shouldBypassProxy } from '../shared/splitTunnel';
import type {
  ExtensionSettings,
  ProxyCredentials,
  ProxyTarget,
  RelayCredentials,
  VpnStatus,
} from '../shared/types';

export interface FirefoxProxyInfo {
  type: 'direct' | 'http' | 'https' | 'socks' | 'socks4';
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  proxyDNS?: boolean;
  proxyAuthorizationHeader?: string;
  failoverTimeout?: number;
}

export const WAITER_PROXY_INFO: FirefoxProxyInfo = {
  type: 'http',
  host: WAITER_HOST,
  port: WAITER_PORT,
};

export interface ProxyEngineStateSnapshot {
  status: VpnStatus;
  activeTarget: ProxyTarget | null;
  settings: ExtensionSettings;
}

export interface ProxyEngineDeps {
  getSnapshot: () => ProxyEngineStateSnapshot;
  getCredentialsSync: () => ProxyCredentials | null;
  fetchCredentialsAsync: (forceRefresh?: boolean) => Promise<ProxyCredentials>;
  onCredentialsFailure: (error: unknown) => Promise<void> | void;
  getRelayCredentialsSync?: (relayId: string) => RelayCredentials | null;
  hydrationTimeoutMs?: number;
}

export interface ProxyRequestInput {
  url: string;
  requestId?: string;
  type?: string;
}

export interface AuthRequiredInput {
  requestId: string;
  isProxy: boolean;
  url: string;
}

export interface AuthBlockingResult {
  authCredentials?: { username: string; password: string };
  cancel?: boolean;
}

function encodeBasicAuth(username: string, password: string): string {
  return `Basic ${btoa(`${username}:${password}`)}`;
}

function isAlwaysDirectUrl(url: string): boolean {
  if (isProtonApiUrl(url)) return true;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'moz-extension:' ||
      parsed.protocol === 'about:' ||
      parsed.protocol === 'chrome:' ||
      parsed.protocol === 'file:'
    ) {
      return true;
    }
    return isPrivateOrLocalHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function createProxyEngine(deps: ProxyEngineDeps) {
  let hydrated = false;
  let resolveHydration: (() => void) | null = null;
  const hydrationPromise = new Promise<void>((resolve) => {
    resolveHydration = resolve;
  });

  const authAttempts = new Map<string, number>();

  function pruneAuthAttempts(): void {
    if (authAttempts.size > 200) {
      const keys = Array.from(authAttempts.keys()).slice(0, 100);
      for (const k of keys) authAttempts.delete(k);
    }
  }

  function markHydrated(): void {
    if (!hydrated) {
      hydrated = true;
      resolveHydration?.();
    }
  }

  function buildProxyInfo(target: ProxyTarget, creds: ProxyCredentials): FirefoxProxyInfo {
    return {
      type: PROXY_SCHEME,
      host: target.proxyHost,
      port: target.proxyPort,
      proxyAuthorizationHeader: encodeBasicAuth(creds.username, creds.password),
      failoverTimeout: 10,
    };
  }

  function buildRelayProxyInfo(
    target: ProxyTarget,
    relayCreds: RelayCredentials | null,
  ): FirefoxProxyInfo {
    const scheme = target.proxyType ?? 'socks';
    if (scheme === 'socks') {
      const info: FirefoxProxyInfo = {
        type: 'socks',
        host: target.proxyHost,
        port: target.proxyPort,
        proxyDNS: target.proxyDNS ?? true,
        failoverTimeout: 10,
      };
      if (relayCreds?.username) {
        info.username = relayCreds.username;
        info.password = relayCreds.password;
      }
      return info;
    }

    const info: FirefoxProxyInfo = {
      type: scheme,
      host: target.proxyHost,
      port: target.proxyPort,
      failoverTimeout: 10,
    };
    if (relayCreds?.username || relayCreds?.password) {
      info.proxyAuthorizationHeader = encodeBasicAuth(
        relayCreds.username,
        relayCreds.password,
      );
    }
    return info;
  }

  function routeWhenHydrated(
    details: ProxyRequestInput,
  ): FirefoxProxyInfo | null | Promise<FirefoxProxyInfo | null> {
    if (isAlwaysDirectUrl(details.url)) {
      return null;
    }

    const { status, activeTarget, settings } = deps.getSnapshot();

    if (status === 'kill_switch') {
      return WAITER_PROXY_INFO;
    }

    if (status === 'connecting') {
      // Hold/block non-API traffic while connecting if kill switch is enabled
      return settings.killSwitch ? WAITER_PROXY_INFO : null;
    }

    if (status !== 'connected' || !activeTarget) {
      return null;
    }

    if (shouldBypassProxy(details.url, settings.splitTunnel)) {
      return null;
    }

    // Built-in or user-defined no-account relay (Tor/Orbot, Cloudflare WARP, SOCKS5, HTTPS/HTTP)
    if (activeTarget.source === 'relay') {
      if (activeTarget.requiresAuth) {
        const relayCreds = activeTarget.relayId
          ? deps.getRelayCredentialsSync?.(activeTarget.relayId) ?? null
          : null;
        if (!relayCreds) {
          return settings.killSwitch ? WAITER_PROXY_INFO : null;
        }
        return buildRelayProxyInfo(activeTarget, relayCreds);
      }
      return buildRelayProxyInfo(activeTarget, null);
    }

    const syncCreds = deps.getCredentialsSync();
    if (syncCreds) {
      return buildProxyInfo(activeTarget, syncCreds);
    }

    // Credentials expired (e.g. after system sleep): renew asynchronously and fail closed on error
    return deps
      .fetchCredentialsAsync(false)
      .then((freshCreds) => {
        const latest = deps.getSnapshot();
        if (latest.status === 'kill_switch') {
          return WAITER_PROXY_INFO;
        }
        if (latest.status !== 'connected' || !latest.activeTarget) {
          return null;
        }
        return buildProxyInfo(latest.activeTarget, freshCreds);
      })
      .catch(async (err) => {
        await deps.onCredentialsFailure(err);
        const afterFailure = deps.getSnapshot();
        return afterFailure.status === 'kill_switch' ? WAITER_PROXY_INFO : null;
      });
  }

  /**
   * Synchronous/Promise handler for Firefox browser.proxy.onRequest.
   * Never throws; returns null for bypass and WAITER_PROXY_INFO (127.0.0.1:9) to fail closed.
   */
  function handleProxyRequest(
    details: ProxyRequestInput,
  ): FirefoxProxyInfo | null | Promise<FirefoxProxyInfo | null> {
    if (isAlwaysDirectUrl(details.url)) {
      return null;
    }

    if (hydrated) {
      return routeWhenHydrated(details);
    }

    const timeoutMs = deps.hydrationTimeoutMs ?? STARTUP_HYDRATION_TIMEOUT_MS;
    return Promise.race([
      hydrationPromise.then(() => 'hydrated' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), timeoutMs)),
    ]).then((outcome) => {
      if (outcome === 'timeout' && !hydrated) {
        return WAITER_PROXY_INFO;
      }
      return routeWhenHydrated(details);
    });
  }

  /**
   * Fallback handler for browser.webRequest.onAuthRequired (HTTP 407 Proxy-Authenticate).
   * Loop-capped per requestId to prevent Firefox infinite auth-challenge loops.
   */
  async function handleAuthRequired(details: AuthRequiredInput): Promise<AuthBlockingResult> {
    if (!details.isProxy) {
      return {};
    }

    const { status, activeTarget } = deps.getSnapshot();
    if (status !== 'connected') {
      return { cancel: true };
    }

    pruneAuthAttempts();
    const attempt = (authAttempts.get(details.requestId) ?? 0) + 1;
    authAttempts.set(details.requestId, attempt);

    if (attempt > MAX_AUTH_RETRIES_PER_REQUEST) {
      return { cancel: true };
    }

    if (activeTarget?.source === 'relay') {
      const relayCreds = activeTarget.relayId
        ? deps.getRelayCredentialsSync?.(activeTarget.relayId) ?? null
        : null;
      if (!relayCreds) {
        return { cancel: true };
      }
      return {
        authCredentials: {
          username: relayCreds.username,
          password: relayCreds.password,
        },
      };
    }

    try {
      const creds =
        attempt === 1
          ? deps.getCredentialsSync() ?? (await deps.fetchCredentialsAsync(false))
          : await deps.fetchCredentialsAsync(true);

      return {
        authCredentials: {
          username: creds.username,
          password: creds.password,
        },
      };
    } catch (err) {
      await deps.onCredentialsFailure(err);
      return { cancel: true };
    }
  }

  function clearAuthRetry(requestId: string): void {
    authAttempts.delete(requestId);
  }

  return {
    markHydrated,
    isHydrated: () => hydrated,
    handleProxyRequest,
    handleAuthRequired,
    clearAuthRetry,
  };
}
