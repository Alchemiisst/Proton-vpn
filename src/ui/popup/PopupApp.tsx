import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  Layers,
  LogOut,
  Moon,
  Play,
  Power,
  Radio,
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
import { getRemainingCooldownMs } from '../../shared/cooldown';
import { readProfiles } from '../../shared/profiles';
import { BUILT_IN_RELAYS, readAllRelays, RELAY_SETUP_HELP } from '../../shared/relays';
import {
  formatPlanLabel,
  getCountryName,
  groupByCountry,
  isLogicalOnline,
  isSecureCoreLogical,
  VPN_FEATURE,
} from '../../shared/serverScore';
import { suggestDomainFromTabUrl } from '../../shared/splitTunnel';
import type {
  ExtensionSettings,
  LogicalServer,
  MaskedIpResult,
  NetShieldLevel,
  PermissionStatus,
  RelayPreset,
  ThemeMode,
  VpnProfile,
  VpnPublicState,
} from '../../shared/types';
import { CountryBadge } from '../components/CountryBadge';
import { M3ESwitch } from '../components/M3ESwitch';
import { ScallopShield } from '../components/ScallopShield';

type PopupTab = 'countries' | 'relays' | 'protection';
type ServerFilter = 'all' | 'free' | 'streaming' | 'p2p';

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

const NETSHIELD_LABELS: Record<NetShieldLevel, string> = {
  0: 'Off',
  1: 'Ads',
  2: 'Trackers',
  3: 'Malware',
};

function nextThemeMode(current: ThemeMode): ThemeMode {
  if (current === 'dark') return 'amoled';
  if (current === 'amoled') return 'light';
  return 'dark';
}

export function PopupApp({ onOpenOptions }: PopupAppProps) {
  const [vpnState, setVpnState] = useState<VpnPublicState | null>(null);
  const [servers, setServers] = useState<LogicalServer[]>([]);
  const [profiles, setProfiles] = useState<VpnProfile[]>([]);
  const [relays, setRelays] = useState<RelayPreset[]>(BUILT_IN_RELAYS);
  const [ipCheckLoading, setIpCheckLoading] = useState(false);
  const [ipCheckResult, setIpCheckResult] = useState<MaskedIpResult | null>(null);
  const [relayBusyId, setRelayBusyId] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [serversLoading, setServersLoading] = useState(false);
  const [serversError, setServersError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<PermissionStatus | null>(null);
  const [activeTab, setActiveTab] = useState<PopupTab>('countries');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ServerFilter>('all');
  const [expandedCountry, setExpandedCountry] = useState<string | null>(null);
  const [currentTabDomain, setCurrentTabDomain] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      const [state, perms, tabUrl, savedProfiles, allRelays] = await Promise.all([
        sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }),
        sendRuntimeMessage<PermissionStatus>({ type: 'CHECK_PERMISSIONS' }),
        getActiveTabUrl(),
        readProfiles(),
        readAllRelays(),
      ]);
      if (!mounted) return;
      setVpnState(state);
      applyThemeAttribute(state.settings.theme, state.settings.accentColor);
      setPermissions(perms);
      setCurrentTabDomain(suggestDomainFromTabUrl(tabUrl));
      setProfiles(savedProfiles);
      setRelays(allRelays);

      if (state.activeTarget?.source === 'relay' && !state.session) {
        setActiveTab('relays');
      }

      if (state.session || state.guestMode) {
        await loadServers(false);
      }

      // The background page may still be restoring the persisted session (it refreshes
      // the 20-minute access token on boot). Never flash the signed-out screen for that.
      if (!state.hydrated) {
        for (let attempt = 0; attempt < 15 && mounted; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          const next = await sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' });
          if (!mounted) return;
          setVpnState(next);
          applyThemeAttribute(next.settings.theme, next.settings.accentColor);
          if (next.hydrated) {
            if (next.session || next.guestMode) {
              await loadServers(false);
            }
            break;
          }
        }
      }
    }

    void bootstrap();
    const unsub = subscribeStateUpdates((next) => {
      setVpnState(next);
      applyThemeAttribute(next.settings.theme, next.settings.accentColor);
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

  const cooldownRemainingMs = vpnState?.session
    ? getRemainingCooldownMs({
        maxTier: vpnState.session.maxTier,
        ignoreServerChangeDelay: vpnState.settings.ignoreServerChangeDelay,
        cooldownStartByTier: vpnState.cooldownStartByTier,
        nowMs,
      })
    : 0;
  const cooldownRemainingSec = Math.ceil(cooldownRemainingMs / 1000);

  useEffect(() => {
    if (vpnState?.status !== 'connected' && cooldownRemainingMs <= 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [vpnState?.status, cooldownRemainingMs > 0]);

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
    setNowMs(Date.now());
  }

  async function handleConnectRelay(relay: RelayPreset) {
    setIpCheckResult(null);
    setRelayBusyId(relay.id);
    try {
      const next = await sendRuntimeMessage<VpnPublicState>({
        type: 'CONNECT_RELAY',
        relay,
      });
      setVpnState(next);
      setNowMs(Date.now());
      if (!next.session) {
        setActiveTab('relays');
      }
    } finally {
      setRelayBusyId(null);
    }
  }

  async function handleVerifyMaskedIp() {
    setIpCheckLoading(true);
    try {
      const result = await sendRuntimeMessage<MaskedIpResult>({
        type: 'CHECK_MASKED_IP',
      });
      setIpCheckResult(result);
    } finally {
      setIpCheckLoading(false);
    }
  }

  async function handleApplyProfile(profile: VpnProfile) {
    setIpCheckResult(null);
    const next = await sendRuntimeMessage<VpnPublicState>({
      type: 'APPLY_PROFILE',
      profile,
    });
    setVpnState(next);
    setNowMs(Date.now());
  }

  async function handleDisconnect() {
    setIpCheckResult(null);
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'DISCONNECT' });
    setVpnState(next);
  }

  async function handleReconnect() {
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'RECONNECT' });
    setVpnState(next);
  }

  async function handleSignOut() {
    // Accidental taps on the compact mobile header must not wipe the saved session.
    if (!confirmSignOut) {
      setConfirmSignOut(true);
      window.setTimeout(() => setConfirmSignOut(false), 4000);
      return;
    }
    setConfirmSignOut(false);
    const next = await sendRuntimeMessage<VpnPublicState>({ type: 'SIGN_OUT' });
    setVpnState(next);
    setServers([]);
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
    applyThemeAttribute(next.settings.theme, next.settings.accentColor);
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
  const isRelayConnected = Boolean(
    vpnState?.status === 'connected' && vpnState?.activeTarget?.source === 'relay',
  );
  const isRelayShell = Boolean(
    !vpnState?.session &&
      !isGuest &&
      (vpnState?.status === 'connected' || vpnState?.status === 'kill_switch'),
  );
  const maxTier = isGuest ? 2 : (vpnState?.session?.maxTier ?? 0);
  const secureCoreActive = Boolean(vpnState?.settings.secureCore && maxTier >= 2);

  const freeCountryCount = useMemo(() => {
    const codes = new Set(
      servers
        .filter(
          (s) =>
            s.Tier === 0 &&
            !isSecureCoreLogical(s) &&
            isLogicalOnline(s) &&
            Boolean(s.ExitCountry),
        )
        .map((s) => s.ExitCountry.toUpperCase()),
    );
    return codes.size;
  }, [servers]);

  const filteredServers = useMemo(() => {
    if (filterMode === 'free') {
      return servers.filter((s) => s.Tier === 0);
    }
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

  const isLight = vpnState.settings.theme === 'light';
  const currentDomainInRules = Boolean(
    currentTabDomain &&
      vpnState.settings.splitTunnel.rules.some((r) => r.domain === currentTabDomain),
  );

  const isGuestTunnel = isGuest && vpnState.status === 'connected';
  const heroTitle = isGuest
    ? isGuestTunnel
      ? 'Free protection active'
      : vpnState.guestShieldActive
        ? 'Guest shield on · no relay yet'
        : 'Guest shield paused'
    : vpnState.status === 'connected'
      ? isRelayConnected
        ? 'Relay Active'
        : 'Protected'
      : vpnState.status === 'connecting'
        ? 'Connecting...'
        : vpnState.status === 'kill_switch'
          ? 'Traffic blocked'
          : vpnState.status === 'error'
            ? 'Connection issue'
            : 'Not protected';

  const heroSubtitle = isGuest
    ? isGuestTunnel && vpnState.activeTarget
      ? `No account needed — all Firefox traffic is routed through ${vpnState.activeTarget.name} (${vpnState.activeTarget.proxyHost}:${vpnState.activeTarget.proxyPort}).`
      : vpnState.guestShieldActive
        ? 'No local relay answered yet. Start Orbot/Tor, Tor Browser, Cloudflare WARP (proxy mode) or an SSH SOCKS tunnel, then tap Connect.'
        : 'Local leak guards are paused and no tunnel is active.'
    : vpnState.status === 'connected' && vpnState.activeTarget
      ? isRelayConnected
        ? `No-account tunnel via ${vpnState.activeTarget.name} (${vpnState.activeTarget.proxyHost}:${vpnState.activeTarget.proxyPort})`
        : `${getCountryName(vpnState.activeTarget.exitCountry)}${vpnState.activeTarget.city ? `, ${vpnState.activeTarget.city}` : ''} · ${vpnState.activeTarget.name}`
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
                ? formatPlanLabel(vpnState.session.planName)
                : isRelayConnected
                  ? 'No-Account Relay Tunnel'
                  : isGuest
                    ? 'Guest Shield (no tunnel)'
                    : 'Firefox MV3 Port'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={`Cycle theme (current: ${vpnState.settings.theme})`}
            onClick={() => patchSettings({ theme: nextThemeMode(vpnState.settings.theme) })}
            className="m3e-interactive flex h-9 w-9 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-high)',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            {isLight ? <Moon size={17} /> : <Sun size={17} />}
          </button>

          {(vpnState.session || isGuest || isRelayShell) && (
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
                aria-label={
                  confirmSignOut
                    ? 'Confirm sign out of Proton'
                    : isGuest
                      ? 'Exit Guest Shield'
                      : isRelayShell
                        ? 'Disconnect Relay'
                        : 'Sign out'
                }
                onClick={isGuest ? handleExitGuestMode : isRelayShell ? handleDisconnect : handleSignOut}
                className={
                  confirmSignOut
                    ? 'm3e-interactive flex h-9 items-center justify-center rounded-full px-2.5 text-[11px] font-semibold'
                    : 'm3e-interactive flex h-9 w-9 items-center justify-center rounded-full'
                }
                style={{
                  backgroundColor: confirmSignOut
                    ? 'var(--md-sys-color-error-container)'
                    : 'var(--md-sys-color-surface-container-high)',
                  color: confirmSignOut
                    ? 'var(--md-sys-color-on-error-container)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                {confirmSignOut ? <span>Sign out?</span> : <LogOut size={17} />}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Signed-Out Expressive Welcome View */}
      {!vpnState.hydrated ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <ScallopShield status="connecting" size={72} />
          <p className="text-sm font-semibold">Restoring your Proton session...</p>
          <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            Checking the saved sign-in so you do not have to log in again.
          </p>
        </main>
      ) : !vpnState.session && !isGuest && !isRelayShell ? (
        <main className="flex flex-1 flex-col justify-between gap-4 px-4 pb-5 pt-2">
          <section
            className="flex flex-col items-center gap-4 rounded-[28px] p-5 text-center"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
          >
            <ScallopShield status="disconnected" size={78} />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight">Private Firefox Browsing</h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Sign in with a free ($0) Proton account for built-in cloud servers and IP masking,
                or tap a built-in No-Account Relay below with zero manual setup.
              </p>
            </div>

            <div className="mt-0.5 flex w-full flex-col gap-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="m3e-interactive m3e-hero-cta flex min-h-11 w-full items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <span>{signingIn ? 'Opening Proton Account...' : 'Sign in with Proton'}</span>
                <ArrowRight size={17} />
              </button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href="https://account.proton.me/signup?plan=free"
                  target="_blank"
                  rel="noreferrer"
                  className="m3e-interactive flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-tertiary-container)',
                    color: 'var(--md-sys-color-on-tertiary-container)',
                  }}
                >
                  <span>Free Proton ($0)</span>
                  <ExternalLink size={13} />
                </a>

                <button
                  type="button"
                  onClick={handleEnterGuestMode}
                  className="m3e-interactive flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-secondary-container)',
                    color: 'var(--md-sys-color-on-secondary-container)',
                  }}
                >
                  <UserRound size={14} />
                  <span>Use free (no account)</span>
                </button>
              </div>
            </div>
          </section>

          {vpnState.sessionExpired && (
            <div
              role="alert"
              data-testid="session-expired-banner"
              className="flex items-start gap-2 rounded-2xl p-3 text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-warning-container)',
                color: 'var(--md-sys-color-on-warning-container)',
              }}
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Session expired</p>
                <p className="mt-0.5 opacity-90">
                  Proton invalidated the saved sign-in, so VPN servers need one fresh sign-in.
                  Tap <span className="font-semibold">Sign in with Proton</span> below. Guest
                  Shield and built-in relays keep working without an account.
                </p>
              </div>
            </div>
          )}

          {/* Relay failure feedback (e.g. Tor/Orbot not running yet) */}
          {vpnState.lastError && (
            <div
              role="alert"
              className="rounded-2xl p-3 text-xs"
              style={{
                backgroundColor: 'var(--md-sys-color-error-container)',
                color: 'var(--md-sys-color-on-error-container)',
              }}
            >
              <p className="flex items-start gap-2 font-semibold">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span className="min-w-0 break-words">{vpnState.lastError}</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <a
                  href="https://account.proton.me/signup?plan=free"
                  target="_blank"
                  rel="noreferrer"
                  className="m3e-interactive inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface)',
                    color: 'var(--md-sys-color-on-error-container)',
                  }}
                >
                  <span>Free Proton ($0)</span>
                  <ExternalLink size={11} />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveTab('relays')}
                  className="m3e-interactive inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--md-sys-color-surface)',
                    color: 'var(--md-sys-color-on-error-container)',
                  }}
                >
                  <Radio size={11} />
                  <span>Relay help</span>
                </button>
              </div>
            </div>
          )}

          {/* One-Tap Built-In No-Account Relays */}
          <section className="space-y-1.5" aria-label="Built-in No-Account Relays">
            <div className="flex items-center justify-between px-1">
              <p
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                <Radio size={12} />
                <span>Built-In Free Relays (No Account)</span>
              </p>
              <button
                type="button"
                onClick={handleOpenSettings}
                className="text-[11px] font-semibold underline"
                style={{ color: 'var(--md-sys-color-primary)' }}
              >
                Custom
              </button>
            </div>
            <div className="flex flex-col gap-0.5">
              {relays.slice(0, 4).map((relay) => (
                <button
                  key={relay.id}
                  type="button"
                  disabled={relayBusyId !== null}
                  onClick={() => handleConnectRelay(relay)}
                  className="m3e-segment-item m3e-interactive flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left disabled:opacity-60"
                  style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">{relay.name}</span>
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: 'var(--md-sys-color-tertiary-container)',
                          color: 'var(--md-sys-color-on-tertiary-container)',
                        }}
                      >
                        {relay.badge}
                      </span>
                    </div>
                    <p
                      className="font-mono-num truncate text-[11px]"
                      style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                    >
                      {relay.proxyType.toUpperCase()} {relay.host}:{relay.port}
                      {relay.proxyDNS ? ' · Remote DNS' : ''}
                    </p>
                  </div>
                  <span
                    className="flex h-8 shrink-0 items-center rounded-full px-3 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-primary-container)',
                      color: 'var(--md-sys-color-on-primary-container)',
                    }}
                  >
                    {relayBusyId === relay.id ? 'Testing...' : 'Connect'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </main>
      ) : (
        <main className="flex flex-1 flex-col gap-3 px-4 pb-4">
          {/* Honest guest label: relay tunnel vs. leak-guards-only (4.6) */}
          {isGuest && !isGuestTunnel && (
            <div
              role="status"
              data-testid="guest-unencrypted-badge"
              className="flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--md-sys-color-warning-container)',
                color: 'var(--md-sys-color-on-warning-container)',
              }}
            >
              <AlertTriangle size={15} className="shrink-0" />
              <span>No relay connected · IP not masked yet</span>
            </div>
          )}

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

          {/* ONE BOLD HERO CONNECTION CARD */}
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
                status={isGuest ? 'disconnected' : vpnState.status}
                size={68}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    className="truncate text-lg font-bold tracking-tight"
                    style={{
                      color:
                        isGuest
                          ? 'var(--md-sys-color-warning)'
                          : vpnState.status === 'connected'
                            ? 'var(--md-sys-color-tertiary)'
                            : vpnState.status === 'kill_switch'
                              ? 'var(--md-sys-color-on-error-container)'
                              : 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {heroTitle}
                  </h2>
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
                  <>
                    <div className="font-mono-num mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span
                        className="rounded-lg px-2 py-0.5 font-medium"
                        style={{
                          backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                          color: 'var(--md-sys-color-on-surface)',
                        }}
                      >
                        {isRelayConnected
                          ? `${(vpnState.activeTarget.proxyType ?? 'socks').toUpperCase()} :${vpnState.activeTarget.proxyPort}`
                          : `IP ${vpnState.activeTarget.exitIp}`}
                      </span>
                      <span
                        className="rounded-lg px-2 py-0.5 font-medium"
                        style={{
                          backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                          color: 'var(--md-sys-color-on-surface-variant)',
                        }}
                      >
                        {isRelayConnected
                          ? vpnState.activeTarget.proxyDNS
                            ? 'Remote DNS'
                            : 'Proxy'
                          : `HTTPS :${vpnState.activeTarget.proxyPort}`}
                      </span>
                      <button
                        type="button"
                        disabled={ipCheckLoading}
                        onClick={handleVerifyMaskedIp}
                        className="m3e-interactive rounded-lg px-2 py-0.5 font-semibold disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--md-sys-color-tertiary-container)',
                          color: 'var(--md-sys-color-on-tertiary-container)',
                        }}
                      >
                        {ipCheckLoading ? 'Checking IP...' : 'Verify IP'}
                      </button>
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
                    {/* 4.2 Persistent exit-node DNS note while connected */}
                    <p
                      className="mt-1.5 text-[11px]"
                      style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                    >
                      {isRelayConnected && vpnState.activeTarget.proxyDNS
                        ? 'DNS and IP are routed through the active SOCKS5 relay'
                        : 'DNS is resolved at the exit node'}
                    </p>
                    {ipCheckResult && (
                      <div
                        role="status"
                        className="mt-2 rounded-xl px-2.5 py-2 text-[11px]"
                        style={{
                          backgroundColor: ipCheckResult.ok
                            ? 'var(--md-sys-color-tertiary-container)'
                            : 'var(--md-sys-color-error-container)',
                          color: ipCheckResult.ok
                            ? 'var(--md-sys-color-on-tertiary-container)'
                            : 'var(--md-sys-color-on-error-container)',
                        }}
                      >
                        {ipCheckResult.ok ? (
                          <p className="font-mono-num flex items-center gap-1.5 font-semibold">
                            <CheckCircle2 size={13} className="shrink-0" />
                            <span>
                              Masked IP: {ipCheckResult.ip}
                              {ipCheckResult.country ? ` (${ipCheckResult.country})` : ''} ·{' '}
                              {ipCheckResult.latencyMs}ms
                            </span>
                          </p>
                        ) : (
                          <div className="space-y-0.5">
                            <p className="font-semibold">Tunnel unreachable: {ipCheckResult.error}</p>
                            {ipCheckResult.hint && <p className="opacity-90">{ipCheckResult.hint}</p>}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* 4.4 Cooldown countdown when ignoreServerChangeDelay is disabled */}
                {cooldownRemainingSec > 0 && (
                  <p
                    role="status"
                    className="font-mono-num mt-1.5 text-xs font-semibold"
                    style={{ color: 'var(--md-sys-color-warning)' }}
                  >
                    Server switch cooldown: {cooldownRemainingSec}s
                  </p>
                )}
              </div>
            </div>

            {/* Primary Shape-Morphing CTA Row */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {isGuest ? (
                <>
                  {/* Single sign-in upsell button (4.6) */}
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
                    <span>{signingIn ? 'Opening Proton...' : 'Sign in with Proton'}</span>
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
                    disabled={cooldownRemainingSec > 0}
                    onClick={handleReconnect}
                    data-morphed="false"
                    className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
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
                  disabled={vpnState.status === 'connecting' || cooldownRemainingSec > 0}
                  onClick={() => handleConnect()}
                  data-morphed={vpnState.status === 'connecting' ? 'true' : 'false'}
                  className="m3e-interactive m3e-hero-cta flex min-h-11 flex-1 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-55"
                  style={{
                    backgroundColor: 'var(--md-sys-color-primary)',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
                >
                  <Power size={17} />
                  <span>
                    {cooldownRemainingSec > 0
                      ? `Wait ${cooldownRemainingSec}s`
                      : vpnState.status === 'connecting'
                        ? 'Securing tunnel...'
                        : 'Quick Connect'}
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* TAB 1: COUNTRIES, PROFILES & SERVERS */}
          {activeTab === 'countries' && (
            <section className="flex flex-1 flex-col gap-3" aria-label="Server directory">
              {/* Saved Profiles One-Click Strip (4.3) */}
              {!isGuest && profiles.length > 0 && (
                <div className="space-y-1.5">
                  <p
                    className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    <Bookmark size={12} />
                    <span>Profiles</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {profiles.map((profile) => (
                      <button
                        key={profile.id}
                        type="button"
                        disabled={cooldownRemainingSec > 0}
                        onClick={() => handleApplyProfile(profile)}
                        className="m3e-interactive flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-45"
                        style={{
                          backgroundColor: 'var(--md-sys-color-primary-container)',
                          color: 'var(--md-sys-color-on-primary-container)',
                        }}
                      >
                        <span className="max-w-32 truncate">{profile.name}</span>
                        {profile.country && (
                          <span className="font-mono-num opacity-80">{profile.country}</span>
                        )}
                      </button>
                    ))}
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
                    {
                      id: 'free',
                      label: freeCountryCount > 0 ? `Free (${freeCountryCount})` : 'Free',
                    },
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
              {!isGuest && !searchQuery && recentLogicals.length > 0 && (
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
                          disabled={cooldownRemainingSec > 0 && !isActive}
                          onClick={() => handleConnect({ logicalId: item.ID })}
                          className="m3e-interactive flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-45"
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
              ) : servers.length === 0 ? (
                <div
                  className="rounded-2xl p-5 text-center"
                  style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                >
                  <p className="text-sm font-semibold">No servers loaded yet</p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {vpnState.session
                      ? 'Fetch the Proton server list again.'
                      : 'Sign in with a free Proton account ($0) to unlock cloud servers.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => loadServers(true)}
                    className="m3e-interactive mt-2.5 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-primary-container)',
                      color: 'var(--md-sys-color-on-primary-container)',
                    }}
                  >
                    <RefreshCw size={13} className={serversLoading ? 'animate-spin' : ''} />
                    <span>Refresh servers</span>
                  </button>
                </div>
              ) : countryGroups.length === 0 ? (
                <div
                  className="rounded-2xl p-5 text-center"
                  style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
                >
                  <p className="text-sm font-semibold">
                    {filterMode === 'free'
                      ? 'No free servers available right now'
                      : 'No matching servers'}
                  </p>
                  <p className="mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {filterMode !== 'all'
                      ? 'This filter hid every server. Show all servers, or pick a built-in relay instead.'
                      : 'Clear your search, or pick a built-in relay from the Relays tab.'}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                    {(filterMode !== 'all' || searchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMode('all');
                          setSearchQuery('');
                        }}
                        className="m3e-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--md-sys-color-primary-container)',
                          color: 'var(--md-sys-color-on-primary-container)',
                        }}
                      >
                        <span>Show all servers</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('relays')}
                      className="m3e-interactive inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--md-sys-color-surface-container-high)',
                        color: 'var(--md-sys-color-on-surface)',
                      }}
                    >
                      <Radio size={13} />
                      <span>Free relays</span>
                    </button>
                  </div>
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

                          {isGuest ? (
                            <span
                              className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                                color: 'var(--md-sys-color-on-surface-variant)',
                              }}
                            >
                              Preview
                            </span>
                          ) : group.lockedForFree ? (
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
                              disabled={cooldownRemainingSec > 0 && !isCountryActive}
                              aria-label={`Connect to ${group.countryName}`}
                              onClick={() => handleConnect({ country: group.countryCode })}
                              className="m3e-interactive min-h-8 rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-45"
                              style={{
                                backgroundColor: isCountryActive
                                  ? 'var(--md-sys-color-tertiary-container)'
                                  : 'var(--md-sys-color-primary-container)',
                                color: isCountryActive
                                  ? 'var(--md-sys-color-on-tertiary-container)'
                                  : 'var(--md-sys-color-on-primary-container)',
                              }}
                            >
                              {isCountryActive
                                ? 'Active'
                                : cooldownRemainingSec > 0
                                  ? `${cooldownRemainingSec}s`
                                  : 'Connect'}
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
                                const logicalLoad = logical.Load ?? 0;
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
                                              width: `${Math.min(100, Math.max(5, logicalLoad))}%`,
                                              backgroundColor: loadColor(logicalLoad),
                                            }}
                                          />
                                        </div>
                                        <span
                                          className="font-mono-num text-[11px]"
                                          style={{
                                            color: 'var(--md-sys-color-on-surface-variant)',
                                          }}
                                        >
                                          {logicalLoad}%
                                        </span>
                                      </div>
                                    </div>
                                    {!isGuest && (
                                      <button
                                        type="button"
                                        disabled={locked || (cooldownRemainingSec > 0 && !active)}
                                        onClick={() => handleConnect({ logicalId: logical.ID })}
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
                                        {locked
                                          ? 'Plus'
                                          : active
                                            ? 'Connected'
                                            : cooldownRemainingSec > 0
                                              ? `${cooldownRemainingSec}s`
                                              : 'Use'}
                                      </button>
                                    )}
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
          )}

          {/* TAB 3: QUICK PROTECTION CONTROLS */}
          {activeTab === 'protection' && (
            <section className="flex flex-1 flex-col gap-3" aria-label="Protection controls">
              {/* NetShield (browser) Quick Control (4.1) */}
              <div
                className="rounded-2xl p-3.5"
                style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">NetShield (browser)</p>
                    <p className="text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      Local Firefox DNR blocking
                    </p>
                  </div>
                  <span
                    className="font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: 'var(--md-sys-color-surface-container-highest)',
                      color: 'var(--md-sys-color-primary)',
                    }}
                  >
                    {vpnState.netshieldStats.total} blocked
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-1" role="group" aria-label="NetShield browser level">
                  {([0, 1, 2, 3] as const).map((lvl) => {
                    const active = vpnState.settings.netshieldLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={active}
                        onClick={() => patchSettings({ netshieldLevel: lvl })}
                        className="m3e-interactive min-h-8 rounded-xl px-1.5 py-1 text-[11px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? 'var(--md-sys-color-primary)'
                            : 'var(--md-sys-color-surface-container-high)',
                          color: active
                            ? 'var(--md-sys-color-on-primary)'
                            : 'var(--md-sys-color-on-surface-variant)',
                        }}
                      >
                        {NETSHIELD_LABELS[lvl]}
                      </button>
                    );
                  })}
                </div>
              </div>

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
                    desc: 'Disable non-proxied UDP candidates while protected.',
                    checked: vpnState.settings.webrtcProtection,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ webrtcProtection: v }),
                  },
                  {
                    key: 'ignoreDelay',
                    icon: Clock,
                    title: 'Skip Server-Change Delay',
                    desc: 'Switch free servers immediately without client cooldown.',
                    checked: vpnState.settings.ignoreServerChangeDelay,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ ignoreServerChangeDelay: v }),
                  },
                  {
                    key: 'autoConnect',
                    icon: Sparkles,
                    title: 'Start on Browser Launch',
                    desc: 'Reconnect to your last node the moment Firefox opens.',
                    checked: vpnState.settings.autoConnect,
                    disabled: false,
                    onChange: (v: boolean) => patchSettings({ autoConnect: v }),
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
                  <span>Profiles, DNS Test, NetShield &amp; Themes</span>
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

          {/* TAB 2: BUILT-IN FREE RELAYS & CUSTOM PROXIES (NO ACCOUNT) */}
          {activeTab === 'relays' && (
            <section className="flex flex-1 flex-col gap-3" aria-label="No-account free relays">
              <div
                className="rounded-2xl p-3 text-xs"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-high)',
                  color: 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                <p className="font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Built-In No-Account Relays (IP &amp; DNS Masking)
                </p>
                <p className="mt-1">
                  Tap any built-in relay below to route Firefox with remote DNS (`proxyDNS: true`),
                  WebRTC guard, NetShield, and Split Tunneling. No manual host/port setup required.
                  Each relay is verified end-to-end, and if its local service is not running yet
                  Firefox is switched back to a direct connection instead of being blocked.
                </p>
              </div>

              {vpnState.lastError && (
                <div
                  role="alert"
                  className="rounded-2xl p-3 text-xs"
                  style={{
                    backgroundColor: 'var(--md-sys-color-error-container)',
                    color: 'var(--md-sys-color-on-error-container)',
                  }}
                >
                  <p className="flex items-start gap-2 font-semibold">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 break-words">{vpnState.lastError}</span>
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-1">
                {relays.map((relay) => {
                  const active =
                    vpnState.status === 'connected' &&
                    vpnState.activeTarget?.source === 'relay' &&
                    vpnState.activeTarget.relayId === relay.id;
                  return (
                    <div
                      key={relay.id}
                      className="m3e-segment-item flex items-center justify-between gap-2.5 px-3.5 py-3"
                      style={{
                        backgroundColor: active
                          ? 'var(--md-sys-color-tertiary-container)'
                          : 'var(--md-sys-color-surface-container-low)',
                        color: active
                          ? 'var(--md-sys-color-on-tertiary-container)'
                          : 'var(--md-sys-color-on-surface)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">{relay.name}</span>
                          <span
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: active
                                ? 'var(--md-sys-color-surface)'
                                : 'var(--md-sys-color-secondary-container)',
                              color: active
                                ? 'var(--md-sys-color-on-surface)'
                                : 'var(--md-sys-color-on-secondary-container)',
                            }}
                          >
                            {relay.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] opacity-85">{relay.description}</p>
                        <p className="font-mono-num mt-0.5 text-[11px] opacity-75">
                          {relay.proxyType.toUpperCase()} {relay.host}:{relay.port}
                          {relay.proxyDNS ? ' · Remote DNS' : ''}
                        </p>
                        {!active && RELAY_SETUP_HELP[relay.id] && (
                          <a
                            href={RELAY_SETUP_HELP[relay.id].url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold underline"
                            style={{ color: 'var(--md-sys-color-primary)' }}
                          >
                            <span>{RELAY_SETUP_HELP[relay.id].label}</span>
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={relayBusyId !== null}
                        onClick={() => (active ? handleDisconnect() : handleConnectRelay(relay))}
                        className="m3e-interactive flex min-h-9 shrink-0 items-center justify-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
                        style={{
                          backgroundColor: active
                            ? 'var(--md-sys-color-surface)'
                            : 'var(--md-sys-color-primary)',
                          color: active
                            ? 'var(--md-sys-color-on-surface)'
                            : 'var(--md-sys-color-on-primary)',
                        }}
                      >
                        {active
                          ? 'Disconnect'
                          : relayBusyId === relay.id
                            ? 'Testing...'
                            : 'Connect'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleOpenSettings}
                className="m3e-interactive flex min-h-10 items-center justify-between rounded-2xl px-4 py-2.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--md-sys-color-surface-container-high)',
                  color: 'var(--md-sys-color-primary)',
                }}
              >
                <span className="flex items-center gap-2">
                  <Sliders size={15} />
                  <span>Add Custom HTTPS / SOCKS5 Proxy in Options</span>
                </span>
                <ArrowRight size={15} />
              </button>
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
                { id: 'relays', label: 'Relays', icon: Radio },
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
