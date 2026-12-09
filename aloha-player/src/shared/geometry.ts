import type { FitMode } from './settings';

export interface Size {
  width: number;
  height: number;
}

export interface RectLike {
  width: number;
  height: number;
}

/** Contain-style box that keeps the media aspect ratio inside the viewport. */
export function fitContain(
  viewportWidth: number,
  viewportHeight: number,
  mediaWidth: number,
  mediaHeight: number,
): Size {
  if (viewportWidth <= 0 || viewportHeight <= 0) return { width: 0, height: 0 };
  if (mediaWidth <= 0 || mediaHeight <= 0) {
    return { width: viewportWidth, height: viewportHeight };
  }
  const scale = Math.min(viewportWidth / mediaWidth, viewportHeight / mediaHeight);
  return {
    width: Math.round(mediaWidth * scale),
    height: Math.round(mediaHeight * scale),
  };
}

/** `object-fit` plus an optional extra zoom for the "Zoom" framing (fills and crops). */
export function fitModeStyle(
  mode: FitMode,
  mediaAspect: number,
  containerAspect: number,
): { objectFit: 'contain' | 'cover'; scale: number } {
  if (mode === 'fit') return { objectFit: 'contain', scale: 1 };
  if (mode === 'fill') return { objectFit: 'cover', scale: 1 };
  // zoom: cover + extra 1.25x for a tighter cinematic crop
  const base = mediaAspect > containerAspect ? mediaAspect / containerAspect : 1;
  const scale = Math.min(2.5, Math.max(1, base) * 1.15);
  return { objectFit: 'cover', scale };
}

export function seekTarget(current: number, deltaSeconds: number, duration: number): number {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const next = current + deltaSeconds;
  if (next < 0) return 0;
  if (safeDuration && next > safeDuration) return safeDuration;
  return Number.isFinite(next) ? next : 0;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Maps a horizontal drag across the viewport to a time delta. */
export function gestureSeekDelta(
  startX: number,
  endX: number,
  viewportWidth: number,
  duration: number,
  sensitivity = 1,
): number {
  if (viewportWidth <= 0 || !Number.isFinite(duration) || duration <= 0) return 0;
  const ratio = (endX - startX) / viewportWidth;
  // A full-width drag covers half the media duration by default.
  const delta = ratio * duration * 0.5 * Math.min(3, Math.max(0.2, sensitivity));
  return Math.round(delta * 10) / 10;
}

/** Volume slider from a vertical drag: dragging up raises volume. */
export function gestureVolumeDelta(startY: number, endY: number, viewportHeight: number): number {
  if (viewportHeight <= 0) return 0;
  const ratio = (startY - endY) / viewportHeight;
  return Math.round(ratio * 1.5 * 100) / 100;
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function clampFilter(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(2, Math.max(0.3, value));
}

export function isLandscape(width: number, height: number): boolean {
  return width > height;
}

export interface AutoEnterInput {
  enabled: boolean;
  autoLandscape: boolean;
  androidOnly: boolean;
  isAndroid: boolean;
  landscape: boolean;
  hasVideo: boolean;
  nativeFullscreen: boolean;
  hideOnFullscreen: boolean;
  overlayOpen: boolean;
  userDismissed: boolean;
}

export interface AutoEnterDecision {
  enter: boolean;
  reason: string;
}

/**
 * Single source of truth for "should the landscape player open by itself?".
 * Kept pure so the behaviour is unit-tested rather than guessed at runtime.
 */
export function decideAutoEnter(input: AutoEnterInput): AutoEnterDecision {
  if (!input.enabled) return { enter: false, reason: 'extension disabled' };
  if (input.overlayOpen) return { enter: false, reason: 'already open' };
  if (!input.autoLandscape) return { enter: false, reason: 'auto landscape off' };
  if (!input.landscape) return { enter: false, reason: 'portrait' };
  if (!input.hasVideo) return { enter: false, reason: 'no video on page' };
  if (input.androidOnly && !input.isAndroid) return { enter: false, reason: 'desktop' };
  if (input.hideOnFullscreen && input.nativeFullscreen) {
    return { enter: false, reason: 'site is fullscreen' };
  }
  if (input.userDismissed) return { enter: false, reason: 'dismissed for this page' };
  return { enter: true, reason: 'landscape with video' };
}

export const ASPECT_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'Auto', value: 0 },
  { label: '16:9', value: 16 / 9 },
  { label: '4:3', value: 4 / 3 },
  { label: '1:1', value: 1 },
  { label: '9:16', value: 9 / 16 },
];
