import type { NetShieldLevel, NetShieldStats } from '../shared/types';

export const NETSHIELD_RULESET_IDS = [
  'netshield-ads',
  'netshield-trackers',
  'netshield-malware',
] as const;

export type NetShieldRulesetId = (typeof NETSHIELD_RULESET_IDS)[number];

let stats: NetShieldStats = {
  total: 0,
  ads: 0,
  trackers: 0,
  malware: 0,
};

export function getEnabledRulesetsForLevel(level: NetShieldLevel): NetShieldRulesetId[] {
  switch (level) {
    case 1:
      return ['netshield-ads'];
    case 2:
      return ['netshield-ads', 'netshield-trackers'];
    case 3:
      return ['netshield-ads', 'netshield-trackers', 'netshield-malware'];
    default:
      return [];
  }
}

export function getRulesetDiffForLevel(level: NetShieldLevel): {
  enableRulesetIds: NetShieldRulesetId[];
  disableRulesetIds: NetShieldRulesetId[];
} {
  const enableSet = new Set<NetShieldRulesetId>(getEnabledRulesetsForLevel(level));
  const enableRulesetIds = NETSHIELD_RULESET_IDS.filter((id) => enableSet.has(id));
  const disableRulesetIds = NETSHIELD_RULESET_IDS.filter((id) => !enableSet.has(id));
  return { enableRulesetIds, disableRulesetIds };
}

/**
 * Applies NetShield (browser) level exclusively via static ruleset enable/disable.
 * Never performs per-request rule rewriting.
 */
export async function applyNetshieldLevel(level: NetShieldLevel): Promise<void> {
  const b = (globalThis as { browser?: typeof browser }).browser;
  const dnr = b?.declarativeNetRequest;
  if (!dnr?.updateEnabledRulesets) return;

  const { enableRulesetIds, disableRulesetIds } = getRulesetDiffForLevel(level);
  try {
    await dnr.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  } catch (err) {
    console.warn('[ProtonVPN-FF] Failed to update NetShield rulesets:', err);
  }
}

export function classifyRuleId(ruleId: number): 'ads' | 'trackers' | 'malware' | null {
  if (ruleId >= 100_001 && ruleId < 200_000) return 'ads';
  if (ruleId >= 200_001 && ruleId < 300_000) return 'trackers';
  if (ruleId >= 300_001 && ruleId < 400_000) return 'malware';
  return null;
}

export function recordNetshieldMatch(ruleId: number): NetShieldStats {
  const bucket = classifyRuleId(ruleId);
  if (!bucket) return { ...stats };
  stats = {
    ...stats,
    total: stats.total + 1,
    [bucket]: stats[bucket] + 1,
  };
  return { ...stats };
}

export function getNetshieldStats(): NetShieldStats {
  return { ...stats };
}

export function resetNetshieldStats(): NetShieldStats {
  stats = { total: 0, ads: 0, trackers: 0, malware: 0 };
  return { ...stats };
}
