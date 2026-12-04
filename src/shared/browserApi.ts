import { pickFastestTarget, toProxyTarget, VPN_FEATURE } from './serverScore';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type LogicalServer,
  type PermissionStatus,
  type RuntimeMessage,
  type VpnPublicState,
} from './types';

export function isFirefoxExtensionRuntime(): boolean {
  const b = (globalThis as { browser?: typeof browser }).browser;
  return Boolean(b?.runtime?.id);
}

// Realistic Proton VPN logical catalog for the interactive web preview harness
export const PREVIEW_LOGICALS: LogicalServer[] = [
  {
    ID: 'ch-zurich-14',
    Name: 'CH#14',
    EntryCountry: 'CH',
    ExitCountry: 'CH',
    Domain: 'node-ch-14.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P | VPN_FEATURE.IPV6,
    City: 'Zurich',
    Score: 0.72,
    Load: 19,
    Status: 1,
    Servers: [
      { ID: 's-ch14', EntryIP: '185.159.157.10', ExitIP: '185.159.157.14', Domain: 'node-ch-14.protonvpn.net', Status: 1, Label: '2' },
    ],
  },
  {
    ID: 'ch-geneva-21',
    Name: 'CH#21',
    EntryCountry: 'CH',
    ExitCountry: 'CH',
    Domain: 'node-ch-21.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.IPV6,
    City: 'Geneva',
    Score: 0.89,
    Load: 28,
    Status: 1,
    Servers: [
      { ID: 's-ch21', EntryIP: '185.159.157.20', ExitIP: '185.159.157.21', Domain: 'node-ch-21.protonvpn.net', Status: 1, Label: '4' },
    ],
  },
  {
    ID: 'nl-free-12',
    Name: 'NL-FREE#12',
    EntryCountry: 'NL',
    ExitCountry: 'NL',
    Domain: 'node-nl-12.protonvpn.net',
    Tier: 0,
    Features: VPN_FEATURE.IPV6,
    City: 'Amsterdam',
    Score: 1.04,
    Load: 34,
    Status: 1,
    Servers: [
      { ID: 's-nl12', EntryIP: '149.102.226.10', ExitIP: '149.102.226.12', Domain: 'node-nl-12.protonvpn.net', Status: 1, Label: '1' },
    ],
  },
  {
    ID: 'nl-plus-88',
    Name: 'NL#88',
    EntryCountry: 'NL',
    ExitCountry: 'NL',
    Domain: 'node-nl-88.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P | VPN_FEATURE.IPV6,
    City: 'Amsterdam',
    Score: 0.81,
    Load: 22,
    Status: 1,
    Servers: [
      { ID: 's-nl88', EntryIP: '149.102.226.80', ExitIP: '149.102.226.88', Domain: 'node-nl-88.protonvpn.net', Status: 1, Label: '6' },
    ],
  },
  {
    ID: 'us-free-07',
    Name: 'US-FREE#7',
    EntryCountry: 'US',
    ExitCountry: 'US',
    Domain: 'node-us-07.protonvpn.net',
    Tier: 0,
    Features: VPN_FEATURE.IPV6,
    City: 'New York',
    Score: 1.25,
    Load: 48,
    Status: 1,
    Servers: [
      { ID: 's-us07', EntryIP: '146.70.118.1', ExitIP: '146.70.118.7', Domain: 'node-us-07.protonvpn.net', Status: 1, Label: '0' },
    ],
  },
  {
    ID: 'us-ny-42',
    Name: 'US-NY#42',
    EntryCountry: 'US',
    ExitCountry: 'US',
    Domain: 'node-us-ny-42.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P,
    City: 'New York',
    Score: 0.94,
    Load: 31,
    Status: 1,
    Servers: [
      { ID: 's-usny42', EntryIP: '146.70.118.40', ExitIP: '146.70.118.42', Domain: 'node-us-ny-42.protonvpn.net', Status: 1, Label: '5' },
    ],
  },
  {
    ID: 'us-ca-19',
    Name: 'US-CA#19',
    EntryCountry: 'US',
    ExitCountry: 'US',
    Domain: 'node-us-ca-19.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING,
    City: 'San Jose',
    Score: 1.12,
    Load: 37,
    Status: 1,
    Servers: [
      { ID: 's-usca19', EntryIP: '146.70.120.11', ExitIP: '146.70.120.19', Domain: 'node-us-ca-19.protonvpn.net', Status: 1, Label: '3' },
    ],
  },
  {
    ID: 'jp-free-03',
    Name: 'JP-FREE#3',
    EntryCountry: 'JP',
    ExitCountry: 'JP',
    Domain: 'node-jp-03.protonvpn.net',
    Tier: 0,
    Features: VPN_FEATURE.IPV6,
    City: 'Tokyo',
    Score: 1.31,
    Load: 44,
    Status: 1,
    Servers: [
      { ID: 's-jp03', EntryIP: '138.199.21.1', ExitIP: '138.199.21.3', Domain: 'node-jp-03.protonvpn.net', Status: 1, Label: '2' },
    ],
  },
  {
    ID: 'jp-tokyo-51',
    Name: 'JP#51',
    EntryCountry: 'JP',
    ExitCountry: 'JP',
    Domain: 'node-jp-51.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P,
    City: 'Tokyo',
    Score: 0.98,
    Load: 26,
    Status: 1,
    Servers: [
      { ID: 's-jp51', EntryIP: '138.199.21.50', ExitIP: '138.199.21.51', Domain: 'node-jp-51.protonvpn.net', Status: 1, Label: '8' },
    ],
  },
  {
    ID: 'de-fra-33',
    Name: 'DE#33',
    EntryCountry: 'DE',
    ExitCountry: 'DE',
    Domain: 'node-de-33.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P | VPN_FEATURE.IPV6,
    City: 'Frankfurt',
    Score: 0.78,
    Load: 21,
    Status: 1,
    Servers: [
      { ID: 's-de33', EntryIP: '193.148.18.30', ExitIP: '193.148.18.33', Domain: 'node-de-33.protonvpn.net', Status: 1, Label: '1' },
    ],
  },
  {
    ID: 'gb-lon-16',
    Name: 'UK#16',
    EntryCountry: 'GB',
    ExitCountry: 'GB',
    Domain: 'node-uk-16.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P,
    City: 'London',
    Score: 0.91,
    Load: 29,
    Status: 1,
    Servers: [
      { ID: 's-uk16', EntryIP: '185.107.56.10', ExitIP: '185.107.56.16', Domain: 'node-uk-16.protonvpn.net', Status: 1, Label: '4' },
    ],
  },
  {
    ID: 'sg-sin-09',
    Name: 'SG#9',
    EntryCountry: 'SG',
    ExitCountry: 'SG',
    Domain: 'node-sg-09.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.STREAMING | VPN_FEATURE.P2P,
    City: 'Singapore',
    Score: 0.84,
    Load: 24,
    Status: 1,
    Servers: [
      { ID: 's-sg09', EntryIP: '103.214.20.1', ExitIP: '103.214.20.9', Domain: 'node-sg-09.protonvpn.net', Status: 1, Label: '0' },
    ],
  },
  {
    ID: 'ro-free-02',
    Name: 'RO-FREE#2',
    EntryCountry: 'RO',
    ExitCountry: 'RO',
    Domain: 'node-ro-02.protonvpn.net',
    Tier: 0,
    Features: VPN_FEATURE.IPV6,
    City: 'Bucharest',
    Score: 1.42,
    Load: 51,
    Status: 1,
    Servers: [
      { ID: 's-ro02', EntryIP: '185.107.57.1', ExitIP: '185.107.57.2', Domain: 'node-ro-02.protonvpn.net', Status: 1, Label: '3' },
    ],
  },
  {
    ID: 'sc-ch-us-1',
    Name: 'CH-US#1',
    EntryCountry: 'CH',
    ExitCountry: 'US',
    Domain: 'node-sc-ch-us-01.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.SECURE_CORE | VPN_FEATURE.STREAMING,
    City: 'New York',
    Score: 1.05,
    Load: 23,
    Status: 1,
    Servers: [
      { ID: 's-sc1', EntryIP: '185.159.157.99', ExitIP: '146.70.118.99', Domain: 'node-sc-ch-us-01.protonvpn.net', Status: 1, Label: '0' },
    ],
  },
  {
    ID: 'sc-is-de-1',
    Name: 'IS-DE#1',
    EntryCountry: 'IS',
    ExitCountry: 'DE',
    Domain: 'node-sc-is-de-01.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.SECURE_CORE | VPN_FEATURE.P2P,
    City: 'Frankfurt',
    Score: 1.15,
    Load: 17,
    Status: 1,
    Servers: [
      { ID: 's-sc2', EntryIP: '185.159.158.99', ExitIP: '193.148.18.99', Domain: 'node-sc-is-de-01.protonvpn.net', Status: 1, Label: '0' },
    ],
  },
  {
    ID: 'sc-se-jp-1',
    Name: 'SE-JP#1',
    EntryCountry: 'SE',
    ExitCountry: 'JP',
    Domain: 'node-sc-se-jp-01.protonvpn.net',
    Tier: 2,
    Features: VPN_FEATURE.SECURE_CORE | VPN_FEATURE.STREAMING,
    City: 'Tokyo',
    Score: 1.21,
    Load: 20,
    Status: 1,
    Servers: [
      { ID: 's-sc3', EntryIP: '185.159.159.99', ExitIP: '138.199.21.99', Domain: 'node-sc-se-jp-01.protonvpn.net', Status: 1, Label: '0' },
    ],
  },
];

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
  activeTarget: toProxyTarget(PREVIEW_LOGICALS[0]),
  lastTarget: toProxyTarget(PREVIEW_LOGICALS[0]),
  lastError: null,
  connectedSince: Date.now() - 420_000,
  credentialsExpiresAt: Date.now() + 940_000,
  settings: {
    ...DEFAULT_SETTINGS,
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
};

function emitPreviewState(): void {
  const snapshot = structuredClone(previewState);
  for (const fn of previewListeners) fn(snapshot);
}

export function setPreviewAccountTier(tier: 0 | 2): void {
  previewState = {
    ...previewState,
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

async function handlePreviewMessage(message: RuntimeMessage): Promise<unknown> {
  switch (message.type) {
    case 'GET_STATE':
      return structuredClone(previewState);
    case 'START_SIGN_IN': {
      await new Promise((r) => setTimeout(r, 320));
      previewState = {
        ...previewState,
        status: 'disconnected',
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
        activeTarget: null,
        connectedSince: null,
        credentialsExpiresAt: null,
        wasProtectedBeforeError: false,
        lastError: null,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'GET_SERVERS':
      return { servers: PREVIEW_LOGICALS, cachedAt: Date.now() };
    case 'CONNECT': {
      const currentSession = previewState.session;
      if (!currentSession) return structuredClone(previewState);
      previewState = { ...previewState, status: 'connecting', lastError: null };
      emitPreviewState();
      await new Promise((r) => setTimeout(r, 420));

      let target = message.logicalId
        ? toProxyTarget(
            PREVIEW_LOGICALS.find((l) => l.ID === message.logicalId) ?? PREVIEW_LOGICALS[0],
          )
        : null;
      if (!target) {
        target = pickFastestTarget(PREVIEW_LOGICALS, {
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

      previewState = {
        ...previewState,
        status: 'connected',
        activeTarget: target,
        lastTarget: target,
        connectedSince: Date.now(),
        credentialsExpiresAt: Date.now() + 1200_000,
        wasProtectedBeforeError: true,
        lastError: null,
        recentLogicalIds: [
          target.logicalId,
          ...previewState.recentLogicalIds.filter((id) => id !== target.logicalId),
        ].slice(0, 6),
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'DISCONNECT': {
      previewState = {
        ...previewState,
        status: previewState.session ? 'disconnected' : 'logged_out',
        activeTarget: null,
        connectedSince: null,
        wasProtectedBeforeError: false,
        lastError: null,
      };
      emitPreviewState();
      return structuredClone(previewState);
    }
    case 'RECONNECT':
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
    case 'CHECK_PERMISSIONS':
      return { hasProxy: true, hasAllUrls: true, privateAllowed: true } satisfies PermissionStatus;
    case 'SIMULATE_SLEEP_ERROR': {
      previewState = {
        ...previewState,
        status: previewState.settings.killSwitch && previewState.wasProtectedBeforeError ? 'kill_switch' : 'error',
        activeTarget: null,
        connectedSince: null,
        lastError: 'Connection dropped after wake-from-sleep. Kill Switch is blocking direct traffic.',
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

export function applyThemeAttribute(theme: ExtensionSettings['theme']): void {
  const resolved =
    theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : theme;
  document.documentElement.setAttribute('data-theme', resolved);
}
