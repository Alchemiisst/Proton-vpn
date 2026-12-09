import { ext } from '../shared/browser';
import {
  clearRecentDownloads,
  getRecentDownloads,
  getSettings,
  patchSettings,
  rememberDownload,
  resetSettings,
  updateDownloadRecord,
} from '../shared/storage';
import { buildDownloadPlan, deriveFilename, sanitizeFilename } from '../shared/media';
import { sanitizeSubfolder, type AlohaSettings } from '../shared/settings';
import type { DownloadRecord, ExtensionMessage } from '../shared/types';

type Response = Record<string, unknown>;

function joinPath(subfolder: string, filename: string): string {
  const folder = sanitizeSubfolder(subfolder);
  return folder ? `${folder}/${filename}` : filename;
}

async function downloadMedia(
  media: { src: string; kind: 'video' | 'image'; title?: string; pageUrl?: string; mime?: string },
  template: string,
  subfolder: string,
  index = 0,
): Promise<{ ok: boolean; filename?: string; error?: string; id?: number }> {
  const plan = buildDownloadPlan({ src: media.src });
  if (plan.strategy !== 'download') {
    return { ok: false, error: plan.reason ?? 'This item cannot be downloaded directly.' };
  }

  const name = deriveFilename({
    url: media.src,
    kind: media.kind,
    template,
    pageTitle: media.title,
    pageUrl: media.pageUrl,
    mime: media.mime,
    index,
  });
  const filename = joinPath(subfolder, name);

  try {
    const id = await ext.downloads.download({
      url: media.src,
      filename,
      conflictAction: 'uniquify',
      saveAs: false,
    });
    await rememberDownload({
      id,
      filename,
      url: media.src,
      kind: media.kind,
      startedAt: Date.now(),
      state: 'in_progress',
    });
    return { ok: true, filename, id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Firefox refused the download: ${message}` };
  }
}

async function ensureDefaults(): Promise<void> {
  await getSettings();
}

async function installMenus(): Promise<void> {
  const menus = ext.menus;
  if (!menus) return;
  try {
    await menus.removeAll();
  } catch {
    /* nothing to clear */
  }
  const items: Array<Record<string, unknown>> = [
    {
      id: 'aloha-open',
      title: 'Open in Aloha Player',
      contexts: ['page', 'video', 'audio'],
    },
    {
      id: 'aloha-save-video',
      title: 'Save video with Aloha Player',
      contexts: ['video', 'link'],
    },
    {
      id: 'aloha-save-image',
      title: 'Save image with Aloha Player',
      contexts: ['image'],
    },
  ];
  for (const item of items) {
    try {
      menus.create(item);
    } catch (error) {
      console.warn('Aloha Player: could not create menu item', error);
    }
  }
}

function mediaFromMenu(info: Record<string, unknown>): {
  src: string;
  kind: 'video' | 'image';
  title?: string;
} | null {
  const src = typeof info.srcUrl === 'string' ? info.srcUrl : null;
  if (!src) return null;
  const kind: 'video' | 'image' = info.mediaType === 'image' ? 'image' : 'video';
  return { src, kind, title: typeof info.linkText === 'string' ? info.linkText : undefined };
}

ext.runtime.onInstalled.addListener(() => {
  void installMenus();
  void ensureDefaults();
});

ext.runtime.onStartup.addListener(() => {
  void installMenus();
});

if (ext.menus) {
  ext.menus.onClicked.addListener((info, tab) => {
    const tabId = tab?.id;
    const id = String(info.menuItemId ?? '');
    if (id === 'aloha-open') {
      if (typeof tabId === 'number') {
        void ext.tabs.sendMessage(tabId, { type: 'OPEN_PLAYER' }).catch(() => undefined);
      }
      return;
    }
    const media = mediaFromMenu(info);
    if (!media) return;
    void getSettings().then((settings) =>
      downloadMedia(media, settings.filenameTemplate, settings.downloadSubfolder).catch(
        (error: unknown) => console.warn('Aloha Player download failed', error),
      ),
    );
  });
}

if (ext.commands) {
  ext.commands.onCommand.addListener((command) => {
    if (command !== 'toggle-player') return;
    void ext.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => {
        if (!tab?.id) return undefined;
        return ext.tabs.sendMessage(tab.id, { type: 'OPEN_PLAYER', toggle: true });
      })
      .catch(() => undefined);
  });
}

ext.downloads.onChanged.addListener((delta) => {
  const id = typeof delta.id === 'number' ? delta.id : undefined;
  if (id === undefined) return;
  const state = delta.state as { current?: string } | undefined;
  const error = delta.error as { current?: string } | undefined;
  const bytes = delta.bytesReceived as { current?: number } | undefined;
  const total = delta.totalBytes as { current?: number } | undefined;
  if (!state && !bytes && !total) return;

  const patch: Partial<DownloadRecord> = {};
  if (state?.current === 'complete') patch.state = 'complete';
  if (state?.current === 'interrupted') patch.state = 'interrupted';
  if (error?.current) patch.error = error.current;
  if (typeof bytes?.current === 'number') patch.bytesReceived = bytes.current;
  if (typeof total?.current === 'number') patch.totalBytes = total.current;
  void updateDownloadRecord(id, patch);
});

async function handle(message: ExtensionMessage): Promise<Response> {
  switch (message.type) {
    case 'GET_SETTINGS': {
      const settings = await getSettings();
      return { ok: true, settings };
    }
    case 'SET_SETTINGS': {
      const settings = await patchSettings(message.patch);
      return { ok: true, settings };
    }
    case 'RESET_SETTINGS': {
      const settings = await resetSettings();
      return { ok: true, settings };
    }
    case 'DOWNLOAD_MEDIA': {
      const result = await downloadMedia(
        message.media,
        message.template,
        message.subfolder,
      );
      return { ...result };
    }
    case 'DOWNLOAD_BATCH': {
      const results = [];
      for (let index = 0; index < message.media.length; index += 1) {
        const item = message.media[index];
        results.push(
          await downloadMedia(item, message.template, message.subfolder, index),
        );
      }
      const ok = results.filter((entry) => entry.ok).length;
      return { ok: ok === results.length, saved: ok, total: results.length, results };
    }
    case 'GET_PAGE_MEDIA': {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return { ok: false, error: 'No active tab.' };
      try {
        const report = await ext.tabs.sendMessage(tab.id, { type: 'GET_PAGE_MEDIA' });
        return { ok: true, report };
      } catch {
        return {
          ok: false,
          error: 'Aloha Player is not available on this page. Reload the tab and try again.',
        };
      }
    }
    case 'OPEN_PLAYER': {
      const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return { ok: false, error: 'No active tab.' };
      try {
        await ext.tabs.sendMessage(tab.id, {
          type: 'OPEN_PLAYER',
          media: message.media,
          gallery: message.gallery,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'This page does not allow the player overlay.' };
      }
    }
    case 'RECENT_DOWNLOADS': {
      return { ok: true, downloads: await getRecentDownloads() };
    }
    case 'CLEAR_RECENT': {
      await clearRecentDownloads();
      return { ok: true };
    }
    default:
      return { ok: false, error: 'Unknown request.' };
  }
}

ext.runtime.onMessage.addListener((message: unknown) => {
  const msg = message as ExtensionMessage;
  if (!msg || typeof msg.type !== 'string') return undefined;
  // Content scripts report their inventory; nothing to store yet, just acknowledge.
  if (msg.type === 'PAGE_MEDIA') return Promise.resolve({ ok: true });
  return handle(msg).catch((error: unknown) => {
    console.warn('Aloha Player: background error', error);
    return { ok: false, error: error instanceof Error ? error.message : 'Unexpected error.' };
  });
});

// Keep the sanitizer reachable for the bundler's dead-code checks and future use.
export const __internals = { sanitizeFilename };
export type { AlohaSettings };
