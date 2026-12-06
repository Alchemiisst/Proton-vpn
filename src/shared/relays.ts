import { readStored, writeStored } from './storage';
import type {
  MaskedIpResult,
  ProxyTarget,
  RelayCredentials,
  RelayPreset,
  RelayProxyScheme,
} from './types';

export const CUSTOM_RELAYS_STORAGE_KEY = 'proton_custom_relays_v1';
export const RELAY_AUTH_SESSION_KEY = 'proton_relay_auth_v1';
export const MAX_CUSTOM_RELAYS = 20;
const IP_CHECK_TIMEOUT_MS = 5_000;

/**
 * Built-in, zero-configuration no-account relay presets.
 * Uses Firefox proxy.onRequest with SOCKS5 remote DNS (proxyDNS: true)
 * so IP and DNS are masked without hardcoding untrusted public open proxies.
 */
export const BUILT_IN_RELAYS: RelayPreset[] = [
  {
    id: 'builtin-tor-orbot',
    name: 'Tor / Orbot',
    builtIn: true,
    proxyType: 'socks',
    host: '127.0.0.1',
    port: 9050,
    proxyDNS: true,
    badge: 'Onion · Free',
    description: 'Anonymous Tor onion routing via Orbot (Android) or Tor daemon (Desktop). Masks IP and DNS.',
    hasAuth: false,
  },
  {
    id: 'builtin-tor-browser',
    name: 'Tor Browser Relay',
    builtIn: true,
    proxyType: 'socks',
    host: '127.0.0.1',
    port: 9150,
    proxyDNS: true,
    badge: 'Onion · Free',
    description: 'Routes Firefox through an active Tor Browser local SOCKS5 port (9150). Masks IP and DNS.',
    hasAuth: false,
  },
  {
    id: 'builtin-cloudflare-warp',
    name: 'Cloudflare WARP',
    builtIn: true,
    proxyType: 'socks',
    host: '127.0.0.1',
    port: 40000,
    proxyDNS: true,
    badge: 'Fast · Free',
    description: 'Routes through local Cloudflare WARP proxy mode (warp-cli on port 40000). Masks IP and DNS.',
    hasAuth: false,
  },
  {
    id: 'builtin-local-socks',
    name: 'Local SOCKS5 (SSH -D)',
    builtIn: true,
    proxyType: 'socks',
    host: '127.0.0.1',
    port: 1080,
    proxyDNS: true,
    badge: 'Tunnel · Free',
    description: 'Routes through a local SSH dynamic tunnel (ssh -D 1080) or local SOCKS5 proxy client.',
    hasAuth: false,
  },
];

export interface RelayValidationResult {
  valid: boolean;
  error?: string;
  relay?: RelayPreset;
}

const VALID_HOST_REGEX = /^[a-z0-9.-]+$|^\[[0-9a-f:]+\]$/i;

export function validateRelayInput(
  input: {
    id?: string;
    name: string;
    proxyType: RelayProxyScheme;
    host: string;
    port: number;
    proxyDNS?: boolean;
    hasAuth?: boolean;
  },
  existingCustom: RelayPreset[],
): RelayValidationResult {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 40) {
    return { valid: false, error: 'Relay name must be between 1 and 40 characters.' };
  }

  const host = input.host.trim();
  if (!host || host.includes('://') || host.includes('/') || !VALID_HOST_REGEX.test(host)) {
    return { valid: false, error: 'Enter a valid hostname or IP address without a scheme or path.' };
  }

  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { valid: false, error: 'Port must be an integer between 1 and 65535.' };
  }

  if (!['socks', 'https', 'http'].includes(input.proxyType)) {
    return { valid: false, error: 'Proxy protocol must be SOCKS5, HTTPS, or HTTP.' };
  }

  const isUpdate = Boolean(input.id && existingCustom.some((r) => r.id === input.id));
  if (!isUpdate && existingCustom.length >= MAX_CUSTOM_RELAYS) {
    return { valid: false, error: `You can store at most ${MAX_CUSTOM_RELAYS} custom relays.` };
  }

  const lowerName = name.toLowerCase();
  const duplicate = existingCustom.some(
    (r) => r.name.toLowerCase() === lowerName && r.id !== input.id,
  );
  if (duplicate) {
    return { valid: false, error: 'A custom relay with this name already exists.' };
  }

  const id = input.id?.trim() || `custom-relay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    valid: true,
    relay: {
      id,
      name,
      builtIn: false,
      proxyType: input.proxyType,
      host,
      port,
      proxyDNS: input.proxyType === 'socks' ? (input.proxyDNS ?? true) : false,
      badge: `${input.proxyType.toUpperCase()} · Custom`,
      description: `${input.proxyType.toUpperCase()} proxy at ${host}:${port}${
        input.proxyType === 'socks' && (input.proxyDNS ?? true) ? ' (remote DNS)' : ''
      }.`,
      hasAuth: Boolean(input.hasAuth),
    },
  };
}

export function relayToProxyTarget(relay: RelayPreset): ProxyTarget {
  const isOnion = relay.id.includes('tor');
  const isWarp = relay.id.includes('warp');
  return {
    logicalId: `relay:${relay.id}`,
    name: relay.name,
    entryCountry: isOnion ? 'TO' : isWarp ? 'CF' : 'PR',
    exitCountry: isOnion ? 'TO' : isWarp ? 'CF' : 'PR',
    city: `${relay.proxyType.toUpperCase()} ${relay.host}:${relay.port}`,
    exitIp: relay.host === '127.0.0.1' ? 'Local Relay' : relay.host,
    proxyHost: relay.host,
    proxyPort: relay.port,
    secureCore: false,
    tier: 0,
    load: 0,
    score: 0,
    features: 0,
    source: 'relay',
    proxyType: relay.proxyType,
    proxyDNS: relay.proxyType === 'socks' ? relay.proxyDNS : false,
    requiresAuth: Boolean(relay.hasAuth),
    relayId: relay.id,
  };
}

export async function readCustomRelays(): Promise<RelayPreset[]> {
  const stored = await readStored<RelayPreset[]>(CUSTOM_RELAYS_STORAGE_KEY, 'local');
  return Array.isArray(stored) ? stored : [];
}

export async function saveCustomRelays(relays: RelayPreset[]): Promise<void> {
  await writeStored(CUSTOM_RELAYS_STORAGE_KEY, relays.slice(0, MAX_CUSTOM_RELAYS), 'local');
}

export async function readAllRelays(): Promise<RelayPreset[]> {
  const custom = await readCustomRelays();
  return [...BUILT_IN_RELAYS, ...custom];
}

export async function readRelayCredentialsMap(): Promise<Record<string, RelayCredentials>> {
  const stored = await readStored<Record<string, RelayCredentials>>(
    RELAY_AUTH_SESSION_KEY,
    'session',
  );
  return stored && typeof stored === 'object' ? stored : {};
}

export async function saveRelayCredentials(
  relayId: string,
  credentials: RelayCredentials | null,
): Promise<Record<string, RelayCredentials>> {
  const map = await readRelayCredentialsMap();
  if (credentials && (credentials.username || credentials.password)) {
    map[relayId] = credentials;
  } else {
    delete map[relayId];
  }
  await writeStored(RELAY_AUTH_SESSION_KEY, map, 'session');
  return map;
}

export function buildRelayUnreachableHint(target: ProxyTarget | null): string {
  if (target?.source === 'relay') {
    if (target.relayId === 'builtin-tor-orbot') {
      return 'Start Orbot (Android) or system Tor (Desktop) on 127.0.0.1:9050, or sign in with a free Proton account ($0) for cloud servers.';
    }
    if (target.relayId === 'builtin-tor-browser') {
      return 'Open Tor Browser so its local SOCKS5 relay listens on 127.0.0.1:9150, or sign in with a free Proton account ($0).';
    }
    if (target.relayId === 'builtin-cloudflare-warp') {
      return 'Run `warp-cli mode proxy` and `warp-cli connect` so WARP listens on 127.0.0.1:40000, or sign in with a free Proton account ($0).';
    }
    return `Ensure your ${target.proxyType?.toUpperCase() ?? 'proxy'} relay is reachable at ${target.proxyHost}:${target.proxyPort}.`;
  }
  return 'Check your internet connection or switch to another server.';
}

/**
 * Verifies the live exit IP through Firefox's active proxy.onRequest tunnel.
 * Uses a 5-second timeout and falls back to api.ipify.org if ipwho.is is unavailable.
 */
export async function verifyMaskedIp(
  activeTarget: ProxyTarget | null,
  fetchImpl: typeof fetch = fetch,
): Promise<MaskedIpResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IP_CHECK_TIMEOUT_MS);

  try {
    try {
      const res = await fetchImpl('https://ipwho.is/', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          ip?: string;
          country?: string;
          country_code?: string;
          connection?: { isp?: string; org?: string };
        };
        if (data.ip) {
          return {
            ok: true,
            ip: data.ip,
            country: data.country,
            countryCode: data.country_code,
            org: data.connection?.org || data.connection?.isp,
            latencyMs: Date.now() - started,
          };
        }
      }
    } catch {
      // Fall through to ipify backup before failing
    }

    const backup = await fetchImpl('https://api.ipify.org?format=json', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!backup.ok) {
      throw new Error(`IP lookup failed with HTTP ${backup.status}`);
    }
    const backupData = (await backup.json()) as { ip?: string };
    if (!backupData.ip) {
      throw new Error('IP lookup returned no address');
    }

    return {
      ok: true,
      ip: backupData.ip,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Timed out after 5 seconds'
          : err.message
        : 'IP check failed';
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: message,
      hint: buildRelayUnreachableHint(activeTarget),
    };
  } finally {
    clearTimeout(timer);
  }
}
