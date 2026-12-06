import { describe, expect, it } from 'vitest';
import {
  computeProxyPort,
  groupByCountry,
  pickFastestTarget,
  toProxyTarget,
  VPN_FEATURE,
} from '../src/shared/serverScore';
import type { LogicalServer } from '../src/shared/types';

const SAMPLE_LOGICALS: LogicalServer[] = [
  {
    ID: 'nl-free-1',
    Name: 'NL-FREE#12',
    EntryCountry: 'NL',
    ExitCountry: 'NL',
    Domain: 'node-nl-01.protonvpn.net',
    Tier: 0,
    Features: VPN_FEATURE.IPV6,
    City: 'Amsterdam',
    Score: 1.4,
    Load: 42,
    Status: 1,
    Servers: [
      {
        ID: 's1',
        EntryIP: '185.159.157.1',
        ExitIP: '185.159.157.2',
        Domain: 'node-nl-01.protonvpn.net',
        Status: 1,
        Label: '3',
      },
    ],
  },
  {
    ID: 'ch-plus-1',
    Name: 'CH#45',
    EntryCountry: 'CH',
    ExitCountry: 'CH',
    Domain: 'node-ch-04.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P,
    City: 'Zurich',
    Score: 0.9,
    Load: 18,
    Status: 1,
    Servers: [
      {
        ID: 's2',
        EntryIP: '149.102.226.1',
        ExitIP: '149.102.226.2',
        Domain: 'node-ch-04.protonvpn.net',
        Status: 1,
        Label: '0',
      },
    ],
  },
  {
    ID: 'ch-us-sc',
    Name: 'CH-US#1',
    EntryCountry: 'CH',
    ExitCountry: 'US',
    Domain: 'node-sc-01.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.SECURE_CORE | VPN_FEATURE.STREAMING,
    City: 'New York',
    Score: 1.1,
    Load: 25,
    Status: 1,
    Servers: [
      {
        ID: 's3',
        EntryIP: '149.102.228.1',
        ExitIP: '149.102.228.9',
        Domain: 'node-sc-01.protonvpn.net',
        Status: 1,
        Label: '7',
      },
    ],
  },
];

describe('serverScore port calculation & ranking', () => {
  it('computes 4443 + Label for standard servers and 443 for Secure Core', () => {
    expect(computeProxyPort(SAMPLE_LOGICALS[0], SAMPLE_LOGICALS[0].Servers?.[0])).toBe(4446);
    expect(computeProxyPort(SAMPLE_LOGICALS[1], SAMPLE_LOGICALS[1].Servers?.[0])).toBe(4443);
    expect(computeProxyPort(SAMPLE_LOGICALS[2], SAMPLE_LOGICALS[2].Servers?.[0])).toBe(443);
  });

  it('picks fastest server respecting Free vs Plus tier and Secure Core mode', () => {
    const freePick = pickFastestTarget(SAMPLE_LOGICALS, { maxTier: 0, secureCore: false });
    expect(freePick?.logicalId).toBe('nl-free-1');
    expect(freePick?.proxyPort).toBe(4446);

    const plusPick = pickFastestTarget(SAMPLE_LOGICALS, { maxTier: 2, secureCore: false });
    expect(plusPick?.logicalId).toBe('ch-plus-1');

    const scPick = pickFastestTarget(SAMPLE_LOGICALS, { maxTier: 2, secureCore: true });
    expect(scPick?.logicalId).toBe('ch-us-sc');
    expect(scPick?.proxyPort).toBe(443);
  });

  it('groups by country with search filtering and free-tier locking', () => {
    const groupsForFree = groupByCountry(SAMPLE_LOGICALS, { maxTier: 0, secureCore: false });
    expect(groupsForFree).toHaveLength(2);
    expect(groupsForFree[0].countryCode).toBe('NL');
    expect(groupsForFree[0].lockedForFree).toBe(false);
    expect(groupsForFree[1].countryCode).toBe('CH');
    expect(groupsForFree[1].lockedForFree).toBe(true);

    const filtered = groupByCountry(SAMPLE_LOGICALS, {
      maxTier: 2,
      secureCore: false,
      query: 'zurich',
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].countryCode).toBe('CH');
    expect(toProxyTarget(filtered[0].logicals[0])?.city).toBe('Zurich');
  });
});
