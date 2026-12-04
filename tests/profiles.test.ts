import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiThrottles } from '../src/background/apiClient';
import { saveSession } from '../src/background/authService';
import { createVpnStateMachine } from '../src/background/stateMachine';
import {
  exportProfilesJson,
  MAX_PROFILES,
  parseProfilesImport,
  readProfiles,
  saveProfiles,
  validateProfileInput,
} from '../src/shared/profiles';
import { clearMemoryFallback } from '../src/shared/storage';
import type { VpnProfile } from '../src/shared/types';

describe('Profiles CRUD validation, JSON round-trip & state machine apply', () => {
  beforeEach(() => {
    clearMemoryFallback();
    resetApiThrottles();
  });

  it('validates trimmed 1-40 char unique names and caps at 20 profiles', () => {
    const existing: VpnProfile[] = [];
    const created = validateProfileInput(
      {
        name: '  Work Zurich  ',
        country: 'ch',
        secureCore: true,
        netshieldLevel: 3,
        dnsPreset: 'quad9',
        splitTunnel: {
          enabled: true,
          mode: 'exclude',
          rules: [{ domain: 'example.com', includeSubdomains: true }],
        },
      },
      existing,
    );
    expect(created.valid).toBe(true);
    expect(created.profile?.name).toBe('Work Zurich');
    expect(created.profile?.country).toBe('CH');

    // Duplicate case-insensitive rejected
    const dup = validateProfileInput(
      { name: 'work zurich', country: 'US' },
      [created.profile!],
    );
    expect(dup.valid).toBe(false);

    // Too long rejected
    expect(validateProfileInput({ name: 'a'.repeat(41), country: 'CH' }, []).valid).toBe(false);

    // Cap at 20 enforced
    const twenty: VpnProfile[] = Array.from({ length: MAX_PROFILES }, (_, i) => ({
      id: `p-${i}`,
      name: `Profile ${i + 1}`,
      country: 'CH',
      secureCore: false,
      netshieldLevel: 0,
      dnsPreset: 'system',
      splitTunnel: { enabled: false, mode: 'exclude', rules: [] },
    }));
    const twentyFirst = validateProfileInput({ name: 'Profile 21', country: 'NL' }, twenty);
    expect(twentyFirst.valid).toBe(false);
  });

  it('round-trips create, rename, export, and re-import identically and rejects bad JSON without mutating', async () => {
    const p1 = validateProfileInput(
      {
        name: 'Streaming NL',
        country: 'NL',
        secureCore: false,
        netshieldLevel: 2,
        dnsPreset: 'cloudflare',
        splitTunnel: { enabled: true, mode: 'exclude', rules: [{ domain: 'bank.in', includeSubdomains: true }] },
      },
      [],
    ).profile!;

    const renamed = validateProfileInput(
      { ...p1, name: 'Streaming Amsterdam' },
      [p1],
      p1.id,
    ).profile!;

    await saveProfiles([renamed]);
    const loaded = await readProfiles();
    expect(loaded).toEqual([renamed]);

    const exported = exportProfilesJson(loaded);
    const reimported = parseProfilesImport(exported);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.profiles).toEqual(loaded);
    }

    // Malformed JSON and wrong schemaVersion rejected without mutating stored profiles
    expect(parseProfilesImport('{bad json').ok).toBe(false);
    expect(parseProfilesImport(JSON.stringify({ schemaVersion: 2, profiles: [] })).ok).toBe(false);
    expect(
      parseProfilesImport(
        JSON.stringify({
          schemaVersion: 1,
          profiles: [renamed, { name: '', country: 'US' }],
        }),
      ).ok,
    ).toBe(false);

    expect(await readProfiles()).toEqual([renamed]);
  });

  it('applies a profile settings bundle and connects via stateMachine', async () => {
    await saveSession({
      uid: 'u1',
      accessToken: 'acc1',
      refreshToken: 'ref1',
      maxTier: 2,
      savedAt: Date.now(),
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('vpn/v2/logicals')) {
        return new Response(
          JSON.stringify({
            LogicalServers: [
              {
                ID: 'nl-1',
                Name: 'NL#1',
                EntryCountry: 'NL',
                ExitCountry: 'NL',
                Domain: 'node-nl-01.protonvpn.net',
                Tier: 2,
                Features: 8,
                City: 'Amsterdam',
                Score: 0.9,
                Load: 15,
                Status: 1,
                Servers: [
                  { ID: 's1', EntryIP: '1.1.1.1', ExitIP: '2.2.2.2', Domain: 'node-nl-01.protonvpn.net', Status: 1, Label: '1' },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ Username: 'u', Password: 'p', Expire: 1200 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const machine = createVpnStateMachine({
      fetchImpl: mockFetch,
      notify: vi.fn(async () => undefined),
      updateActionBadge: vi.fn(async () => undefined),
    });
    await machine.hydrate();

    const profile: VpnProfile = {
      id: 'prof-nl',
      name: 'NL Strict',
      country: 'NL',
      secureCore: false,
      netshieldLevel: 3,
      dnsPreset: 'mullvad',
      splitTunnel: {
        enabled: true,
        mode: 'exclude',
        rules: [{ domain: 'intranet.example', includeSubdomains: false }],
      },
    };

    const next = await machine.applyProfile(profile);
    expect(next.status).toBe('connected');
    expect(next.activeTarget?.exitCountry).toBe('NL');
    expect(next.settings.netshieldLevel).toBe(3);
    expect(next.settings.dnsPreset).toBe('mullvad');
    expect(next.settings.splitTunnel.rules).toHaveLength(1);
  });
});
