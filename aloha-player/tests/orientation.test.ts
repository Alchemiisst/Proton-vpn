import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrientationWatcher, orientationFrom, readOrientation } from '../src/content/orientation';

type MediaStub = { matches: boolean; listeners: Array<() => void>; addEventListener: (t: string, cb: () => void) => void; removeEventListener: (t: string, cb: () => void) => void };

function stubMatchMedia(matches: boolean): MediaStub {
  const listeners: Array<() => void> = [];
  return {
    matches,
    listeners,
    addEventListener: (_type, callback) => listeners.push(callback),
    removeEventListener: (_type, callback) => {
      const index = listeners.indexOf(callback);
      if (index >= 0) listeners.splice(index, 1);
    },
  };
}

describe('orientationFrom', () => {
  it('compares width and height', () => {
    expect(orientationFrom(800, 400)).toBe(true);
    expect(orientationFrom(400, 800)).toBe(false);
  });
});

describe('readOrientation', () => {
  const originalMatchMedia = window.matchMedia;
  const originalScreen = window.screen;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'screen', { value: originalScreen, configurable: true });
  });

  it('trusts screen.orientation when it reports a landscape type', () => {
    Object.defineProperty(window, 'screen', {
      value: { orientation: { type: 'landscape-primary' } },
      configurable: true,
    });
    const state = readOrientation();
    expect(state.landscape).toBe(true);
    expect(state.source).toBe('screen.orientation');
  });

  it('trusts screen.orientation when it reports portrait', () => {
    Object.defineProperty(window, 'screen', {
      value: { orientation: { type: 'portrait-secondary' } },
      configurable: true,
    });
    expect(readOrientation().landscape).toBe(false);
  });

  it('falls back to the orientation media query', () => {
    Object.defineProperty(window, 'screen', { value: { orientation: { type: 'unknown' } }, configurable: true });
    window.matchMedia = ((query: string) =>
      ({ ...stubMatchMedia(query.includes('landscape')) }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const state = readOrientation();
    expect(state.landscape).toBe(true);
    expect(state.source).toBe('matchMedia');
  });

  it('falls back to the viewport when nothing else exists', () => {
    Object.defineProperty(window, 'screen', { value: {}, configurable: true });
    // @ts-expect-error deliberately removing matchMedia for the fallback path
    window.matchMedia = undefined;
    Object.defineProperty(window, 'innerWidth', { value: 420, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    const state = readOrientation();
    expect(state.landscape).toBe(false);
    expect(state.source).toBe('resize');
  });
});

describe('OrientationWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.matchMedia = ((query: string) =>
      ({ ...stubMatchMedia(false), media: query }) as unknown as MediaQueryList) as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces bursts of resize events into a single callback', () => {
    const onChange = vi.fn();
    const watcher = new OrientationWatcher(onChange, 100);
    watcher.start();
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(120);
    expect(onChange).toHaveBeenCalledTimes(1);
    watcher.stop();
  });

  it('stops reporting after stop()', () => {
    const onChange = vi.fn();
    const watcher = new OrientationWatcher(onChange, 50);
    watcher.start();
    watcher.stop();
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(200);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('exposes the last known state', () => {
    const watcher = new OrientationWatcher(() => undefined, 10);
    expect(typeof watcher.current().landscape).toBe('boolean');
    watcher.stop();
  });
});
