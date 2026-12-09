export type VpnStatus =
  | 'logged_out'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'kill_switch'
  | 'error';

export type ThemeMode = 'dark' | 'light' | 'system' | 'amoled';

export type NetShieldLevel = 0 | 1 | 2 | 3;

export type DnsPreset = 'system' | 'cloudflare' | 'quad9' | 'mullvad' | 'custom';

export interface NetShieldStats {
  total: number;
  ads: number;
  trackers: number;
  malware: number;
}

export interface ProtonSession {
  uid: string;
  accessToken: string;
  refreshToken: string;
  username?: string;
  planName?: string;
  maxTier: 0 | 1 | 2;
  persistent?: boolean;
  savedAt: number;
}

export interface ProxyCredentials {
  username: string;
  password: string;
  expiresAt: number;
  renewAt: number;
  sessionUid: string;
}

export interface RawServer {
  ID?: string | number;
  EntryIP?: string;
  ExitIP?: string;
  Domain?: string;
  Status?: number | string | null;
  Label?: string | null;
  /** Bitmask of disabled services. Bits 1 (OpenVPN/UDP) and 2 (WireGuard) mean "not accepting new Connects". */
  ServicesDown?: number | null;
  Load?: number | null;
}

/**
 * Proton `/vpn/v2/logicals` shape. Most fields are optional on purpose:
 * - `Servers` is `Server[] | undefined` in Proton's own types.
 * - `Status` lives on v1 payloads only; v2 moved health into `StatusReference`/`Load`.
 * Never treat a missing field as "offline", or every server disappears from the UI.
 */
export interface LogicalServer {
  ID: string;
  Name: string;
  EntryCountry: string;
  ExitCountry: string;
  Domain?: string;
  Tier: number;
  Features: number;
  Region?: string | null;
  City?: string | null;
  Score?: number;
  Load?: number;
  Status?: number | string | null;
  Servers?: RawServer[];
}

export type RelayProxyScheme = 'socks' | 'https' | 'http';

export interface RelayPreset {
  id: string;
  name: string;
  builtIn: boolean;
  proxyType: RelayProxyScheme;
  host: string;
  port: number;
  proxyDNS: boolean;
  badge: string;
  description: string;
  hasAuth?: boolean;
}

export interface RelayCredentials {
  username: string;
  password: string;
}

export interface MaskedIpResult {
  ok: boolean;
  ip?: string;
  country?: string;
  countryCode?: string;
  org?: string;
  latencyMs: number;
  error?: string;
  hint?: string;
}

export interface ProxyTarget {
  logicalId: string;
  name: string;
  entryCountry: string;
  exitCountry: string;
  city: string | null;
  exitIp: string;
  proxyHost: string;
  proxyPort: number;
  secureCore: boolean;
  tier: number;
  load: number;
  score: number;
  features: number;
  source?: 'proton' | 'relay';
  proxyType?: RelayProxyScheme;
  proxyDNS?: boolean;
  requiresAuth?: boolean;
  relayId?: string;
}

export interface CountryGroup {
  countryCode: string;
  countryName: string;
  serverCount: number;
  lowestLoad: number;
  hasStreaming: boolean;
  hasP2P: boolean;
  hasSecureCore: boolean;
  lockedForFree: boolean;
  cities: string[];
  logicals: LogicalServer[];
}

export interface SplitTunnelRule {
  domain: string;
  includeSubdomains: boolean;
}

export interface SplitTunnelConfig {
  enabled: boolean;
  mode: 'exclude' | 'include';
  rules: SplitTunnelRule[];
}

export interface VpnProfile {
  id: string;
  name: string;
  country?: string;
  logicalId?: string;
  secureCore: boolean;
  netshieldLevel: NetShieldLevel;
  dnsPreset: DnsPreset;
  splitTunnel: SplitTunnelConfig;
}

export interface ExtensionSettings {
  /** Reconnect on Firefox launch (and on Android, when the browser starts). */
  autoConnect: boolean;
  /** Guest tier: try the built-in no-account relays on launch. */
  autoConnectGuest: boolean;
  killSwitch: boolean;
  secureCore: boolean;
  webrtcProtection: boolean;
  disableNetworkPrediction: boolean;
  notifications: boolean;
  theme: ThemeMode;
  accentColor: string;
  netshieldLevel: NetShieldLevel;
  dnsPreset: DnsPreset;
  dnsCustomUrl: string;
  ignoreServerChangeDelay: boolean;
  splitTunnel: SplitTunnelConfig;
}

export const DEFAULT_ACCENT_COLOR = '#b9a6ff';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  autoConnect: true,
  autoConnectGuest: true,
  killSwitch: true,
  secureCore: false,
  webrtcProtection: true,
  disableNetworkPrediction: true,
  notifications: true,
  theme: 'dark',
  accentColor: DEFAULT_ACCENT_COLOR,
  netshieldLevel: 0,
  dnsPreset: 'system',
  dnsCustomUrl: '',
  ignoreServerChangeDelay: true,
  splitTunnel: {
    enabled: false,
    mode: 'exclude',
    rules: [],
  },
};

export interface VpnPublicState {
  status: VpnStatus;
  session: Pick<ProtonSession, 'uid' | 'username' | 'planName' | 'maxTier'> | null;
  guestMode: boolean;
  guestShieldActive: boolean;
  activeTarget: ProxyTarget | null;
  lastTarget: ProxyTarget | null;
  lastError: string | null;
  connectedSince: number | null;
  credentialsExpiresAt: number | null;
  settings: ExtensionSettings;
  recentLogicalIds: string[];
  proxyConflictWarning: string | null;
  wasProtectedBeforeError: boolean;
  netshieldStats: NetShieldStats;
  cooldownStartByTier: Record<string, number>;
  /** False while the background page is still restoring the persisted session. */
  hydrated: boolean;
  /** Proton explicitly invalidated the refresh token; a fresh sign-in is required. */
  sessionExpired: boolean;
}

export interface PermissionStatus {
  hasProxy: boolean;
  hasAllUrls: boolean;
  privateAllowed: boolean;
}

export interface ForkPayload {
  selector: string;
  state: string;
  persistent?: boolean;
}

export type RuntimeMessage =
  | { type: 'GET_STATE' }
  | { type: 'START_SIGN_IN' }
  | { type: 'SIGN_OUT' }
  | { type: 'ENTER_GUEST_MODE' }
  | { type: 'EXIT_GUEST_MODE' }
  | { type: 'TOGGLE_GUEST_SHIELD'; enabled: boolean }
  | { type: 'GET_SERVERS'; forceRefresh?: boolean }
  | { type: 'CONNECT'; logicalId?: string; country?: string }
  | { type: 'CONNECT_RELAY'; relay: RelayPreset; credentials?: RelayCredentials }
  | { type: 'CHECK_MASKED_IP' }
  | { type: 'DISCONNECT' }
  | { type: 'RECONNECT' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'RESET_NETSHIELD_STATS' }
  | { type: 'APPLY_PROFILE'; profile: VpnProfile }
  | { type: 'CHECK_PERMISSIONS' }
  | { type: 'SIMULATE_SLEEP_ERROR' }
  | { type: 'SIMULATE_SESSION_EXPIRED' }
  | { type: 'PROTON_FORK_RELAY'; payload: ForkPayload; token?: string; extension?: string };

export interface ForkRelayResult {
  token?: string;
  type: 'success' | 'error';
  payload: {
    title?: string;
    message: string;
  };
}
