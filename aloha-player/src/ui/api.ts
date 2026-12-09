import { ext } from '../shared/browser';
import { DEFAULT_SETTINGS, mergeSettings, type AlohaSettings } from '../shared/settings';
import { deriveFilename, type MediaRef } from '../shared/media';
import type { DownloadRecord, ExtensionMessage, PageMediaReport } from '../shared/types';

export interface PageSnapshot {
  ok: boolean;
  media: MediaRef[];
  pageUrl?: string;
  pageTitle?: string;
  error?: string;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : 'Unexpected error.';
}

async function send<T>(payload: ExtensionMessage): Promise<T> {
  const response = await ext.runtime.sendMessage(payload);
  return response as T;
}

function isReport(value: unknown): value is PageMediaReport {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as PageMediaReport).media);
}

export async function loadSettings(): Promise<AlohaSettings> {
  try {
    const response = await send<{ ok?: boolean; settings?: unknown }>({ type: 'GET_SETTINGS' });
    return mergeSettings(response?.settings);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(patch: Partial<AlohaSettings>): Promise<AlohaSettings> {
  const response = await send<{ ok?: boolean; settings?: unknown }>({ type: 'SET_SETTINGS', patch });
  return mergeSettings(response?.settings);
}

export async function resetSettings(): Promise<AlohaSettings> {
  const response = await send<{ ok?: boolean; settings?: unknown }>({ type: 'RESET_SETTINGS' });
  return mergeSettings(response?.settings);
}

export async function loadPageMedia(): Promise<PageSnapshot> {
  try {
    const response = await send<{ ok?: boolean; report?: unknown; error?: string }>({
      type: 'GET_PAGE_MEDIA',
    });
    if (!response?.ok) {
      return { ok: false, media: [], error: response?.error ?? 'This page cannot be scanned.' };
    }
    if (!isReport(response.report)) {
      return { ok: false, media: [], error: 'The page did not return a media list.' };
    }
    return {
      ok: true,
      media: response.report.media,
      pageUrl: response.report.pageUrl,
      pageTitle: response.report.pageTitle,
    };
  } catch (error) {
    return {
      ok: false,
      media: [],
      error: `${messageOf(error)} — reload the tab and try again.`,
    };
  }
}

export async function requestOpenPlayer(
  media?: MediaRef,
  gallery = false,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await send<{ ok?: boolean; error?: string }>({
      type: 'OPEN_PLAYER',
      media,
      gallery,
    });
    return { ok: Boolean(response?.ok), error: response?.error };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export interface SaveResult {
  ok: boolean;
  filename?: string;
  error?: string;
}

export async function saveMedia(media: MediaRef, settings: AlohaSettings): Promise<SaveResult> {
  try {
    const response = await send<{ ok?: boolean; filename?: string; error?: string }>({
      type: 'DOWNLOAD_MEDIA',
      media,
      template: settings.filenameTemplate,
      subfolder: settings.downloadSubfolder,
    });
    return {
      ok: Boolean(response?.ok),
      filename: response?.filename,
      error: response?.error,
    };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function saveBatch(
  media: MediaRef[],
  settings: AlohaSettings,
): Promise<{ ok: boolean; saved?: number; total?: number; error?: string }> {
  try {
    const response = await send<{ ok?: boolean; saved?: number; total?: number; error?: string }>({
      type: 'DOWNLOAD_BATCH',
      media,
      template: settings.filenameTemplate,
      subfolder: settings.downloadSubfolder,
    });
    return {
      ok: Boolean(response?.ok),
      saved: response?.saved,
      total: response?.total,
      error: response?.error,
    };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function loadRecent(): Promise<DownloadRecord[]> {
  try {
    const response = await send<{ ok?: boolean; downloads?: DownloadRecord[] }>({
      type: 'RECENT_DOWNLOADS',
    });
    return Array.isArray(response?.downloads) ? response.downloads : [];
  } catch {
    return [];
  }
}

export async function clearRecent(): Promise<void> {
  try {
    await send({ type: 'CLEAR_RECENT' });
  } catch {
    /* ignore */
  }
}

export function previewFilename(media: MediaRef, settings: AlohaSettings): string {
  return deriveFilename({
    url: media.src,
    kind: media.kind,
    template: settings.filenameTemplate,
    pageTitle: media.title,
    pageUrl: media.pageUrl,
    mime: media.mime,
  });
}

export function openOptionsPage(): void {
  const opener = ext.runtime.openOptionsPage;
  if (opener) {
    void opener().catch(() => {
      void ext.tabs.create({ url: 'options.html' });
    });
    return;
  }
  void ext.tabs.create({ url: 'options.html' });
}
