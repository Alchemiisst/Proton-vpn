import { ALARM_NAMES, TOKEN_DURATION_SECONDS } from '../config';
import { readStored, removeStored, writeStored } from '../shared/storage';
import type { ProxyCredentials } from '../shared/types';
import { authenticatedFetch, readSession } from './authService';

export const CREDS_STORAGE_KEY = 'proton_proxy_credentials';

interface BrowserTokenResponse {
  Username: string;
  Password: string;
  Expire?: number;
}

let memoryCreds: ProxyCredentials | null = null;
let inflightFetch: Promise<ProxyCredentials> | null = null;

export function getCachedCredentialsSync(): ProxyCredentials | null {
  if (memoryCreds && memoryCreds.expiresAt > Date.now()) {
    return memoryCreds;
  }
  return null;
}

export async function hydrateCredentials(): Promise<ProxyCredentials | null> {
  // Hardened: proxy credentials live in memory-backed storage.session only
  const stored = await readStored<ProxyCredentials>(CREDS_STORAGE_KEY, 'session');
  // Scrub any legacy credential entry left in storage.local
  await removeStored(CREDS_STORAGE_KEY, 'local').catch(() => undefined);

  if (stored && stored.expiresAt > Date.now()) {
    memoryCreds = stored;
    return stored;
  }
  memoryCreds = null;
  return null;
}

export async function clearProxyCredentials(): Promise<void> {
  memoryCreds = null;
  await Promise.all([
    removeStored(CREDS_STORAGE_KEY, 'session'),
    removeStored(CREDS_STORAGE_KEY, 'local'),
  ]);
  const b = (globalThis as { browser?: typeof browser }).browser;
  await b?.alarms?.clear(ALARM_NAMES.RENEW_CREDENTIALS).catch(() => undefined);
}

function scheduleRenewalAlarm(renewAt: number): void {
  const b = (globalThis as { browser?: typeof browser }).browser;
  if (!b?.alarms) return;
  const targetWhen = Math.max(Date.now() + 30_000, renewAt);
  b.alarms.create(ALARM_NAMES.RENEW_CREDENTIALS, { when: targetWhen });
}

/**
 * Obtains short-lived Proton HTTPS proxy credentials (20-min TTL).
 * Stores credentials strictly in storage.session, deduplicates concurrent callers,
 * and schedules proactive half-life renewal via browser.alarms.
 */
export async function getOrFetchProxyCredentials(
  options: { forceRefresh?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<ProxyCredentials> {
  const session = await readSession();
  if (!session) {
    throw new Error('Cannot fetch proxy credentials without an active Proton session.');
  }

  const now = Date.now();
  if (
    !options.forceRefresh &&
    memoryCreds &&
    memoryCreds.sessionUid === session.uid &&
    now < memoryCreds.renewAt
  ) {
    return memoryCreds;
  }

  if (!options.forceRefresh) {
    const stored = await readStored<ProxyCredentials>(CREDS_STORAGE_KEY, 'session');
    if (stored && stored.sessionUid === session.uid && now < stored.renewAt) {
      memoryCreds = stored;
      scheduleRenewalAlarm(stored.renewAt);
      return stored;
    }
  }

  if (inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    const res = await authenticatedFetch<BrowserTokenResponse>(
      `vpn/v1/browser/token?Duration=${TOKEN_DURATION_SECONDS}`,
      {
        method: 'GET',
        fetchImpl: options.fetchImpl,
      },
    );

    if (!res.data?.Username || !res.data?.Password) {
      throw new Error('Proton API returned empty proxy credentials.');
    }

    const expireSeconds =
      typeof res.data.Expire === 'number' && res.data.Expire > 60
        ? res.data.Expire
        : TOKEN_DURATION_SECONDS;
    const fetchedAt = Date.now();
    const expiresAt = fetchedAt + expireSeconds * 1000;
    const renewAt = fetchedAt + Math.floor((expireSeconds * 1000) / 2);

    const creds: ProxyCredentials = {
      username: res.data.Username,
      password: res.data.Password,
      expiresAt,
      renewAt,
      sessionUid: res.session.uid,
    };

    memoryCreds = creds;
    await writeStored(CREDS_STORAGE_KEY, creds, 'session');
    scheduleRenewalAlarm(renewAt);
    return creds;
  })().finally(() => {
    inflightFetch = null;
  });

  return inflightFetch;
}
