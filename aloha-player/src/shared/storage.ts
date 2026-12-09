import { ext } from './browser';
import { MAX_RECENT_DOWNLOADS, RECENT_KEY, SETTINGS_KEY } from '../config';
import { DEFAULT_SETTINGS, mergeSettings, type AlohaSettings } from './settings';
import type { DownloadRecord } from './types';

export async function getSettings(): Promise<AlohaSettings> {
  try {
    const stored = await ext.storage.local.get(SETTINGS_KEY);
    return mergeSettings(stored?.[SETTINGS_KEY]);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(next: AlohaSettings): Promise<AlohaSettings> {
  const clean = mergeSettings(next);
  await ext.storage.local.set({ [SETTINGS_KEY]: clean });
  return clean;
}

export async function patchSettings(patch: Partial<AlohaSettings>): Promise<AlohaSettings> {
  const current = await getSettings();
  return saveSettings({ ...current, ...patch });
}

export async function resetSettings(): Promise<AlohaSettings> {
  await ext.storage.local.remove(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS };
}

export async function getRecentDownloads(): Promise<DownloadRecord[]> {
  try {
    const stored = await ext.storage.local.get(RECENT_KEY);
    const list = stored?.[RECENT_KEY];
    return Array.isArray(list) ? (list as DownloadRecord[]).slice(0, MAX_RECENT_DOWNLOADS) : [];
  } catch {
    return [];
  }
}

export async function rememberDownload(record: DownloadRecord): Promise<DownloadRecord[]> {
  const current = await getRecentDownloads();
  const deduped = [record, ...current.filter((entry) => entry.id !== record.id)].slice(
    0,
    MAX_RECENT_DOWNLOADS,
  );
  await ext.storage.local.set({ [RECENT_KEY]: deduped });
  return deduped;
}

export async function updateDownloadRecord(
  id: number,
  patch: Partial<DownloadRecord>,
): Promise<DownloadRecord[]> {
  const current = await getRecentDownloads();
  const next = current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));
  await ext.storage.local.set({ [RECENT_KEY]: next });
  return next;
}

export async function clearRecentDownloads(): Promise<void> {
  await ext.storage.local.remove(RECENT_KEY);
}
