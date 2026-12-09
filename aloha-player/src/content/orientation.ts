export interface OrientationState {
  landscape: boolean;
  width: number;
  height: number;
  source: 'screen.orientation' | 'matchMedia' | 'resize';
}

export function orientationFrom(width: number, height: number): boolean {
  return width > height;
}

/**
 * Reads the current orientation using the most reliable signal available.
 * Firefox Android exposes `screen.orientation`; older builds fall back to a
 * media query, and finally to the visual viewport size.
 */
export function readOrientation(): OrientationState {
  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;

  try {
    const type = window.screen?.orientation?.type;
    if (type === 'landscape-primary' || type === 'landscape-secondary') {
      return { landscape: true, width, height, source: 'screen.orientation' };
    }
    if (type === 'portrait-primary' || type === 'portrait-secondary') {
      return { landscape: false, width, height, source: 'screen.orientation' };
    }
  } catch {
    /* ignore, fall through */
  }

  try {
    if (window.matchMedia) {
      return {
        landscape: window.matchMedia('(orientation: landscape)').matches,
        width,
        height,
        source: 'matchMedia',
      };
    }
  } catch {
    /* ignore */
  }

  return { landscape: orientationFrom(width, height), width, height, source: 'resize' };
}

export class OrientationWatcher {
  private listeners: Array<() => void> = [];
  private timer: number | null = null;
  private last: OrientationState;

  constructor(
    private readonly onChange: (state: OrientationState) => void,
    private readonly debounceMs = 180,
  ) {
    this.last = readOrientation();
  }

  current(): OrientationState {
    return this.last;
  }

  start(): void {
    const schedule = () => this.schedule();
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule, { passive: true });
    this.listeners.push(() => window.removeEventListener('resize', schedule));
    this.listeners.push(() => window.removeEventListener('orientationchange', schedule));
    this.listeners.push(() => window.visualViewport?.removeEventListener('resize', schedule));

    try {
      const media = window.matchMedia('(orientation: landscape)');
      media.addEventListener('change', schedule);
      this.listeners.push(() => media.removeEventListener('change', schedule));
    } catch {
      /* matchMedia unavailable */
    }

    try {
      const orientation = window.screen?.orientation;
      orientation?.addEventListener?.('change', schedule);
      this.listeners.push(() => orientation?.removeEventListener?.('change', schedule));
    } catch {
      /* screen.orientation unavailable */
    }
  }

  private schedule(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      const next = readOrientation();
      this.last = next;
      this.onChange(next);
    }, this.debounceMs);
  }

  stop(): void {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    this.listeners.forEach((off) => off());
    this.listeners = [];
  }
}
