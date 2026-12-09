export type FitMode = 'fit' | 'fill' | 'zoom';
export type ThemeMode = 'dark' | 'midnight';
/** `float` keeps the site's element mounted (best for YouTube/MSE); `adopt` moves it. */
export type PlaybackMode = 'float' | 'adopt';

export interface AlohaSettings {
  /** Enter the player automatically when the device rotates to landscape. */
  autoLandscape: boolean;
  /** Only auto-enter on Android (keeps desktop browsing untouched). */
  androidOnly: boolean;
  /** Show a small floating launcher on pages that contain video. */
  alwaysShowButton: boolean;
  /** Do nothing while the page itself is in native fullscreen. */
  hideOnFullscreen: boolean;
  /** Default framing for the mirrored video. */
  fitMode: FitMode;
  /** Autoplay the mirrored video (muted autoplay is always allowed by Firefox). */
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  defaultRate: number;
  /** Show video/poster download buttons in the player chrome. */
  showDownloads: boolean;
  /** Include image results in the popup media list. */
  showImageDownloads: boolean;
  /** Double tap left/right seek distance, in seconds. */
  doubleTapSeekSeconds: number;
  /** Horizontal drag to scrub. */
  dragSeek: boolean;
  /** Vertical drag on the left third adjusts brightness. */
  brightnessGesture: boolean;
  /** Vertical drag on the right third adjusts volume. */
  volumeGesture: boolean;
  /** Gesture hints on first open. */
  showGestureHints: boolean;
  /** Ignore images smaller than this on either edge. */
  minImagePx: number;
  /** How long the controls stay on screen after the last touch. */
  chromeTimeoutSeconds: number;
  /** Keep the site's video element in place and float it — far more reliable on YouTube. */
  playbackMode: PlaybackMode;
  /** Remember where playback stopped for each source during this page visit. */
  resumePosition: boolean;
  /** Swipe down in the middle of the picture to close the player. */
  swipeToClose: boolean;
  /** Hold the picture to jump to 2x speed while held. */
  longPressBoost: boolean;
  /** Subfolder inside the browser download directory. */
  downloadSubfolder: string;
  /** Filename template; supports {site} {name} {date} {index} {kind}. */
  filenameTemplate: string;
  theme: ThemeMode;
}

export const DEFAULT_SETTINGS: AlohaSettings = {
  autoLandscape: true,
  androidOnly: true,
  alwaysShowButton: true,
  hideOnFullscreen: true,
  fitMode: 'fit',
  autoplay: true,
  loop: false,
  muted: false,
  defaultRate: 1,
  showDownloads: true,
  showImageDownloads: true,
  doubleTapSeekSeconds: 10,
  dragSeek: true,
  brightnessGesture: true,
  volumeGesture: true,
  showGestureHints: true,
  chromeTimeoutSeconds: 10,
  playbackMode: 'float',
  resumePosition: true,
  swipeToClose: true,
  longPressBoost: true,
  minImagePx: 160,
  downloadSubfolder: 'Aloha Player',
  filenameTemplate: '{site}-{name}-{date}',
  theme: 'dark',
};

const FIT_MODES: FitMode[] = ['fit', 'fill', 'zoom'];
const THEMES: ThemeMode[] = ['dark', 'midnight'];
const PLAYBACK_MODES: PlaybackMode[] = ['float', 'adopt'];
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function clampBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Keeps template placeholders sane and drops path separators / control characters. */
export function sanitizeTemplate(template: unknown): string {
  const fallback = DEFAULT_SETTINGS.filenameTemplate;
  if (typeof template !== 'string') return fallback;
  const cleaned = template
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  // Drop unknown placeholders instead of writing "{foo}" into a filename.
  const stripped = cleaned.replace(/\{([a-z]+)\}/gi, (match, key: string) =>
    ['site', 'name', 'date', 'index', 'kind'].includes(key.toLowerCase()) ? match : '',
  );
  return (
    stripped
      .replace(/-{2,}/g, '-')
      .replace(/^[.\s-]+/, '')
      .replace(/[.\s-]+$/, '') || fallback
  );
}

export function sanitizeSubfolder(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.downloadSubfolder;
  const cleaned = value
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.replace(/[:*?"<>|\u0000-\u001f]/g, '').trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
  return cleaned.slice(0, 96);
}

export function clampRate(value: unknown): number {
  const rate = clampNumber(value, 0.25, 2, 1);
  // Snap to the nearest offered rate so the UI never shows an unselectable value.
  return PLAYBACK_RATES.reduce(
    (best, candidate) => (Math.abs(candidate - rate) < Math.abs(best - rate) ? candidate : best),
    PLAYBACK_RATES[0] as number,
  );
}

/** Merges persisted (possibly partial or corrupt) settings with safe defaults. */
export function mergeSettings(raw: unknown): AlohaSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<AlohaSettings>;
  return {
    autoLandscape: clampBoolean(input.autoLandscape, DEFAULT_SETTINGS.autoLandscape),
    androidOnly: clampBoolean(input.androidOnly, DEFAULT_SETTINGS.androidOnly),
    alwaysShowButton: clampBoolean(input.alwaysShowButton, DEFAULT_SETTINGS.alwaysShowButton),
    hideOnFullscreen: clampBoolean(input.hideOnFullscreen, DEFAULT_SETTINGS.hideOnFullscreen),
    fitMode: FIT_MODES.includes(input.fitMode as FitMode)
      ? (input.fitMode as FitMode)
      : DEFAULT_SETTINGS.fitMode,
    autoplay: clampBoolean(input.autoplay, DEFAULT_SETTINGS.autoplay),
    loop: clampBoolean(input.loop, DEFAULT_SETTINGS.loop),
    muted: clampBoolean(input.muted, DEFAULT_SETTINGS.muted),
    defaultRate: clampRate(input.defaultRate),
    showDownloads: clampBoolean(input.showDownloads, DEFAULT_SETTINGS.showDownloads),
    showImageDownloads: clampBoolean(input.showImageDownloads, DEFAULT_SETTINGS.showImageDownloads),
    doubleTapSeekSeconds: Math.round(
      clampNumber(input.doubleTapSeekSeconds, 5, 30, DEFAULT_SETTINGS.doubleTapSeekSeconds),
    ),
    dragSeek: clampBoolean(input.dragSeek, DEFAULT_SETTINGS.dragSeek),
    brightnessGesture: clampBoolean(
      input.brightnessGesture,
      DEFAULT_SETTINGS.brightnessGesture,
    ),
    volumeGesture: clampBoolean(input.volumeGesture, DEFAULT_SETTINGS.volumeGesture),
    showGestureHints: clampBoolean(input.showGestureHints, DEFAULT_SETTINGS.showGestureHints),
    chromeTimeoutSeconds: Math.round(
      clampNumber(input.chromeTimeoutSeconds, 3, 30, DEFAULT_SETTINGS.chromeTimeoutSeconds),
    ),
    playbackMode: PLAYBACK_MODES.includes(input.playbackMode as PlaybackMode)
      ? (input.playbackMode as PlaybackMode)
      : DEFAULT_SETTINGS.playbackMode,
    resumePosition: clampBoolean(input.resumePosition, DEFAULT_SETTINGS.resumePosition),
    swipeToClose: clampBoolean(input.swipeToClose, DEFAULT_SETTINGS.swipeToClose),
    longPressBoost: clampBoolean(input.longPressBoost, DEFAULT_SETTINGS.longPressBoost),
    minImagePx: Math.round(clampNumber(input.minImagePx, 64, 1024, DEFAULT_SETTINGS.minImagePx)),
    downloadSubfolder: sanitizeSubfolder(input.downloadSubfolder),
    filenameTemplate: sanitizeTemplate(input.filenameTemplate),
    theme: THEMES.includes(input.theme as ThemeMode)
      ? (input.theme as ThemeMode)
      : DEFAULT_SETTINGS.theme,
  };
}
