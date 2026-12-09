import { ALARM_NAMES, LOADS_REFRESH_INTERVAL_MINUTES } from '../config';
import { getRemainingCooldownMs, recordServerSwitchCooldown } from '../shared/cooldown';
import {
  buildRelayUnreachableHint,
  readRelayCredentialsMap,
  readAllRelays,
  relayToProxyTarget,
  saveRelayCredentials,
  verifyMaskedIp,
} from '../shared/relays';
import { pickFastestTarget, toProxyTarget } from '../shared/serverScore';
import { readStored, writeStored } from '../shared/storage';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type ForkPayload,
  type ForkRelayResult,
  type LogicalServer,
  type MaskedIpResult,
  type ProtonSession,
  type ProxyTarget,
  type RelayCredentials,
  type RelayPreset,
  type RuntimeMessage,
  type VpnProfile,
  type VpnPublicState,
  type VpnStatus,
} from '../shared/types';
import {
  clearSessionExpiredNotice,
  consumeFork,
  createAuthorizeUrl,
  readSession,
  readSessionExpiredNotice,
  refreshSession,
  revokeRemoteSession,
} from './authService';
import {
  applyNetshieldLevel,
  getNetshieldStats,
  recordNetshieldMatch,
  resetNetshieldStats,
} from './netshieldService';
import {
  applyPrivacyProtections,
  checkExtensionPermissions,
  detectProxyConflict,
} from './privacyGuard';
import {
  clearLogicalsCache,
  fetchLogicalServers,
  fetchPublicLogicalServers,
  readCachedLogicals,
  refreshServerLoads,
} from './serverService';
import {
  clearProxyCredentials,
  getCachedCredentialsSync,
  getOrFetchProxyCredentials,
  hydrateCredentials,
} from './tokenService';

const STATE_STORAGE_KEY = 'proton_vpn_state_v1';
const MAX_RECENTS = 6;

/** Messages that mutate or read live session state and therefore require hydration first. */
const HYDRATION_AWARE_MESSAGES: ReadonlySet<RuntimeMessage['type']> = new Set([
  'CONNECT',
  'CONNECT_RELAY',
  'DISCONNECT',
  'RECONNECT',
  'GET_SERVERS',
  'CHECK_MASKED_IP',
  'APPLY_PROFILE',
  'TOGGLE_GUEST_SHIELD',
  'UPDATE_SETTINGS',
  'SIGN_OUT',
]);

interface PersistedState {
  status: VpnStatus;
  guestMode: boolean;
  guestShieldActive: boolean;
  activeTarget: ProxyTarget | null;
  lastTarget: ProxyTarget | null;
  connectedSince: number | null;
  settings: ExtensionSettings;
  recentLogicalIds: string[];
  wasProtectedBeforeError: boolean;
  lastError: string | null;
  cooldownStartByTier?: Record<string, number>;
}

export interface StateMachineDeps {
  fetchImpl?: typeof fetch;
  openTab?: (url: string) => Promise<void>;
  notify?: (title: string, message: string) => Promise<void>;
  updateActionBadge?: (status: VpnStatus, countryCode?: string, guestShield?: boolean) => Promise<void>;
  /**
   * Optional live tunnel probe through the active proxy.onRequest route.
   * Supplied by the background entrypoint; omitted in unit tests.
   */
  probeRelay?: (target: ProxyTarget) => Promise<MaskedIpResult>;
}

function getBrowser(): typeof browser | undefined {
  return (globalThis as { browser?: typeof browser }).browser;
}

async function defaultOpenTab(url: string): Promise<void> {
  const b = getBrowser();
  if (b?.tabs?.create) {
    await b.tabs.create({ url });
  }
}

async function defaultNotify(title: string, message: string): Promise<void> {
  const b = getBrowser();
  if (!b?.notifications?.create) return;
  try {
    await b.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title,
      message,
    });
  } catch {
    // Non-fatal on platforms without notification permission
  }
}

async function defaultUpdateActionBadge(
  status: VpnStatus,
  countryCode?: string,
  guestShield = false,
): Promise<void> {
  const b = getBrowser();
  if (!b?.action) return;

  try {
    if (status === 'connected') {
      await b.action.setBadgeText({ text: countryCode ?? 'ON' });
      await b.action.setBadgeBackgroundColor({ color: '#0E4F39' });
      await b.action.setBadgeTextColor?.({ color: '#C7F9E5' });
      await b.action.setIcon({ path: 'icons/state-connected.svg' });
    } else if (status === 'kill_switch') {
      await b.action.setBadgeText({ text: 'BLK' });
      await b.action.setBadgeBackgroundColor({ color: '#7A1C1C' });
      await b.action.setBadgeTextColor?.({ color: '#FFDAD6' });
      await b.action.setIcon({ path: 'icons/state-blocked.svg' });
    } else if (status === 'connecting') {
      await b.action.setBadgeText({ text: '...' });
      await b.action.setBadgeBackgroundColor({ color: '#4930B8' });
      await b.action.setBadgeTextColor?.({ color: '#EFEAFF' });
      await b.action.setIcon({ path: 'icons/state-idle.svg' });
    } else if (guestShield) {
      await b.action.setBadgeText({ text: 'GST' });
      await b.action.setBadgeBackgroundColor({ color: '#4B380B' });
      await b.action.setBadgeTextColor?.({ color: '#FEF0C7' });
      await b.action.setIcon({ path: 'icons/state-idle.svg' });
    } else {
      await b.action.setBadgeText({ text: '' });
      await b.action.setIcon({ path: 'icons/state-idle.svg' });
    }
  } catch {
    // Some Android Firefox builds ignore SVG action icons; fallback cleanly
  }
}

function mergeSettings(raw: Partial<ExtensionSettings> | undefined): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    splitTunnel: {
      ...DEFAULT_SETTINGS.splitTunnel,
      ...(raw?.splitTunnel ?? {}),
      rules: Array.isArray(raw?.splitTunnel?.rules) ? raw.splitTunnel.rules : [],
    },
  };
}

export function createVpnStateMachine(deps: StateMachineDeps = {}) {
  const openTab = deps.openTab ?? defaultOpenTab;
  const notify = deps.notify ?? defaultNotify;
  const updateActionBadge = deps.updateActionBadge ?? defaultUpdateActionBadge;

  let session: ProtonSession | null = null;
  let status: VpnStatus = 'logged_out';
  let guestMode = false;
  let guestShieldActive = false;
  /** Status written by the *previous* browser session, used by start-at-launch. */
  let persistedStatus: VpnStatus | null = null;
  let activeTarget: ProxyTarget | null = null;
  let lastTarget: ProxyTarget | null = null;
  let relayCredentialsCache: Record<string, RelayCredentials> = {};
  let connectedSince: number | null = null;
  let lastError: string | null = null;
  let settings: ExtensionSettings = mergeSettings(undefined);
  let recentLogicalIds: string[] = [];
  let proxyConflictWarning: string | null = null;
  let wasProtectedBeforeError = false;
  let cooldownStartByTier: Record<string, number> = {};
  let hydratedOnce = false;
  let sessionExpired = false;

  async function persist(): Promise<void> {
    const payload: PersistedState = {
      status,
      guestMode,
      guestShieldActive,
      activeTarget,
      lastTarget,
      connectedSince,
      settings,
      recentLogicalIds,
      wasProtectedBeforeError,
      lastError,
      cooldownStartByTier,
    };
    await writeStored(STATE_STORAGE_KEY, payload, 'local');
  }

  function getPublicState(): VpnPublicState {
    const creds = getCachedCredentialsSync();
    return {
      status,
      session: session
        ? {
            uid: session.uid,
            username: session.username,
            planName: session.planName,
            maxTier: session.maxTier,
          }
        : null,
      guestMode,
      guestShieldActive,
      activeTarget,
      lastTarget,
      lastError,
      connectedSince,
      credentialsExpiresAt: creds?.expiresAt ?? null,
      settings,
      recentLogicalIds,
      proxyConflictWarning,
      wasProtectedBeforeError,
      netshieldStats: getNetshieldStats(),
      cooldownStartByTier: { ...cooldownStartByTier },
      hydrated: hydratedOnce,
      sessionExpired,
    };
  }

  function getEngineSnapshot() {
    return {
      status,
      activeTarget,
      settings,
    };
  }

  function broadcastState(): void {
    const b = getBrowser();
    if (b?.runtime?.sendMessage) {
      b.runtime.sendMessage({ type: 'STATE_UPDATED', state: getPublicState() }).catch(() => undefined);
    }
  }

  async function syncVisuals(): Promise<void> {
    const privacyActive = status === 'connected' || (!session && guestMode && guestShieldActive);
    await updateActionBadge(status, activeTarget?.exitCountry, !session && guestMode && guestShieldActive);
    await applyPrivacyProtections(privacyActive, settings);
    await applyNetshieldLevel(settings.netshieldLevel);
    broadcastState();
  }

  function recordRecent(logicalId: string): void {
    recentLogicalIds = [
      logicalId,
      ...recentLogicalIds.filter((id) => id !== logicalId),
    ].slice(0, MAX_RECENTS);
  }

  let hydrationInFlight: Promise<VpnPublicState> | null = null;

  function hydrate(): Promise<VpnPublicState> {
    // Concurrent callers (startup event, onInstalled, popup GET_STATE) must not
    // interleave and clobber an in-progress connection.
    hydrationInFlight ??= (async () => {
      await hydrateInternal();
      hydratedOnce = true;
      const state = getPublicState();
      // Tell any already-open popup that restoring finished, so it never stays on
      // the signed-out welcome screen just because it asked too early.
      broadcastState();
      return state;
    })().finally(() => {
      hydrationInFlight = null;
    });
    return hydrationInFlight;
  }

  /** Retry a session restore that failed for a transient reason (offline boot, 5xx, 429). */
  function scheduleSessionRetry(): void {
    const b = getBrowser();
    if (!b?.alarms) return;
    b.alarms.create(ALARM_NAMES.RENEW_CREDENTIALS, { when: Date.now() + 15_000 });
  }

  async function hydrateInternal(): Promise<VpnPublicState> {
    // Hydrate order: session first (credentials, relay auth & access token), then local
    await hydrateCredentials();
    relayCredentialsCache = await readRelayCredentialsMap();
    const storedSession = await readSession();
    const [storedState, conflict] = await Promise.all([
      readStored<PersistedState>(STATE_STORAGE_KEY, 'local'),
      detectProxyConflict(),
    ]);

    session = storedSession;
    persistedStatus = storedState?.status ?? null;
    sessionExpired = storedSession ? false : Boolean(await readSessionExpiredNotice());
    proxyConflictWarning = conflict;
    settings = mergeSettings(storedState?.settings);
    recentLogicalIds = Array.isArray(storedState?.recentLogicalIds)
      ? storedState.recentLogicalIds
      : [];
    lastTarget = storedState?.lastTarget ?? null;
    wasProtectedBeforeError = storedState?.wasProtectedBeforeError ?? false;
    cooldownStartByTier =
      storedState?.cooldownStartByTier && typeof storedState.cooldownStartByTier === 'object'
        ? { ...storedState.cooldownStartByTier }
        : {};

    const wasRelayConnected =
      storedState?.status === 'connected' && storedState.activeTarget?.source === 'relay';

    const shouldMaintainProtection =
      storedState?.status === 'connected' ||
      storedState?.status === 'kill_switch' ||
      wasProtectedBeforeError;

    // Built-in or custom no-account relay active across browser restart
    if (wasRelayConnected && storedState?.activeTarget) {
      const relayTarget = storedState.activeTarget;
      if (relayTarget.requiresAuth) {
        const hasCreds = Boolean(relayTarget.relayId && relayCredentialsCache[relayTarget.relayId]);
        if (!hasCreds) {
          // Credentials live in storage.session only, so they never survive a restart.
          guestMode = false;
          guestShieldActive = false;
          activeTarget = null;
          connectedSince = null;
          wasProtectedBeforeError = settings.killSwitch;
          status = settings.killSwitch ? 'kill_switch' : session ? 'disconnected' : 'logged_out';
          lastError = settings.killSwitch
            ? 'Custom proxy credentials expired after restart. Kill Switch is blocking traffic.'
            : 'Custom proxy credentials expired after restart. Re-enter them in Options to reconnect.';
          await persist();
          await syncVisuals();
          return getPublicState();
        }
      }

      guestMode = Boolean(storedState.guestMode);
      guestShieldActive = guestMode;
      status = 'connected';
      activeTarget = relayTarget;
      connectedSince = storedState.connectedSince ?? Date.now();
      wasProtectedBeforeError = true;
      lastError = null;
      await persist();
      await syncVisuals();

      // The local daemon may have stopped while Firefox was closed: verify in the
      // background so a stale relay can never black-hole the first page load.
      if (!relayTarget.requiresAuth) {
        void probeActiveRelay().catch(() => undefined);
      }

      return getPublicState();
    }

    // On browser restart with refreshToken in local but no accessToken in session,
    // refresh BEFORE any proxy decision; if refresh fails while previously protected, enter kill_switch.
    if (session && !session.accessToken) {
      try {
        const refreshed = await refreshSession(deps.fetchImpl);
        if (refreshed) {
          session = refreshed;
          sessionExpired = false;
        } else {
          // Proton explicitly invalidated the refresh token, and only that signs out.
          session = null;
          sessionExpired = true;
          if (shouldMaintainProtection && settings.killSwitch) {
            status = 'kill_switch';
            activeTarget = null;
            connectedSince = null;
            wasProtectedBeforeError = true;
            lastError = 'Your Proton session expired. Sign in again to restore protection.';
            await persist();
            await syncVisuals();
            return getPublicState();
          }
        }
      } catch (err) {
        // Transient failure (offline at boot, 5xx, 429): keep the stored session,
        // surface a soft message, and retry automatically instead of signing out.
        sessionExpired = false;
        lastError =
          'Could not reach Proton to restore your session yet. Retrying automatically in 15 seconds.';
        scheduleSessionRetry();
        if (shouldMaintainProtection && settings.killSwitch) {
          status = 'kill_switch';
          activeTarget = null;
          connectedSince = null;
          wasProtectedBeforeError = true;
          await persist();
          await syncVisuals();
          return getPublicState();
        }
        void err;
      }
    }

    if (!session) {
      if (status !== 'kill_switch') {
        status = 'logged_out';
        guestMode = Boolean(storedState?.guestMode);
        guestShieldActive = Boolean(storedState?.guestMode && storedState?.guestShieldActive);
        activeTarget = null;
        connectedSince = null;
        wasProtectedBeforeError = false;
        lastError = sessionExpired
          ? 'Your Proton session expired. Sign in again to reconnect.'
          : null;
      }
    } else if (storedState?.status === 'kill_switch') {
      guestMode = false;
      guestShieldActive = false;
      status = 'kill_switch';
      activeTarget = null;
      lastError = storedState.lastError ?? 'Kill Switch active: browser traffic is blocked.';
    } else if (storedState?.status === 'connected' && storedState.activeTarget) {
      guestMode = false;
      guestShieldActive = false;
      status = 'connected';
      activeTarget = storedState.activeTarget;
      connectedSince = storedState.connectedSince ?? Date.now();
      wasProtectedBeforeError = true;
      lastError = null;

      // Ensure memory-backed proxy credentials are warm before proxy decisions proceed
      if (!getCachedCredentialsSync()) {
        try {
          await getOrFetchProxyCredentials({ fetchImpl: deps.fetchImpl });
        } catch (err) {
          return handleConnectionError(err);
        }
      }
    } else {
      guestMode = false;
      guestShieldActive = false;
      status = 'disconnected';
      activeTarget = null;
      connectedSince = null;
      // Keep a soft "restoring failed, retrying" message when the access token is
      // still missing; clear stale errors once the session is fully usable again.
      if (session.accessToken) {
        lastError = null;
      }
    }

    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function handleConnectionError(error: unknown): Promise<VpnPublicState> {
    const message =
      error instanceof Error ? error.message : 'Proton VPN connection interrupted.';
    lastError = message;
    activeTarget = null;
    connectedSince = null;

    if (settings.killSwitch && wasProtectedBeforeError) {
      status = 'kill_switch';
      if (settings.notifications) {
        await notify(
          'Proton VPN Kill Switch Active',
          'Connection dropped. Browser traffic is blocked to prevent IP leaks.',
        );
      }
    } else {
      status = session || guestMode ? 'error' : 'logged_out';
    }

    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function connect(options: { logicalId?: string; country?: string } = {}): Promise<VpnPublicState> {
    if (!session) {
      // No account: the guest tier connects through whichever zero-config local
      // relay is actually alive (Orbot > Tor Browser > WARP > SSH SOCKS).
      if (guestMode) return ensureGuestProtection();
      status = 'logged_out';
      lastError = 'Sign in with your Proton account, or use the free guest shield.';
      await persist();
      return getPublicState();
    }

    const remainingCooldown = getRemainingCooldownMs({
      maxTier: session.maxTier,
      ignoreServerChangeDelay: settings.ignoreServerChangeDelay,
      cooldownStartByTier,
    });
    if (remainingCooldown > 0) {
      const secs = Math.ceil(remainingCooldown / 1000);
      lastError = `Server switch cooldown active (${secs}s remaining).`;
      await persist();
      broadcastState();
      return getPublicState();
    }

    if (status === 'connecting') {
      return getPublicState();
    }

    const previousLogicalId = activeTarget?.logicalId ?? lastTarget?.logicalId ?? null;

    status = 'connecting';
    lastError = null;
    proxyConflictWarning = await detectProxyConflict();
    await persist();
    await syncVisuals();

    try {
      const [cache] = await Promise.all([
        fetchLogicalServers({ fetchImpl: deps.fetchImpl }),
        getOrFetchProxyCredentials({ fetchImpl: deps.fetchImpl }),
      ]);

      let target: ProxyTarget | null = null;
      if (options.logicalId) {
        const matched = cache.logicals.find((l) => l.ID === options.logicalId);
        if (matched && matched.Tier <= session.maxTier) {
          target = toProxyTarget(matched);
        }
      }

      if (!target) {
        target = pickFastestTarget(cache.logicals, {
          maxTier: session.maxTier,
          secureCore: settings.secureCore && session.maxTier >= 2,
          country: options.country,
        });
      }

      if (!target) {
        const freeOnly = session.maxTier < 2;
        throw new Error(
          cache.logicals.length === 0
            ? 'Proton returned no servers for this account. Pull to refresh or sign in again.'
            : freeOnly
              ? 'No free Proton server is reachable right now. Try again in a moment, or use a built-in relay from the Relays tab.'
              : 'No available Proton VPN server matched your plan and filter settings.',
        );
      }

      if (previousLogicalId && previousLogicalId !== target.logicalId) {
        cooldownStartByTier = recordServerSwitchCooldown({
          maxTier: session.maxTier,
          cooldownStartByTier,
        });
      }

      activeTarget = target;
      lastTarget = target;
      connectedSince = Date.now();
      wasProtectedBeforeError = true;
      status = 'connected';
      lastError = null;
      recordRecent(target.logicalId);

      const b = getBrowser();
      b?.alarms?.create(ALARM_NAMES.REFRESH_LOADS, {
        periodInMinutes: LOADS_REFRESH_INTERVAL_MINUTES,
      });

      await persist();
      await syncVisuals();

      if (settings.notifications) {
        await notify(
          'Proton VPN Connected',
          `Protected via ${target.name}${target.city ? ` (${target.city})` : ''}`,
        );
      }

      return getPublicState();
    } catch (error) {
      return handleConnectionError(error);
    }
  }

  function getRelayCredentialsSync(relayId: string): RelayCredentials | null {
    return relayCredentialsCache[relayId] ?? null;
  }

  async function connectRelay(
    relay: RelayPreset,
    credentials?: RelayCredentials,
    options: { skipProbe?: boolean; preserveGuest?: boolean } = {},
  ): Promise<VpnPublicState> {
    if (credentials) {
      relayCredentialsCache = await saveRelayCredentials(relay.id, credentials);
    }

    const target = relayToProxyTarget({
      ...relay,
      hasAuth: Boolean(relay.hasAuth || credentials?.username || credentials?.password),
    });

    if (target.requiresAuth && !relayCredentialsCache[relay.id]) {
      lastError = 'Enter proxy credentials in Options before connecting to this authenticated relay.';
      await persist();
      broadcastState();
      return getPublicState();
    }

    proxyConflictWarning = await detectProxyConflict();
    if (!options.preserveGuest) {
      guestMode = false;
      guestShieldActive = false;
    } else {
      guestMode = true;
      guestShieldActive = true;
    }
    activeTarget = target;
    lastTarget = target;
    connectedSince = Date.now();
    wasProtectedBeforeError = true;
    status = 'connected';
    lastError = null;

    await persist();
    await syncVisuals();

    // Verify the tunnel end-to-end. A built-in relay points at a local daemon that may
    // not be running; without this check Firefox would black-hole every request behind a
    // dead proxy. On failure we drop straight back to direct traffic with a fix hint.
    if (!options.skipProbe && deps.probeRelay) {
      let probe: MaskedIpResult;
      try {
        probe = await deps.probeRelay(target);
      } catch (err) {
        probe = {
          ok: false,
          latencyMs: 0,
          error: err instanceof Error ? err.message : 'Relay probe failed.',
          hint: buildRelayUnreachableHint(target),
        };
      }

      if (!probe.ok) {
        activeTarget = null;
        connectedSince = null;
        wasProtectedBeforeError = false;
        if (options.preserveGuest) guestShieldActive = false;
        status = session ? 'disconnected' : options.preserveGuest ? 'error' : 'logged_out';
        lastError = `${relay.name} is not reachable at ${target.proxyHost}:${target.proxyPort}. ${
          probe.hint ?? buildRelayUnreachableHint(target)
        }`.trim();
        await persist();
        await syncVisuals();

        if (settings.notifications) {
          await notify('Relay not reachable', `${relay.name} is offline. Traffic is direct again.`);
        }

        return getPublicState();
      }
    }

    if (settings.notifications) {
      await notify(
        'Relay Tunnel Active',
        `Routing Firefox through ${target.name} (${target.proxyHost}:${target.proxyPort})`,
      );
    }

    return getPublicState();
  }

  async function probeActiveRelay(): Promise<MaskedIpResult> {
    if (!activeTarget || activeTarget.source !== 'relay' || !deps.probeRelay) {
      return { ok: false, latencyMs: 0, error: 'No active relay to test.', hint: buildRelayUnreachableHint(activeTarget) };
    }
    let result: MaskedIpResult;
    try {
      result = await deps.probeRelay(activeTarget);
    } catch (err) {
      result = {
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : 'Relay probe failed.',
        hint: buildRelayUnreachableHint(activeTarget),
      };
    }

    if (!result.ok && activeTarget?.source === 'relay') {
      const failedName = activeTarget.name;
      activeTarget = null;
      connectedSince = null;
      wasProtectedBeforeError = false;
      status = session ? 'disconnected' : 'logged_out';
      lastError = `${failedName} is not reachable. ${
        result.hint ?? buildRelayUnreachableHint(lastTarget)
      }`.trim();
      await persist();
      await syncVisuals();
    }

    return result;
  }

  async function checkMaskedIp(): Promise<MaskedIpResult> {
    // A dead local relay must never leave the browser black-holed: recover on failed checks.
    if (activeTarget?.source === 'relay' && deps.probeRelay) {
      return probeActiveRelay();
    }
    return verifyMaskedIp(activeTarget, deps.fetchImpl);
  }

  async function disconnect(): Promise<VpnPublicState> {
    activeTarget = null;
    connectedSince = null;
    wasProtectedBeforeError = false;
    lastError = null;
    status = session ? 'disconnected' : 'logged_out';
    resetNetshieldStats();

    const b = getBrowser();
    await b?.alarms?.clear(ALARM_NAMES.REFRESH_LOADS).catch(() => undefined);

    await persist();
    await syncVisuals();

    if (settings.notifications && session) {
      await notify('Proton VPN Disconnected', 'Browser traffic is now routed directly.');
    }

    return getPublicState();
  }

  async function reconnect(): Promise<VpnPublicState> {
    if (lastTarget?.source === 'relay') {
      return connectRelay({
        id: lastTarget.relayId ?? lastTarget.logicalId.replace(/^relay:/, ''),
        name: lastTarget.name,
        builtIn: (lastTarget.relayId ?? '').startsWith('builtin-'),
        proxyType: lastTarget.proxyType ?? 'socks',
        host: lastTarget.proxyHost,
        port: lastTarget.proxyPort,
        proxyDNS: lastTarget.proxyDNS ?? true,
        badge: `${(lastTarget.proxyType ?? 'socks').toUpperCase()} · Relay`,
        description: lastTarget.city ?? '',
        hasAuth: Boolean(lastTarget.requiresAuth),
      });
    }
    return connect({
      logicalId: lastTarget?.logicalId,
      country: lastTarget?.exitCountry,
    });
  }

  async function startSignIn(): Promise<{ ok: true; authorizeUrl: string }> {
    const { url } = await createAuthorizeUrl();
    await openTab(url);
    return { ok: true, authorizeUrl: url };
  }

  async function handleForkRelay(
    payload: ForkPayload,
    token?: string,
  ): Promise<ForkRelayResult> {
    const base = token ? { token } : {};
    try {
      session = await consumeFork(payload, deps.fetchImpl);
      sessionExpired = false;
      await clearSessionExpiredNotice().catch(() => undefined);
      guestMode = false;
      guestShieldActive = false;
      status = 'disconnected';
      activeTarget = null;
      connectedSince = null;
      lastError = null;
      wasProtectedBeforeError = false;
      await persist();
      await syncVisuals();

      fetchLogicalServers({ forceRefresh: true, fetchImpl: deps.fetchImpl }).catch(() => undefined);

      return {
        ...base,
        type: 'success',
        payload: {
          title: 'Signed in to Proton VPN for Firefox',
          message: 'Open the Proton VPN toolbar icon to connect.',
        },
      };
    } catch (error) {
      return {
        ...base,
        type: 'error',
        payload: {
          message: error instanceof Error ? error.message : 'Sign-in failed.',
        },
      };
    }
  }

  async function signOut(): Promise<VpnPublicState> {
    await revokeRemoteSession(deps.fetchImpl);
    await clearSessionExpiredNotice().catch(() => undefined);
    sessionExpired = false;
    await clearProxyCredentials();
    await clearLogicalsCache();
    resetNetshieldStats();
    session = null;
    guestMode = false;
    guestShieldActive = false;
    activeTarget = null;
    lastTarget = null;
    connectedSince = null;
    wasProtectedBeforeError = false;
    lastError = null;
    recentLogicalIds = [];
    cooldownStartByTier = {};
    status = 'logged_out';

    await persist();
    await syncVisuals();
    return getPublicState();
  }

  /**
   * Guest tier: no Proton account, no API calls, no fake "shield" badge.
   * We walk the built-in zero-configuration relays, probe each one, and keep the
   * first that actually carries traffic. If none answer, we say so plainly
   * instead of pretending the browser is protected.
   */
  async function ensureGuestProtection(): Promise<VpnPublicState> {
    guestMode = true;
    guestShieldActive = true;
    activeTarget = null;
    connectedSince = null;
    lastError = null;
    status = 'connecting';
    await persist();
    await syncVisuals();

    let relays: RelayPreset[] = [];
    try {
      relays = (await readAllRelays()).filter((relay) => relay.builtIn && !relay.hasAuth);
    } catch {
      relays = [];
    }

    for (const relay of relays) {
      const next = await connectRelay(relay, undefined, { preserveGuest: true });
      if (next.status === 'connected') {
            return next;
      }
    }

    guestShieldActive = false;
    status = 'error';
    lastError =
      'Free protection needs one local relay running: Orbot/Tor (127.0.0.1:9050), Tor Browser (9150), ' +
      'Cloudflare WARP in proxy mode (40000), or an SSH SOCKS tunnel (1080). Start one and tap Connect again. ' +
      'Proton\'s own free servers still need a Proton Free sign-in.';
    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function enterGuestMode(): Promise<VpnPublicState> {
    guestMode = true;
    guestShieldActive = true;
    status = 'logged_out';
    activeTarget = null;
    connectedSince = null;
    lastError = null;
    await persist();
    await syncVisuals();
    // Best effort: if a local relay is already running, protect right away.
    // Never block the UI on it — the popup shows "connecting" while it probes.
    if (settings.autoConnectGuest && deps.probeRelay) {
      void ensureGuestProtection().catch(() => undefined);
    }
    return getPublicState();
  }

  async function exitGuestMode(): Promise<VpnPublicState> {
    if (activeTarget?.source === 'relay') {
      await disconnect();
    }
    guestMode = false;
    guestShieldActive = false;
    status = session ? 'disconnected' : 'logged_out';
    lastError = null;
    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function toggleGuestShield(enabled: boolean): Promise<VpnPublicState> {
    if (!guestMode) return getPublicState();
    if (enabled && deps.probeRelay && activeTarget?.source !== 'relay') {
      return ensureGuestProtection();
    }
    guestShieldActive = enabled;
    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function updateSettings(patch: Partial<ExtensionSettings>): Promise<VpnPublicState> {
    settings = mergeSettings({
      ...settings,
      ...patch,
      splitTunnel: patch.splitTunnel
        ? { ...settings.splitTunnel, ...patch.splitTunnel }
        : settings.splitTunnel,
    });

    if (patch.killSwitch === false && status === 'kill_switch') {
      status = session ? 'disconnected' : 'logged_out';
      wasProtectedBeforeError = false;
      lastError = null;
    }

    await persist();
    await syncVisuals();
    return getPublicState();
  }

  async function applyProfile(profile: VpnProfile): Promise<VpnPublicState> {
    await updateSettings({
      secureCore: profile.secureCore,
      netshieldLevel: profile.netshieldLevel,
      dnsPreset: profile.dnsPreset,
      splitTunnel: {
        enabled: profile.splitTunnel.enabled,
        mode: profile.splitTunnel.mode,
        rules: [...profile.splitTunnel.rules],
      },
    });
    return connect({
      logicalId: profile.logicalId,
      country: profile.country,
    });
  }

  function handleNetshieldRuleMatched(ruleId: number): void {
    recordNetshieldMatch(ruleId);
    broadcastState();
  }

  async function getServers(forceRefresh = false): Promise<{ servers: LogicalServer[]; cachedAt: number }> {
    if (!session) {
      if (guestMode) {
        const publicCache = await fetchPublicLogicalServers(deps.fetchImpl);
        return { servers: publicCache.logicals, cachedAt: publicCache.cachedAt };
      }
      return { servers: [], cachedAt: 0 };
    }
    const cache = await fetchLogicalServers({ forceRefresh, fetchImpl: deps.fetchImpl });
    return { servers: cache.logicals, cachedAt: cache.cachedAt };
  }

  async function handleAlarm(alarmName: string): Promise<void> {
    if (!session || activeTarget?.source === 'relay') return;

    // A transient failure while restoring the session at boot parks us in kill_switch:
    // retry once the network is back instead of making the user tap Reconnect.
    if (alarmName === ALARM_NAMES.RENEW_CREDENTIALS && status === 'kill_switch' && lastTarget) {
      try {
        await reconnect();
      } catch {
        // Still fail-closed; a later alarm or manual reconnect will retry.
      }
      return;
    }

    if (alarmName === ALARM_NAMES.RENEW_CREDENTIALS && status === 'connected') {
      try {
        await getOrFetchProxyCredentials({ forceRefresh: true, fetchImpl: deps.fetchImpl });
      } catch (err) {
        await handleConnectionError(err);
      }
    } else if (alarmName === ALARM_NAMES.REFRESH_LOADS && status === 'connected') {
      await refreshServerLoads(deps.fetchImpl).catch(() => undefined);
    }
  }

  // One boot-time auto-connect per Event Page lifetime: onStartup and the
  // top-level hydrate both fire on Android, and two racing connects would
  // leave the browser pointed at a half-built target.
  let bootAutoConnectStarted = false;

  async function handleBrowserStartup(): Promise<void> {
    await hydrate();
    // Start-at-launch must not override a deliberate disconnect: only resume a
    // session that was actually protected when Firefox last closed. This also
    // keeps an event-page wake from silently reconnecting after a manual off.
    const wantsResume = persistedStatus === 'connected' || persistedStatus === 'kill_switch';
    if (bootAutoConnectStarted || !settings.autoConnect || !wantsResume) return;
    if (status !== 'disconnected') return;
    bootAutoConnectStarted = true;
    if (session) {
      // Start-at-launch: reconnect to the last node without waiting for a tap.
      await connect({
        logicalId: lastTarget?.logicalId,
        country: lastTarget?.exitCountry,
      });
      return;
    }
    if (guestMode && settings.autoConnectGuest && deps.probeRelay) {
      await ensureGuestProtection();
    }
  }

  async function handleMessage(message: RuntimeMessage): Promise<unknown> {
    // Actions must run against the restored session, never the boot-time placeholder,
    // otherwise Connect right after Firefox starts answers "Sign in first".
    if (HYDRATION_AWARE_MESSAGES.has(message.type)) {
      try {
        await hydrate();
      } catch {
        // Fall through with whatever state is available.
      }
    }

    switch (message.type) {
      case 'GET_STATE':
        return getPublicState();
      case 'START_SIGN_IN':
        return startSignIn();
      case 'SIGN_OUT':
        return signOut();
      case 'ENTER_GUEST_MODE':
        return enterGuestMode();
      case 'EXIT_GUEST_MODE':
        return exitGuestMode();
      case 'TOGGLE_GUEST_SHIELD':
        return toggleGuestShield(message.enabled);
      case 'GET_SERVERS': {
        const cached = !message.forceRefresh ? await readCachedLogicals() : null;
        if (cached && cached.logicals.length > 0 && Date.now() - cached.cachedAt < 10 * 60 * 1000) {
          return { servers: cached.logicals, cachedAt: cached.cachedAt };
        }
        return getServers(message.forceRefresh);
      }
      case 'CONNECT':
        return connect({ logicalId: message.logicalId, country: message.country });
      case 'CONNECT_RELAY':
        return connectRelay(message.relay, message.credentials);
      case 'CHECK_MASKED_IP':
        return checkMaskedIp();
      case 'DISCONNECT':
        return disconnect();
      case 'RECONNECT':
        return reconnect();
      case 'UPDATE_SETTINGS':
        return updateSettings(message.patch);
      case 'RESET_NETSHIELD_STATS':
        resetNetshieldStats();
        broadcastState();
        return getPublicState();
      case 'APPLY_PROFILE':
        return applyProfile(message.profile);
      case 'CHECK_PERMISSIONS':
        return checkExtensionPermissions();
      case 'SIMULATE_SLEEP_ERROR':
        return handleConnectionError(
          new Error('Simulated wake-from-sleep timeout: proxy credentials expired.'),
        );
      case 'PROTON_FORK_RELAY':
        return handleForkRelay(message.payload, message.token);
      default:
        return getPublicState();
    }
  }

  return {
    hydrate,
    getPublicState,
    getEngineSnapshot,
    getRelayCredentialsSync,
    connect,
    connectRelay,
    checkMaskedIp,
    probeActiveRelay,
    disconnect,
    reconnect,
    startSignIn,
    handleForkRelay,
    signOut,
    enterGuestMode,
    exitGuestMode,
    toggleGuestShield,
    updateSettings,
    applyProfile,
    handleNetshieldRuleMatched,
    getServers,
    handleConnectionError,
    handleAlarm,
    handleBrowserStartup,
    handleMessage,
  };
}
