export interface GeneratedDnrRule {
  id: number;
  priority: number;
  action: { type: 'block' };
  condition: {
    urlFilter: string;
    excludedInitiatorDomains: string[];
    resourceTypes: string[];
  };
}

export const RETRIEVAL_DATE: string;
export const EXCLUDED_NETSHIELD_HOSTS: Set<string>;
export function isExcludedNetshieldHost(hostname: string): boolean;
export function extractHostnames(rawText: string): string[];
export function buildDnrRules(
  hostnames: string[],
  options: { idOffset: number; maxRules: number; seenGlobal?: Set<string> },
): GeneratedDnrRule[];
