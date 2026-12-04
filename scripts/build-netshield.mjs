import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const RETRIEVAL_DATE = '2026-12-04';

export const EXCLUDED_NETSHIELD_HOSTS = new Set([
  'account.proton.me',
  'account.protonvpn.com',
  'api.protonvpn.ch',
  'proton.me',
  'protonvpn.com',
  'protonvpn.net',
  'localhost',
  'localhost.localdomain',
  'local',
  'broadcasthost',
  'ip6-localhost',
  'ip6-loopback',
]);

export const RULESET_CONFIGS = [
  {
    id: 'netshield-ads',
    file: 'public/rulesets/netshield-ads.json',
    idOffset: 100_000,
    maxRules: 11_000,
    sources: [
      {
        name: 'StevenBlack/hosts (AdAway)',
        repo: 'StevenBlack/hosts',
        path: 'data/adaway.org/hosts',
        sha: '30ecf3ecd9396174674aaa968135c6168864ebf6',
        license: 'MIT',
      },
      {
        name: 'StevenBlack/hosts (Peter Lowe yoyo.org)',
        repo: 'StevenBlack/hosts',
        path: 'data/yoyo.org/hosts',
        sha: '30ecf3ecd9396174674aaa968135c6168864ebf6',
        license: 'MIT',
      },
      {
        name: 'AdGuard BaseFilter (adservers)',
        repo: 'AdguardTeam/AdguardFilters',
        path: 'BaseFilter/sections/adservers.txt',
        sha: 'f59547881dc61e7712d11fba9ce9b6e60f2ead40',
        license: 'GPL-3.0',
      },
    ],
  },
  {
    id: 'netshield-trackers',
    file: 'public/rulesets/netshield-trackers.json',
    idOffset: 200_000,
    maxRules: 10_000,
    sources: [
      {
        name: 'AdGuard SpywareFilter (tracking servers)',
        repo: 'AdguardTeam/AdguardFilters',
        path: 'SpywareFilter/sections/tracking_servers.txt',
        sha: 'f59547881dc61e7712d11fba9ce9b6e60f2ead40',
        license: 'GPL-3.0',
      },
      {
        name: 'AdGuard SpywareFilter (first-party trackers)',
        repo: 'AdguardTeam/AdguardFilters',
        path: 'SpywareFilter/sections/tracking_servers_firstparty.txt',
        sha: 'f59547881dc61e7712d11fba9ce9b6e60f2ead40',
        license: 'GPL-3.0',
      },
      {
        name: 'StevenBlack/hosts (2o7Net analytics)',
        repo: 'StevenBlack/hosts',
        path: 'data/add.2o7Net/hosts',
        sha: '30ecf3ecd9396174674aaa968135c6168864ebf6',
        license: 'MIT',
      },
    ],
  },
  {
    id: 'netshield-malware',
    file: 'public/rulesets/netshield-malware.json',
    idOffset: 300_000,
    maxRules: 6_000,
    sources: [
      {
        name: 'StevenBlack/hosts (Risk malware hosts)',
        repo: 'StevenBlack/hosts',
        path: 'data/add.Risk/hosts',
        sha: '30ecf3ecd9396174674aaa968135c6168864ebf6',
        license: 'MIT',
      },
      {
        name: 'HaGeZi Threat Intelligence Feeds Mini (includes URLhaus/ThreatFox)',
        repo: 'hagezi/dns-blocklists',
        path: 'wildcard/tif.mini-onlydomains.txt',
        sha: '28b8149fe798bc064e4025c54306f6fdcff52d30',
        license: 'GPL-3.0',
      },
    ],
  },
];

const HOSTNAME_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;

const PROTECTED_SUFFIXES = [
  '.proton.me',
  '.protonvpn.com',
  '.protonvpn.net',
  '.protonvpn.ch',
];

export function isExcludedNetshieldHost(hostname) {
  const lower = hostname.toLowerCase();
  if (EXCLUDED_NETSHIELD_HOSTS.has(lower)) return true;
  return PROTECTED_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/**
 * Extracts normalized, valid hostnames from hosts-file, AdGuard/ABP (||domain^),
 * or plain domain-per-line blocklist text.
 */
export function extractHostnames(rawText) {
  const found = new Set();
  const lines = rawText.split(/\r?\n/);

  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith('#') || line.startsWith('!') || line.startsWith('@@')) {
      continue;
    }

    // Strip inline hosts comments
    const hashIdx = line.indexOf('#');
    if (hashIdx !== -1) {
      line = line.slice(0, hashIdx).trim();
    }
    if (!line) continue;

    let candidate = '';

    // Adblock / AdGuard domain syntax: ||example.com^ or ||example.com^$third-party
    if (line.startsWith('||')) {
      const rest = line.slice(2);
      const caretIdx = rest.indexOf('^');
      if (caretIdx === -1) continue;
      // Ignore rules with path filters, wildcards, or negation options
      const domainPart = rest.slice(0, caretIdx);
      if (domainPart.includes('/') || domainPart.includes('*') || domainPart.includes(':')) {
        continue;
      }
      candidate = domainPart;
    } else if (/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+/.test(line)) {
      // Standard hosts format: 0.0.0.0 ads.example.com
      const parts = line.split(/\s+/);
      candidate = parts[1] ?? '';
    } else if (!line.includes(' ') && !line.includes('/') && !line.includes('$') && !line.includes('*')) {
      // Plain domain-per-line format
      candidate = line;
    }

    candidate = candidate.toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!candidate || candidate.length > 253) continue;
    if (!HOSTNAME_RE.test(candidate)) continue;
    if (isExcludedNetshieldHost(candidate)) continue;

    found.add(candidate);
  }

  return Array.from(found).sort();
}

/**
 * Builds deterministic Firefox MV3 declarativeNetRequest static rules
 * with an explicit ID offset, strict Proton/local exclusion, and ceiling cap.
 */
export function buildDnrRules(hostnames, { idOffset, maxRules, seenGlobal = new Set() }) {
  const uniqueSorted = Array.from(
    new Set(
      hostnames
        .map((h) => h.trim().toLowerCase().replace(/^\.+|\.+$/g, ''))
        .filter((h) => HOSTNAME_RE.test(h) && !isExcludedNetshieldHost(h) && !seenGlobal.has(h)),
    ),
  ).sort();

  const selected = uniqueSorted.slice(0, maxRules);
  for (const host of selected) {
    seenGlobal.add(host);
  }

  return selected.map((host, idx) => ({
    id: idOffset + idx + 1,
    priority: 1,
    action: { type: 'block' },
    condition: {
      urlFilter: `||${host}^`,
      excludedInitiatorDomains: ['account.proton.me', 'account.protonvpn.com', 'api.protonvpn.ch'],
      resourceTypes: [
        'sub_frame',
        'stylesheet',
        'script',
        'image',
        'font',
        'object',
        'xmlhttprequest',
        'ping',
        'media',
        'websocket',
        'other',
      ],
    },
  }));
}

async function fetchPinnedGitHubFile({ repo, path, sha }) {
  const url = `https://api.github.com/repos/${repo}/contents/${path}?ref=${sha}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github.raw+json',
      'User-Agent': 'proton-vpn-firefox-netshield-builder',
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${repo}/${path}@${sha}: HTTP ${res.status}`);
  }
  return await res.text();
}

export async function generateAllRulesets(rootDir = process.cwd()) {
  const seenGlobal = new Set();
  const reportRows = [];
  let totalRules = 0;

  mkdirSync(resolve(rootDir, 'public/rulesets'), { recursive: true });
  mkdirSync(resolve(rootDir, 'docs'), { recursive: true });

  for (const cfg of RULESET_CONFIGS) {
    const collected = [];
    const sourceSummaries = [];

    for (const src of cfg.sources) {
      const text = await fetchPinnedGitHubFile(src);
      const hosts = extractHostnames(text);
      for (const h of hosts) {
        collected.push(h);
      }
      sourceSummaries.push({
        ...src,
        extractedCount: hosts.length,
        url: `https://github.com/${src.repo}/blob/${src.sha}/${src.path}`,
      });
    }

    const rules = buildDnrRules(collected, {
      idOffset: cfg.idOffset,
      maxRules: cfg.maxRules,
      seenGlobal,
    });

    totalRules += rules.length;
    const outPath = resolve(rootDir, cfg.file);
    writeFileSync(outPath, `${JSON.stringify(rules)}\n`, 'utf8');

    reportRows.push({
      id: cfg.id,
      file: cfg.file,
      idRange: `${cfg.idOffset + 1}..${cfg.idOffset + rules.length}`,
      ruleCount: rules.length,
      maxRules: cfg.maxRules,
      sources: sourceSummaries,
    });
  }

  const md = [
    '# NetShield (browser) Static Ruleset Sources',
    '',
    `Generated deterministically by \`scripts/build-netshield.mjs\` on \`${RETRIEVAL_DATE}\`.`,
    '',
    `- Total bundled static rules: **${totalRules}** (below Firefox's 30,000 \`GUARANTEED_MINIMUM_STATIC_RULES\` ceiling).`,
    '- Proton API and proxy domains (`account.proton.me`, `account.protonvpn.com`, `api.protonvpn.ch`, `*.protonvpn.net`) are unconditionally excluded from every ruleset.',
    '- Generated JSON files under `public/rulesets/` are committed so `npm run build` requires zero network access.',
    '',
    '## Ruleset Summary',
    '',
    '| Ruleset ID | Output File | Rule ID Range | Emitted Rules | Ceiling |',
    '| --- | --- | --- | ---: | ---: |',
    ...reportRows.map(
      (r) => `| \`${r.id}\` | \`${r.file}\` | \`${r.idRange}\` | ${r.ruleCount} | ${r.maxRules} |`,
    ),
    '',
    '## Pinned Upstream Blocklists',
    '',
    '| Ruleset | Source | License | Pinned Commit SHA | Extracted Domains | Retrieval Date |',
    '| --- | --- | --- | --- | ---: | --- |',
    ...reportRows.flatMap((r) =>
      r.sources.map(
        (s) =>
          `| \`${r.id}\` | [${s.name}](${s.url}) | ${s.license} | \`${s.sha}\` | ${s.extractedCount} | ${RETRIEVAL_DATE} |`,
      ),
    ),
    '',
  ].join('\n');

  writeFileSync(resolve(rootDir, 'docs/NETSHIELD-SOURCES.md'), md, 'utf8');
  return { totalRules, reportRows };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { totalRules, reportRows } = await generateAllRulesets();
  for (const r of reportRows) {
    console.log(`${r.id}: ${r.ruleCount} rules (${r.idRange}) -> ${r.file}`);
  }
  console.log(`Total NetShield static rules: ${totalRules}`);
}
