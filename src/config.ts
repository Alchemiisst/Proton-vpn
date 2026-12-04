export const APP_VERSION = '1.3.12';
export const FULL_APP_VERSION = `browser-vpn@${APP_VERSION}`;
export const PROTON_FORK_APP = 'proton-vpn-browser-extension';
export const PROTON_FORK_PLAN = 'vpn2024';

export const BASE_DOMAIN_URL = 'https://account.proton.me';
export const BASE_API_URL = `${BASE_DOMAIN_URL}/api/`;

export const PROXY_SCHEME = 'https' as const;
export const PROXY_STANDARD_BASE_PORT = 4443;
export const PROXY_SECURE_CORE_PORT = 443;

export const TOKEN_DURATION_SECONDS = 1200; // 20 minutes
export const API_TIMEOUT_MS = 20_000;
export const STARTUP_HYDRATION_TIMEOUT_MS = 15_000;
export const LOGICALS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const LOADS_REFRESH_INTERVAL_MINUTES = 15;

export const WAITER_HOST = '127.0.0.1';
export const WAITER_PORT = 9; // RFC 863 discard port — guaranteed fail-closed dead end
export const MAX_AUTH_RETRIES_PER_REQUEST = 3;

export const API_EXCLUDED_HOSTS = [
  'account.proton.me',
  'account.protonvpn.com',
  'api.protonvpn.ch',
] as const;

export const ALARM_NAMES = {
  RENEW_CREDENTIALS: 'proton-vpn-renew-credentials',
  REFRESH_LOADS: 'proton-vpn-refresh-loads',
} as const;
