import { type FormEvent, useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  Download,
  Globe,
  Layers,
  Lock,
  Palette,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  Upload,
  UserRound,
  Wifi,
} from 'lucide-react';
import {
  applyThemeAttribute,
  sendRuntimeMessage,
  subscribeStateUpdates,
} from '../../shared/browserApi';
import {
  DNS_PRESETS,
  type DnsTestResult,
  formatFirefoxDohKeys,
  testDohResolver,
  validateDohUrl,
} from '../../shared/dns';
import {
  exportProfilesJson,
  MAX_PROFILES,
  parseProfilesImport,
  readProfiles,
  saveProfiles,
  validateProfileInput,
} from '../../shared/profiles';
import {
  BUILT_IN_RELAYS,
  readCustomRelays,
  saveCustomRelays,
  saveRelayCredentials,
  validateRelayInput,
} from '../../shared/relays';
import { normalizeDomainInput } from '../../shared/splitTunnel';
import {
  ACCENT_PRESETS,
  resolveSafeAccent,
  resolveThemeMode,
} from '../../shared/theme';
import type {
  DnsPreset,
  ExtensionSettings,
  NetShieldLevel,
  RelayPreset,
  RelayProxyScheme,
  ThemeMode,
  VpnProfile,
  VpnPublicState,
} from '../../shared/types';
import { M3ESwitch } from '../components/M3ESwitch';

const NETSHIELD_OPTIONS: Array<{ level: NetShieldLevel; label: string; desc: string }> = [
  { level: 0, label: 'Off', desc: 'No browser-level request blocking.' },
  { level: 1, label: 'Level 1: Ads', desc: 'Blocks ad domains (netshield-ads).' },
  { level: 2, label: 'Level 2: Ads + Trackers', desc: 'Adds tracker and spyware domains.' },
  { level: 3, label: 'Level 3: + Malware', desc: 'Adds malware and phishing threat feeds.' },
];

export function OptionsApp() {
  const [vpnState, setVpnState] = useState<VpnPublicState | null>(null);
  const [domainInput, setDomainInput] = useState('');
  const [includeSubdomains, setIncludeSubdomains] = useState(true);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Custom DNS state (4.2)
  const [dnsUrlDraft, setDnsUrlDraft] = useState('');
  const [dnsUrlError, setDnsUrlError] = useState<string | null>(null);
  const [dnsTesting, setDnsTesting] = useState(false);
  const [dnsResult, setDnsResult] = useState<DnsTestResult | null>(null);

  // Profiles state (4.3)
  const [profiles, setProfiles] = useState<VpnProfile[]>([]);
  const [profileName, setProfileName] = useState('');
  const [profileCountry, setProfileCountry] = useState('CH');
  const [profileSecureCore, setProfileSecureCore] = useState(false);
  const [profileNetshield, setProfileNetshield] = useState<NetShieldLevel>(2);
  const [profileDnsPreset, setProfileDnsPreset] = useState<DnsPreset>('cloudflare');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  // Accent hex draft (4.5)
  const [accentHexDraft, setAccentHexDraft] = useState('#b9a6ff');

  // No-Account Relays & Custom Proxy state
  const [customRelays, setCustomRelays] = useState<RelayPreset[]>([]);
  const [relayName, setRelayName] = useState('');
  const [relayScheme, setRelayScheme] = useState<RelayProxyScheme>('socks');
  const [relayHost, setRelayHost] = useState('');
  const [relayPort, setRelayPort] = useState('1080');
  const [relayProxyDns, setRelayProxyDns] = useState(true);
  const [relayUsername, setRelayUsername] = useState('');
  const [relayPassword, setRelayPassword] = useState('');
  const [relayError, setRelayError] = useState<string | null>(null);
  const [relayConnectingId, setRelayConnectingId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }),
      readProfiles(),
      readCustomRelays(),
    ]).then(([state, loadedProfiles, loadedRelays]) => {
      if (!mounted) return;
      setVpnState(state);
      setDnsUrlDraft(state.settings.dnsCustomUrl);
      setAccentHexDraft(state.settings.accentColor);
      setProfiles(loadedProfiles);
      setCustomRelays(loadedRelays);
      applyThemeAttribute(state.settings.theme, state.settings.accentColor);
    });

    const unsub = subscribeStateUpdates((next) => {
      setVpnState(next);
      applyThemeAttribute(next.settings.theme, next.settings.accentColor);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  async function patchSettings(patch: Partial<ExtensionSettings>) {
    const next = await sendRuntimeMessage<VpnPublicState>({
      type: 'UPDATE_SETTINGS',
      patch,
    });
    setVpnState(next);
    applyThemeAttribute(next.settings.theme, next.settings.accentColor);
  }

  async function handleSaveCustomRelay(e: FormEvent) {
    e.preventDefault();
    const hasAuth = Boolean(relayUsername.trim() || relayPassword);
    const result = validateRelayInput(
      {
        name: relayName,
        proxyType: relayScheme,
        host: relayHost,
        port: Number(relayPort),
        proxyDNS: relayProxyDns,
        hasAuth,
      },
      customRelays,
    );
    if (!result.valid || !result.relay) {
      setRelayError(result.error ?? 'Invalid custom proxy.');
      return;
    }

    const nextRelays = [...customRelays, result.relay];
    await saveCustomRelays(nextRelays);
    if (hasAuth) {
      await saveRelayCredentials(result.relay.id, {
        username: relayUsername.trim(),
        password: relayPassword,
      });
    }
    setCustomRelays(nextRelays);
    setRelayName('');
    setRelayHost('');
    setRelayPort(relayScheme === 'https' ? '443' : '1080');
    setRelayUsername('');
    setRelayPassword('');
    setRelayError(null);
  }

  async function handleDeleteCustomRelay(id: string) {
    // Drop the tunnel first so Firefox is never left pointing at a deleted proxy.
    if (vpnState?.activeTarget?.relayId === id) {
      const next = await sendRuntimeMessage<VpnPublicState>({ type: 'DISCONNECT' });
      setVpnState(next);
    }
    const nextRelays = customRelays.filter((r) => r.id !== id);
    await saveCustomRelays(nextRelays);
    await saveRelayCredentials(id, null);
    setCustomRelays(nextRelays);
  }

  async function handleConnectRelayFromOptions(relay: RelayPreset) {
    setRelayConnectingId(relay.id);
    try {
      const next = await sendRuntimeMessage<VpnPublicState>({
        type: 'CONNECT_RELAY',
        relay,
      });
      setVpnState(next);
    } finally {
      setRelayConnectingId(null);
    }
  }

  async function handleAddRule(e: FormEvent) {
    e.preventDefault();
    if (!vpnState) return;
    setDomainError(null);

    const normalized = normalizeDomainInput(domainInput);
    if (!normalized) {
      setDomainError(
        'Enter a valid domain (e.g. bbc.co.uk) or IPv4 CIDR (e.g. 192.168.10.0/24).',
      );
      return;
    }

    const existing = vpnState.settings.splitTunnel.rules;
    if (existing.some((r) => r.domain === normalized)) {
      setDomainError(`${normalized} is already in your Split Tunneling list.`);
      return;
    }

    const isCidr = normalized.includes('/');
    await patchSettings({
      splitTunnel: {
        ...vpnState.settings.splitTunnel,
        enabled: true,
        rules: [
          ...existing,
          { domain: normalized, includeSubdomains: isCidr ? false : includeSubdomains },
        ],
      },
    });
    setDomainInput('');
  }

  async function handleRemoveRule(domain: string) {
    if (!vpnState) return;
    await patchSettings({
      splitTunnel: {
        ...vpnState.settings.splitTunnel,
        rules: vpnState.settings.splitTunnel.rules.filter((r) => r.domain !== domain),
      },
    });
  }

  async function copySnippet(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted frames
    }
  }

  async function handleSaveCustomDnsUrl(e: FormEvent) {
    e.preventDefault();
    setDnsUrlError(null);
    const check = validateDohUrl(dnsUrlDraft);
    if (!check.valid || !check.normalized) {
      setDnsUrlError(check.error ?? 'Invalid DoH URL.');
      return;
    }
    setDnsUrlDraft(check.normalized);
    await patchSettings({ dnsPreset: 'custom', dnsCustomUrl: check.normalized });
  }

  async function handleTestDns() {
    if (!vpnState) return;
    setDnsUrlError(null);
    if (vpnState.settings.dnsPreset === 'custom') {
      const check = validateDohUrl(dnsUrlDraft);
      if (!check.valid) {
        setDnsUrlError(check.error ?? 'Invalid DoH URL.');
        return;
      }
    }
    setDnsTesting(true);
    try {
      const result = await testDohResolver(
        vpnState.settings.dnsPreset,
        vpnState.settings.dnsPreset === 'custom' ? dnsUrlDraft : vpnState.settings.dnsCustomUrl,
      );
      setDnsResult(result);
    } finally {
      setDnsTesting(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!vpnState) return;
    setProfileError(null);

    const check = validateProfileInput(
      {
        id: editingProfileId ?? undefined,
        name: profileName,
        country: profileCountry,
        secureCore: profileSecureCore,
        netshieldLevel: profileNetshield,
        dnsPreset: profileDnsPreset,
        splitTunnel: vpnState.settings.splitTunnel,
      },
      profiles,
      editingProfileId ?? undefined,
    );

    if (!check.valid || !check.profile) {
      setProfileError(check.error ?? 'Invalid profile.');
      return;
    }

    const updated = editingProfileId
      ? profiles.map((p) => (p.id === editingProfileId ? check.profile! : p))
      : [...profiles, check.profile];

    await saveProfiles(updated);
    setProfiles(updated);
    setProfileName('');
    setEditingProfileId(null);
  }

  function startEditProfile(profile: VpnProfile) {
    setEditingProfileId(profile.id);
    setProfileName(profile.name);
    setProfileCountry(profile.country ?? 'CH');
    setProfileSecureCore(profile.secureCore);
    setProfileNetshield(profile.netshieldLevel);
    setProfileDnsPreset(profile.dnsPreset);
    setProfileError(null);
  }

  async function handleDeleteProfile(id: string) {
    const next = profiles.filter((p) => p.id !== id);
    await saveProfiles(next);
    setProfiles(next);
    if (editingProfileId === id) {
      setEditingProfileId(null);
      setProfileName('');
    }
  }

  async function handleImportProfiles(e: FormEvent) {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);

    const parsed = parseProfilesImport(importText);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }

    await saveProfiles(parsed.profiles);
    setProfiles(parsed.profiles);
    setImportText('');
    setImportSuccess(`Imported ${parsed.profiles.length} profile(s).`);
  }

  function handleDownloadProfilesJson() {
    const json = exportProfilesJson(profiles);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'proton-vpn-firefox-profiles.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!vpnState) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
          Loading Proton VPN settings...
        </p>
      </div>
    );
  }

  const st = vpnState.settings.splitTunnel;
  const resolvedTheme = resolveThemeMode(vpnState.settings.theme);
  const accentInfo = resolveSafeAccent(accentHexDraft, resolvedTheme);
  const dohKeysPreview = formatFirefoxDohKeys(
    vpnState.settings.dnsPreset,
    vpnState.settings.dnsPreset === 'custom' ? dnsUrlDraft : vpnState.settings.dnsCustomUrl,
  );

  return (
    <div
      className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6"
      style={{ color: 'var(--md-sys-color-on-surface)' }}
    >
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="./icons/icon-96.png"
            alt=""
            className="h-11 w-11 rounded-2xl"
            width={44}
            height={44}
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Proton VPN Settings</h1>
            <p className="text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              NetShield (browser), Custom DNS, Profiles, Split Tunneling, and Themes
            </p>
          </div>
        </div>
      </header>

      {/* 4.1 NETSHIELD (BROWSER) */}
      <section
        aria-labelledby="netshield-heading"
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
              }}
            >
              <Shield size={20} />
            </span>
            <div>
              <h2 id="netshield-heading" className="text-lg font-bold">
                NetShield (browser)
              </h2>
              <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Request-level blocking via Firefox declarativeNetRequest rulesets, not Proton&apos;s
                server-side DNS blocking.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => sendRuntimeMessage({ type: 'RESET_NETSHIELD_STATS' })}
            className="m3e-interactive flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            <RefreshCw size={13} />
            <span>Reset count</span>
          </button>
        </div>

        {/* 4-Level Selector */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="NetShield browser blocking level">
          {NETSHIELD_OPTIONS.map((opt) => {
            const active = vpnState.settings.netshieldLevel === opt.level;
            return (
              <button
                key={opt.level}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => patchSettings({ netshieldLevel: opt.level })}
                className="m3e-interactive flex flex-col items-start rounded-2xl border p-3 text-left"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'var(--md-sys-color-surface-container-low)',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'var(--md-sys-color-on-surface)',
                  borderColor: active
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-outline-variant)',
                }}
              >
                <span className="text-sm font-semibold">{opt.label}</span>
                <span className="mt-0.5 text-xs opacity-85">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Live Session Blocked Counters */}
        <div className="font-mono-num mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Total blocked', val: vpnState.netshieldStats.total },
            { label: 'Ads', val: vpnState.netshieldStats.ads },
            { label: 'Trackers', val: vpnState.netshieldStats.trackers },
            { label: 'Malware', val: vpnState.netshieldStats.malware },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl px-3.5 py-2.5"
              style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
            >
              <p className="text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                {stat.label}
              </p>
              <p className="mt-0.5 text-lg font-bold">{stat.val}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4.2 CUSTOM DNS (RESOLVER PICKER + DOH LEAK TEST) */}
      <section
        aria-labelledby="dns-heading"
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-sys-color-tertiary-container)',
              color: 'var(--md-sys-color-on-tertiary-container)',
            }}
          >
            <Globe size={20} />
          </span>
          <div>
            <h2 id="dns-heading" className="text-lg font-bold">
              Custom DNS &amp; DoH Test
            </h2>
            <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Firefox extensions cannot modify network.trr.* or proxy DNS over an HTTPS proxy; pick
              a resolver to test it and copy the exact about:config keys.
            </p>
          </div>
        </div>

        {vpnState.status === 'connected' && (
          <p
            className="mt-3 rounded-xl px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--md-sys-color-tertiary-container)',
              color: 'var(--md-sys-color-on-tertiary-container)',
            }}
          >
            DNS is resolved at the exit node while connected over HTTPS proxy CONNECT.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="DNS resolver preset">
          {(Object.keys(DNS_PRESETS) as DnsPreset[]).map((presetKey) => {
            const preset = DNS_PRESETS[presetKey];
            const active = vpnState.settings.dnsPreset === presetKey;
            return (
              <button
                key={presetKey}
                type="button"
                role="radio"
                aria-checked={active}
                data-selected={active ? 'true' : 'false'}
                onClick={() => {
                  setDnsUrlError(null);
                  void patchSettings({ dnsPreset: presetKey });
                }}
                className="m3e-interactive m3e-chip min-h-9 px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-surface-container-high)',
                  color: active
                    ? 'var(--md-sys-color-on-primary)'
                    : 'var(--md-sys-color-on-surface)',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {vpnState.settings.dnsPreset === 'custom' && (
          <form onSubmit={handleSaveCustomDnsUrl} className="mt-3 flex flex-col gap-2" noValidate>
            <label htmlFor="custom-doh-input" className="text-xs font-semibold">
              Custom HTTPS DoH URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="custom-doh-input"
                type="text"
                value={dnsUrlDraft}
                onChange={(e) => {
                  setDnsUrlDraft(e.target.value);
                  if (dnsUrlError) setDnsUrlError(null);
                }}
                placeholder="https://dns.quad9.net/dns-query"
                className="font-mono-num min-h-11 flex-1 rounded-xl border px-3 text-base sm:text-sm"
                style={{
                  borderColor: dnsUrlError
                    ? 'var(--md-sys-color-error)'
                    : 'var(--md-sys-color-outline-variant)',
                }}
              />
              <button
                type="submit"
                className="m3e-interactive min-h-11 rounded-full px-5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                Save URL
              </button>
            </div>
            {dnsUrlError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-error)' }}>
                {dnsUrlError}
              </p>
            )}
          </form>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={dnsTesting}
            onClick={handleTestDns}
            className="m3e-interactive flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: 'var(--md-sys-color-primary)',
              color: 'var(--md-sys-color-on-primary)',
            }}
          >
            <RefreshCw size={14} className={dnsTesting ? 'animate-spin' : ''} />
            <span>{dnsTesting ? 'Testing resolver...' : 'Test DNS'}</span>
          </button>

          <button
            type="button"
            onClick={() => copySnippet('doh-keys', dohKeysPreview)}
            className="m3e-interactive flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            {copiedKey === 'doh-keys' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === 'doh-keys' ? 'Copied 3 keys' : 'Copy Firefox DoH keys'}</span>
          </button>
        </div>

        <pre
          className="font-mono-num mt-3 overflow-x-auto rounded-2xl p-3 text-xs"
          style={{
            backgroundColor: 'var(--md-sys-color-surface-container-low)',
            color: 'var(--md-sys-color-on-surface-variant)',
          }}
        >
          {dohKeysPreview}
        </pre>

        {dnsResult && (
          <div
            role="status"
            className="mt-3 rounded-2xl p-3.5 text-xs"
            style={{
              backgroundColor: dnsResult.ok
                ? 'var(--md-sys-color-tertiary-container)'
                : 'var(--md-sys-color-error-container)',
              color: dnsResult.ok
                ? 'var(--md-sys-color-on-tertiary-container)'
                : 'var(--md-sys-color-on-error-container)',
            }}
          >
            <p className="font-semibold">
              {dnsResult.ok
                ? `PASS (${dnsResult.latencyMs}ms): ${dnsResult.resolverUrl}`
                : `FAIL: ${dnsResult.error}`}
            </p>
            {dnsResult.ok ? (
              <p className="font-mono-num mt-1 break-all opacity-90">
                Query: {dnsResult.queryName} &rarr; {dnsResult.answers.join(', ')}
              </p>
            ) : (
              <pre className="font-mono-num mt-2 overflow-x-auto rounded-xl bg-black/20 p-2 text-[11px]">
                {dnsResult.fixKeys}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* 4.3 PROFILES (CRUD + EXPORT / IMPORT) */}
      <section
        aria-labelledby="profiles-heading"
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--md-sys-color-secondary-container)',
                color: 'var(--md-sys-color-on-secondary-container)',
              }}
            >
              <Bookmark size={20} />
            </span>
            <div>
              <h2 id="profiles-heading" className="text-lg font-bold">
                Profiles ({profiles.length}/{MAX_PROFILES})
              </h2>
              <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Save country, Secure Core, NetShield, DNS preset, and current Split Tunnel rules for
                one-click connect.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadProfilesJson}
            className="m3e-interactive flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>
        </div>

        {/* Create / Edit Profile Form */}
        <form onSubmit={handleSaveProfile} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
          <div className="flex flex-col gap-1">
            <label htmlFor="profile-name-input" className="text-xs font-semibold">
              Profile name (1-40 chars)
            </label>
            <input
              id="profile-name-input"
              type="text"
              maxLength={40}
              value={profileName}
              onChange={(e) => {
                setProfileName(e.target.value);
                if (profileError) setProfileError(null);
              }}
              placeholder="Work Switzerland"
              className="min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="profile-country-select" className="text-xs font-semibold">
              Country
            </label>
            <select
              id="profile-country-select"
              value={profileCountry}
              onChange={(e) => setProfileCountry(e.target.value)}
              className="min-h-10 rounded-xl border px-3 text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            >
              {['CH', 'NL', 'US', 'JP', 'DE', 'GB', 'SG', 'RO', 'PL', 'SE', 'IS'].map((cc) => (
                <option key={cc} value={cc}>
                  {cc}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="profile-netshield-select" className="text-xs font-semibold">
              NetShield (browser)
            </label>
            <select
              id="profile-netshield-select"
              value={profileNetshield}
              onChange={(e) => setProfileNetshield(Number(e.target.value) as NetShieldLevel)}
              className="min-h-10 rounded-xl border px-3 text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            >
              <option value={0}>0 - Off</option>
              <option value={1}>1 - Ads</option>
              <option value={2}>2 - Ads + Trackers</option>
              <option value={3}>3 - Ads + Trackers + Malware</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="profile-dns-select" className="text-xs font-semibold">
              DNS Preset
            </label>
            <select
              id="profile-dns-select"
              value={profileDnsPreset}
              onChange={(e) => setProfileDnsPreset(e.target.value as DnsPreset)}
              className="min-h-10 rounded-xl border px-3 text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            >
              {(Object.keys(DNS_PRESETS) as DnsPreset[]).map((k) => (
                <option key={k} value={k}>
                  {DNS_PRESETS[k].label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs sm:col-span-2">
            <input
              type="checkbox"
              checked={profileSecureCore}
              onChange={(e) => setProfileSecureCore(e.target.checked)}
              className="h-4 w-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>Enable Secure Core double-hop for this profile</span>
          </label>

          {profileError && (
            <p role="alert" className="text-xs font-medium sm:col-span-2" style={{ color: 'var(--md-sys-color-error)' }}>
              {profileError}
            </p>
          )}

          <div className="flex items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              className="m3e-interactive flex min-h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              <Plus size={15} />
              <span>{editingProfileId ? 'Save changes' : 'Create profile'}</span>
            </button>
            {editingProfileId && (
              <button
                type="button"
                onClick={() => {
                  setEditingProfileId(null);
                  setProfileName('');
                }}
                className="m3e-interactive min-h-10 rounded-full px-4 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                  color: 'var(--md-sys-color-on-surface)',
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        {/* Saved Profile List */}
        <div className="mt-4 flex flex-col gap-1">
          {profiles.length === 0 ? (
            <p
              className="rounded-2xl p-4 text-center text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-surface-container-low)',
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              No saved profiles yet. Create one above to connect in one click from the popup.
            </p>
          ) : (
            profiles.map((p) => (
              <div
                key={p.id}
                className="m3e-segment-item flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="font-mono-num text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {p.country ?? p.logicalId} · NS L{p.netshieldLevel} · DNS {p.dnsPreset}
                    {p.secureCore ? ' · Secure Core' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => sendRuntimeMessage({ type: 'APPLY_PROFILE', profile: p })}
                    className="m3e-interactive min-h-8 rounded-full px-3 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-primary-container)',
                      color: 'var(--md-sys-color-on-primary-container)',
                    }}
                  >
                    Connect
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditProfile(p)}
                    className="m3e-interactive min-h-8 rounded-full px-3 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete profile ${p.name}`}
                    onClick={() => handleDeleteProfile(p.id)}
                    className="m3e-interactive flex h-8 w-8 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-high)',
                      color: 'var(--md-sys-color-error)',
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Versioned JSON Import */}
        <form onSubmit={handleImportProfiles} className="mt-4 flex flex-col gap-2" noValidate>
          <label htmlFor="profiles-import-textarea" className="text-xs font-semibold">
            Import Profiles JSON (schemaVersion: 1)
          </label>
          <textarea
            id="profiles-import-textarea"
            rows={3}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setImportError(null);
              setImportSuccess(null);
            }}
            placeholder='{"schemaVersion": 1, "profiles": [...]}'
            className="font-mono-num rounded-xl border p-3 text-xs"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-low)',
              color: 'var(--md-sys-color-on-surface)',
              borderColor: importError
                ? 'var(--md-sys-color-error)'
                : 'var(--md-sys-color-outline-variant)',
            }}
          />
          {importError && (
            <p role="alert" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-error)' }}>
              {importError}
            </p>
          )}
          {importSuccess && (
            <p role="status" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-tertiary)' }}>
              {importSuccess}
            </p>
          )}
          <button
            type="submit"
            className="m3e-interactive flex min-h-9 w-fit items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            <Upload size={14} />
            <span>Import JSON</span>
          </button>
        </form>
      </section>

      {/* 4.5 APPEARANCE: AMOLED + ACCENT COLOUR */}
      <section
        aria-labelledby="appearance-heading"
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-sys-color-primary-container)',
              color: 'var(--md-sys-color-on-primary-container)',
            }}
          >
            <Palette size={20} />
          </span>
          <div>
            <h2 id="appearance-heading" className="text-lg font-bold">
              Theme &amp; Accent Colour
            </h2>
            <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Includes true-black #000000 AMOLED mode and WCAG AA contrast-checked accents.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Theme mode">
          {(
            [
              { id: 'dark', label: 'Dark (M3E)' },
              { id: 'amoled', label: 'AMOLED (#000)' },
              { id: 'light', label: 'Light (M3E)' },
              { id: 'system', label: 'System' },
            ] as const
          ).map((t) => {
            const active = vpnState.settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => patchSettings({ theme: t.id as ThemeMode })}
                className="m3e-interactive min-h-10 rounded-2xl border px-3 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'var(--md-sys-color-surface-container-low)',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'var(--md-sys-color-on-surface)',
                  borderColor: active
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-outline-variant)',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* 8 Accent Presets */}
        <div className="mt-4">
          <p className="text-xs font-semibold">Accent presets</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {ACCENT_PRESETS.map((preset) => {
              const selected =
                vpnState.settings.accentColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-label={`Select accent ${preset.label} (${preset.hex})`}
                  aria-pressed={selected}
                  onClick={() => {
                    setAccentHexDraft(preset.hex);
                    void patchSettings({ accentColor: preset.hex });
                  }}
                  className="m3e-interactive flex h-9 w-9 items-center justify-center rounded-full border-2"
                  style={{
                    backgroundColor: preset.hex,
                    borderColor: selected ? 'var(--md-sys-color-on-surface)' : 'transparent',
                    color: '#111018',
                  }}
                >
                  {selected && <Check size={16} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Hex Input + Live AA Fallback Feedback */}
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="accent-hex-input" className="text-xs font-semibold">
            Custom hex accent (#rrggbb)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="accent-hex-input"
              type="text"
              value={accentHexDraft}
              onChange={(e) => {
                const val = e.target.value;
                setAccentHexDraft(val);
                void patchSettings({ accentColor: val });
              }}
              placeholder="#b9a6ff"
              className="font-mono-num min-h-10 w-36 rounded-xl border px-3 text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
            <span
              className="font-mono-num rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: accentInfo.fellBack
                  ? 'var(--md-sys-color-warning-container)'
                  : 'var(--md-sys-color-tertiary-container)',
                color: accentInfo.fellBack
                  ? 'var(--md-sys-color-on-warning-container)'
                  : 'var(--md-sys-color-on-tertiary-container)',
              }}
            >
              {accentInfo.fellBack
                ? `Fallback active (${accentInfo.accent}): low contrast or invalid hex`
                : `AA Pass (${accentInfo.contrastWithSurface}:1)`}
            </span>
          </div>
        </div>
      </section>

      {/* SPLIT TUNNELING */}
      <section
        aria-labelledby="split-tunnel-heading"
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
              }}
            >
              <Globe size={20} />
            </span>
            <div>
              <h2 id="split-tunnel-heading" className="text-lg font-bold">
                Split Tunneling
              </h2>
              <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Choose websites or IPv4 subnets that bypass or exclusively use Proton VPN.
              </p>
            </div>
          </div>
          <M3ESwitch
            checked={st.enabled}
            label="Enable Split Tunneling"
            onChange={(enabled) => patchSettings({ splitTunnel: { ...st, enabled } })}
          />
        </div>

        <div
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Split tunneling mode"
        >
          {(
            [
              {
                id: 'exclude',
                title: 'Exclude listed sites',
                desc: 'Proxy all browser traffic except these domains.',
              },
              {
                id: 'include',
                title: 'Only proxy listed sites',
                desc: 'Keep browsing direct except for these domains.',
              },
            ] as const
          ).map((mode) => {
            const active = st.mode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => patchSettings({ splitTunnel: { ...st, mode: mode.id } })}
                className="m3e-interactive flex flex-col items-start rounded-2xl border p-3.5 text-left"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'var(--md-sys-color-surface-container-low)',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'var(--md-sys-color-on-surface)',
                  borderColor: active
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-outline-variant)',
                }}
              >
                <span className="text-sm font-semibold">{mode.title}</span>
                <span className="mt-0.5 text-xs opacity-85">{mode.desc}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddRule} className="mt-4 flex flex-col gap-3" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="split-domain-input" className="text-xs font-semibold">
              Domain or IPv4 CIDR
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="split-domain-input"
                type="text"
                value={domainInput}
                onChange={(e) => {
                  setDomainInput(e.target.value);
                  if (domainError) setDomainError(null);
                }}
                placeholder="example.com or 192.168.1.0/24"
                className="min-h-11 flex-1 rounded-xl border px-3.5 text-base sm:text-sm"
                style={{
                  borderColor: domainError
                    ? 'var(--md-sys-color-error)'
                    : 'var(--md-sys-color-outline-variant)',
                }}
              />
              <button
                type="submit"
                className="m3e-interactive flex min-h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <Plus size={16} />
                <span>Add rule</span>
              </button>
            </div>
            {domainError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-error)' }}>
                {domainError}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={includeSubdomains}
              onChange={(e) => setIncludeSubdomains(e.target.checked)}
              className="h-4 w-4 accent-[var(--md-sys-color-primary)]"
            />
            <span>Also match subdomains (e.g. api.example.com)</span>
          </label>
        </form>

        <div className="mt-4 flex flex-col gap-1">
          {st.rules.length === 0 ? (
            <p
              className="rounded-2xl p-4 text-center text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-surface-container-low)',
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              No custom split-tunnel rules yet. Local LAN addresses and account.proton.me are always
              bypassed safely.
            </p>
          ) : (
            st.rules.map((rule) => (
              <div
                key={rule.domain}
                className="m3e-segment-item flex items-center justify-between gap-3 px-4 py-2.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <div className="min-w-0">
                  <p className="font-mono-num break-all text-sm font-medium">{rule.domain}</p>
                  <p className="text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {rule.domain.includes('/')
                      ? 'IPv4 subnet CIDR'
                      : rule.includeSubdomains
                        ? 'Includes all subdomains'
                        : 'Exact host only'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${rule.domain}`}
                  onClick={() => handleRemoveRule(rule.domain)}
                  className="m3e-interactive flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-error)',
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* CORE SECURITY & PRIVACY TOGGLES (incl. 4.4 ignoreServerChangeDelay) */}
      <section aria-labelledby="security-heading" className="flex flex-col gap-0.5">
        <h2
          id="security-heading"
          className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
        >
          Network, Cooldown &amp; Privacy Hardening
        </h2>
        {[
          {
            icon: Clock,
            title: 'Ignore Server-Change Delay',
            desc: 'Skip the client-side 90s cooldown timer between server switches on Free plans.',
            checked: vpnState.settings.ignoreServerChangeDelay,
            onChange: (ignoreServerChangeDelay: boolean) =>
              patchSettings({ ignoreServerChangeDelay }),
          },
          {
            icon: ShieldAlert,
            title: 'Fail-Closed Kill Switch',
            desc: 'Routes traffic to RFC 863 discard dead-end (127.0.0.1:9) on unexpected disconnect or startup refresh failure.',
            checked: vpnState.settings.killSwitch,
            onChange: (killSwitch: boolean) => patchSettings({ killSwitch }),
          },
          {
            icon: Wifi,
            title: 'WebRTC IP Leak Protection',
            desc: 'Sets browser.privacy.network.webRTCIPHandlingPolicy to disable_non_proxied_udp while protected.',
            checked: vpnState.settings.webrtcProtection,
            onChange: (webrtcProtection: boolean) => patchSettings({ webrtcProtection }),
          },
          {
            icon: Lock,
            title: 'Disable Speculative Prefetch & Pre-DNS',
            desc: 'Disables browser.privacy.network.networkPredictionEnabled while connected to stop background DNS leaks.',
            checked: vpnState.settings.disableNetworkPrediction,
            onChange: (disableNetworkPrediction: boolean) =>
              patchSettings({ disableNetworkPrediction }),
          },
          {
            icon: Layers,
            title: 'Start on Browser Launch',
            desc: 'Re-establishes your last Proton VPN node the moment Firefox launches — no tap needed. On Android this also fires when Firefox returns to the foreground.',
            checked: vpnState.settings.autoConnect,
            onChange: (autoConnect: boolean) => patchSettings({ autoConnect }),
          },
          {
            icon: UserRound,
            title: 'Free Guest Protection on Launch',
            desc: 'Without an account, try the built-in no-account relays (Orbot/Tor, WARP, SSH SOCKS) at launch and keep the first one that answers.',
            checked: vpnState.settings.autoConnectGuest,
            onChange: (autoConnectGuest: boolean) => patchSettings({ autoConnectGuest }),
          },
        ].map((item) => (
          <div
            key={item.title}
            className="m3e-segment-item flex items-center justify-between gap-4 px-4 py-3.5"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                  color: 'var(--md-sys-color-primary)',
                }}
              >
                <item.icon size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {item.desc}
                </p>
              </div>
            </div>
            <M3ESwitch checked={item.checked} label={item.title} onChange={item.onChange} />
          </div>
        ))}
      </section>

      {/* BUILT-IN NO-ACCOUNT RELAYS & CUSTOM PROXY */}
      <section
        className="rounded-[28px] p-5"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex items-start gap-2.5">
          <Radio size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--md-sys-color-primary)' }} />
          <div>
            <h2 className="text-base font-bold">Built-In Free Relays &amp; Custom Proxy</h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Connect to built-in local SOCKS5 relays (Tor / Orbot, Tor Browser, Cloudflare WARP,
              SSH -D) with one click, or save your own HTTPS/SOCKS5/HTTP proxy. Optional proxy
              credentials stay in browser.storage.session only.
            </p>
          </div>
        </div>

        {vpnState.lastError && (
          <p
            role="alert"
            className="mt-3 rounded-xl px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
            }}
          >
            {vpnState.lastError}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-1">
          {[...BUILT_IN_RELAYS, ...customRelays].map((relay) => {
            const active =
              vpnState.status === 'connected' &&
              vpnState.activeTarget?.source === 'relay' &&
              vpnState.activeTarget.relayId === relay.id;
            return (
              <div
                key={relay.id}
                className="m3e-segment-item flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold">{relay.name}</span>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: 'var(--md-sys-color-secondary-container)',
                        color: 'var(--md-sys-color-on-secondary-container)',
                      }}
                    >
                      {relay.badge}
                    </span>
                  </div>
                  <p className="font-mono-num text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {relay.proxyType.toUpperCase()} {relay.host}:{relay.port}
                    {relay.proxyDNS ? ' · Remote DNS' : ''}
                    {relay.hasAuth ? ' · Session Auth' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={relayConnectingId !== null}
                    onClick={() =>
                      active
                        ? sendRuntimeMessage<VpnPublicState>({ type: 'DISCONNECT' }).then(setVpnState)
                        : handleConnectRelayFromOptions(relay)
                    }
                    className="m3e-interactive min-h-8 rounded-full px-3 text-xs font-semibold disabled:opacity-60"
                    style={{
                      backgroundColor: active
                        ? 'var(--md-sys-color-tertiary-container)'
                        : 'var(--md-sys-color-primary-container)',
                      color: active
                        ? 'var(--md-sys-color-on-tertiary-container)'
                        : 'var(--md-sys-color-on-primary-container)',
                    }}
                  >
                    {active
                      ? 'Disconnect'
                      : relayConnectingId === relay.id
                        ? 'Testing...'
                        : 'Connect'}
                  </button>
                  {!relay.builtIn && (
                    <button
                      type="button"
                      aria-label={`Delete ${relay.name}`}
                      onClick={() => handleDeleteCustomRelay(relay.id)}
                      className="m3e-interactive flex h-8 w-8 items-center justify-center rounded-full"
                      style={{ color: 'var(--md-sys-color-error)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSaveCustomRelay} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
          <div className="flex flex-col gap-1">
            <label htmlFor="relay-name-input" className="text-xs font-semibold">
              Custom proxy name
            </label>
            <input
              id="relay-name-input"
              type="text"
              maxLength={40}
              value={relayName}
              onChange={(e) => setRelayName(e.target.value)}
              placeholder="My Home VPS"
              className="min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="relay-scheme-select" className="text-xs font-semibold">
              Protocol
            </label>
            <select
              id="relay-scheme-select"
              value={relayScheme}
              onChange={(e) => {
                const next = e.target.value as RelayProxyScheme;
                setRelayScheme(next);
                setRelayPort(next === 'https' ? '443' : next === 'http' ? '8080' : '1080');
              }}
              className="min-h-10 rounded-xl border px-3 text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            >
              <option value="socks">SOCKS5 (supports remote DNS)</option>
              <option value="https">HTTPS Proxy</option>
              <option value="http">HTTP Proxy</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="relay-host-input" className="text-xs font-semibold">
              Host or IP
            </label>
            <input
              id="relay-host-input"
              type="text"
              value={relayHost}
              onChange={(e) => setRelayHost(e.target.value)}
              placeholder="proxy.example.com or 127.0.0.1"
              className="font-mono-num min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="relay-port-input" className="text-xs font-semibold">
              Port
            </label>
            <input
              id="relay-port-input"
              type="number"
              min={1}
              max={65535}
              value={relayPort}
              onChange={(e) => setRelayPort(e.target.value)}
              className="font-mono-num min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="relay-user-input" className="text-xs font-semibold">
              Username (optional, session only)
            </label>
            <input
              id="relay-user-input"
              type="text"
              value={relayUsername}
              onChange={(e) => setRelayUsername(e.target.value)}
              className="min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="relay-pass-input" className="text-xs font-semibold">
              Password (optional, session only)
            </label>
            <input
              id="relay-pass-input"
              type="password"
              value={relayPassword}
              onChange={(e) => setRelayPassword(e.target.value)}
              className="min-h-10 rounded-xl border px-3 text-base sm:text-sm"
              style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
            />
          </div>

          {relayScheme === 'socks' && (
            <label className="flex cursor-pointer items-center gap-2 text-xs sm:col-span-2">
              <input
                type="checkbox"
                checked={relayProxyDns}
                onChange={(e) => setRelayProxyDns(e.target.checked)}
                className="h-4 w-4 accent-[var(--md-sys-color-primary)]"
              />
              <span>Proxy DNS when using SOCKS5 (proxyDNS: true, recommended)</span>
            </label>
          )}

          {relayError && (
            <p role="alert" className="text-xs font-medium sm:col-span-2" style={{ color: 'var(--md-sys-color-error)' }}>
              {relayError}
            </p>
          )}

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="m3e-interactive flex min-h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              <Plus size={15} />
              <span>Save custom proxy</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
