export const FREE_SERVER_CHANGE_COOLDOWN_MS = 90_000;

export function getTierCooldownKey(maxTier: number): string {
  return `tier_${maxTier}`;
}

/**
 * Returns remaining milliseconds before a Free-tier user may switch servers again.
 * Always returns 0 when ignoreServerChangeDelay is true or maxTier >= 2.
 */
export function getRemainingCooldownMs(params: {
  maxTier: number;
  ignoreServerChangeDelay: boolean;
  cooldownStartByTier: Record<string, number>;
  nowMs?: number;
}): number {
  if (params.ignoreServerChangeDelay || params.maxTier >= 2) {
    return 0;
  }
  const now = params.nowMs ?? Date.now();
  const key = getTierCooldownKey(params.maxTier);
  const startedAt = params.cooldownStartByTier[key];
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) {
    return 0;
  }
  return Math.max(0, FREE_SERVER_CHANGE_COOLDOWN_MS - (now - startedAt));
}

export function recordServerSwitchCooldown(params: {
  maxTier: number;
  cooldownStartByTier: Record<string, number>;
  nowMs?: number;
}): Record<string, number> {
  if (params.maxTier >= 2) {
    return params.cooldownStartByTier;
  }
  return {
    ...params.cooldownStartByTier,
    [getTierCooldownKey(params.maxTier)]: params.nowMs ?? Date.now(),
  };
}
