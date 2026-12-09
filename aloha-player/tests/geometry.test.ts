import { describe, expect, it } from 'vitest';
import {
  clampFilter,
  clampProgress,
  clampUnit,
  decideAutoEnter,
  fitContain,
  fitModeStyle,
  gestureSeekDelta,
  gestureVolumeDelta,
  isLandscape,
  seekTarget,
  type AutoEnterInput,
} from '../src/shared/geometry';

describe('fitContain', () => {
  it('letterboxes a wide video into a portrait viewport', () => {
    expect(fitContain(400, 800, 1920, 1080)).toEqual({ width: 400, height: 225 });
  });

  it('pillarboxes a tall video into a wide viewport', () => {
    expect(fitContain(800, 400, 1080, 1920)).toEqual({ width: 225, height: 400 });
  });

  it('falls back to the viewport when the media size is unknown', () => {
    expect(fitContain(800, 400, 0, 0)).toEqual({ width: 800, height: 400 });
  });

  it('returns zeros for a collapsed viewport', () => {
    expect(fitContain(0, 0, 16, 9)).toEqual({ width: 0, height: 0 });
  });
});

describe('fitModeStyle', () => {
  it('uses contain for Fit', () => {
    expect(fitModeStyle('fit', 16 / 9, 4 / 3)).toEqual({ objectFit: 'contain', scale: 1 });
  });

  it('uses cover for Fill', () => {
    expect(fitModeStyle('fill', 16 / 9, 4 / 3)).toEqual({ objectFit: 'cover', scale: 1 });
  });

  it('zooms further than Fill and stays bounded', () => {
    const zoomed = fitModeStyle('zoom', 21 / 9, 4 / 3);
    expect(zoomed.objectFit).toBe('cover');
    expect(zoomed.scale).toBeGreaterThan(1);
    expect(zoomed.scale).toBeLessThanOrEqual(2.5);
  });
});

describe('seekTarget', () => {
  it('clamps to the media bounds', () => {
    expect(seekTarget(5, -10, 100)).toBe(0);
    expect(seekTarget(95, 10, 100)).toBe(100);
    expect(seekTarget(50, 10, 100)).toBe(60);
  });

  it('handles unknown duration', () => {
    expect(seekTarget(30, -10, Number.NaN)).toBe(20);
    expect(seekTarget(2, -10, 0)).toBe(0);
  });
});

describe('gestureSeekDelta', () => {
  it('maps a full-width drag to half the duration', () => {
    expect(gestureSeekDelta(0, 1000, 1000, 120)).toBe(60);
  });

  it('is symmetric for a right-to-left drag', () => {
    expect(gestureSeekDelta(1000, 0, 1000, 120)).toBe(-60);
  });

  it('returns zero without a duration', () => {
    expect(gestureSeekDelta(0, 400, 800, 0)).toBe(0);
    expect(gestureSeekDelta(0, 400, 0, 120)).toBe(0);
  });
});

describe('gestureVolumeDelta', () => {
  it('raises the volume when dragging up', () => {
    expect(gestureVolumeDelta(400, 200, 800)).toBeCloseTo(0.38, 2);
  });

  it('lowers the volume when dragging down', () => {
    expect(gestureVolumeDelta(200, 400, 800)).toBeCloseTo(-0.37, 2);
  });
});

describe('clamps', () => {
  it('keeps values inside their range', () => {
    expect(clampUnit(-1)).toBe(0);
    expect(clampUnit(2)).toBe(1);
    expect(clampUnit(Number.NaN)).toBe(0);
    expect(clampFilter(0.1)).toBe(0.3);
    expect(clampFilter(5)).toBe(2);
    expect(clampProgress(0.42)).toBe(0.42);
    expect(clampProgress(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('detects landscape orientation', () => {
    expect(isLandscape(800, 400)).toBe(true);
    expect(isLandscape(400, 800)).toBe(false);
    expect(isLandscape(400, 400)).toBe(false);
  });
});

describe('decideAutoEnter', () => {
  const base: AutoEnterInput = {
    enabled: true,
    autoLandscape: true,
    androidOnly: true,
    isAndroid: true,
    landscape: true,
    hasVideo: true,
    nativeFullscreen: false,
    hideOnFullscreen: true,
    overlayOpen: false,
    userDismissed: false,
  };

  it('opens on an Android phone rotated to landscape with a video', () => {
    expect(decideAutoEnter(base)).toEqual({ enter: true, reason: 'landscape with video' });
  });

  const cases: Array<[string, Partial<AutoEnterInput>, string]> = [
    ['extension disabled', { enabled: false }, 'extension disabled'],
    ['auto landscape off', { autoLandscape: false }, 'auto landscape off'],
    ['still portrait', { landscape: false }, 'portrait'],
    ['no video on the page', { hasVideo: false }, 'no video on page'],
    ['desktop with Android-only guard', { isAndroid: false, androidOnly: true }, 'desktop'],
    ['site already fullscreen', { nativeFullscreen: true }, 'site is fullscreen'],
    ['player already open', { overlayOpen: true }, 'already open'],
    ['dismissed for this page', { userDismissed: true }, 'dismissed for this page'],
  ];

  it.each(cases)('refuses when %s', (_label, patch, reason) => {
    const decision = decideAutoEnter({ ...base, ...patch });
    expect(decision.enter).toBe(false);
    expect(decision.reason).toBe(reason);
  });

  it('allows desktop rotation when the Android-only guard is off', () => {
    expect(
      decideAutoEnter({ ...base, isAndroid: false, androidOnly: false }).enter,
    ).toBe(true);
  });

  it('ignores native fullscreen when the guard is off', () => {
    expect(
      decideAutoEnter({ ...base, nativeFullscreen: true, hideOnFullscreen: false }).enter,
    ).toBe(true);
  });
});
