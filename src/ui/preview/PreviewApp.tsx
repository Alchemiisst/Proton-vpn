import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Laptop,
  Route,
  Settings,
  ShieldAlert,
  Smartphone,
  Terminal,
} from 'lucide-react';
import {
  applyThemeAttribute,
  sendRuntimeMessage,
  setPreviewAccountTier,
  setPreviewGuestMode,
  subscribeStateUpdates,
} from '../../shared/browserApi';
import { isPrivateOrLocalHost, isProtonApiUrl, shouldBypassProxy } from '../../shared/splitTunnel';
import type { VpnPublicState } from '../../shared/types';
import { BlockedApp } from '../blocked/BlockedApp';
import { OptionsApp } from '../options/OptionsApp';
import { PopupApp } from '../popup/PopupApp';

type PreviewSurface = 'popup-desktop' | 'popup-android' | 'options' | 'blocked';

export function PreviewApp() {
  const [surface, setSurface] = useState<PreviewSurface>('popup-desktop');
  const [vpnState, setVpnState] = useState<VpnPublicState | null>(null);
  const [probeUrl, setProbeUrl] = useState('https://mozilla.org/en-US/firefox/');

  useEffect(() => {
    sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }).then((state) => {
      setVpnState(state);
      applyThemeAttribute(state.settings.theme, state.settings.accentColor);
    });
    return subscribeStateUpdates((next) => {
      setVpnState(next);
      applyThemeAttribute(next.settings.theme, next.settings.accentColor);
    });
  }, []);

  const routeVerdict = (() => {
    if (!vpnState) return { action: 'LOADING', detail: '' };
    if (isProtonApiUrl(probeUrl)) {
      return {
        action: 'DIRECT (null)',
        detail: 'Proton API host is always bypassed so token renewal never deadlocks.',
      };
    }
    try {
      const host = new URL(probeUrl).hostname;
      if (isPrivateOrLocalHost(host)) {
        return {
          action: 'DIRECT (null)',
          detail: 'Local/LAN host automatically bypassed.',
        };
      }
    } catch {
      // fall through
    }
    if (vpnState.status === 'kill_switch') {
      return {
        action: 'BLOCKED (127.0.0.1:9)',
        detail: 'Fail-closed Kill Switch active: request routed to RFC 863 discard port.',
      };
    }
    if (vpnState.status !== 'connected' || !vpnState.activeTarget) {
      return {
        action: 'DIRECT (null)',
        detail: 'VPN disconnected; Firefox routes traffic directly.',
      };
    }
    if (shouldBypassProxy(probeUrl, vpnState.settings.splitTunnel)) {
      return {
        action: 'BYPASSED (null)',
        detail: `Matched Split Tunneling (${vpnState.settings.splitTunnel.mode} mode).`,
      };
    }
    return {
      action: `HTTPS PROXY -> ${vpnState.activeTarget.proxyHost}:${vpnState.activeTarget.proxyPort}`,
      detail: 'Authenticated via Firefox ProxyInfo.proxyAuthorizationHeader (Basic token).',
    };
  })();

  return (
    <div
      className="min-h-screen px-4 py-6 sm:px-8"
      style={{
        backgroundColor: 'var(--md-sys-color-surface)',
        color: 'var(--md-sys-color-on-surface)',
      }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        {/* Workbench Header */}
        <header
          className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-5"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
        >
          <div className="flex items-center gap-3.5">
            <img
              src="./icons/icon-96.png"
              alt=""
              className="h-12 w-12 rounded-2xl"
              width={48}
              height={48}
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Proton VPN for Firefox: M3E Extension Workbench
              </h1>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Interactive preview of the Firefox MV3 extension surfaces &amp; live proxy.onRequest
                router
              </p>
            </div>
          </div>

          {/* Account Mode Switcher for Testing Plus, Free, and Guest Mode UX */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Preview Mode:
            </span>
            {([2, 0] as const).map((tier) => {
              const active = !vpnState?.guestMode && vpnState?.session?.maxTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setPreviewAccountTier(tier)}
                  className="m3e-interactive m3e-chip min-h-8 px-3 py-1 text-xs font-semibold"
                  data-selected={active ? 'true' : 'false'}
                  style={{
                    backgroundColor: active
                      ? 'var(--md-sys-color-primary-container)'
                      : 'var(--md-sys-color-surface-container-highest)',
                    color: active
                      ? 'var(--md-sys-color-on-primary-container)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {tier === 2 ? 'Proton Plus' : 'Proton Free'}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPreviewGuestMode()}
              className="m3e-interactive m3e-chip min-h-8 px-3 py-1 text-xs font-semibold"
              data-selected={vpnState?.guestMode ? 'true' : 'false'}
              style={{
                backgroundColor: vpnState?.guestMode
                  ? 'var(--md-sys-color-tertiary-container)'
                  : 'var(--md-sys-color-surface-container-highest)',
                color: vpnState?.guestMode
                  ? 'var(--md-sys-color-on-tertiary-container)'
                  : 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              Guest Mode
            </button>
          </div>
        </header>

        {/* Surface Switcher Pills */}
        <nav
          aria-label="Extension surface preview switcher"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: 'popup-desktop', label: 'Desktop Popup (380px)', icon: Laptop },
              { id: 'popup-android', label: 'Firefox Android (360px)', icon: Smartphone },
              { id: 'options', label: 'Options & Split Tunneling', icon: Settings },
              { id: 'blocked', label: 'Kill Switch Interstitial', icon: ShieldAlert },
            ] as const
          ).map((item) => {
            const active = surface === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                data-selected={active ? 'true' : 'false'}
                onClick={() => setSurface(item.id)}
                className="m3e-interactive m3e-chip flex min-h-10 items-center gap-2 px-4 py-2 text-xs font-semibold sm:text-sm"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-surface-container-high)',
                  color: active
                    ? 'var(--md-sys-color-on-primary)'
                    : 'var(--md-sys-color-on-surface)',
                }}
              >
                <item.icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Active Extension Frame */}
          <div className="flex justify-center lg:col-span-7">
            {surface === 'popup-desktop' || surface === 'popup-android' ? (
              <div
                className="w-full overflow-hidden rounded-[32px] border shadow-2xl"
                style={{
                  maxWidth: surface === 'popup-android' ? '360px' : '392px',
                  borderColor: 'var(--md-sys-color-outline-variant)',
                  backgroundColor: 'var(--md-sys-color-surface)',
                }}
              >
                <PopupApp onOpenOptions={() => setSurface('options')} />
              </div>
            ) : surface === 'options' ? (
              <div
                className="w-full overflow-hidden rounded-[32px] border shadow-xl"
                style={{
                  borderColor: 'var(--md-sys-color-outline-variant)',
                  backgroundColor: 'var(--md-sys-color-surface)',
                }}
              >
                <OptionsApp />
              </div>
            ) : (
              <div
                className="w-full overflow-hidden rounded-[32px] border shadow-xl"
                style={{
                  borderColor: 'var(--md-sys-color-outline-variant)',
                  backgroundColor: 'var(--md-sys-color-surface)',
                }}
              >
                <BlockedApp
                  demoTargetUrl="https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/proxy"
                  onResolved={() => setSurface('popup-desktop')}
                />
              </div>
            )}
          </div>

          {/* Right Panel: Live Firefox proxy.onRequest Inspector & Load Guide */}
          <aside className="flex flex-col gap-4 lg:col-span-5">
            <section
              className="rounded-[28px] p-5"
              style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
            >
              <div className="flex items-center gap-2.5">
                <Route size={19} style={{ color: 'var(--md-sys-color-primary)' }} />
                <h2 className="text-base font-bold">Live proxy.onRequest Evaluator</h2>
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Test any URL against the real Firefox routing &amp; split-tunneling engine in real
                time.
              </p>

              <div className="mt-3 flex flex-col gap-1.5">
                <label htmlFor="probe-url-input" className="text-xs font-semibold">
                  Request URL
                </label>
                <input
                  id="probe-url-input"
                  type="text"
                  value={probeUrl}
                  onChange={(e) => setProbeUrl(e.target.value)}
                  className="font-mono-num min-h-10 rounded-xl border px-3 text-xs"
                  style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
                />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {[
                  'https://mozilla.org/',
                  'https://portal.localbank.in/login',
                  'https://account.proton.me/api/vpn/v1/browser/token',
                  'http://192.168.1.1/admin',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setProbeUrl(sample)}
                    className="m3e-interactive font-mono-num rounded-full px-2.5 py-1 text-[11px]"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                      color: 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    {new URL(sample).hostname}
                  </button>
                ))}
              </div>

              <div
                className="mt-4 rounded-2xl p-3.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <p
                  className="font-mono-num break-all text-xs font-bold"
                  style={{
                    color: routeVerdict.action.startsWith('HTTPS')
                      ? 'var(--md-sys-color-tertiary)'
                      : routeVerdict.action.startsWith('BLOCKED')
                        ? 'var(--md-sys-color-error)'
                        : 'var(--md-sys-color-primary)',
                  }}
                >
                  {routeVerdict.action}
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {routeVerdict.detail}
                </p>
              </div>
            </section>

            <section
              className="rounded-[28px] p-5"
              style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
            >
              <div className="flex items-center gap-2.5">
                <Terminal size={18} style={{ color: 'var(--md-sys-color-tertiary)' }} />
                <h2 className="text-base font-bold">Load in Real Firefox</h2>
              </div>
              <ol className="mt-3 space-y-2 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--md-sys-color-tertiary)' }} />
                  <span>
                    Build &amp; package:{' '}
                    <code className="font-mono-num font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      npm run pack:firefox
                    </code>
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--md-sys-color-tertiary)' }} />
                  <span>
                    Open <code className="font-mono-num font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>about:debugging#/runtime/this-firefox</code>,
                    click <strong>Load Temporary Add-on</strong>, and select{' '}
                    <code className="font-mono-num font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>dist-firefox/manifest.json</code>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--md-sys-color-tertiary)' }} />
                  <span>
                    Click <strong>Sign in with Proton</strong> in the toolbar popup to authenticate
                    with your real Free or Plus account.
                  </span>
                </li>
              </ol>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
