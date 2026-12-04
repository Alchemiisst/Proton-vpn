import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDnrRules,
  extractHostnames,
  isExcludedNetshieldHost,
} from '../scripts/build-netshield.mjs';
import {
  classifyRuleId,
  getEnabledRulesetsForLevel,
  getNetshieldStats,
  getRulesetDiffForLevel,
  recordNetshieldMatch,
  resetNetshieldStats,
} from '../src/background/netshieldService';

interface DnrRule {
  id: number;
  action: { type: string };
  condition: { urlFilter: string; excludedInitiatorDomains?: string[] };
}

describe('NetShield (browser) ruleset generation & DNR service', () => {
  it('extracts and normalizes hosts, AdGuard, and plain domains while excluding Proton API hosts', () => {
    const sample = [
      '# comment',
      '! adguard comment',
      '0.0.0.0 doubleclick.net',
      '127.0.0.1 ads.example.com # inline comment',
      '||tracker.example.org^$third-party',
      '||account.proton.me^',
      '0.0.0.0 account.protonvpn.com',
      '0.0.0.0 api.protonvpn.ch',
      '0.0.0.0 node-ch-01.protonvpn.net',
      '@@||allowlisted.example.com^',
      'malware.bad.test',
    ].join('\n');

    const hosts = extractHostnames(sample);
    expect(hosts).toEqual([
      'ads.example.com',
      'doubleclick.net',
      'malware.bad.test',
      'tracker.example.org',
    ]);
    expect(isExcludedNetshieldHost('account.proton.me')).toBe(true);
    expect(isExcludedNetshieldHost('account.protonvpn.com')).toBe(true);
    expect(isExcludedNetshieldHost('api.protonvpn.ch')).toBe(true);
  });

  it('produces deterministic rules with per-list ID offsets and global deduplication', () => {
    const seen1 = new Set<string>();
    const run1Ads = buildDnrRules(['b.test', 'a.test', 'account.proton.me'], {
      idOffset: 100_000,
      maxRules: 10,
      seenGlobal: seen1,
    });
    const run1Trackers = buildDnrRules(['a.test', 'c.test'], {
      idOffset: 200_000,
      maxRules: 10,
      seenGlobal: seen1,
    });

    const seen2 = new Set<string>();
    const run2Ads = buildDnrRules(['a.test', 'b.test', 'account.proton.me'], {
      idOffset: 100_000,
      maxRules: 10,
      seenGlobal: seen2,
    });
    const run2Trackers = buildDnrRules(['c.test', 'a.test'], {
      idOffset: 200_000,
      maxRules: 10,
      seenGlobal: seen2,
    });

    expect(JSON.stringify(run1Ads)).toBe(JSON.stringify(run2Ads));
    expect(JSON.stringify(run1Trackers)).toBe(JSON.stringify(run2Trackers));
    expect(run1Ads.map((r) => r.id)).toEqual([100_001, 100_002]);
    expect(run1Trackers.map((r) => r.id)).toEqual([200_001]);
    expect(run1Trackers[0].condition.urlFilter).toBe('||c.test^');
  });

  it('verifies committed rulesets stay under Firefox ceiling, block known ad host, and never block Proton API', () => {
    const root = process.cwd();
    const ads = JSON.parse(
      readFileSync(resolve(root, 'public/rulesets/netshield-ads.json'), 'utf8'),
    ) as DnrRule[];
    const trackers = JSON.parse(
      readFileSync(resolve(root, 'public/rulesets/netshield-trackers.json'), 'utf8'),
    ) as DnrRule[];
    const malware = JSON.parse(
      readFileSync(resolve(root, 'public/rulesets/netshield-malware.json'), 'utf8'),
    ) as DnrRule[];

    const total = ads.length + trackers.length + malware.length;
    expect(total).toBeGreaterThan(1000);
    expect(total).toBeLessThanOrEqual(30_000);

    // Known ad host blocked in ads ruleset
    const hasKnownAdHost = ads.some(
      (r) => r.condition.urlFilter.includes('doubleclick') || r.condition.urlFilter.includes('adservice'),
    );
    expect(hasKnownAdHost).toBe(true);

    // Proton API hosts must NEVER appear as blocked urlFilters in any ruleset
    const forbidden = ['account.proton.me', 'account.protonvpn.com', 'api.protonvpn.ch'];
    for (const list of [ads, trackers, malware]) {
      for (const rule of list) {
        for (const host of forbidden) {
          expect(rule.condition.urlFilter).not.toContain(host);
        }
      }
    }
  });

  it('maps levels 0..3 to static rulesets and tracks/resets blocked counts', () => {
    expect(getEnabledRulesetsForLevel(0)).toEqual([]);
    expect(getEnabledRulesetsForLevel(1)).toEqual(['netshield-ads']);
    expect(getEnabledRulesetsForLevel(2)).toEqual(['netshield-ads', 'netshield-trackers']);
    expect(getEnabledRulesetsForLevel(3)).toEqual([
      'netshield-ads',
      'netshield-trackers',
      'netshield-malware',
    ]);

    expect(getRulesetDiffForLevel(0).disableRulesetIds).toHaveLength(3);
    expect(getRulesetDiffForLevel(3).enableRulesetIds).toHaveLength(3);

    resetNetshieldStats();
    expect(classifyRuleId(100_005)).toBe('ads');
    expect(classifyRuleId(200_010)).toBe('trackers');
    expect(classifyRuleId(300_002)).toBe('malware');

    recordNetshieldMatch(100_005);
    recordNetshieldMatch(200_010);
    recordNetshieldMatch(300_002);
    expect(getNetshieldStats()).toEqual({ total: 3, ads: 1, trackers: 1, malware: 1 });

    resetNetshieldStats();
    expect(getNetshieldStats()).toEqual({ total: 0, ads: 0, trackers: 0, malware: 0 });
  });
});
