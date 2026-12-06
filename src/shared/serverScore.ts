import { PROXY_SECURE_CORE_PORT, PROXY_STANDARD_BASE_PORT } from '../config';
import type {
  CountryGroup,
  LogicalServer,
  ProxyTarget,
  RawServer,
} from './types';

export const VPN_FEATURE = {
  SECURE_CORE: 1,
  TOR: 2,
  P2P: 4,
  STREAMING: 8,
  IPV6: 16,
  /** Servers reserved for censorship circumvention. Proton's own client never auto-picks them. */
  RESTRICTED: 32,
  ULTRA: 64,
} as const;

const COUNTRY_NAMES: Record<string, string> = {
  AR: 'Argentina',
  AT: 'Austria',
  AU: 'Australia',
  BE: 'Belgium',
  BG: 'Bulgaria',
  BR: 'Brazil',
  CA: 'Canada',
  CH: 'Switzerland',
  CL: 'Chile',
  CO: 'Colombia',
  CR: 'Costa Rica',
  CZ: 'Czechia',
  DE: 'Germany',
  DK: 'Denmark',
  EE: 'Estonia',
  ES: 'Spain',
  FI: 'Finland',
  FR: 'France',
  GB: 'United Kingdom',
  GR: 'Greece',
  HK: 'Hong Kong',
  HR: 'Croatia',
  HU: 'Hungary',
  ID: 'Indonesia',
  IE: 'Ireland',
  IL: 'Israel',
  IN: 'India',
  IS: 'Iceland',
  IT: 'Italy',
  JP: 'Japan',
  KR: 'South Korea',
  LT: 'Lithuania',
  LU: 'Luxembourg',
  LV: 'Latvia',
  MD: 'Moldova',
  MX: 'Mexico',
  MY: 'Malaysia',
  NL: 'Netherlands',
  NO: 'Norway',
  NZ: 'New Zealand',
  PE: 'Peru',
  PH: 'Philippines',
  PL: 'Poland',
  PT: 'Portugal',
  RO: 'Romania',
  RS: 'Serbia',
  SE: 'Sweden',
  SG: 'Singapore',
  SI: 'Slovenia',
  SK: 'Slovakia',
  TH: 'Thailand',
  TR: 'Turkey',
  TW: 'Taiwan',
  UA: 'Ukraine',
  UK: 'United Kingdom',
  US: 'United States',
  VN: 'Vietnam',
  ZA: 'South Africa',
};

export function getCountryName(code: string): string {
  const upper = code.toUpperCase();
  if (COUNTRY_NAMES[upper]) return COUNTRY_NAMES[upper];
  try {
    const display = new Intl.DisplayNames(['en'], { type: 'region' });
    return display.of(upper === 'UK' ? 'GB' : upper) || upper;
  } catch {
    return upper;
  }
}

/** Coerces the wildly inconsistent numeric fields Proton sends (number, string, null). */
export function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function isSecureCoreLogical(logical: LogicalServer): boolean {
  return (toFiniteNumber(logical.Features) & VPN_FEATURE.SECURE_CORE) !== 0;
}

export function isTorLogical(logical: LogicalServer): boolean {
  return (toFiniteNumber(logical.Features) & VPN_FEATURE.TOR) !== 0;
}

export function isRestrictedLogical(logical: LogicalServer): boolean {
  return (toFiniteNumber(logical.Features) & VPN_FEATURE.RESTRICTED) !== 0;
}

function logicalServers(logical: LogicalServer): RawServer[] {
  return Array.isArray(logical.Servers)
    ? logical.Servers.filter((server): server is RawServer => Boolean(server))
    : [];
}

/**
 * `Status > 0` plus the `ServicesDown` bitmask, mirroring Proton's own `isServerUp`.
 * A missing Status is treated as "unknown, assume usable" instead of offline.
 */
export function isServerUp(server: RawServer | null | undefined): boolean {
  if (!server) return false;
  if (server.Status === undefined || server.Status === null) return true;
  if (toFiniteNumber(server.Status) <= 0) return false;
  const downMask = toFiniteNumber(server.ServicesDown, 0);
  return (downMask & 3) === 0;
}

/** True when at least one physical server of the logical reports as healthy. */
export function hasUpServer(logical: LogicalServer): boolean {
  return logicalServers(logical).some(isServerUp);
}

/**
 * Picks the physical server to tunnel through.
 * Prefers a healthy server with a hostname, then any hostname, then any server,
 * matching Proton's `pickServerInLogical` fallback behaviour.
 */
export function pickServerForLogical(logical: LogicalServer): RawServer | null {
  const servers = logicalServers(logical);
  if (servers.length === 0) return null;

  const withDomain = servers.filter((server) => Boolean(server.Domain?.trim()));
  const pool = withDomain.length > 0 ? withDomain : servers;
  const upServers = pool.filter(isServerUp);
  const candidates = upServers.length > 0 ? upServers : pool;

  return [...candidates].sort(
    (a, b) => toFiniteNumber(a.Load, 100) - toFiniteNumber(b.Load, 100),
  )[0];
}

/** Resolves the HTTPS proxy hostname, falling back to the logical's own domain. */
export function resolveProxyHost(
  logical: LogicalServer,
  server: RawServer | null = pickServerForLogical(logical),
): string | null {
  const host = (server?.Domain?.trim() || logical.Domain?.trim() || '').trim();
  return host.length > 0 ? host : null;
}

/**
 * A logical is usable when we can resolve a proxy hostname for it.
 * Proton v2 omits `Status` entirely, so an absent value must never mean "offline".
 */
export function isLogicalOnline(logical: LogicalServer): boolean {
  if (logical.Status === undefined || logical.Status === null) {
    return Boolean(resolveProxyHost(logical));
  }
  const explicitlyOffline = toFiniteNumber(logical.Status) <= 0;
  if (!explicitlyOffline) {
    return Boolean(resolveProxyHost(logical));
  }
  // Stale `Status: 0` still allows a connection when a physical server reports healthy.
  return hasUpServer(logical) && Boolean(resolveProxyHost(logical));
}

/**
 * Matches Proton's upstream proxy port mapping (source/js/vpn/toProxyServer.ts):
 * - Secure Core logicals connect on port 443.
 * - Standard logicals connect on 4443 + numeric server.Label (4443-4454).
 */
export function computeProxyPort(logical: LogicalServer, server?: RawServer | null): number {
  if (isSecureCoreLogical(logical)) {
    return PROXY_SECURE_CORE_PORT;
  }
  const label = (server?.Label ?? '').toString().trim();
  const offset = /^\d+$/.test(label) ? parseInt(label, 10) : 0;
  const port = PROXY_STANDARD_BASE_PORT + offset;
  return port >= 1 && port <= 65535 ? port : PROXY_STANDARD_BASE_PORT;
}

export function isLogicalConnectable(
  logical: LogicalServer,
  maxTier: number,
  secureCore: boolean,
): boolean {
  if (!isLogicalOnline(logical)) return false;
  if (isTorLogical(logical)) return false; // Browser HTTPS proxy does not route Tor nodes
  if (isRestrictedLogical(logical)) return false; // Reserved for censorship-circumvention builds
  if (toFiniteNumber(logical.Tier, 99) > maxTier) return false;
  return isSecureCoreLogical(logical) === secureCore;
}

export function toProxyTarget(logical: LogicalServer): ProxyTarget | null {
  const server = pickServerForLogical(logical);
  const proxyHost = resolveProxyHost(logical, server);
  if (!proxyHost) return null;

  return {
    logicalId: logical.ID,
    name: logical.Name,
    entryCountry: logical.EntryCountry,
    exitCountry: logical.ExitCountry,
    city: logical.City ?? null,
    exitIp: server?.ExitIP?.trim() || proxyHost,
    proxyHost,
    proxyPort: computeProxyPort(logical, server),
    secureCore: isSecureCoreLogical(logical),
    tier: toFiniteNumber(logical.Tier, 0),
    load: toFiniteNumber(logical.Load, 0),
    score: toFiniteNumber(logical.Score, Number.POSITIVE_INFINITY),
    features: toFiniteNumber(logical.Features, 0),
  };
}

export function pickFastestTarget(
  logicals: LogicalServer[],
  options: {
    maxTier: number;
    secureCore: boolean;
    country?: string;
    excludeLogicalId?: string;
  },
): ProxyTarget | null {
  const countryUpper = options.country?.toUpperCase();
  const candidates = logicals.filter((logical) => {
    if (!isLogicalConnectable(logical, options.maxTier, options.secureCore)) {
      return false;
    }
    if (countryUpper && logical.ExitCountry?.toUpperCase() !== countryUpper) {
      return false;
    }
    if (options.excludeLogicalId && logical.ID === options.excludeLogicalId) {
      return false;
    }
    return true;
  });

  // Healthy servers first, then Proton's own score, then load.
  candidates.sort(
    (a, b) =>
      Number(hasUpServer(b)) - Number(hasUpServer(a)) ||
      toFiniteNumber(a.Score, Number.POSITIVE_INFINITY) -
        toFiniteNumber(b.Score, Number.POSITIVE_INFINITY) ||
      toFiniteNumber(a.Load, 0) - toFiniteNumber(b.Load, 0),
  );

  for (const candidate of candidates) {
    const target = toProxyTarget(candidate);
    if (target) return target;
  }
  return null;
}

export function groupByCountry(
  logicals: LogicalServer[],
  options: {
    maxTier: number;
    secureCore: boolean;
    query?: string;
  },
): CountryGroup[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const map = new Map<string, LogicalServer[]>();

  for (const logical of logicals) {
    if (!isLogicalOnline(logical) || isTorLogical(logical) || isRestrictedLogical(logical)) {
      continue;
    }
    if (isSecureCoreLogical(logical) !== options.secureCore) continue;

    const countryCode = (logical.ExitCountry ?? '').toUpperCase();
    if (!countryCode) continue;
    const countryName = getCountryName(countryCode);
    if (q) {
      const hay = `${countryName} ${countryCode} ${logical.City ?? ''} ${logical.Name}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const bucket = map.get(countryCode) ?? [];
    bucket.push(logical);
    map.set(countryCode, bucket);
  }

  const groups: CountryGroup[] = [];
  for (const [countryCode, list] of map.entries()) {
    list.sort(
      (a, b) =>
        Number(hasUpServer(b)) - Number(hasUpServer(a)) ||
        toFiniteNumber(a.Score, Number.POSITIVE_INFINITY) -
          toFiniteNumber(b.Score, Number.POSITIVE_INFINITY) ||
        toFiniteNumber(a.Load, 0) - toFiniteNumber(b.Load, 0),
    );
    const cities = Array.from(
      new Set(list.map((l) => l.City).filter((c): c is string => Boolean(c))),
    ).sort();
    const accessible = list.filter(
      (l) => toFiniteNumber(l.Tier, 99) <= options.maxTier,
    );
    const lowestLoad = list.reduce(
      (min, l) => Math.min(min, toFiniteNumber(l.Load, 100)),
      100,
    );

    groups.push({
      countryCode,
      countryName: getCountryName(countryCode),
      serverCount: list.length,
      lowestLoad,
      hasStreaming: list.some(
        (l) => (toFiniteNumber(l.Features) & VPN_FEATURE.STREAMING) !== 0,
      ),
      hasP2P: list.some((l) => (toFiniteNumber(l.Features) & VPN_FEATURE.P2P) !== 0),
      hasSecureCore: list.some((l) => isSecureCoreLogical(l)),
      lockedForFree: accessible.length === 0,
      cities,
      logicals: list,
    });
  }

  groups.sort((a, b) => {
    if (a.lockedForFree !== b.lockedForFree) return a.lockedForFree ? 1 : -1;
    return a.countryName.localeCompare(b.countryName);
  });

  return groups;
}

/** Human-readable plan label (Proton sometimes returns a lower-case plan slug). */
export function formatPlanLabel(planName?: string | null): string {
  const trimmed = (planName ?? '').trim();
  if (!trimmed) return 'Proton VPN';
  if (/^free$/i.test(trimmed) || /vpn[\s._-]*free/i.test(trimmed)) return 'Proton VPN Free';
  if (/^(plus|vpnplus)$/i.test(trimmed) || /vpn[\s._-]*plus/i.test(trimmed)) {
    return 'Proton VPN Plus';
  }
  if (/^unlimited$/i.test(trimmed)) return 'Proton VPN Unlimited';
  return trimmed;
}
