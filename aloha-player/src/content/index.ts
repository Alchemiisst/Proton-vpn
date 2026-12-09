import { AlohaPlayer } from './player';
import { Launcher } from './launcher';
import { OrientationWatcher, readOrientation } from './orientation';
import { detectMedia, type DetectedMedia } from './detectMedia';
import { ext, isAndroidPlatform } from '../shared/browser';
import { getSettings } from '../shared/storage';
import { decideAutoEnter } from '../shared/geometry';
import { SETTINGS_KEY } from '../config';
import { mergeSettings, type AlohaSettings } from '../shared/settings';
import type { ExtensionMessage, PageMediaReport } from '../shared/types';
import type { MediaRef } from '../shared/media';

interface InjectedFlag {
  __alohaPlayerActive?: boolean;
}

const MIN_GALLERY_IMAGES = 6;

function shouldSkipPage(): boolean {
  if (window.top !== window) return true;
  const type = document.contentType;
  // The browser already shows a native viewer for direct media documents.
  if (/^(image|video|audio)\//.test(type)) return true;
  if (!document.body) return true;
  return false;
}

function scan(settings: AlohaSettings): DetectedMedia {
  return detectMedia(document, location.href, {
    includeImages: settings.showImageDownloads,
    minImagePx: settings.minImagePx,
  });
}

async function main(): Promise<void> {
  if (shouldSkipPage()) return;
  const flag = window as unknown as InjectedFlag;
  if (flag.__alohaPlayerActive) return;
  flag.__alohaPlayerActive = true;

  const isAndroid = isAndroidPlatform();
  let settings = await getSettings();
  let detected = scan(settings);
  let dismissed = false;
  let player: AlohaPlayer | null = null;
  let launcher: Launcher | null = null;
  let lastOpenAt = 0;
  let landscape = readOrientation().landscape;

  const requestDownload = async (
    ref: MediaRef,
  ): Promise<{ ok: boolean; error?: string; filename?: string }> => {
    try {
      const response = (await ext.runtime.sendMessage({
        type: 'DOWNLOAD_MEDIA',
        media: ref,
        template: settings.filenameTemplate,
        subfolder: settings.downloadSubfolder,
      } satisfies ExtensionMessage)) as { ok?: boolean; error?: string; filename?: string } | undefined;
      if (!response) return { ok: false, error: 'The background downloader did not respond.' };
      if (response.ok) return { ok: true, filename: response.filename };
      return { ok: false, error: response.error ?? 'The download failed.' };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Could not reach the downloader.',
      };
    }
  };

  const ensurePlayer = (): AlohaPlayer => {
    if (player) return player;
    player = new AlohaPlayer({
      settings,
      media: detected.media,
      pageUrl: location.href,
      pageTitle: document.title,
      onDownload: requestDownload,
      onRequestRefresh: async () => {
        detected = scan(settings);
        return detected.media;
      },
      onClose: () => {
        // Only a user-initiated close should suppress the next auto-open.
        dismissed = player?.wasDismissed() ?? false;
        launcher?.hide();
        refreshLauncher();
      },
    });
    return player;
  };

  const openPlayer = (ref?: MediaRef): void => {
    const instance = ensurePlayer();
    instance.updateSettings(settings);
    instance.updateMedia(detected.media);
    if (ref) instance.setMediaAndPlay(ref);
    instance.open();
    launcher?.hide();
    lastOpenAt = Date.now();
  };

  const openGallery = (): void => {
    openPlayer();
    // Give the overlay a frame to mount before revealing the sheet.
    window.setTimeout(() => player?.openGallerySheet(), 60);
  };

  /**
   * Single place that decides "open the player now". Called from the rotation
   * watcher *and* from every rescan, so a video that only appears after the
   * device is already sideways (YouTube, lazy players) still opens by itself.
   */
  const maybeAutoOpen = (): void => {
    if (Date.now() - lastOpenAt < 1500) return;
    const decision = decideAutoEnter({
      enabled: true,
      autoLandscape: settings.autoLandscape,
      androidOnly: settings.androidOnly,
      isAndroid,
      landscape,
      hasVideo: detected.videos.length > 0,
      nativeFullscreen: Boolean(document.fullscreenElement),
      hideOnFullscreen: settings.hideOnFullscreen,
      overlayOpen: Boolean(player?.isOpen()),
      userDismissed: dismissed,
    });
    if (decision.enter) openPlayer();
  };

  const refreshLauncher = (): void => {
    if (!launcher) return;
    if (player?.isOpen()) {
      launcher.hide();
      return;
    }
    if (!settings.alwaysShowButton) {
      launcher.hide();
      return;
    }
    if (detected.videos.length > 0) {
      launcher.show(detected.videos.length, 'video');
      return;
    }
    if (settings.showImageDownloads && detected.images.length >= MIN_GALLERY_IMAGES) {
      launcher.show(detected.images.length, 'image');
      return;
    }
    launcher.hide();
  };

  // Cheap counters keep the MutationObserver from re-walking a heavy page on every
  // keystroke of a comment thread: a full scan only runs when media actually changed.
  let lastCounts = { videos: -1, images: -1 };
  let lastScanAt = 0;

  const rescan = (force = false): void => {
    const counts = {
      videos: document.querySelectorAll('video').length,
      images: settings.showImageDownloads ? document.querySelectorAll('img').length : 0,
    };
    const unchanged = counts.videos === lastCounts.videos && counts.images === lastCounts.images;
    if (!force && unchanged) {
      // Churn (chat, comments, tickers) must not trigger a full DOM walk: at most
      // one extra scan every five seconds when the media counts did not change.
      if (Date.now() - lastScanAt < 5000) return;
    }
    lastCounts = counts;
    lastScanAt = Date.now();

    const next = scan(settings);
    const grew = next.videos.length > detected.videos.length;
    detected = next;
    if (player) player.updateMedia(detected.media);
    refreshLauncher();
    if (grew && !player?.isOpen() && lastOpenAt === 0) {
      launcher?.flashHint('Aloha Player found a video');
    }
    maybeAutoOpen();
  };

  launcher = new Launcher({
    onOpen: () => openPlayer(),
    onOpenGallery: () => openGallery(),
    onDismiss: () => {
      dismissed = true;
    },
  });

  refreshLauncher();

  // ------------------------------------------------------------ orientation
  const watcher = new OrientationWatcher((state) => {
    landscape = state.landscape;
    if (!landscape) {
      // Returning to portrait re-arms the auto player for the next rotation.
      dismissed = false;
      return;
    }
    // The video may not be detected yet (YouTube creates it on tap): rescan
    // first, and let maybeAutoOpen() decide with the fresh list.
    rescan(true);
    maybeAutoOpen();
  });
  watcher.start();

  // ------------------------------------------------------------ live page
  let scanTimer: number | null = null;
  const scheduleRescan = (): void => {
    if (scanTimer) window.clearTimeout(scanTimer);
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      rescan();
    }, 500);
  };

  const observer = new MutationObserver((records) => {
    // Ignore our own overlay nodes; only page media changes matter.
    if (records.every((record) => (record.target as Element)?.id === 'aloha-player-host')) return;
    scheduleRescan();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('play', () => rescan(true), true);
  document.addEventListener('loadedmetadata', () => rescan(true), true);
  window.addEventListener('popstate', scheduleRescan);
  window.addEventListener('hashchange', scheduleRescan);

  // ------------------------------------------------------------ messages
  ext.runtime.onMessage.addListener((message: unknown) => {
    const msg = message as ExtensionMessage;
    switch (msg.type) {
      case 'GET_PAGE_MEDIA': {
        rescan(true);
        const report: PageMediaReport = {
          tabId: -1,
          pageUrl: location.href,
          pageTitle: document.title,
          media: detected.media,
        };
        return Promise.resolve(report);
      }
      case 'OPEN_PLAYER': {
        if (msg.toggle && player?.isOpen()) {
          player.close();
          return Promise.resolve({ ok: true, open: false });
        }
        if (msg.gallery) openGallery();
        else openPlayer(msg.media);
        return Promise.resolve({ ok: true, open: true });
      }
      case 'CLOSE_PLAYER':
        player?.close();
        return Promise.resolve({ ok: true });
      default:
        return undefined;
    }
  });

  // ------------------------------------------------------------ settings sync
  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[SETTINGS_KEY]) return;
    settings = mergeSettings(changes[SETTINGS_KEY].newValue);
    if (player) player.updateSettings(settings);
    rescan();
  });

  // Re-evaluate once the page settles (lazy posters / late streams).
  window.setTimeout(() => rescan(), 1200);
  // Late-media safety net: players that only create their <video> after the
  // first tap would otherwise never trigger the landscape auto-open.
  window.setTimeout(() => {
    rescan(true);
    landscape = readOrientation().landscape;
    maybeAutoOpen();
  }, 900);
  window.setTimeout(() => {
    rescan(true);
    landscape = readOrientation().landscape;
    maybeAutoOpen();
  }, 2600);

  window.addEventListener('pagehide', () => {
    watcher.stop();
    observer.disconnect();
    launcher?.destroy();
    player?.destroy();
  });
}

void main();
