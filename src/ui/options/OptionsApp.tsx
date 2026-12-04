import { type FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Layers,
  Lock,
  Plus,
  ShieldAlert,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  applyThemeAttribute,
  sendRuntimeMessage,
  subscribeStateUpdates,
} from '../../shared/browserApi';
import { normalizeDomainInput } from '../../shared/splitTunnel';
import type { ExtensionSettings, VpnPublicState } from '../../shared/types';
import { M3ESwitch } from '../components/M3ESwitch';

export function OptionsApp() {
  const [vpnState, setVpnState] = useState<VpnPublicState | null>(null);
  const [domainInput, setDomainInput] = useState('');
  const [includeSubdomains, setIncludeSubdomains] = useState(true);
  const [domainError, setDomainError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }).then((state) => {
      if (!mounted) return;
      setVpnState(state);
      applyThemeAttribute(state.settings.theme);
    });
    const unsub = subscribeStateUpdates((next) => {
      setVpnState(next);
      applyThemeAttribute(next.settings.theme);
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
    applyThemeAttribute(next.settings.theme);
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
      // Clipboard API may be unavailable in insecure contexts
    }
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
              Firefox-native MV3 routing, Split Tunneling, and leak hardening
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="theme-select" className="text-xs font-semibold">
            Theme
          </label>
          <select
            id="theme-select"
            value={vpnState.settings.theme}
            onChange={(e) =>
              patchSettings({ theme: e.target.value as ExtensionSettings['theme'] })
            }
            className="min-h-10 rounded-xl border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
          >
            <option value="dark">Dark (M3E)</option>
            <option value="light">Light (M3E)</option>
            <option value="system">System</option>
          </select>
        </div>
      </header>

      {/* Split Tunneling Section */}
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

        {/* M3E Segmented Mode Toggle */}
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

        {/* Add Domain Form */}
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
              <p
                role="alert"
                className="text-xs font-medium"
                style={{ color: 'var(--md-sys-color-error)' }}
              >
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

        {/* Rule List */}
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

      {/* Core Security & Privacy Toggles */}
      <section aria-labelledby="security-heading" className="flex flex-col gap-0.5">
        <h2
          id="security-heading"
          className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
        >
          Network &amp; Privacy Hardening
        </h2>
        {[
          {
            icon: ShieldAlert,
            title: 'Fail-Closed Kill Switch',
            desc: 'Routes traffic to RFC 863 discard dead-end (127.0.0.1:9) on unexpected disconnect or wake-from-sleep timeout.',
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
            title: 'Auto-Connect on Firefox Startup',
            desc: 'Re-establishes your last Proton VPN node immediately when Firefox launches.',
            checked: vpnState.settings.autoConnect,
            onChange: (autoConnect: boolean) => patchSettings({ autoConnect }),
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

      {/* Firefox DNS Leak Hardening Checklist */}
      <section
        aria-labelledby="dns-checklist-heading"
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
            <Smartphone size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="dns-checklist-heading" className="text-lg font-bold">
              Firefox DNS &amp; Private Mode Checklist
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Firefox WebExtensions cannot toggle DNS-over-HTTPS programmatically for HTTPS proxies.
              Complete these two one-time Firefox settings for zero ISP DNS visibility:
            </p>

            <ol className="mt-3 space-y-2.5 text-xs">
              <li
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <div className="min-w-0">
                  <p className="font-semibold">1. Enforce DNS-over-HTTPS (Max Protection)</p>
                  <p className="mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Open <span className="font-mono-num font-semibold">about:config</span> and set{' '}
                    <span className="font-mono-num font-semibold">network.trr.mode</span> to{' '}
                    <span className="font-mono-num font-semibold">3</span>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copySnippet('trr', 'network.trr.mode')}
                  className="m3e-interactive flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                    color: 'var(--md-sys-color-on-surface)',
                  }}
                >
                  {copiedKey === 'trr' ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedKey === 'trr' ? 'Copied' : 'Copy pref'}</span>
                </button>
              </li>

              <li
                className="rounded-2xl p-3"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <p className="font-semibold">2. Allow in Private Windows</p>
                <p className="mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Open <span className="font-mono-num font-semibold">about:addons</span>, select{' '}
                  <strong>Proton VPN for Firefox</strong>, and toggle{' '}
                  <strong>Run in Private Windows</strong> to Allow.
                </p>
              </li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
