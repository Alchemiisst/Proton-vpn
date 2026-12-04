import type { DnsPreset } from './types';

export interface DnsPresetInfo {
  id: DnsPreset;
  label: string;
  uri: string;
  description: string;
}

export const DNS_PRESETS: Record<DnsPreset, DnsPresetInfo> = {
  system: {
    id: 'system',
    label: 'System / Firefox Default',
    uri: 'https://mozilla.cloudflare-dns.com/dns-query',
    description: 'Uses Firefox default TRR resolver or OS DNS.',
  },
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare (1.1.1.1)',
    uri: 'https://cloudflare-dns.com/dns-query',
    description: 'Fast global DoH resolver by Cloudflare.',
  },
  quad9: {
    id: 'quad9',
    label: 'Quad9 (9.9.9.9)',
    uri: 'https://dns.quad9.net/dns-query',
    description: 'Swiss nonprofit resolver with malware blocking.',
  },
  mullvad: {
    id: 'mullvad',
    label: 'Mullvad DoH',
    uri: 'https://dns.mullvad.net/dns-query',
    description: 'No-logging DoH resolver operated by Mullvad.',
  },
  custom: {
    id: 'custom',
    label: 'Custom DoH URL',
    uri: '',
    description: 'Enter your own HTTPS RFC 8484 DoH endpoint.',
  },
};

const KNOWN_PROVIDER_TEMPLATES: RegExp[] = [
  /^https:\/\/dns\.google\/resolve$/i,
  /^https:\/\/dns\.nextdns\.io\/[a-z0-9_-]{3,32}(?:\/[a-z0-9_.-]+)?$/i,
  /^https:\/\/(?:freedns|dns)\.controld\.com\/[a-z0-9_-]+$/i,
  /^https:\/\/doh\.opendns\.com\/dns-query$/i,
  /^https:\/\/dns\.adguard-dns\.com\/dns-query$/i,
  /^https:\/\/(?:mozilla\.)?cloudflare-dns\.com\/dns-query$/i,
  /^https:\/\/dns\.quad9\.net\/dns-query$/i,
  /^https:\/\/(?:base\.|adblock\.|extended\.|all\.)?dns\.mullvad\.net\/dns-query$/i,
];

export interface DohUrlValidationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

/**
 * Validates a DoH resolver URL:
 * - HTTPS only (no plaintext HTTP)
 * - Must end in /dns-query OR match a known DoH provider template
 */
export function validateDohUrl(raw: string): DohUrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a DoH URL (for example https://dns.quad9.net/dns-query).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL syntax. Use https://<host>/dns-query.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'DoH URL must use https:// only.' };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return { valid: false, error: 'DoH URL must include a valid public hostname.' };
  }

  const normalized = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  const endsWithDnsQuery = parsed.pathname.replace(/\/+$/, '').endsWith('/dns-query');
  const matchesTemplate = KNOWN_PROVIDER_TEMPLATES.some((re) => re.test(normalized));

  if (!endsWithDnsQuery && !matchesTemplate) {
    return {
      valid: false,
      error: 'DoH URL must end in /dns-query or match a known provider template (e.g. NextDNS, Google, Quad9).',
    };
  }

  return { valid: true, normalized };
}

export function resolveDohEndpoint(preset: DnsPreset, customUrl: string): string | null {
  if (preset === 'custom') {
    const check = validateDohUrl(customUrl);
    return check.valid ? (check.normalized ?? null) : null;
  }
  return DNS_PRESETS[preset].uri;
}

export function formatFirefoxDohKeys(preset: DnsPreset, customUrl: string): string {
  const chosen = resolveDohEndpoint(preset, customUrl) ?? DNS_PRESETS.cloudflare.uri;
  return [
    'network.trr.mode=3',
    `network.trr.uri=${chosen}`,
    `network.trr.custom_uri=${chosen}`,
  ].join('\n');
}

export interface DnsTestResult {
  ok: boolean;
  resolverUrl: string;
  queryName: string;
  statusCode?: number;
  answers: string[];
  latencyMs: number;
  error?: string;
  fixKeys: string;
}

function randomCanaryLabel(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Tests a DoH resolver over HTTPS JSON with a 5s AbortSignal.timeout.
 */
export async function testDohResolver(
  preset: DnsPreset,
  customUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DnsTestResult> {
  const fixKeys = formatFirefoxDohKeys(preset, customUrl);
  const endpoint = resolveDohEndpoint(preset, customUrl);
  const queryName = `${randomCanaryLabel()}.protonvpn.com`;

  if (!endpoint) {
    return {
      ok: false,
      resolverUrl: customUrl,
      queryName,
      answers: [],
      latencyMs: 0,
      error: validateDohUrl(customUrl).error ?? 'Invalid DoH resolver URL.',
      fixKeys,
    };
  }

  const startedAt = Date.now();
  const sep = endpoint.includes('?') ? '&' : '?';
  const url = `${endpoint}${sep}name=${encodeURIComponent(queryName)}&type=A`;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(5_000),
    });

    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!res.ok) {
      return {
        ok: false,
        resolverUrl: endpoint,
        queryName,
        statusCode: res.status,
        answers: [],
        latencyMs,
        error: `Resolver returned HTTP ${res.status}.`,
        fixKeys,
      };
    }

    const body = (await res.json()) as {
      Status?: number;
      Answer?: Array<{ name?: string; data?: string; type?: number }>;
      Authority?: Array<{ name?: string; data?: string }>;
    };

    const answers = (body.Answer ?? [])
      .map((a) => a.data)
      .filter((v): v is string => typeof v === 'string' && v.length > 0);

    // RFC 8484 JSON response with Status 0 (NOERROR) or 3 (NXDOMAIN for random canary) proves DoH reachability
    const validDnsStatus = typeof body.Status === 'number' && (body.Status === 0 || body.Status === 3);
    if (!validDnsStatus) {
      return {
        ok: false,
        resolverUrl: endpoint,
        queryName,
        statusCode: body.Status,
        answers,
        latencyMs,
        error: `Unexpected DNS RCODE (${String(body.Status ?? 'unknown')}).`,
        fixKeys,
      };
    }

    return {
      ok: true,
      resolverUrl: endpoint,
      queryName,
      statusCode: body.Status,
      answers: answers.length > 0 ? answers : [`RCODE ${body.Status} (${body.Status === 3 ? 'NXDOMAIN' : 'NOERROR'})`],
      latencyMs,
      fixKeys,
    };
  } catch (err) {
    return {
      ok: false,
      resolverUrl: endpoint,
      queryName,
      answers: [],
      latencyMs: Math.max(1, Date.now() - startedAt),
      error: err instanceof Error ? err.message : 'DoH resolver request timed out or failed.',
      fixKeys,
    };
  }
}
