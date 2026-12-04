import { normalizeDomainInput } from './splitTunnel';
import { readStored, writeStored } from './storage';
import type { DnsPreset, NetShieldLevel, SplitTunnelConfig, VpnProfile } from './types';

export const PROFILES_STORAGE_KEY = 'proton_profiles_v1';
export const PROFILES_SCHEMA_VERSION = 1;
export const MAX_PROFILES = 20;

const VALID_DNS_PRESETS = new Set<DnsPreset>([
  'system',
  'cloudflare',
  'quad9',
  'mullvad',
  'custom',
]);

const VALID_NETSHIELD_LEVELS = new Set<NetShieldLevel>([0, 1, 2, 3]);

export interface ProfilesExportEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  profiles: VpnProfile[];
}

export interface ProfileValidationResult {
  valid: boolean;
  profile?: VpnProfile;
  error?: string;
}

function sanitizeSplitTunnel(raw: unknown): SplitTunnelConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.enabled !== 'boolean') return null;
  if (obj.mode !== 'exclude' && obj.mode !== 'include') return null;
  if (!Array.isArray(obj.rules)) return null;

  const rules = [];
  for (const r of obj.rules) {
    if (!r || typeof r !== 'object') return null;
    const ruleObj = r as Record<string, unknown>;
    if (typeof ruleObj.domain !== 'string' || typeof ruleObj.includeSubdomains !== 'boolean') {
      return null;
    }
    const normalized = normalizeDomainInput(ruleObj.domain);
    if (!normalized) return null;
    rules.push({ domain: normalized, includeSubdomains: ruleObj.includeSubdomains });
  }

  return {
    enabled: obj.enabled,
    mode: obj.mode,
    rules,
  };
}

export function generateProfileId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `prof-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function validateProfileInput(
  input: Partial<VpnProfile>,
  existingProfiles: VpnProfile[],
  editingId?: string,
): ProfileValidationResult {
  const trimmedName = typeof input.name === 'string' ? input.name.trim() : '';
  if (trimmedName.length < 1 || trimmedName.length > 40) {
    return { valid: false, error: 'Profile name must be between 1 and 40 characters.' };
  }

  const duplicate = existingProfiles.some(
    (p) => p.id !== editingId && p.name.trim().toLowerCase() === trimmedName.toLowerCase(),
  );
  if (duplicate) {
    return { valid: false, error: `A profile named "${trimmedName}" already exists.` };
  }

  if (!editingId && existingProfiles.length >= MAX_PROFILES) {
    return { valid: false, error: `Maximum of ${MAX_PROFILES} profiles reached.` };
  }

  const country =
    typeof input.country === 'string' && input.country.trim()
      ? input.country.trim().toUpperCase().slice(0, 2)
      : undefined;
  const logicalId =
    typeof input.logicalId === 'string' && input.logicalId.trim()
      ? input.logicalId.trim()
      : undefined;

  if (!country && !logicalId) {
    return { valid: false, error: 'Choose a target country or specific server.' };
  }

  const netshieldLevel = (input.netshieldLevel ?? 0) as NetShieldLevel;
  if (!VALID_NETSHIELD_LEVELS.has(netshieldLevel)) {
    return { valid: false, error: 'NetShield level must be 0, 1, 2, or 3.' };
  }

  const dnsPreset = (input.dnsPreset ?? 'system') as DnsPreset;
  if (!VALID_DNS_PRESETS.has(dnsPreset)) {
    return { valid: false, error: 'Invalid DNS preset.' };
  }

  const splitTunnel = sanitizeSplitTunnel(
    input.splitTunnel ?? { enabled: false, mode: 'exclude', rules: [] },
  );
  if (!splitTunnel) {
    return { valid: false, error: 'Invalid split tunneling rules in profile.' };
  }

  const id =
    typeof input.id === 'string' && input.id.trim().length > 0
      ? input.id.trim()
      : editingId || generateProfileId();

  return {
    valid: true,
    profile: {
      id,
      name: trimmedName,
      ...(country ? { country } : {}),
      ...(logicalId ? { logicalId } : {}),
      secureCore: Boolean(input.secureCore),
      netshieldLevel,
      dnsPreset,
      splitTunnel,
    },
  };
}

/**
 * Migration-safe read of persisted profiles from storage.local.
 */
export async function readProfiles(): Promise<VpnProfile[]> {
  const raw = await readStored<unknown>(PROFILES_STORAGE_KEY, 'local');
  if (!raw) return [];

  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && Array.isArray((raw as { profiles?: unknown }).profiles)
      ? ((raw as { profiles: unknown[] }).profiles)
      : [];

  const validProfiles: VpnProfile[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const check = validateProfileInput(item as Partial<VpnProfile>, validProfiles);
    if (check.valid && check.profile) {
      validProfiles.push(check.profile);
    }
    if (validProfiles.length >= MAX_PROFILES) break;
  }
  return validProfiles;
}

export async function saveProfiles(profiles: VpnProfile[]): Promise<void> {
  await writeStored(
    PROFILES_STORAGE_KEY,
    {
      schemaVersion: PROFILES_SCHEMA_VERSION,
      profiles: profiles.slice(0, MAX_PROFILES),
    },
    'local',
  );
}

export function exportProfilesJson(profiles: VpnProfile[]): string {
  const envelope: ProfilesExportEnvelope = {
    schemaVersion: PROFILES_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profiles,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Strict, atomic import parser. Rejects malformed JSON or any invalid entry
 * with a field-level error — never partially applies.
 */
export function parseProfilesImport(
  rawJson: string,
): { ok: true; profiles: VpnProfile[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Malformed JSON: unable to parse import file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Import payload must be a JSON object with schemaVersion and profiles.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== PROFILES_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported schemaVersion (${String(obj.schemaVersion)}). Expected schemaVersion: 1.`,
    };
  }

  if (!Array.isArray(obj.profiles)) {
    return { ok: false, error: 'Field "profiles" must be an array.' };
  }

  if (obj.profiles.length > MAX_PROFILES) {
    return { ok: false, error: `Import contains ${obj.profiles.length} profiles (maximum is ${MAX_PROFILES}).` };
  }

  const validated: VpnProfile[] = [];
  for (let i = 0; i < obj.profiles.length; i++) {
    const entry = obj.profiles[i];
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: `profiles[${i}]: expected a profile object.` };
    }
    const check = validateProfileInput(entry as Partial<VpnProfile>, validated);
    if (!check.valid || !check.profile) {
      return { ok: false, error: `profiles[${i}]: ${check.error}` };
    }
    validated.push(check.profile);
  }

  return { ok: true, profiles: validated };
}
