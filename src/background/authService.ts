import {
  BASE_DOMAIN_URL,
  FULL_APP_VERSION,
  PROTON_FORK_APP,
  PROTON_FORK_PLAN,
} from '../config';
import { readStored, removeStored, writeStored } from '../shared/storage';
import type { ForkPayload, ProtonSession } from '../shared/types';
import { apiFetch, type ApiFetchOptions, ProtonApiError } from './apiClient';

export const LEGACY_SESSION_STORAGE_KEY = 'proton_session';
export const SESSION_PERSISTENT_KEY = 'proton_session_persistent_v2';
export const SESSION_ACCESS_KEY = 'proton_session_access_v2';
/** Remembers that Proton explicitly invalidated the refresh token, so the UI can say why. */
export const SESSION_EXPIRED_KEY = 'proton_session_expired_v1';

/** Proton's `AUTH_REFRESH_TOKEN_INVALID` error code. */
export const AUTH_REFRESH_TOKEN_INVALID = 10013;
// Cold-boot networks (especially Firefox for Android) need a little patience.
// Deliberately short: a slow boot is worse than a fast retry via the 15 s alarm.
// The alarm loop (RENEW_CREDENTIALS) carries the long-tail retries instead.
const REFRESH_RETRY_DELAYS_MS = [800, 2500];
const REFRESH_TIMEOUT_MS = 7_000;

export interface SessionExpiredNotice {
  at: number;
  username?: string;
}

const FORK_STATE_PREFIX = 'fork_state:';
const FORK_TTL_MS = 15 * 60 * 1000;

interface PersistentSessionRecord {
  uid: string;
  refreshToken: string;
  username?: string;
  planName?: string;
  maxTier: 0 | 1 | 2;
  persistent?: boolean;
  savedAt: number;
}

interface SessionAccessRecord {
  uid: string;
  accessToken: string;
  savedAt: number;
}

interface ForkStateRecord {
  createdAt: number;
}

interface ConsumeForkResponse {
  UID: string;
  AccessToken: string;
  RefreshToken: string;
}

interface RefreshResponse {
  UID: string;
  AccessToken: string;
  RefreshToken: string;
}

interface VpnAccountInfoResponse {
  VPN?: {
    PlanName?: string;
    PlanTitle?: string;
    MaxTier?: number;
  };
}

interface CoreUserResponse {
  User?: {
    Name?: string;
    Email?: string;
  };
}

let inflightRefresh: Promise<ProtonSession | null> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Only a refresh token Proton explicitly rejects may end the session.
 *
 * A bare HTTP status is not enough: captive portals, Cloudflare challenge pages,
 * API gateways and VPN-blocking networks routinely answer 403/401 with HTML.
 * v1.0.2 treated *any* 403 as a dead token, so a flaky network could silently
 * wipe a perfectly good session — that is the "VPN forgot my account after a
 * while" bug. Now the structured Proton error code decides, plus the exact
 * invalid-token message on a 400. Everything else is retried and the stored
 * refresh token is kept.
 */
function isDefinitiveRefreshRejection(error: unknown): boolean {
  if (!(error instanceof ProtonApiError)) return false;
  if (error.code === AUTH_REFRESH_TOKEN_INVALID) return true;
  if (error.status === 400 && /invalid refresh|refresh token.*invalid/i.test(error.message)) {
    return true;
  }
  return false;
}

function isRetryableRefreshError(error: unknown): boolean {
  if (!(error instanceof ProtonApiError)) return false;
  if (error.isNetworkError || error.isTimeout) return true;
  if (error.status === 429 || error.status === 409 || error.status === 422) return true;
  return error.status >= 500 && error.status < 600;
}

export async function readSessionExpiredNotice(): Promise<SessionExpiredNotice | null> {
  const stored = await readStored<SessionExpiredNotice>(SESSION_EXPIRED_KEY, 'local');
  return stored && typeof stored.at === 'number' ? stored : null;
}

export async function clearSessionExpiredNotice(): Promise<void> {
  await removeStored(SESSION_EXPIRED_KEY, 'local');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Reads session in strict storage order: storage.session first, then storage.local.
 * accessToken is kept exclusively in memory-backed storage.session; refreshToken stays in storage.local.
 * Automatically migrates and scrubs any legacy proton_session entry from storage.local.
 */
export async function readSession(): Promise<ProtonSession | null> {
  // Hydrate order: session first, then local
  const sessionAccess = await readStored<SessionAccessRecord>(SESSION_ACCESS_KEY, 'session');
  let persistent = await readStored<PersistentSessionRecord>(SESSION_PERSISTENT_KEY, 'local');

  if (!persistent) {
    const legacy = await readStored<ProtonSession>(LEGACY_SESSION_STORAGE_KEY, 'local');
    if (legacy?.uid && legacy?.refreshToken) {
      await saveSession(legacy);
      return legacy;
    }
    return null;
  }

  const accessToken =
    sessionAccess && sessionAccess.uid === persistent.uid ? sessionAccess.accessToken : '';

  return {
    uid: persistent.uid,
    accessToken,
    refreshToken: persistent.refreshToken,
    username: persistent.username,
    planName: persistent.planName,
    maxTier: persistent.maxTier,
    persistent: persistent.persistent,
    savedAt: sessionAccess?.savedAt ?? persistent.savedAt,
  };
}

export async function saveSession(session: ProtonSession): Promise<void> {
  const persistent: PersistentSessionRecord = {
    uid: session.uid,
    refreshToken: session.refreshToken,
    username: session.username,
    planName: session.planName,
    maxTier: session.maxTier,
    persistent: session.persistent,
    savedAt: session.savedAt,
  };

  const sessionAccess: SessionAccessRecord = {
    uid: session.uid,
    accessToken: session.accessToken,
    savedAt: session.savedAt,
  };

  await Promise.all([
    writeStored(SESSION_ACCESS_KEY, sessionAccess, 'session'),
    writeStored(SESSION_PERSISTENT_KEY, persistent, 'local'),
    removeStored(LEGACY_SESSION_STORAGE_KEY, 'local'),
  ]);
}

export async function clearSession(): Promise<void> {
  await Promise.all([
    removeStored(SESSION_ACCESS_KEY, 'session'),
    removeStored(SESSION_PERSISTENT_KEY, 'local'),
    removeStored(LEGACY_SESSION_STORAGE_KEY, 'local'),
  ]);
}

export async function createAuthorizeUrl(): Promise<{ url: string; state: string }> {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const state = bytesToBase64Url(rawBytes);

  await writeStored<ForkStateRecord>(
    `${FORK_STATE_PREFIX}${state}`,
    { createdAt: Date.now() },
    'local',
  );

  const params = new URLSearchParams({
    app: PROTON_FORK_APP,
    appVersion: FULL_APP_VERSION,
    state,
    t: '1',
    plan: PROTON_FORK_PLAN,
  });

  return {
    state,
    url: `${BASE_DOMAIN_URL}/authorize?${params.toString()}`,
  };
}

export async function consumeFork(
  payload: ForkPayload,
  fetchImpl?: typeof fetch,
): Promise<ProtonSession> {
  if (!payload.state || !payload.selector) {
    throw new Error('Missing fork state or selector.');
  }

  const stateKey = `${FORK_STATE_PREFIX}${payload.state}`;
  const storedState = await readStored<ForkStateRecord>(stateKey, 'local');
  await removeStored(stateKey, 'local');

  if (!storedState || Date.now() - storedState.createdAt > FORK_TTL_MS) {
    throw new Error('Sign-in state expired or invalid. Please start sign-in again.');
  }

  const { data } = await apiFetch<ConsumeForkResponse>(
    `auth/sessions/forks/${encodeURIComponent(payload.selector)}`,
    { method: 'GET', fetchImpl },
  );

  if (!data?.UID || !data?.AccessToken || !data?.RefreshToken) {
    throw new Error('Incomplete session returned by Proton sign-in.');
  }

  let maxTier: 0 | 1 | 2 = 0;
  let planName = 'Proton VPN Free';
  let username: string | undefined;

  const partialSession = { uid: data.UID, accessToken: data.AccessToken };
  try {
    const [vpnRes, userRes] = await Promise.allSettled([
      apiFetch<VpnAccountInfoResponse>('vpn/v2', { session: partialSession, fetchImpl }),
      apiFetch<CoreUserResponse>('core/v4/users', { session: partialSession, fetchImpl }),
    ]);

    if (vpnRes.status === 'fulfilled' && vpnRes.value.data?.VPN) {
      const vpnInfo = vpnRes.value.data.VPN;
      const planLabel = `${vpnInfo.PlanTitle ?? ''} ${vpnInfo.PlanName ?? ''}`.toLowerCase();
      const rawTier = vpnInfo.MaxTier;

      if (typeof rawTier === 'number' && Number.isFinite(rawTier)) {
        maxTier = rawTier >= 2 ? 2 : rawTier === 1 ? 1 : 0;
      } else if (planLabel.includes('free')) {
        // Defensive: some Free plans omit MaxTier, which must never be read as "Plus".
        maxTier = 0;
      } else if (planLabel.includes('plus') || planLabel.includes('unlimited')) {
        maxTier = 2;
      }

      planName =
        vpnInfo.PlanTitle ||
        vpnInfo.PlanName ||
        (maxTier >= 2 ? 'Proton VPN Plus' : 'Proton VPN Free');
    }

    if (userRes.status === 'fulfilled' && userRes.value.data?.User) {
      username = userRes.value.data.User.Name || userRes.value.data.User.Email;
    }
  } catch {
    // Non-fatal: session tokens are already valid
  }

  const session: ProtonSession = {
    uid: data.UID,
    accessToken: data.AccessToken,
    refreshToken: data.RefreshToken,
    username,
    planName,
    maxTier,
    persistent: payload.persistent,
    savedAt: Date.now(),
  };

  await saveSession(session);
  await clearSessionExpiredNotice();
  return session;
}

export async function refreshSession(fetchImpl?: typeof fetch): Promise<ProtonSession | null> {
  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = (async () => {
    const current = await readSession();
    if (!current?.uid || !current?.refreshToken) {
      return null;
    }

    let lastError: unknown = null;

    for (let attempt = 0; attempt <= REFRESH_RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) {
        await sleep(REFRESH_RETRY_DELAYS_MS[attempt - 1]);
      }

      try {
        const { data } = await apiFetch<RefreshResponse>('auth/refresh', {
          method: 'POST',
          session: current,
          // Retries are handled below so we control the total startup budget.
          retryOnNetworkError: false,
          timeoutMs: REFRESH_TIMEOUT_MS,
          fetchImpl,
          body: {
            // Matches Proton's own browser extension: UID travels in body and header.
            UID: current.uid,
            ResponseType: 'token',
            GrantType: 'refresh_token',
            RefreshToken: current.refreshToken,
            RedirectURI: 'https://protonvpn.com',
          },
        });

        if (!data?.AccessToken || !data?.RefreshToken) {
          lastError = new ProtonApiError('Proton returned an incomplete session refresh.', {
            status: 0,
            isNetworkError: true,
          });
          continue;
        }

        // A concurrent sign-out must win over a late refresh result, and a newer
        // rotation must never be clobbered by this slower response (that would
        // leave an already-rotated refresh token on disk, i.e. a dead session).
        const stillStored = await readSession();
        if (!stillStored?.uid || stillStored.uid !== current.uid) {
          return null;
        }
        if (
          stillStored.refreshToken &&
          stillStored.refreshToken !== current.refreshToken &&
          (stillStored.savedAt ?? 0) > (current.savedAt ?? 0)
        ) {
          return stillStored;
        }

        const updated: ProtonSession = {
          ...current,
          uid: data.UID || current.uid,
          accessToken: data.AccessToken,
          refreshToken: data.RefreshToken,
          savedAt: Date.now(),
        };
        await saveSession(updated);
        await clearSessionExpiredNotice();
        return updated;
      } catch (error) {
        lastError = error;

        if (isDefinitiveRefreshRejection(error)) {
          // Proton itself invalidated the token: this is the only path that signs out.
          await clearSession();
          await writeStored<SessionExpiredNotice>(
            SESSION_EXPIRED_KEY,
            { at: Date.now(), username: current.username },
            'local',
          );
          return null;
        }

        if (!isRetryableRefreshError(error) || attempt === REFRESH_RETRY_DELAYS_MS.length) {
          throw error;
        }
      }
    }

    throw lastError ?? new ProtonApiError('Could not refresh the Proton session.', {
      status: 0,
      isNetworkError: true,
    });
  })().finally(() => {
    inflightRefresh = null;
  });

  return inflightRefresh;
}

export async function authenticatedFetch<T>(
  path: string,
  options: Omit<ApiFetchOptions, 'session'> = {},
): Promise<{ status: number; data: T; headers: Headers; session: ProtonSession }> {
  let session = await readSession();
  if (!session) {
    throw new ProtonApiError('Not signed in to Proton VPN.', { status: 401 });
  }

  // After browser restart, accessToken is absent from storage.session: refresh before calling API
  if (!session.accessToken) {
    const refreshed = await refreshSession(options?.fetchImpl);
    if (!refreshed) {
      throw new ProtonApiError('Your Proton session expired. Please sign in again.', {
        status: 401,
      });
    }
    session = refreshed;
  }

  try {
    const res = await apiFetch<T>(path, { ...options, session });
    return { ...res, session };
  } catch (error) {
    if (error instanceof ProtonApiError && error.status === 401) {
      const refreshed = await refreshSession(options?.fetchImpl);
      if (!refreshed) {
        throw new ProtonApiError('Your Proton session expired. Please sign in again.', {
          status: 401,
        });
      }
      const retryRes = await apiFetch<T>(path, { ...options, session: refreshed });
      return { ...retryRes, session: refreshed };
    }
    throw error;
  }
}

export async function revokeRemoteSession(fetchImpl?: typeof fetch): Promise<void> {
  const session = await readSession();
  if (session?.accessToken) {
    try {
      await apiFetch('auth', {
        method: 'DELETE',
        session,
        timeoutMs: 5_000,
        retryOnNetworkError: false,
        fetchImpl,
      });
    } catch {
      // Best-effort revocation; always wipe local and session storage
    }
  }
  await clearSession();
}
