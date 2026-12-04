import { PROXY_SECURE_CORE_PORT, PROXY_STANDARD_BASE_PORT } from '../config';
import type { CountryGroup, LogicalServer, ProxyTarget, RawServer } from './types';

export const VPN_FEATURE = {
  SECURE_CORE: 1,
  TOR: 2,
  P2P: 4,
  STREAMING: 8,
  IPV6: 16,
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

export function isSecureCoreLogical(logical: LogicalServer): boolean {
  return (logical.Features & VPN_FEATURE.SECURE_CORE) !== 0;
}

export function isTorLogical(logical: LogicalServer): boolean {
  return (logical.Features & VPN_FEATURE.TOR) !== 0;
}

/**
 * Matches Proton's upstream proxy port mapping (source/js/vpn/toProxyServer.ts):
 * - Secure Core logicals connect on port 443.
 * - Standard logicals connect on 4443 + numeric server.Label (4443-4454).
 */
export function computeProxyPort(logical: LogicalServer, server: RawServer): number {
  if (isSecureCoreLogical(logical)) {
    return PROXY_SECURE_CORE_PORT;
  }
  const label = (server.Label ?? '').trim();
  const offset = /^\d+$/.test(label) ? parseInt(label, 10) : 0;
  const port = PROXY_STANDARD_BASE_PORT + offset;
  return port >= 1 && port <= 65535 ? port : PROXY_STANDARD_BASE_PORT;
}

export function isLogicalOnline(logical: LogicalServer): boolean {
  return logical.Status === 1 && logical.Servers.some((s) => s.Status === 1 && Boolean(s.Domain));
}

export function isLogicalConnectable(
  logical: LogicalServer,
  maxTier: number,
  secureCore: boolean,
): boolean {
  if (!isLogicalOnline(logical)) return false;
  if (isTorLogical(logical)) return false; // Browser HTTPS proxy does not route Tor nodes
  if (logical.Tier > maxTier) return false;
  return isSecureCoreLogical(logical) === secureCore;
}

export function toProxyTarget(logical: LogicalServer): ProxyTarget | null {
  const server = logical.Servers.find((s) => s.Status === 1 && Boolean(s.Domain));
  if (!server) return null;

  return {
    logicalId: logical.ID,
    name: logical.Name,
    entryCountry: logical.EntryCountry,
    exitCountry: logical.ExitCountry,
    city: logical.City ?? null,
    exitIp: server.ExitIP,
    proxyHost: server.Domain,
    proxyPort: computeProxyPort(logical, server),
    secureCore: isSecureCoreLogical(logical),
    tier: logical.Tier,
    load: logical.Load,
    score: logical.Score,
    features: logical.Features,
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
    if (countryUpper && logical.ExitCountry.toUpperCase() !== countryUpper) {
      return false;
    }
    if (options.excludeLogicalId && logical.ID === options.excludeLogicalId) {
      return false;
    }
    return true;
  });

  candidates.sort((a, b) => a.Score - b.Score || a.Load - b.Load);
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
    if (!isLogicalOnline(logical) || isTorLogical(logical)) continue;
    if (isSecureCoreLogical(logical) !== options.secureCore) continue;

    const countryCode = logical.ExitCountry.toUpperCase();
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
    list.sort((a, b) => a.Score - b.Score || a.Load - b.Load);
    const cities = Array.from(
      new Set(list.map((l) => l.City).filter((c): c is string => Boolean(c))),
    ).sort();
    const accessible = list.filter((l) => l.Tier <= options.maxTier);
    const lowestLoad = list.reduce((min, l) => Math.min(min, l.Load), 100);

    groups.push({
      countryCode,
      countryName: getCountryName(countryCode),
      serverCount: list.length,
      lowestLoad,
      hasStreaming: list.some((l) => (l.Features & VPN_FEATURE.STREAMING) !== 0),
      hasP2P: list.some((l) => (l.Features & VPN_FEATURE.P2P) !== 0),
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
