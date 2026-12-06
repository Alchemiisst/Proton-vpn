import { LOGICALS_CACHE_TTL_MS } from '../config';
import { PUBLIC_SERVER_CATALOG } from '../shared/publicCatalog';
import { readStored, removeStored, writeStored } from '../shared/storage';
import type { LogicalServer } from '../shared/types';
import { apiFetch } from './apiClient';
import { authenticatedFetch } from './authService';

const LOGICALS_CACHE_KEY = 'proton_logicals_cache';

export interface LogicalsCache {
  logicals: LogicalServer[];
  lastModified: string | null;
  statusId: string | null;
  cachedAt: number;
}

interface LogicalsApiResponse {
  LogicalServers: LogicalServer[];
  StatusID?: string;
}

interface LoadsApiResponse {
  LogicalServers: Array<{
    ID: string;
    Load: number;
    Score: number;
    Status: number;
  }>;
}

export async function readCachedLogicals(): Promise<LogicalsCache | null> {
  return (await readStored<LogicalsCache>(LOGICALS_CACHE_KEY, 'local')) ?? null;
}

export async function clearLogicalsCache(): Promise<void> {
  await removeStored(LOGICALS_CACHE_KEY, 'local');
}

export async function fetchLogicalServers(
  options: { forceRefresh?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<LogicalsCache> {
  const existing = await readCachedLogicals();
  if (
    !options.forceRefresh &&
    existing &&
    existing.logicals.length > 0 &&
    Date.now() - existing.cachedAt < LOGICALS_CACHE_TTL_MS
  ) {
    return existing;
  }

  const headers: Record<string, string> = {
    'x-pm-response-truncation-permitted': 'true',
  };
  if (existing?.lastModified && !options.forceRefresh) {
    headers['If-Modified-Since'] = existing.lastModified;
  }

  try {
    const res = await authenticatedFetch<LogicalsApiResponse>('vpn/v2/logicals', {
      method: 'GET',
      headers,
      fetchImpl: options.fetchImpl,
    });

    if (res.status === 304 && existing) {
      const refreshed: LogicalsCache = { ...existing, cachedAt: Date.now() };
      await writeStored(LOGICALS_CACHE_KEY, refreshed, 'local');
      return refreshed;
    }

    const logicals = Array.isArray(res.data?.LogicalServers) ? res.data.LogicalServers : [];

    // Never let a truncated/empty payload wipe a good cache: the response is
    // truncation-permitted, so an empty list is a transport artefact, not a real state.
    if (logicals.length === 0 && existing && existing.logicals.length > 0) {
      return existing;
    }

    const cache: LogicalsCache = {
      logicals,
      lastModified: res.headers.get('Last-Modified'),
      statusId: res.data?.StatusID ?? null,
      cachedAt: Date.now(),
    };
    await writeStored(LOGICALS_CACHE_KEY, cache, 'local');
    return cache;
  } catch (error) {
    // Graceful stale fallback if network fails while a valid cache exists
    if (existing && existing.logicals.length > 0) {
      return existing;
    }
    throw error;
  }
}

export async function refreshServerLoads(fetchImpl?: typeof fetch): Promise<LogicalsCache | null> {
  const existing = await readCachedLogicals();
  if (!existing || existing.logicals.length === 0) {
    return null;
  }

  const res = await authenticatedFetch<LoadsApiResponse>('vpn/v1/loads', {
    method: 'GET',
    fetchImpl,
  });

  if (!Array.isArray(res.data?.LogicalServers)) {
    return existing;
  }

  const loadMap = new Map(res.data.LogicalServers.map((item) => [item.ID, item]));
  const merged = existing.logicals.map((logical) => {
    const update = loadMap.get(logical.ID);
    if (!update) return logical;
    return {
      ...logical,
      Load: update.Load,
      Score: update.Score,
      Status: update.Status,
    };
  });

  const updated: LogicalsCache = {
    ...existing,
    logicals: merged,
    cachedAt: Date.now(),
  };
  await writeStored(LOGICALS_CACHE_KEY, updated, 'local');
  return updated;
}

/**
 * Fetches Proton's public logicals list for Guest Mode exploration,
 * falling back cleanly to the bundled public catalog if unauthenticated
 * API access is restricted or offline.
 */
export async function fetchPublicLogicalServers(
  fetchImpl?: typeof fetch,
): Promise<LogicalsCache> {
  try {
    const res = await apiFetch<LogicalsApiResponse>('vpn/v2/logicals', {
      method: 'GET',
      headers: { 'x-pm-response-truncation-permitted': 'true' },
      fetchImpl,
    });
    if (Array.isArray(res.data?.LogicalServers) && res.data.LogicalServers.length > 0) {
      return {
        logicals: res.data.LogicalServers,
        lastModified: res.headers.get('Last-Modified'),
        statusId: res.data.StatusID ?? null,
        cachedAt: Date.now(),
      };
    }
  } catch {
    // Fall back to bundled public catalog when unauthenticated API access is denied
  }

  return {
    logicals: PUBLIC_SERVER_CATALOG,
    lastModified: null,
    statusId: null,
    cachedAt: Date.now(),
  };
}
