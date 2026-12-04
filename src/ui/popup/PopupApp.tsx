import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Globe,
  Layers,
  Lock,
  LogOut,
  Moon,
  Play,
  Power,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Sun,
  UserRound,
  Wifi,
  X,
} from 'lucide-react';
import {
  applyThemeAttribute,
  getActiveTabUrl,
  isFirefoxExtensionRuntime,
  openExtensionOptions,
  sendRuntimeMessage,
  subscribeStateUpdates,
} from '../../shared/browserApi';
import {
  getCountryName,
  groupByCountry,
  isSecureCoreLogical,
  VPN_FEATURE,
} from '../../shared/serverScore';
import { suggestDomainFromTabUrl } from '../../shared/splitTunnel';
import type {
  ExtensionSettings,
  LogicalServer,
  PermissionStatus,
  VpnPublicState,
} from '../../shared/types';
import { CountryBadge } from '../components/CountryBadge';
import { M3ESwitch } from '../components/M3ESwitch';
import { ScallopShield } from '../components/ScallopShield';

type PopupTab = 'countries' | 'protection';
type ServerFilter = 'all' | 'streaming' | 'p2p';

interface PopupAppProps {
  onOpenOptions?: () => void;
}

function formatDuration(sinceMs: number | null, nowMs: number): string {
  if (!sinceMs) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function loadColor(load: number): string {
  if (load < 50) return 'var(--md-sys-color-tertiary)';
  if (load < 80) return 'var(--md-sys-color-warning)';
  return 'var(--md-sys-color-error)';
}

export function PopupApp({ onOpenOptions }: PopupAppProps) {
  const [vpnState, setVpnState] = useState<VpnPublicState | null>(null);
  const [servers, setServers] = useState<LogicalServer[]>([]);
  const [serversLoading, setServersLoading] = useState(false);
  const [serversError, setServersError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<PermissionStatus | null>(null);
  const [activeTab, setActiveTab] = useState<PopupTab>('countries');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ServerFilter>('all');
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [currentTabDomain, setCurrentTabDomain] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [guestPromptServer, setGuestPromptServer] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      const [state, perms, tabUrl] = await Promise.all([
        sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }),
        sendRuntimeMessage<PermissionStatus>({ type: 'CHECK_PERMISSIONS' }),
        getActiveTabUrl(),
      ]);
      if (!mounted) return;
      setVpnState(state);
      applyThemeAttribute(state.settings.theme);
      setPermissions(perms);
      setCurrentTabDomain(suggestDomainFromTabUrl(tabUrl));

      if (state.session || state.guestMode) {
        await loadServers(false);
      }
    }

    void bootstrap();
    const unsub = subscribeStateUpdates((next) => {
      setVpnState(next);
      applyThemeAttribute(next.settings.theme);
      if (next.session || next.guestMode) {
        setGuestPromptServer(null);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if ((vpnState?.session || vpnState?.guestMode) && servers.length === 0 && !serversLoading) {
      void loadServers(false);
    }
  }, [vpnState?.session, vpnState?.guestMode]);

  useEffect(() => {
    if (vpnState?.status !== 'connected') return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [vpnState?.status]);

  async function loadServers(forceRefresh: boolean) {
    setServersLoading(true);
    setServersError(null);
    try {
      const res = await sendRuntimeMessage<{ servers: LogicalServer[]; cachedAt: number }>({
        type: 'GET_SERVERS',
        forceRefresh,
      });
      setServers(res.servers ?? []);
    } catch (err) {
      setServersError(err instanceof Error ? err.message : 'Unable to fetch Proton servers.');
    } finally {
      setServersLoading(false);
    }
  }

  async function handleSignIn() {
    setSigningIn(true);
    try {
      await sendRuntimeMessage({ type: 'START_SIGN_IN' });
      const next = await sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' });
      setVpnState(next);
      if (next.session) {
        await loadServers(false);
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleConnect(opts?: { logicalId?: string; country?: string }) {
    const next = await sendRuntimeMessage<VpnPublicState>({
      type: 'CONNECT',
      logicalId: opts?.logicalId,
      country: opts?.country,
    });
    setVpnState(next);
  }

  async function handleDisconnect() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'DISCONNECT' });
    setVpnState(next);
  }

  async function handleReconnect() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'RECONNECT' });
    setVpnState(next);
  }

  async function handleSignOut() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'SIGN_OUT' });
    setVpnState(next);
    setServers([]);
    setGuestPromptServer(null);
  }

  async function handleEnterGuestMode() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'ENTER_GUEST_MODE' });
    setVpnState(next);
    await loadServers(false);
  }

  async function handleExitGuestMode() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'EXIT_GUEST_MODE' });
    setVpnState(next);
    setServers([]);
    setGuestPromptServer(null);
  }

  async function handleToggleGuestShield(enabled: boolean) {
    const next = await sendRuntimeMessage<VpnPublicState>({
      type: 'TOGGLE_GUEST_SHIELD',
      enabled,
    });
    setVpnState(next);
  }

  async function patchSettings(patch: Partial<ExtensionSettings>) {
    const next = await sendRuntimeMessage<VpnPublicState>({
      type: 'UPDATE_SETTINGS',
      patch,
    });
    setVpnState(next);
    applyThemeAttribute(next.settings.theme);
  }

  function handleOpenSettings() {
    if (onOpenOptions) {
      onOpenOptions();
      return;
    }
    void openExtensionOptions();
  }

  async function toggleCurrentDomainSplitTunnel() {
    if (!vpnState || !currentTabDomain) return;
    const rules = vpnState.settings.splitTunnel.rules;
    const exists = rules.some((r) => r.domain === currentTabDomain);
    const nextRules = exists
      ? rules.filter((r) => r.domain !== currentTabDomain)
      : [...rules, { domain: currentTabDomain, includeSubdomains: true }];

    await patchSettings({
      splitTunnel: {
        ...vpnState.settings.splitTunnel,
        enabled: true,
        rules: nextRules,
      },
    });
  }

  const isGuest = Boolean(!vpnState?.session && vpnState?.guestMode);
  const maxTier = isGuest ? 2 : (vpnState?.session?.maxTier ?? 0);
  const secureCoreActive = Boolean(vpnState?.settings.secureCore && maxTier >= 2);

  const filteredServers = useMemo(() => {
    if (filterMode === 'streaming') {
      return servers.filter((s) => (s.Features & VPN_FEATURE.STREAMING) !== 0);
    }
    if (filterMode === 'p2p') {
      return servers.filter((s) => (s.Features & VPN_FEATURE.P2P) !== 0);
    }
    return servers;
  }, [servers, filterMode]);

  const countryGroups = useMemo(
    () =>
      groupByCountry(filteredServers, {
        maxTier,
        secureCore: secureCoreActive,
        query: searchQuery,
      }),
    [filteredServers, maxTier, secureCoreActive, searchQuery],
  );

  const recentLogicals = useMemo(() => {
    if (!vpnState?.recentLogicalIds.length) return [];
    const byId = new Map(servers.map((s) => [s.ID, s]));
    return vpnState.recentLogicalIds
      .map((id) => byId.get(id))
      .filter((item): item is LogicalServer => Boolean(item))
      .filter((item) => isSecureCoreLogical(item) === secureCoreActive)
      .slice(0, 3);
  }, [vpnState?.recentLogicalIds, servers, secureCoreActive]);

  if (!vpnState) {
    return (
      <div className="flex min-h-[580px] items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <ScallopShield status="connecting" size={64} />
          <p className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            Loading Proton VPN state...
          </p>
        </div>
      </div>
    );
  }

  const isDark = vpnState.settings.theme !== 'light';
  const currentDomainInRules = Boolean(
    currentTabDomain &&
      vpnState.settings.splitTunnel.rules.some((r) => r.domain === currentTabDomain),
  );

  const heroTitle = isGuest
    ? vpnState.guestShieldActive
      ? 'Local Shield Active'
      : 'Guest Mode'
    : vpnState.status === 'connected'
      ? 'Protected'
      : vpnState.status === 'connecting'
        ? 'Connecting...'
        : vpnState.status === 'kill_switch'
          ? 'Traffic blocked'
          : vpnState.status === 'error'
            ? 'Connection issue'
            : 'Not protected';

  const heroSubtitle = isGuest
    ? vpnState.guestShieldActive
      ? 'WebRTC & DNS prefetch leak guards are active in Firefox. Sign in with a free or Plus Proton account to route traffic through encrypted VPN servers.'
      : 'Local privacy shield is paused. Turn it on for browser leak protection, or sign in for full VPN tunneling.'
    : vpnState.status === 'connected' && vpnState.activeTarget
      ? `${getCountryName(vpnState.activeTarget.exitCountry)}${vpnState.activeTarget.city ? `, ${vpnState.activeTarget.city}` : ''} · ${vpnState.activeTarget.name}`
      : vpnState.status === 'kill_switch'
        ? 'Kill Switch is holding all browser traffic to prevent IP leaks.'
        : vpnState.lastError
          ? vpnState.lastError
          : 'Browser traffic is currently direct.';

  return (
    <div
      className="relative flex min-h-[580px] flex-col"
      style={{ backgroundColor: 'var(--md-sys-color-surface)', color: 'var(--md-sys-color-on-surface)' }}
    >
      {/* Top App Bar */}
      <header
        className="sticky top-0 z-20 flex items-center justify-between gap-2 px-4 py-3"
        style={{ backgroundColor: 'var(--md-sys-color-surface)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src="./icons/icon-48.png"
            alt=""
            className="h-7 w-7 shrink-0 rounded-lg"
            width={28}
            height={28}
          />
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight">Proton VPN</h1>
            <p
              className="truncate text-[11px] font-medium"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              {vpnState.session
                ? vpnState.session.planName || 'Firefox Port'
                : isGuest
                  ? 'Guest Mode · Local Shield'
                  : 'Firefox MV3 Port'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => patchSettings({ theme: isDark ? 'light' : 'dark' })}
            className="m3e-interactive flex h-9 w-9 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-high)',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {(vpnState.session || isGuest) && (
            <>
              <button
                type="button"
                aria-label="Open full settings"
                onClick={handleOpenSettings}
                className="m3e-interactive flex h-9 w-9 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-high)',
                  color: 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                <Settings size={17} />
              </button>
              <button
                type="button"
                aria-label={isGuest ? 'Exit Guest Mode' : 'Sign out'}
                onClick={isGuest ? handleExitGuestMode : handleSignOut}
                className="m3e-interactive flex h-9 w-9 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-high)',
                  color: 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                <LogOut size={17} />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Signed-Out Expressive Welcome View */}
      {!vpnState.session && !isGuest ? (
        <main className="flex flex-1 flex-col justify-between gap-5 px-4 pb-5 pt-2">
          <section
            className="flex flex-col items-center gap-4 rounded-[28px] p-6 text-center"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
          >
            <ScallopShield status="disconnected" size={88} />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight">Private Firefox Browsing</h2>
              <p className="text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Sign in securely via Proton Account for encrypted VPN tunneling, or start in Guest
                Mode for instant WebRTC and prefetch leak protection.
              </p>
            </div>

            <div className="mt-1 flex w-full flex-col gap-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="m3e-interactive m3e-hero-cta flex min-h-12 w-full items-center justify-center gap-2 px-6 py-3 text-sm font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <span>{signingIn ? 'Opening Proton Account...' : 'Sign in with Proton'}</span>
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                onClick={handleEnterGuestMode}
                className="m3e-interactive flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-secondary-container)',
                  color: 'var(--md-sys-color-on-secondary-container)',
                }}
              >
                <UserRound size={16} />
                <span>Continue as Guest</span>
              </button>
            </div>
          </section>

          <section className="flex flex-col gap-0.5" aria-label="Firefox Port Highlights">
            {[
              {
                icon: ShieldAlert,
                title: 'Fail-Closed Kill Switch',
                desc: 'Holds traffic on sleep wake or drops instead of leaking your IP.',
              },
              {
                icon: Lock,
                title: 'Firefox HTTPS-Only Ready',
                desc: 'Sends Proxy-Authorization directly over TLS without HTTP nudges.',
              },
              {
                icon: Globe,
                title: 'Desktop & Firefox Android',
                desc: 'Built on native proxy.onRequest with WebRTC leak protection.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="m3e-segment-item flex items-center gap-3 px-4 py-3"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--md-sys-color-secondary-container)',
                    color: 'var(--md-sys-color-on-secondary-container)',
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
            ))}
          </section>
        </main>
      ) : (
        <main className="flex flex-1 flex-col gap-3 px-4 pb-4">
          {/* Permission / Conflict Warnings */}
          {permissions && (!permissions.hasProxy || !permissions.hasAllUrls) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl p-3 text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-warning-container)',
                color: 'var(--md-sys-color-on-warning-container)',
              }}
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Missing Firefox proxy permission</p>
                <p className="mt-0.5 opacity-90">
                  Grant proxy and all-site access in Add-ons Manager so Firefox can route requests.
                </p>
              </div>
            </div>
          )}

          {vpnState.proxyConflictWarning && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl p-3 text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-error-container)',
                color: 'var(--md-sys-color-on-error-container)',
              }}
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <p className="min-w-0 flex-1 break-words">{vpnState.proxyConflictWarning}</p>
            </div>
          )}

          {/* ONE BOLD HERO CONNECTION CARD (M3E Centerpiece) */}
          <section
            aria-live="polite"
            className="rounded-[28px] p-4"
            style={{
              backgroundColor:
                vpnState.status === 'connected'
                  ? 'var(--md-sys-color-surface-container-high)'
                  : vpnState.status === 'kill_switch'
                    ? 'var(--md-sys-color-error-container)'
                    : 'var(--md-sys-color-surface-container)',
            }}
          >
            <div className="flex items-center gap-3.5">
              <ScallopShield
                status={isGuest ? (vpnState.guestShieldActive ? 'connected' : 'disconnected') : vpnState.status}
                size={68}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    className="truncate text-lg font-bold tracking-tight"
                    style={{
                      color:
                        isGuest
                          ? vpnState.guestShieldActive
                            ? 'var(--md-sys-color-tertiary)'
                            : 'var(--md-sys-color-on-surface)'
                          : vpnState.status === 'connected'
                            ? 'var(--md-sys-color-tertiary)'
                            : vpnState.status === 'kill_switch'
                              ? 'var(--md-sys-color-on-error-container)'
                              : 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {heroTitle}
                  </h2>
                  {isGuest && (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      style={{
                        backgroundColor: 'var(--md-sys-color-secondary-container)',
                        color: 'var(--md-sys-color-on-secondary-container)',
                      }}
                    >
                      No VPN Tunnel
                    </span>
                  )}
                  {vpnState.status === 'connected' && (
                    <span
                      className="font-mono-num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--md-sys-color-tertiary-container)',
                        color: 'var(--md-sys-color-on-tertiary-container)',
                      }}
                    >
                      {formatDuration(vpnState.connectedSince, nowMs)}
                    </span>
                  )}
                </div>
                <p
                  className="mt-0.5 break-words text-xs"
                  style={{
                    color:
                      vpnState.status === 'kill_switch'
                        ? 'var(--md-sys-color-on-error-container)'
                        : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {heroSubtitle}
                </p>

                {vpnState.status === 'connected' && vpnState.activeTarget && (
                  <div className="font-mono-num mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className="rounded-lg px-2 py-0.5 font-medium"
                      style={{
                        backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                        color: 'var(--md-sys-color-on-surface)',
                      }}
                    >
                      IP {vpnState.activeTarget.exitIp}
                    </span>
                    <span
                      className="rounded-lg px-2 py-0.5 font-medium"
                      style={{
                        backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                        color: 'var(--md-sys-color-on-surface-variant)',
                      }}
                    >
                      HTTPS :{vpnState.activeTarget.proxyPort}
                    </span>
                    {vpnState.activeTarget.secureCore && (
                      <span
                        className="rounded-lg px-2 py-0.5 font-semibold"
                        style={{
                          backgroundColor: 'var(--md-sys-color-primary-container)',
                          color: 'var(--md-sys-color-on-primary-container)',
                        }}
                      >
                        {vpnState.activeTarget.entryCountry} &rarr; {vpnState.activeTarget.exitCountry}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Primary Shape-Morphing CTA Row */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {isGuest ? (
                <>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleSignIn}
                    data-morphed="false"
                    className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-65"
                    style={{
                      backgroundColor: 'var(--md-sys-color-primary)',
                      color: 'var(--md-sys-color-on-primary)',
                    }}
                  >
                    <span>{signingIn ? 'Opening Proton...' : 'Sign in for VPN Tunnel'}</span>
                    <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleGuestShield(!vpnState.guestShieldActive)}
                    className="m3e-interactive flex min-h-11 items-center justify-center rounded-2xl px-3.5 py-2.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {vpnState.guestShieldActive ? 'Pause Shield' : 'Enable Shield'}
                  </button>
                </>
              ) : vpnState.status === 'connected' ? (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  data-morphed="true"
                  className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                    color: 'var(--md-sys-color-on-surface)',
                  }}
                >
                  <Power size={17} />
                  <span>Disconnect</span>
                </button>
              ) : vpnState.status === 'kill_switch' ? (
                <>
                  <button
                    type="button"
                    onClick={handleReconnect}
                    data-morphed="false"
                    className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-error)',
                      color: 'var(--md-sys-color-on-error)',
                    }}
                  >
                    <RefreshCw size={16} />
                    <span>Reconnect VPN</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="m3e-interactive flex min-h-11 items-center justify-center rounded-2xl px-3.5 py-2.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    Lift block
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={vpnState.status === 'connecting'}
                  onClick={() => handleConnect()}
                  data-morphed={vpnState.status === 'connecting' ? 'true' : 'false'}
                  className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-65"
                  style={{
                    backgroundColor: 'var(--md-sys-color-primary)',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
                >
                  <Power size={17} />
                  <span>
                    {vpnState.status === 'connecting' ? 'Securing tunnel...' : 'Quick Connect'}
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* TAB 1: COUNTRIES & SERVERS */}
          {activeTab === 'countries' ? (
            <section className="flex flex-1 flex-col gap-3" aria-label="Server directory">
              {isGuest && guestPromptServer && (
                <div
                  role="status"
                  className="flex flex-col gap-2 rounded-2xl p-3.5 text-xs"
                  style={{
                    backgroundColor: 'var(--md-sys-color-primary-container)',
                    color: 'var(--md-sys-color-on-primary-container)',
                  }}
                >
                  <p className="font-semibold">
                    Sign in to connect to {guestPromptServer}
                  </p>
                  <p className="opacity-90">
                    Proton&apos;s browser proxy API requires a free or paid Proton session to mint
                    encrypted tunnel credentials. Your Split Tunneling and privacy settings stay
                    saved.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="m3e-interactive rounded-full px-3.5 py-1.5 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--md-sys-color-primary)',
                        color: 'var(--md-sys-color-on-primary)',
                      }}
                    >
                      Sign in with Proton
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuestPromptServer(null)}
                      className="m3e-interactive rounded-full px-3 py-1.5 text-xs font-semibold opacity-85"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Expressive Search Bar */}
              <div className="relative flex items-center">
                <label htmlFor="server-search" className="sr-only">
                  Search country, city, or server
                </label>
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                />
                <input
                  id="server-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search country, city, or server..."
                  className="h-11 w-full rounded-full border border-transparent pl-10 pr-10 text-base sm:text-sm"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-on-surface)',
                  }}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    <X size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Refresh server list"
                    onClick={() => loadServers(true)}
                    className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    <RefreshCw size={14} className={serversLoading ? 'animate-spin' : ''} />
                  </button>
                )}
              </div>

              {/* Shape-Morphing M3E Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Server filters">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'streaming', label: 'Streaming' },
                    { id: 'p2p', label: 'P2P' },
                  ] as const
                ).map((chip) => {
                  const selected = filterMode === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={selected}
                      data-selected={selected ? 'true' : 'false'}
                      onClick={() => setFilterMode(chip.id)}
                      className="m3e-interactive m3e-chip min-h-8 px-3.5 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: selected
                          ? 'var(--md-sys-color-primary-container)'
                          : 'var(--md-sys-color-surface-container-high)',
                        color: selected
                          ? 'var(--md-sys-color-on-primary-container)'
                          : 'var(--md-sys-color-on-surface-variant)',
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-pressed={secureCoreActive}
                  data-selected={secureCoreActive ? 'true' : 'false'}
                  disabled={maxTier < 2}
                  onClick={() => patchSettings({ secureCore: !vpnState.settings.secureCore })}
                  className="m3e-interactive m3e-chip ml-auto flex min-h-8 items-center gap-1.5 px-3 py-1 text-xs font-semibold disabled:opacity-45"
                  style={{
                    backgroundColor: secureCoreActive
                      ? 'var(--md-sys-color-tertiary-container)'
                      : 'var(--md-sys-color-surface-container-high)',
                    color: secureCoreActive
                      ? 'var(--md-sys-color-on-tertiary-container)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <Layers size={13} />
                  <span>Secure Core</span>
                </button>
              </div>

              {/* Recent Connections Quick Strip */}
              {!searchQuery && recentLogicals.length > 0 && (
                <div className="space-y-1.5">
                  <p
                    className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    <Clock size={12} />
                    <span>Recent</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {recentLogicals.map((item) => {
                      const isActive = vpnState.activeTarget?.logicalId === item.ID;
                      return (
                        <button
                          key={item.ID}
                          type="button"
                          onClick={() => handleConnect({ logicalId: item.ID })}
                          className="m3e-interactive flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: isActive
                              ? 'var(--md-sys-color-tertiary-container)'
                              : 'var(--md-sys-color-surface-container-high)',
                            color: isActive
                              ? 'var(--md-sys-color-on-tertiary-container)'
                              : 'var(--md-sys-color-on-surface)',
                          }}
                        >
                          <span className="font-mono-num">{item.Name}</span>
                          {item.City && (
                            <span className="max-w-24 truncate opacity-80">{item.City}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Server List Loading / Error / Empty / Segmented Countries */}
              {serversError ? (
                <div
                  className="rounded-2xl p-4 text-center text-xs"
                  style={{
                    backgroundColor: 'var(--md-sys-color-error-container)',
                    color: 'var(--md-sys-color-on-error-container)',
                  }}
                >
                  <p className="font-semibold">{serversError}</p>
                  <button
                    type="button"
                    onClick={() => loadServers(true)}
                    className="m3e-interactive mt-2 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    Retry
                  </button>
                </div>
              ) : serversLoading && servers.length === 0 ? (
                <div className="space-y-1.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-14 animate-pulse rounded-2xl"
                      style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                    />
                  ))}
                </div>
              ) : countryGroups.length === 0 ? (
                <div
                  className="rounded-2xl p-5 text-center"
                  style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                >
                  <p className="text-sm font-semibold">No matching servers</p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Try clearing your search or switching off filters.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-0.5" role="list" aria-label="Countries">
                  {countryGroups.map((group) => {
                    const expanded = expandedCountry === group.countryCode;
                    const isCountryActive =
                      vpnState.status === 'connected' &&
                      vpnState.activeTarget?.exitCountry === group.countryCode;

                    return (
                      <div
                        key={group.countryCode}
                        role="listitem"
                        className="m3e-segment-item overflow-hidden"
                        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                      >
                        <div className="flex items-center gap-2.5 px-3 py-2.5">
                          <CountryBadge code={group.countryCode} active={isCountryActive} />
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCountry(expanded ? null : group.countryCode)
                            }
                            className="flex min-w-0 flex-1 flex-col text-left"
                          >
                            <span className="truncate text-sm font-semibold">
                              {group.countryName}
                            </span>
                            <span
                              className="font-mono-num flex items-center gap-2 text-[11px]"
                              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                            >
                              <span>
                                {group.serverCount}{' '}
                                {group.serverCount === 1 ? 'server' : 'servers'}
                              </span>
                              <span>{group.lowestLoad}% load</span>
                              {group.hasStreaming && <Play size={10} aria-label="Streaming" />}
                            </span>
                          </button>

                          {group.lockedForFree ? (
                            <span
                              className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                                color: 'var(--md-sys-color-on-surface-variant)',
                              }}
                            >
                              Plus
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={
                                isGuest
                                  ? `Sign in to connect to ${group.countryName}`
                                  : `Connect to ${group.countryName}`
                              }
                              onClick={() => {
                                if (isGuest) {
                                  setGuestPromptServer(group.countryName);
                                } else {
                                  void handleConnect({ country: group.countryCode });
                                }
                              }}
                              className="m3e-interactive min-h-8 rounded-full px-3 py-1 text-xs font-semibold"
                              style={{
                                backgroundColor: isCountryActive
                                  ? 'var(--md-sys-color-tertiary-container)'
                                  : 'var(--md-sys-color-primary-container)',
                                color: isCountryActive
                                  ? 'var(--md-sys-color-on-tertiary-container)'
                                  : 'var(--md-sys-color-on-primary-container)',
                              }}
                            >
                              {isCountryActive ? 'Active' : isGuest ? 'Explore' : 'Connect'}
                            </button>
                          )}

                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${group.countryName} servers`}
                            onClick={() =>
                              setExpandedCountry(expanded ? null : group.countryCode)
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-full"
                            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                          >
                            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </div>

                        {expanded && (
                          <div
                            className="border-t px-3 py-2"
                            style={{
                              borderColor: 'var(--md-sys-color-outline-variant)',
                              backgroundColor: 'var(--md-sys-color-surface-container-low)',
                            }}
                          >
                            <div className="flex flex-col gap-1">
                              {group.logicals.map((logical) => {
                                const locked = logical.Tier > maxTier;
                                const active = vpnState.activeTarget?.logicalId === logical.ID;
                                return (
                                  <div
                                    key={logical.ID}
                                    className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
                                    style={{
                                      backgroundColor: active
                                        ? 'var(--md-sys-color-tertiary-container)'
                                        : 'transparent',
                                    }}
                                  >
                                    <div className="min-w-0">
                                      <p className="font-mono-num truncate text-xs font-semibold">
                                        {logical.Name}
                                        {logical.City ? ` · ${logical.City}` : ''}
                                      </p>
                                      <div className="mt-1 flex items-center gap-2">
                                        <div
                                          className="h-1.5 w-16 overflow-hidden rounded-full"
                                          style={{
                                            backgroundColor:
                                              'var(--md-sys-color-surface-container-highest)',
                                          }}
                                        >
                                          <div
                                            className="h-full rounded-full"
                                            style={{
                                              width: `${Math.min(100, Math.max(5, logical.Load))}%`,
                                              backgroundColor: loadColor(logical.Load),
                                            }}
                                          />
                                        </div>
                                        <span
                                          className="font-mono-num text-[11px]"
                                          style={{
                                            color: 'var(--md-sys-color-on-surface-variant)',
                                          }}
                                        >
                                          {logical.Load}%
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!isGuest && locked}
                                      onClick={() => {
                                        if (isGuest) {
                                          setGuestPromptServer(`${logical.Name}${logical.City ? ` (${logical.City})` : ''}`);
                                        } else {
                                          void handleConnect({ logicalId: logical.ID });
                                        }
                                      }}
                                      className="m3e-interactive min-h-8 shrink-0 rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-45"
                                      style={{
                                        backgroundColor: active
                                          ? 'var(--md-sys-color-tertiary)'
                                          : 'var(--md-sys-color-surface-container-highest)',
                                        color: active
                                          ? 'var(--md-sys-color-on-tertiary)'
                                          : 'var(--md-sys-color-on-surface)',
                                      }}
                                    >
                                      {!isGuest && locked
                                        ? 'Plus'
                                        : active
                                          ? 'Connected'
                                          : isGuest
                                            ? 'Sign in'
                                            : 'Use'}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            /* TAB 2: QUICK PROTECTION CONTROLS */
            <section className="flex flex-1 flex-col gap-3" aria-label="Protection controls">
              {/* One-click Split Tunneling for Current Tab */}
              {currentTabDomain && (
                <div
                  className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                  style={{ backgroundColor: 'var(--md-sys-color-secondary-container)' }}
                >
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold"
                      style={{ color: 'var(--md-sys-color-on-secondary-container)' }}
                    >
                      Current site split tunnel
                    </p>
                    <p
                      className="font-mono-num truncate text-xs opacity-85"
                      style={{ color: 'var(--md-sys-color-on-secondary-container)' }}
                    >
                      {currentTabDomain}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleCurrentDomainSplitTunnel}
                    className="m3e-interactive min-h-9 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: currentDomainInRules
                        ? 'var(--md-sys-color-tertiary)'
                        : 'var(--md-sys-color-primary)',
                      color: currentDomainInRules
                        ? 'var(--md-sys-color-on-tertiary)'
                        : 'var(--md-sys-color-on-primary)',
                    }}
                  >
                    {currentDomainInRules ? 'In list' : 'Exclude site'}
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-0.5">
                {[
                  {
                    key: 'killSwitch',
                    icon: ShieldAlert,
                    title: 'Fail-Closed Kill Switch',
                    desc: 'Block traffic on drop or wake timeout until reconnected.',
                    checked: vpnState.settings.killSwitch,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ killSwitch: v }),
                  },
                  {
                    key: 'webrtc',
                    icon: Wifi,
                    title: 'WebRTC IP Leak Guard',
                    desc: 'Disable non-proxied UDP candidates while connected.',
                    checked: vpnState.settings.webrtcProtection,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ webrtcProtection: v }),
                  },
                  {
                    key: 'autoConnect',
                    icon: Sparkles,
                    title: 'Auto-Connect on Startup',
                    desc: 'Reconnect automatically when Firefox starts.',
                    checked: vpnState.settings.autoConnect,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ autoConnect: v }),
                  },
                  {
                    key: 'secureCore',
                    icon: Layers,
                    title: 'Secure Core Double-Hop',
                    desc:
                      maxTier >= 2
                        ? 'Route via CH, IS, or SE hardened entry nodes (port 443).'
                        : 'Requires Proton VPN Plus plan.',
                    checked: vpnState.settings.secureCore && maxTier >= 2,
                    disabled: maxTier < 2,
                    onChange: (v: boolean) => patchSettings({ secureCore: v }),
                  },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="m3e-segment-item flex items-center justify-between gap-3 px-4 py-3"
                    style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                          color: 'var(--md-sys-color-primary)',
                        }}
                      >
                        <row.icon size={17} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{row.title}</p>
                        <p
                          className="text-xs"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                        >
                          {row.desc}
                        </p>
                      </div>
                    </div>
                    <M3ESwitch
                      checked={row.checked}
                      disabled={row.disabled}
                      label={row.title}
                      onChange={row.onChange}
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleOpenSettings}
                className="m3e-interactive flex min-h-11 items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-high)',
                  color: 'var(--md-sys-color-primary)',
                }}
              >
                <span className="flex items-center gap-2">
                  <Sliders size={16} />
                  <span>Split Tunneling &amp; Firefox DNS Checklist</span>
                </span>
                <ArrowRight size={16} />
              </button>

              {!isFirefoxExtensionRuntime() && (
                <button
                  type="button"
                  onClick={() => sendRuntimeMessage({ type: 'SIMULATE_SLEEP_ERROR' })}
                  className="m3e-interactive flex min-h-10 items-center justify-center gap-2 rounded-2xl px-4 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface-container-low)',
                    color: 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <ShieldAlert size={14} />
                  <span>Simulate Wake-from-Sleep Drop (Test Kill Switch)</span>
                </button>
              )}
            </section>
          )}

          {/* M3E Floating Bottom Pill Navigation */}
          <nav
            aria-label="Primary extension views"
            className="sticky bottom-3 z-30 mx-auto mt-auto flex w-fit items-center gap-1 rounded-full p-1.5 shadow-lg"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            {(
              [
                { id: 'countries', label: 'Servers', icon: Globe },
                { id: 'protection', label: 'Protection', icon: Shield },
              ] as const
            ).map((navItem) => {
              const active = activeTab === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(navItem.id)}
                  className="m3e-interactive flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                  style={{
                    backgroundColor: active ? 'var(--md-sys-color-primary)' : 'transparent',
                    color: active
                      ? 'var(--md-sys-color-on-primary)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <navItem.icon size={15} />
                  <span>{navItem.label}</span>
                </button>
              );
            })}
          </nav>
        </main>
      )}
    </div>
  );
}
