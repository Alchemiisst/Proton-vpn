import { getRemainingCooldownMs, recordServerSwitchCooldown } from './cooldown';
import { PUBLIC_SERVER_CATALOG } from './publicCatalog';
import { relayToProxyTarget } from './relays';
import { pickFastestTarget, toProxyTarget } from './serverScore';
import { applyThemeAndAccent } from './theme';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type MaskedIpResult,
  type PermissionStatus,
  type RuntimeMessage,
  type VpnPublicState,
} from './types';

export function isFirefoxExtensionRuntime(): boolean {
  const b = (globalThis as { browser?: typeof browser }).browser;
  return Boolean(b?.runtime?.id);
}

type Listener = (state: VpnPublicState) => void;
const previewListeners = new Set<Listener>();

let previewState: VpnPublicState = {
  status: 'connected',
  session: {
    uid: 'preview-session-01',
    username: 'firefox.pilot@proton.me',
    planName: 'Proton VPN Plus',
    maxTier: 2,
  },
  guestMode: false,
  guestShieldActive: false,
  activeTarget: toProxyTarget(PUBLIC_SERVER_CATALOG[0]),
  lastTarget: toProxyTarget(PUBLIC_SERVER_CATALOG[0]),
  lastError: null,
  connectedSince: Date.now() - 420_000,
  credentialsExpiresAt: Date.now() + 940_000,
  settings: {
    ...DEFAULT_SETTINGS,
    netshieldLevel: 2,
    splitTunnel: {
      enabled: true,
      mode: 'exclude',
      rules: [
        { domain: 'localbank.in', includeSubdomains: true },
        { domain: '192.168.1.0/24', includeSubdomains: false },
      ],
    },
  },
  recentLogicalIds: ['ch-zurich-14', 'nl-plus-88', 'jp-tokyo-51'],
  proxyConflictWarning: null,
  wasProtectedBeforeError: true,
  netshieldStats: {
    total: 42,
    ads: 27,
    trackers: 14,
    malware: 1,
  },
  cooldownStartByTier: {},
  hydrated: true,
  sessionExpired: false,
};

function emitPreviewState(): void {
  const snapshot = structuredClone(previewState);
  for (const fn of previewListeners) fn(snapshot);
}

export function setPreviewAccountTier(tier: 0 | 2): void {
  previewState = {
    ...previewState,
    guestMode: false,
    guestShieldActive: false,
    status: previewState.activeTarget ? 'connected' : 'disconnected',
    session: {
      uid: 'preview-session-01',
      username: tier === 2 ? 'firefox.pilot@proton.me' : 'firefox.free@proton.me',
      planName: tier === 2 ? 'Proton VPN Plus' : 'Proton VPN Free',
      maxTier: tier,
    },
    settings:
      tier === 0
        ? { ...previewState.settings, secureCore: false }
        : previewState.settings,
  };
  emitPreviewState();
}

export function setPreviewGuestMode(): void {
  previewState = {
    ...previewState,
    status: 'logged_out',
    session: null,
    guestMode: true,
    guestShieldActive: true,
    activeTarget: null,
    connectedSince: null,
    credentialsExpiresAt: null,
    wasProtectedBeforeError: false,
    lastError: null,
  };
  emitPreviewState();
}

async function handlePreviewMessage(message: RuntimeMessage): Promise<unknown> {
  switch (message.type) {
    case 'GET_STATE':
      return structuredClone(previewState);
    case 'START_SIGN_IN': {
      await new Promise((r) => setTimeout(r, 260));
      previewState = {
        ...previewState,
        status: 'disconnected',
        guestMode: false,
        guestShieldActive: false,
        session: {
          uid: 'preview-session-01',
          username: 'firefox.pilot@proton.me',
          planName: 'Proton VPN Plus',
          maxTier: 2,
        },
        lastError: null,
      };
      emitPreviewState();
      return { ok: true, authorizeUrl: 'https://account.proton.me/authorize?app=proton-vpn-browser-extension' };
    }
    case 'SIGN_OUT': {
      previewState = {
        ...previewState,
        status: 'logged_out',
        session: null,
        guestMode: false,
        guestShieldActive: false,
        activeTarget: null,
        connectedSince: null,
        credentialsExpiresAt: null,
        wasProtectedBeforeError: false,
        lastError: null,
        netshieldStats: { total: 0, ads: 0, trackers: 0, malware: 0 },
        cooldownStartByTier: {},
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'ENTER_GUEST_MODE': {
      setPreviewGuestMode();
      return structuredClone(previewState);
    }
    case 'EXIT_GUEST_MODE': {
      previewState = {
        ...previewState,
        status: 'logged_out',
        session: null,
        guestMode: false,
        guestShieldActive: false,
        activeTarget: null,
        connectedSince: null,
        lastError: null,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'TOGGLE_GUEST_SHIELD': {
      previewState = {
        ...previewState,
        guestShieldActive: previewState.guestMode ? message.enabled : false,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'GET_SERVERS':
      return { servers: PUBLIC_SERVER_CATALOG, cachedAt: Date.now() };
    case 'SIMULATE_SESSION_EXPIRED': {
      previewState = {
        ...previewState,
        status: 'logged_out',
        session: null,
        guestMode: false,
        guestShieldActive: false,
        activeTarget: null,
        connectedSince: null,
        credentialsExpiresAt: null,
        wasProtectedBeforeError: false,
        sessionExpired: true,
        lastError: 'Your Proton session expired. Sign in again to reconnect.',
        hydrated: true,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'CONNECT': {
      const currentSession = previewState.session;
      if (!currentSession) return structuredClone(previewState);

      const remaining = getRemainingCooldownMs({
        maxTier: currentSession.maxTier,
        ignoreServerChangeDelay: previewState.settings.ignoreServerChangeDelay,
        cooldownStartByTier: previewState.cooldownStartByTier,
      });
      if (remaining > 0) {
        previewState = {
          ...previewState,
          lastError: `Server switch cooldown active (${Math.ceil(remaining / 1000)}s remaining).`,
        };
        emitPreviewState();
        return structuredClone(previewState);
      }

      const prevLogicalId = previewState.activeTarget?.logicalId ?? previewState.lastTarget?.logicalId;
      previewState = { ...previewState, status: 'connecting', lastError: null };
      emitPreviewState();
      await new Promise((r) => setTimeout(r, 340));

      let target = message.logicalId
        ? toProxyTarget(
            PUBLIC_SERVER_CATALOG.find((l) => l.ID === message.logicalId) ?? PUBLIC_SERVER_CATALOG[0],
          )
        : null;
      if (!target) {
        target = pickFastestTarget(PUBLIC_SERVER_CATALOG, {
          maxTier: currentSession.maxTier,
          secureCore:
            previewState.settings.secureCore && currentSession.maxTier >= 2,
          country: message.country,
        });
      }
      if (!target) {
        previewState = {
          ...previewState,
          status: 'error',
          lastError: 'No matching server available for your plan.',
        };
        emitPreviewState();
        return structuredClone(previewState);
      }

      const nextCooldown =
        prevLogicalId && prevLogicalId !== target.logicalId
          ? recordServerSwitchCooldown({
              maxTier: currentSession.maxTier,
              cooldownStartByTier: previewState.cooldownStartByTier,
            })
          : previewState.cooldownStartByTier;

      previewState = {
        ...previewState,
        status: 'connected',
        activeTarget: target,
        lastTarget: target,
        connectedSince: Date.now(),
        credentialsExpiresAt: Date.now() + 1200_000,
        wasProtectedBeforeError: true,
        lastError: null,
        cooldownStartByTier: nextCooldown,
        recentLogicalIds: [
          target.logicalId,
          ...previewState.recentLogicalIds.filter((id) => id !== target.logicalId),
        ].slice(0, 6),
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'CONNECT_RELAY': {
      previewState = { ...previewState, status: 'connecting', lastError: null };
      emitPreviewState();
      await new Promise((r) => setTimeout(r, 220));
      const target = relayToProxyTarget({
        ...message.relay,
        hasAuth: Boolean(
          message.relay.hasAuth || message.credentials?.username || message.credentials?.password,
        ),
      });
      previewState = {
        ...previewState,
        guestMode: false,
        guestShieldActive: false,
        status: 'connected',
        activeTarget: target,
        lastTarget: target,
        connectedSince: Date.now(),
        credentialsExpiresAt: null,
        wasProtectedBeforeError: true,
        lastError: null,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'CHECK_MASKED_IP': {
      await new Promise((r) => setTimeout(r, 260));
      const target = previewState.activeTarget;
      if (previewState.status === 'connected' && target) {
        const result: MaskedIpResult =
          target.source === 'relay'
            ? {
                ok: true,
                ip: target.relayId?.includes('tor')
                  ? '185.220.101.42'
                  : target.relayId?.includes('warp')
                    ? '104.28.210.17'
                    : target.proxyHost === '127.0.0.1'
                      ? '198.51.100.74'
                      : target.proxyHost,
                country: target.relayId?.includes('tor')
                  ? 'Tor Exit (DE)'
                  : target.relayId?.includes('warp')
                    ? 'Cloudflare Edge'
                    : 'Custom Relay',
                org: target.name,
                latencyMs: 142,
              }
            : {
                ok: true,
                ip: target.exitIp,
                country: target.exitCountry,
                org: `Proton AG (${target.name})`,
                latencyMs: 68,
              };
        return result;
      }
      const unmasked: MaskedIpResult = {
        ok: true,
        ip: '203.0.113.19',
        country: 'Direct ISP (Unmasked)',
        org: 'Local Network',
        latencyMs: 24,
      };
      return unmasked;
    }
    case 'DISCONNECT': {
      previewState = {
        ...previewState,
        status: previewState.session ? 'disconnected' : 'logged_out',
        activeTarget: null,
        connectedSince: null,
        wasProtectedBeforeError: false,
        lastError: null,
        netshieldStats: { total: 0, ads: 0, trackers: 0, malware: 0 },
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'RECONNECT':
      if (previewState.lastTarget?.source === 'relay') {
        return handlePreviewMessage({
          type: 'CONNECT_RELAY',
          relay: {
            id: previewState.lastTarget.relayId ?? 'builtin-tor-orbot',
            name: previewState.lastTarget.name,
            builtIn: (previewState.lastTarget.relayId ?? '').startsWith('builtin-'),
            proxyType: previewState.lastTarget.proxyType ?? 'socks',
            host: previewState.lastTarget.proxyHost,
            port: previewState.lastTarget.proxyPort,
            proxyDNS: previewState.lastTarget.proxyDNS ?? true,
            badge: 'Relay',
            description: previewState.lastTarget.city ?? '',
            hasAuth: Boolean(previewState.lastTarget.requiresAuth),
          },
        });
      }
      return handlePreviewMessage({
        type: 'CONNECT',
        logicalId: previewState.lastTarget?.logicalId,
        country: previewState.lastTarget?.exitCountry,
      });
    case 'UPDATE_SETTINGS': {
      const nextSettings: ExtensionSettings = {
        ...previewState.settings,
        ...message.patch,
        splitTunnel: message.patch.splitTunnel
          ? { ...previewState.settings.splitTunnel, ...message.patch.splitTunnel }
          : previewState.settings.splitTunnel,
      };
      let nextStatus = previewState.status;
      if (message.patch.killSwitch === false && nextStatus === 'kill_switch') {
        nextStatus = previewState.session ? 'disconnected' : 'logged_out';
      }
      previewState = {
        ...previewState,
        status: nextStatus,
        settings: nextSettings,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'RESET_NETSHIELD_STATS': {
      previewState = {
        ...previewState,
        netshieldStats: { total: 0, ads: 0, trackers: 0, malware: 0 },
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'APPLY_PROFILE': {
      await handlePreviewMessage({
        type: 'UPDATE_SETTINGS',
        patch: {
          secureCore: message.profile.secureCore,
          netshieldLevel: message.profile.netshieldLevel,
          dnsPreset: message.profile.dnsPreset,
          splitTunnel: message.profile.splitTunnel,
        },
      });
      return handlePreviewMessage({
        type: 'CONNECT',
        logicalId: message.profile.logicalId,
        country: message.profile.country,
      });
    }
    case 'CHECK_PERMISSIONS':
      return { hasProxy: true, hasAllUrls: true, privateAllowed: true } satisfies PermissionStatus;
    case 'SIMULATE_SLEEP_ERROR': {
      previewState = {
        ...previewState,
        status:
          previewState.settings.killSwitch && previewState.wasProtectedBeforeError
            ? 'kill_switch'
            : 'error',
        activeTarget: null,
        connectedSince: null,
        lastError:
          'Connection dropped after wake-from-sleep. Kill Switch is blocking direct traffic.',
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    default:
      return structuredClone(previewState);
  }
}

export async function sendRuntimeMessage<T>(message: RuntimeMessage): Promise<T> {
  if (isFirefoxExtensionRuntime()) {
    return (await browser.runtime.sendMessage(message)) as T;
  }
  return (await handlePreviewMessage(message)) as T;
}

export function subscribeStateUpdates(listener: Listener): () => void {
  if (isFirefoxExtensionRuntime()) {
    const handler = (msg: unknown) => {
      if (
        msg &&
        typeof msg === 'object' &&
        (msg as { type?: string }).type === 'STATE_UPDATED' &&
        'state' in msg
      ) {
        listener((msg as { state: VpnPublicState }).state);
      }
    };
    browser.runtime.onMessage.addListener(handler);
    return () => browser.runtime.onMessage.removeListener(handler);
  }
  previewListeners.add(listener);
  return () => previewListeners.delete(listener);
}

export async function getActiveTabUrl(): Promise<string | undefined> {
  if (isFirefoxExtensionRuntime()) {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.url;
    } catch {
      return undefined;
    }
  }
  return 'https://www.bbc.co.uk/news/technology';
}

export async function openExtensionOptions(): Promise<void> {
  if (isFirefoxExtensionRuntime()) {
    await browser.runtime.openOptionsPage();
  }
}

export function applyThemeAttribute(
  theme: ExtensionSettings['theme'],
  accentColor: string = DEFAULT_ACCENT_COLOR,
): void {
  applyThemeAndAccent(theme, accentColor);
}
