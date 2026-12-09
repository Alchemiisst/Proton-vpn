import { iconSvg } from './icons';
import { parseHtml, setIcon, setMarkup } from './dom';
import { PLAYER_CSS } from './styles';
import {
  clampFilter,
  clampUnit,
  fitModeStyle,
  gestureSeekDelta,
  gestureVolumeDelta,
  seekTarget,
} from '../shared/geometry';
import {
  buildDownloadPlan,
  classifySource,
  fitModeLabel,
  formatTime,
  hostLabel,
  type MediaRef,
} from '../shared/media';
import {
  DEFAULT_SETTINGS,
  PLAYBACK_RATES,
  type AlohaSettings,
  type FitMode,
} from '../shared/settings';

export interface PlayerOptions {
  settings: AlohaSettings;
  media: MediaRef[];
  currentId?: string;
  pageUrl: string;
  pageTitle?: string;
  onDownload: (ref: MediaRef) => Promise<{ ok: boolean; error?: string; filename?: string }>;
  onClose?: () => void;
  onRequestRefresh?: () => Promise<MediaRef[]>;
}

interface UiRefs {
  root: HTMLDivElement;
  stage: HTMLDivElement;
  veil: HTMLDivElement;
  hud: HTMLDivElement;
  hudBar: HTMLSpanElement;
  hudLabel: HTMLSpanElement;
  rippleLeft: HTMLDivElement;
  rippleRight: HTMLDivElement;
  center: HTMLDivElement;
  loader: HTMLDivElement;
  top: HTMLElement;
  bottom: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
  galleryCount: HTMLElement;
  scrub: HTMLDivElement;
  waveTrack: SVGPathElement;
  waveFill: SVGPathElement;
  waveThumb: HTMLElement;
  timeNow: HTMLSpanElement;
  timeTotal: HTMLSpanElement;
  playBtn: HTMLButtonElement;
  muteBtn: HTMLButtonElement;
  rateBtn: HTMLButtonElement;
  fitBtn: HTMLButtonElement;
  lockBtn: HTMLButtonElement;
  pipBtn: HTMLButtonElement;
  gallerySheet: HTMLDivElement;
  galleryBody: HTMLDivElement;
  galleryHeadCount: HTMLElement;
  menuSheet: HTMLDivElement;
  menuBody: HTMLDivElement;
  scrim: HTMLDivElement;
  toast: HTMLDivElement;
  lockedHint: HTMLDivElement;
  downloadBtn: HTMLButtonElement;
}

type GestureMode = 'none' | 'seek' | 'volume' | 'brightness' | 'dismiss' | 'pending';
type AttachMode = 'float' | 'adopt' | 'mirror' | 'image' | null;

const DEFAULT_CHROME_TIMEOUT_MS = 10_000;
const DOUBLE_TAP_MS = 320;
const LONG_PRESS_MS = 520;
const DISMISS_THRESHOLD_PX = 140;

function escapeAttributeValue(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (input: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/["\\\]]/g, (char) => `\\${char}`);
}

/** Sine track for the expressive scrubber (viewBox is 100 x 14). */
function wavePath(amplitude: number): string {
  const mid = 7;
  const segments = 20;
  let d = `M 0 ${mid}`;
  for (let index = 0; index < segments; index += 1) {
    const x = index * 5;
    const direction = index % 2 === 0 ? -1 : 1;
    d += ` Q ${x + 2.5} ${mid + direction * amplitude} ${x + 5} ${mid}`;
  }
  return d;
}

/** Playback positions survive closing/reopening the overlay within the same page. */
const resumePositions = new Map<string, number>();

export class AlohaPlayer {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private ui!: UiRefs;
  private theater: Array<{ el: HTMLElement; visibility: string; priority: string }> = [];
  private theaterHtmlStyle: string | null = null;
  private theaterOn = false;
  private theaterScroll = { x: 0, y: 0 };

  private settings: AlohaSettings;
  private media: MediaRef[] = [];
  private current: MediaRef | null = null;
  private pageUrl: string;
  private pageTitle: string;

  private video: HTMLVideoElement | null = null;
  private mode: AttachMode = null;
  private imageEl: HTMLImageElement | null = null;

  private floatInfo: {
    el: HTMLVideoElement;
    style: string | null;
    controls: boolean;
    ancestors: Array<{ el: HTMLElement; style: string | null }>;
  } | null = null;

  private adopted: {
    el: HTMLVideoElement;
    parent: Node;
    placeholder: Comment;
    style: string;
    controls: boolean;
    muted: boolean;
    volume: number;
    rate: number;
    loop: boolean;
  } | null = null;

  private open_ = false;
  private locked = false;
  private dismissed = false;
  private brightness = 1;
  private fallbackDepth = 0;

  private chromeTimer: number | null = null;
  private chromeArmed = false;
  private toastTimer: number | null = null;
  private singleTapTimer: number | null = null;
  private longPressTimer: number | null = null;
  private boosting: { rate: number } | null = null;
  private lastTap: { at: number; x: number } = { at: 0, x: 0 };

  private gesture: {
    mode: GestureMode;
    startX: number;
    startY: number;
    startTime: number;
    startVolume: number;
    startFilter: number;
    moved: boolean;
    seekPreview: number;
    dy: number;
  } = {
    mode: 'none',
    startX: 0,
    startY: 0,
    startTime: 0,
    startVolume: 1,
    startFilter: 1,
    moved: false,
    seekPreview: 0,
    dy: 0,
  };

  private options: PlayerOptions;
  private keyHandler: (event: KeyboardEvent) => void;
  private resizeHandler: () => void;

  constructor(options: PlayerOptions) {
    this.options = options;
    this.settings = options.settings ?? { ...DEFAULT_SETTINGS };
    this.media = options.media ?? [];
    this.pageUrl = options.pageUrl;
    this.pageTitle = options.pageTitle ?? '';

    this.host = document.createElement('div');
    this.host.id = 'aloha-player-host';
    this.host.style.cssText =
      'position:fixed;inset:0;z-index:2147483646;display:block;pointer-events:none;background:transparent;';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    this.build();

    this.current =
      this.media.find((item) => item.id === options.currentId) ??
      this.media.find((item) => item.kind === 'video') ??
      this.media[0] ??
      null;

    this.keyHandler = (event) => this.onKeyDown(event);
    this.resizeHandler = () => this.syncLayout();
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    const style = document.createElement('style');
    style.textContent = PLAYER_CSS;
    this.shadow.appendChild(style);

    const root = document.createElement('div');
    root.className = 'ap-root';
    root.dataset.open = 'false';
    root.dataset.chrome = 'visible';
    root.dataset.sheet = 'false';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Aloha Player');

    setMarkup(
      root,
      `
      <div class="ap-stage">
        <div class="ap-poster" hidden></div>
        <div class="ap-center" data-visible="false">${iconSvg('play', 38)}</div>
        <div class="ap-loader" data-visible="false"><span></span><span></span><span></span></div>
        <div class="ap-locked-hint" data-visible="false">Locked · tap the lock to unlock</div>
      </div>

      <div class="ap-sheet-scrim" data-visible="false"></div>
      <div class="ap-veil"></div>

      <div class="ap-hud" data-visible="false">
        <span class="ap-hud-label">Volume</span>
        <div class="ap-hud-bar"><span></span></div>
      </div>
      <div class="ap-ripple" data-side="left" data-visible="false">${iconSvg('replay', 20)}<span></span></div>
      <div class="ap-ripple" data-side="right" data-visible="false">${iconSvg('replay', 20)}<span></span></div>

      <header class="ap-top">
        <button class="ap-btn ap-round" data-action="close" title="Back to page (Esc)" aria-label="Close player">${iconSvg('chevronDown')}</button>
        <div class="ap-title"><strong></strong><span></span></div>
        <div class="ap-actions">
          <button class="ap-btn" data-action="download" title="Save this video" aria-label="Save video">${iconSvg('download')}</button>
          <span class="ap-iconwrap">
            <button class="ap-btn" data-action="gallery" title="Gallery & downloads" aria-label="Gallery">${iconSvg('gallery')}</button>
            <span class="ap-badge-count" data-ref="galleryCount" hidden>0</span>
          </span>
          <button class="ap-btn" data-action="menu" title="Player options" aria-label="Options">${iconSvg('menu')}</button>
        </div>
      </header>

      <footer class="ap-bottom">
        <div class="ap-wavewrap" data-ref="scrub" data-action="scrub" role="slider" aria-label="Seek" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <svg class="ap-wave" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
            <path class="ap-wave-track" d="${wavePath(1)}" pathLength="100" vector-effect="non-scaling-stroke"/>
            <path class="ap-wave-fill" d="${wavePath(1.4)}" pathLength="100" vector-effect="non-scaling-stroke"/>
          </svg>
          <span class="ap-wave-thumb"></span>
        </div>
        <div class="ap-times">
          <span data-ref="timeNow">0:00</span>
          <span class="ap-time-hint" data-ref="timeHint"></span>
          <span data-ref="timeTotal">--:--</span>
        </div>
        <div class="ap-controls">
          <button class="ap-btn ap-play" data-action="play" aria-label="Play or pause">${iconSvg('play')}</button>
          <button class="ap-btn" data-action="mute" aria-label="Mute">${iconSvg('volume')}</button>
          <button class="ap-chip ap-rate" data-action="rate" title="Playback speed">1×</button>
          <button class="ap-chip ap-fit" data-action="fit" title="Framing">Fit</button>
          <span class="ap-spacer"></span>
          <button class="ap-btn ap-pip" data-action="pip" title="Picture-in-picture" aria-label="Picture-in-picture">${iconSvg('pip')}</button>
          <button class="ap-btn" data-action="fullscreen" title="Fullscreen" aria-label="Fullscreen">${iconSvg('fullscreen')}</button>
          <button class="ap-btn" data-action="lock" title="Lock controls" aria-label="Lock controls">${iconSvg('unlock')}</button>
        </div>
      </footer>

      <section class="ap-sheet ap-gallery" data-ref="gallerySheet" data-open="false" aria-label="Gallery">
        <div class="ap-grabber"></div>
        <div class="ap-sheet-head">
          <div class="ap-sheet-titles"><h2>Media</h2><small data-ref="galleryHeadCount">0 items</small></div>
          <button class="ap-chip ap-chip-primary" data-action="download-all">${iconSvg('download', 16)} Save all</button>
          <button class="ap-btn" data-action="close-sheet" aria-label="Close gallery">${iconSvg('close', 18)}</button>
        </div>
        <div class="ap-sheet-body" data-ref="galleryBody"></div>
      </section>

      <section class="ap-sheet" data-ref="menuSheet" data-open="false" aria-label="Player options">
        <div class="ap-grabber"></div>
        <div class="ap-sheet-head">
          <div class="ap-sheet-titles"><h2>Player</h2><small>${this.escape(this.pageTitle || 'Aloha Player')}</small></div>
          <button class="ap-btn" data-action="close-sheet" aria-label="Close options">${iconSvg('close', 18)}</button>
        </div>
        <div class="ap-sheet-body" data-ref="menuBody"></div>
      </section>

      <div class="ap-lock-dock">
        <button class="ap-btn ap-round" data-action="lock" title="Unlock controls" aria-label="Unlock controls">${iconSvg('lock')}</button>
      </div>

      <div class="ap-toast" data-visible="false"></div>
    `,
    );

    this.shadow.appendChild(root);

    const q = <T extends Element>(ref: string): T =>
      root.querySelector(`[data-ref="${ref}"]`) as T;

    this.ui = {
      root: root as HTMLDivElement,
      stage: root.querySelector('.ap-stage') as HTMLDivElement,
      veil: root.querySelector('.ap-veil') as HTMLDivElement,
      hud: root.querySelector('.ap-hud') as HTMLDivElement,
      hudBar: root.querySelector('.ap-hud-bar span') as HTMLSpanElement,
      hudLabel: root.querySelector('.ap-hud-label') as HTMLSpanElement,
      rippleLeft: root.querySelector('.ap-ripple[data-side="left"]') as HTMLDivElement,
      rippleRight: root.querySelector('.ap-ripple[data-side="right"]') as HTMLDivElement,
      center: root.querySelector('.ap-center') as HTMLDivElement,
      loader: root.querySelector('.ap-loader') as HTMLDivElement,
      top: root.querySelector('.ap-top') as HTMLElement,
      bottom: root.querySelector('.ap-bottom') as HTMLElement,
      title: root.querySelector('.ap-title strong') as HTMLElement,
      subtitle: root.querySelector('.ap-title span') as HTMLElement,
      galleryCount: q<HTMLElement>('galleryCount'),
      scrub: q<HTMLDivElement>('scrub'),
      waveTrack: root.querySelector('.ap-wave-track') as SVGPathElement,
      waveFill: root.querySelector('.ap-wave-fill') as SVGPathElement,
      waveThumb: root.querySelector('.ap-wave-thumb') as HTMLElement,
      timeNow: q<HTMLSpanElement>('timeNow'),
      timeTotal: q<HTMLSpanElement>('timeTotal'),
      playBtn: root.querySelector('[data-action="play"]') as HTMLButtonElement,
      muteBtn: root.querySelector('[data-action="mute"]') as HTMLButtonElement,
      rateBtn: root.querySelector('[data-action="rate"]') as HTMLButtonElement,
      fitBtn: root.querySelector('[data-action="fit"]') as HTMLButtonElement,
      lockBtn: root.querySelector('[data-action="lock"]') as HTMLButtonElement,
      pipBtn: root.querySelector('[data-action="pip"]') as HTMLButtonElement,
      gallerySheet: q<HTMLDivElement>('gallerySheet'),
      galleryBody: q<HTMLDivElement>('galleryBody'),
      galleryHeadCount: q<HTMLElement>('galleryHeadCount'),
      menuSheet: q<HTMLDivElement>('menuSheet'),
      menuBody: q<HTMLDivElement>('menuBody'),
      scrim: root.querySelector('.ap-sheet-scrim') as HTMLDivElement,
      toast: root.querySelector('.ap-toast') as HTMLDivElement,
      lockedHint: root.querySelector('.ap-locked-hint') as HTMLDivElement,
      downloadBtn: root.querySelector('[data-action="download"]') as HTMLButtonElement,
    };

    this.ui.scrub.addEventListener('pointerdown', (event) => this.onScrubPointer(event));
    root.addEventListener('click', (event) => this.onClick(event));
    root.addEventListener('pointerdown', (event) => this.onPointerDown(event), { passive: true });
    // Touching the bars (or a sheet) must never race the auto-hide timer.
    root.addEventListener(
      'pointerdown',
      (event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('.ap-top, .ap-bottom, .ap-sheet, .ap-toast, .ap-hud, .ap-locked-hint')) {
          this.sustainChrome();
        }
      },
      { passive: true },
    );
    root.addEventListener('pointermove', (event) => {
      if (this.ui.scrim.dataset.visible === 'true') return;
      const y = event.clientY;
      const height = window.innerHeight || 1;
      if (y < 96 || y > height - 120) this.sustainChrome();
    }, { passive: true });
    root.addEventListener('pointermove', (event) => this.onPointerMove(event), { passive: true });
    root.addEventListener('pointerup', (event) => this.onPointerUp(event), { passive: true });
    root.addEventListener('pointercancel', () => this.cancelGesture(), { passive: true });

    this.applySettings();
    this.renderMediaList();
    this.renderWave(0);
  }

  private escape(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
      switch (char) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        default:
          return '&#39;';
      }
    });
  }

  // ---------------------------------------------------------------- lifecycle

  mount(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return;
    this.open_ = true;
    this.mount();
    this.ui.root.dataset.open = 'true';
    this.host.style.pointerEvents = 'auto';
    document.addEventListener('keydown', this.keyHandler, true);
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('orientationchange', this.resizeHandler);
    this.attachCurrent();
    // A fresh open always shows the full chrome and keeps it until the user
    // taps the picture; only a deliberate toggle arms the hide timer.
    this.chromeArmed = false;
    this.showChrome();
    if (this.settings.showGestureHints) {
      this.showToast('Tap for controls · double-tap a side to skip · drag up/down for sound and brightness');
    }
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.ui.root.dataset.open = 'false';
    this.ui.root.dataset.sheet = 'false';
    this.ui.gallerySheet.dataset.open = 'false';
    this.ui.menuSheet.dataset.open = 'false';
    this.ui.scrim.dataset.visible = 'false';
    this.host.style.pointerEvents = 'none';
    this.detachVideo();
    this.exitTheater();
    document.removeEventListener('keydown', this.keyHandler, true);
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('orientationchange', this.resizeHandler);
    if (this.chromeTimer) window.clearTimeout(this.chromeTimer);
    this.host.remove();
    this.options.onClose?.();
  }

  destroy(): void {
    this.close();
    this.host.remove();
  }

  markDismissed(): void {
    this.dismissed = true;
  }

  wasDismissed(): boolean {
    return this.dismissed;
  }

  updateSettings(settings: AlohaSettings): void {
    this.settings = settings;
    this.applySettings();
    this.renderMediaList();
  }

  updateMedia(media: MediaRef[]): void {
    const playing = this.current;
    this.media = media;
    this.current = playing
      ? media.find((item) => item.id === playing.id) ?? this.pickInitial()
      : this.pickInitial();
    this.renderMediaList();
  }

  setMediaAndPlay(ref: MediaRef): void {
    this.current = ref;
    if (this.open_) this.attachCurrent();
    this.syncHeader();
  }

  private pickInitial(): MediaRef | null {
    return this.media.find((item) => item.kind === 'video') ?? this.media[0] ?? null;
  }

  private applySettings(): void {
    this.ui.root.dataset.theme = this.settings.theme;
    this.ui.downloadBtn.hidden = !this.settings.showDownloads;
    this.ui.fitBtn.textContent = fitModeLabel(this.settings.fitMode);
    this.ui.rateBtn.textContent = `${this.settings.defaultRate}×`;
    this.syncLayout();
  }

  // ---------------------------------------------------------------- theater
  //
  // Why this exists: v1.1.0 painted a full-screen blurred "backdrop" div at
  // z-index 2147483644 on <html>, with the page's <video> pinned at 2147483645.
  // But the video still lived inside the site's own stacking contexts, so any
  // ancestor with `isolation`, `opacity < 1`, `clip-path` or a z-index trapped
  // it *below* the backdrop: the chrome drew perfectly and the picture stayed
  // invisible.
  //
  // Instead of fighting z-index, the page is hidden. Every sibling along the
  // video's ancestor chain gets `visibility: hidden` and the document turns the
  // player's ink colour. Nothing can paint over the video, no stacking context
  // can out-rank it, and every touched element is restored exactly on close.

  private enterTheater(el: HTMLElement): void {
    // Switching media can change which branch of the DOM must stay visible.
    if (this.theaterOn) this.exitTheater();
    const root = document.documentElement;
    this.theaterOn = true;
    this.theaterScroll = { x: window.scrollX || 0, y: window.scrollY || 0 };
    this.theaterHtmlStyle = root.getAttribute('style');
    root.style.setProperty('background-color', '#0d0812', 'important');
    root.style.setProperty('background-image', 'none', 'important');
    root.style.setProperty('overflow', 'hidden', 'important');

    const hide = (node: HTMLElement): void => {
      if (node.id === 'aloha-player-host') return;
      if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
      this.theater.push({
        el: node,
        visibility: node.style.getPropertyValue('visibility'),
        priority: node.style.getPropertyPriority('visibility'),
      });
      node.style.setProperty('visibility', 'hidden', 'important');
    };

    // Media that lives in our own shadow root (mirrored streams, images) needs
    // no chain walk: the entire page can go dark.
    if (el.getRootNode() !== document) {
      for (const child of Array.from(document.body.children) as HTMLElement[]) hide(child);
      return;
    }

    let child: HTMLElement | null = el;
    while (child && child !== root && child.parentElement) {
      const holder: HTMLElement = child.parentElement;
      for (const sibling of Array.from(holder.children) as HTMLElement[]) {
        if (sibling === child) continue;
        hide(sibling);
      }
      if (holder === root) break;
      child = holder;
    }
  }

  private exitTheater(): void {
    if (!this.theaterOn) return;
    this.theaterOn = false;
    for (const entry of this.theater) {
      if (entry.visibility) {
        entry.el.style.setProperty('visibility', entry.visibility, entry.priority);
      } else {
        entry.el.style.removeProperty('visibility');
        if (entry.el.getAttribute('style') === '') entry.el.removeAttribute('style');
      }
    }
    this.theater = [];
    const root = document.documentElement;
    if (this.theaterHtmlStyle === null) root.removeAttribute('style');
    else root.setAttribute('style', this.theaterHtmlStyle);
    this.theaterHtmlStyle = null;
    try {
      window.scrollTo(this.theaterScroll.x, this.theaterScroll.y);
    } catch {
      /* scroll restoration is a nicety, never a failure */
    }
  }

  // ---------------------------------------------------------------- media

  /**
   * Finds the element that is *actually* showing the picture.
   *
   * Pages often keep several <video> tags around (previews, ads, an old source).
   * Floating the wrong one is another way to end up with a working UI over an
   * empty stage, so the marked element only wins when it is visible or holds
   * media; otherwise the largest playing video is used.
   */
  private pickVideoElement(ref: MediaRef | null): HTMLVideoElement | null {
    const all = Array.from(document.querySelectorAll('video')) as HTMLVideoElement[];
    const area = (v: HTMLVideoElement) => (v.offsetWidth || 0) * (v.offsetHeight || 0);
    const playing = all
      .filter((v) => !v.paused && !v.ended && v.readyState > 0)
      .sort((a, b) => area(b) - area(a))[0];

    if (!ref) return playing ?? all.sort((a, b) => area(b) - area(a))[0] ?? null;

    const marked = document.querySelector(
      `video[data-aloha-media="${escapeAttributeValue(ref.id)}"]`,
    );
    if (marked instanceof HTMLVideoElement) {
      const visible = marked.offsetWidth > 0 && marked.offsetHeight > 0;
      if (visible || marked.readyState >= 1) return marked;
      if (playing) return playing;
      return marked;
    }

    // Nothing is marked: only reuse a page element that really carries this
    // source (blob:/MSE elements have no src to compare, so they are trusted).
    const fallback = playing ?? all.sort((a, b) => area(b) - area(a))[0] ?? null;
    if (!fallback) return null;
    const sources = [fallback.currentSrc, fallback.src].filter(Boolean);
    if (sources.includes(ref.src)) return fallback;
    if (sources.some((value) => value.startsWith('blob:'))) return fallback;
    return null;
  }

  private attachCurrent(): void {
    const ref = this.current;
    this.detachVideo();
    this.fallbackDepth = 0;
    if (!ref) {
      this.showToast('No playable media was found on this page.', 'error');
      return;
    }
    if (ref.kind === 'image') {
      this.showImage(ref);
      return;
    }
    this.syncHeader();

    const pageVideo = this.pickVideoElement(ref);

    if (pageVideo && this.settings.playbackMode === 'adopt') {
      this.adoptVideo(pageVideo, ref);
      return;
    }
    if (pageVideo && this.floatVideo(pageVideo, ref)) {
      return;
    }
    if (pageVideo) {
      this.adoptVideo(pageVideo, ref);
      return;
    }
    this.createVideo(ref);
  }

  /**
   * Keeps the site's element mounted and floats it over the page.
   * This is what makes YouTube/MSE players keep decoding — moving or re-creating
   * the element is what produced the black picture with audio (and vice versa).
   */
  private floatVideo(el: HTMLVideoElement, ref: MediaRef): boolean {
    if (el.getRootNode() !== document) return false;

    const ancestors: Array<{ el: HTMLElement; style: string | null }> = [];
    let node: HTMLElement | null = el.parentElement;
    while (node && node !== document.documentElement) {
      const computed = getComputedStyle(node) as CSSStyleDeclaration & {
        backdropFilter?: string;
        webkitBackdropFilter?: string;
      };
      // Two families of trouble:
      //  * containing blocks — transform/filter/perspective/contain/will-change
      //    make `position: fixed` resolve against the ancestor instead of the
      //    viewport, so the "fullscreen" video lands inside a 400px box.
      //  * stacking contexts — isolation/opacity/clip-path/mask/z-index trap
      //    the video underneath the site's other layers.
      const trapsFixed =
        (computed.transform && computed.transform !== 'none') ||
        (computed.filter && computed.filter !== 'none') ||
        (computed.perspective && computed.perspective !== 'none') ||
        (computed.contain && computed.contain !== 'none' && computed.contain !== 'normal') ||
        (computed.willChange && computed.willChange !== 'auto') ||
        (computed.backdropFilter && computed.backdropFilter !== 'none') ||
        (computed.webkitBackdropFilter && computed.webkitBackdropFilter !== 'none');
      const stacks =
        computed.isolation === 'isolate' ||
        (computed.mixBlendMode && computed.mixBlendMode !== 'normal') ||
        (computed.clipPath && computed.clipPath !== 'none') ||
        (computed.mask && computed.mask !== 'none') ||
        (Number.parseFloat(computed.opacity || '1') < 1) ||
        (computed.position !== 'static' && computed.zIndex !== 'auto');
      if (trapsFixed || stacks) {
        ancestors.push({ el: node, style: node.getAttribute('style') });
      }
      if (trapsFixed) {
        node.style.setProperty('transform', 'none', 'important');
        node.style.setProperty('filter', 'none', 'important');
        node.style.setProperty('perspective', 'none', 'important');
        node.style.setProperty('contain', 'none', 'important');
        node.style.setProperty('will-change', 'auto', 'important');
        node.style.setProperty('backdrop-filter', 'none', 'important');
      }
      if (stacks) {
        node.style.setProperty('isolation', 'auto', 'important');
        node.style.setProperty('mix-blend-mode', 'normal', 'important');
        node.style.setProperty('clip-path', 'none', 'important');
        node.style.setProperty('mask', 'none', 'important');
        node.style.setProperty('opacity', '1', 'important');
        node.style.setProperty('z-index', 'auto', 'important');
      }
      node = node.parentElement;
    }

    this.floatInfo = {
      el,
      style: el.getAttribute('style'),
      controls: el.hasAttribute('controls'),
      ancestors,
    };
    this.mode = 'float';
    this.video = el;

    el.controls = false;
    el.classList.add('ap-floating');
    el.setAttribute('playsinline', '');
    const fixed: Record<string, string> = {
      position: 'fixed',
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
      inset: '0',
      width: '100vw',
      height: '100vh',
      'min-width': '0',
      'min-height': '0',
      'max-width': 'none',
      'max-height': 'none',
      margin: '0',
      padding: '0',
      border: '0',
      'border-radius': '0',
      'z-index': '2147483645',
      'object-fit': 'contain',
      'object-position': 'center',
      transform: 'none',
      'transform-origin': 'center',
      filter: 'none',
      opacity: '1',
      visibility: 'visible',
      display: 'block',
      'background-color': '#0d0812',
      'pointer-events': 'none',
      'box-sizing': 'border-box',
    };
    for (const [property, value] of Object.entries(fixed)) {
      el.style.setProperty(property, value, 'important');
    }

    this.enterTheater(el);
    this.bindVideo(el);
    this.syncLayout();
    this.resumeIfPossible(el, ref);
    if (this.settings.autoplay && el.paused) void el.play().catch(() => undefined);
    return true;
  }

  private adoptVideo(el: HTMLVideoElement, ref: MediaRef): void {
    const parent = el.parentNode;
    if (!parent) {
      this.createVideo(ref);
      return;
    }
    const placeholder = document.createComment('aloha-player-video-placeholder');
    this.adopted = {
      el,
      parent,
      placeholder,
      style: el.getAttribute('style') ?? '',
      controls: el.hasAttribute('controls'),
      muted: el.muted,
      volume: el.volume,
      rate: el.playbackRate,
      loop: el.loop,
    };

    parent.insertBefore(placeholder, el);
    el.classList.add('ap-video');
    el.removeAttribute('width');
    el.removeAttribute('height');
    el.setAttribute(
      'style',
      'width:100%;height:100%;display:block;background:#0d0812;object-fit:contain;transform:scale(1);',
    );
    el.controls = false;
    el.setAttribute('playsinline', '');

    this.mode = 'adopt';
    this.enterTheater(el);
    this.ui.stage.insertBefore(el, this.ui.center);
    this.video = el;
    this.bindVideo(el);
    this.syncLayout();
    this.resumeIfPossible(el, ref);
    if (this.settings.autoplay) void el.play().catch(() => undefined);
  }

  private createVideo(ref: MediaRef): void {
    const video = document.createElement('video');
    video.className = 'ap-video';
    video.src = ref.src;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'metadata';
    video.muted = this.settings.muted;
    video.loop = this.settings.loop;
    if (ref.poster) video.poster = ref.poster;
    video.style.objectFit = 'contain';

    this.mode = 'mirror';
    this.enterTheater(video);
    this.ui.stage.insertBefore(video, this.ui.center);
    this.video = video;
    this.bindVideo(video);

    // Mirroring is only used when the URL is not already inside a page element.
    // Never touch muted/volume: that is what muted the site's audio before.
    document.querySelectorAll('video').forEach((element) => {
      if (element !== video) element.pause();
    });

    if (classifySource(ref.src) === 'hls') {
      this.showToast(
        'HLS playlist: the site player is usually needed. Switch back if this stays black.',
        'error',
      );
    }
    if (this.settings.autoplay) void video.play().catch(() => undefined);
  }

  private resumeIfPossible(el: HTMLVideoElement, ref: MediaRef): void {
    if (!this.settings.resumePosition) return;
    const saved = resumePositions.get(ref.src);
    if (!saved || saved < 5) return;
    const apply = () => {
      if (Number.isFinite(el.duration) && saved < el.duration - 3) {
        try {
          el.currentTime = saved;
        } catch {
          /* seeking before metadata is fine to skip */
        }
      }
    };
    if (el.readyState >= 1) apply();
    else el.addEventListener('loadedmetadata', apply, { once: true });
  }

  private rememberPosition(): void {
    if (!this.settings.resumePosition) return;
    const video = this.video;
    const ref = this.current;
    if (!video || !ref || !Number.isFinite(video.currentTime)) return;
    if (video.currentTime > 5) resumePositions.set(ref.src, video.currentTime);
  }

  private restoreFloat(): void {
    const info = this.floatInfo;
    if (!info) return;
    const { el } = info;
    el.classList.remove('ap-floating');
    if (info.style === null) el.removeAttribute('style');
    else el.setAttribute('style', info.style);
    if (info.controls) el.setAttribute('controls', '');
    else el.removeAttribute('controls');
    for (const ancestor of info.ancestors) {
      if (ancestor.style === null) ancestor.el.removeAttribute('style');
      else ancestor.el.setAttribute('style', ancestor.style);
    }
    this.floatInfo = null;
  }

  private detachVideo(): void {
    if (this.imageEl) {
      this.imageEl.remove();
      this.imageEl = null;
      const poster = this.ui.stage.querySelector('.ap-poster') as HTMLDivElement | null;
      if (poster) {
        poster.hidden = true;
        poster.style.backgroundImage = '';
      }
    }

    const video = this.video;
    if (video) {
      this.rememberPosition();
      this.unbindVideo(video);
      if (this.floatInfo && this.floatInfo.el === video) {
        this.restoreFloat();
      } else if (this.adopted && this.adopted.el === video) {
        const info = this.adopted;
        video.classList.remove('ap-video');
        if (info.style) video.setAttribute('style', info.style);
        else video.removeAttribute('style');
        if (info.controls) video.setAttribute('controls', '');
        else video.removeAttribute('controls');
        video.muted = info.muted;
        video.volume = info.volume;
        video.playbackRate = info.rate;
        video.loop = info.loop;
        if (info.placeholder.parentNode) {
          info.placeholder.parentNode.replaceChild(video, info.placeholder);
        } else if (info.parent) {
          info.parent.appendChild(video);
        }
        this.adopted = null;
      } else if (this.mode === 'mirror') {
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.remove();
      }
    }

    this.video = null;
    this.mode = null;
    this.ui.veil.style.opacity = '0';
    this.ui.root.style.opacity = '';
    this.resetChromeState();
  }

  private resetChromeState(): void {
    this.chromeArmed = false;
    this.ui.playBtn.disabled = false;
    this.ui.pipBtn.disabled = false;
    this.ui.center.dataset.visible = 'false';
    this.ui.loader.dataset.visible = 'false';
    this.ui.timeTotal.textContent = '--:--';
    this.ui.timeNow.textContent = '0:00';
    this.renderWave(0);
  }

  private showImage(ref: MediaRef): void {
    this.syncHeader();
    const poster = this.ui.stage.querySelector('.ap-poster') as HTMLDivElement;
    poster.hidden = false;
    poster.style.backgroundImage = `url("${ref.src.replace(/"/g, '\\"')}")`;
    const img = document.createElement('img');
    img.className = 'ap-video';
    this.imageEl = img;
    img.src = ref.src;
    img.alt = ref.title ?? 'Image';
    img.style.objectFit = 'contain';
    img.style.position = 'relative';
    img.style.zIndex = '2';
    this.mode = 'image';
    this.ui.stage.insertBefore(img, this.ui.center);
    this.ui.playBtn.disabled = true;
    this.ui.pipBtn.disabled = true;
    this.ui.center.dataset.visible = 'false';
    this.ui.loader.dataset.visible = 'false';
    this.ui.timeNow.textContent = '0:00';
    this.ui.timeTotal.textContent = `${ref.width ?? '?'}×${ref.height ?? '?'}`;
  }

  // ---------------------------------------------------------------- bindings

  private bindVideo(video: HTMLVideoElement): void {
    video.addEventListener('play', this.onPlaybackState);
    video.addEventListener('pause', this.onPlaybackState);
    video.addEventListener('ended', this.onEnded);
    video.addEventListener('timeupdate', this.onTimeUpdate);
    video.addEventListener('progress', this.onProgress);
    video.addEventListener('waiting', this.onWaiting);
    video.addEventListener('playing', this.onPlaying);
    video.addEventListener('canplay', this.onPlaying);
    video.addEventListener('loadedmetadata', this.onTimeUpdate);
    video.addEventListener('volumechange', this.onVolumeChange);
    video.addEventListener('ratechange', this.onRateChange);
    video.addEventListener('error', this.onVideoError);
    this.onPlaybackState();
    this.onVolumeChange();
  }

  private unbindVideo(video: HTMLVideoElement): void {
    video.removeEventListener('play', this.onPlaybackState);
    video.removeEventListener('pause', this.onPlaybackState);
    video.removeEventListener('ended', this.onEnded);
    video.removeEventListener('timeupdate', this.onTimeUpdate);
    video.removeEventListener('progress', this.onProgress);
    video.removeEventListener('waiting', this.onWaiting);
    video.removeEventListener('playing', this.onPlaying);
    video.removeEventListener('canplay', this.onPlaying);
    video.removeEventListener('loadedmetadata', this.onTimeUpdate);
    video.removeEventListener('volumechange', this.onVolumeChange);
    video.removeEventListener('ratechange', this.onRateChange);
    video.removeEventListener('error', this.onVideoError);
  }

  // ---------------------------------------------------------------- video events

  private onPlaybackState = (): void => {
    const playing = this.video ? !this.video.paused : false;
    setIcon(this.ui.playBtn, iconSvg(playing ? 'pause' : 'play'));
    setIcon(this.ui.center, iconSvg(playing ? 'pause' : 'play', 38));
    this.ui.center.dataset.visible = playing ? 'false' : 'true';
    this.ui.root.dataset.playing = String(playing);
    if (!playing) this.showChrome(true);
  };

  private onEnded = (): void => {
    setIcon(this.ui.center, iconSvg('replay', 38));
    this.ui.center.dataset.visible = 'true';
    this.showChrome(true);
  };

  private onVideoError = (): void => {
    this.ui.loader.dataset.visible = 'false';
    const alternatives = this.media.filter(
      (item) => item.kind === 'video' && item.id !== this.current?.id,
    );
    if (this.fallbackDepth < 2 && alternatives.length > 0) {
      const next = alternatives[this.fallbackDepth % alternatives.length];
      this.fallbackDepth += 1;
      this.showToast('That source refused to play — trying the next one.');
      window.setTimeout(() => this.setMediaAndPlay(next), 220);
      return;
    }
    this.showToast(
      'This stream could not be played here. Use the gallery to pick another source, or go back to the site player.',
      'error',
    );
  };

  private onTimeUpdate = (): void => {
    const video = this.video;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const ratio = duration ? video.currentTime / duration : 0;
    this.renderWave(ratio);
    this.ui.timeNow.textContent = formatTime(video.currentTime);
    this.ui.timeTotal.textContent = duration ? formatTime(duration) : '--:--';
    this.ui.scrub.setAttribute('aria-valuenow', String(Math.round(clampUnit(ratio) * 100)));
    this.syncHeader();
  };

  private onProgress = (): void => {
    const video = this.video;
    if (!video || !video.buffered.length || !Number.isFinite(video.duration) || !video.duration) return;
    const end = video.buffered.end(video.buffered.length - 1);
    // Buffered ranges paint into the wave as a subtle brighter underlay.
    this.ui.scrub.style.setProperty('--ap-buffer', String(clampUnit(end / video.duration)));
  };

  private onWaiting = (): void => {
    this.ui.loader.dataset.visible = 'true';
  };

  private onPlaying = (): void => {
    this.ui.loader.dataset.visible = 'false';
  };

  private onVolumeChange = (): void => {
    const video = this.video;
    const muted = !video || video.muted || video.volume === 0;
    setIcon(this.ui.muteBtn, iconSvg(muted ? 'mute' : 'volume'));
    this.ui.muteBtn.setAttribute('aria-pressed', String(muted));
  };

  private onRateChange = (): void => {
    const rate = this.video?.playbackRate ?? 1;
    this.ui.rateBtn.textContent = `${Number(rate.toFixed(2))}×`;
  };

  private renderWave(progress: number): void {
    const ratio = clampUnit(progress);
    const amplitude = 1.1 + 3.2 * Math.pow(Math.abs(ratio - 0.5) * 2, 2);
    this.ui.waveFill.setAttribute('d', wavePath(amplitude));
    this.ui.waveTrack.setAttribute('d', wavePath(1));
    // pathLength="100" + dasharray makes progress exact at any width.
    this.ui.waveFill.style.strokeDashoffset = String(100 - ratio * 100);
    this.ui.waveThumb.style.left = `${(ratio * 100).toFixed(2)}%`;
  }

  private togglePlay = (): void => {
    const video = this.video;
    if (!video) {
      if (this.current?.kind === 'image') {
        this.showToast('This item is an image — use the download button to save it.');
      }
      return;
    }
    if (video.paused) {
      void video.play().catch(() => {
        // Autoplay policies: retry muted, like every other player does.
        video.muted = true;
        void video.play().catch(() => this.showToast('The page blocked playback.', 'error'));
      });
    } else {
      video.pause();
    }
  };

  private seekBy(delta: number): void {
    const video = this.video;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    video.currentTime = seekTarget(video.currentTime, delta, duration);
    this.onTimeUpdate();
  }

  // ---------------------------------------------------------------- chrome

  private chromeTimeoutMs(): number {
    const seconds = this.settings.chromeTimeoutSeconds;
    return Number.isFinite(seconds)
      ? Math.round(seconds * 1000)
      : DEFAULT_CHROME_TIMEOUT_MS;
  }

  /**
   * Controls stay up until the user has asked for them once.
   *
   * v1.1.0 armed the hide timer the instant the overlay opened, so on a playing
   * video the whole bar disappeared a few seconds after launch — before a thumb
   * could reach any button. Now the timer only starts after the user has toggled
   * the chrome themselves, every interaction restarts it, and it is never armed
   * while paused or while a sheet is open.
   */
  private showChrome(keep = false): void {
    if (this.locked) return;
    this.ui.root.dataset.chrome = 'visible';
    if (this.chromeTimer !== null) {
      window.clearTimeout(this.chromeTimer);
      this.chromeTimer = null;
    }
    if (keep) return;
    if (!this.chromeArmed) return;
    const playing = this.video ? !this.video.paused : false;
    if (!playing) return;
    this.chromeTimer = window.setTimeout(() => {
      this.chromeTimer = null;
      if (this.locked || !this.open_) return;
      if (this.ui.gallerySheet.dataset.open === 'true' || this.ui.menuSheet.dataset.open === 'true') {
        return;
      }
      if (this.ui.scrim.dataset.visible === 'true') return;
      this.ui.root.dataset.chrome = 'hidden';
    }, this.chromeTimeoutMs());
  }

  /** Called by every interaction with the bars, sheets and buttons. */
  private sustainChrome(): void {
    if (this.locked) return;
    this.chromeArmed = true;
    this.showChrome();
  }

  private toggleChrome(): void {
    if (this.locked) {
      this.pulseLockedHint();
      return;
    }
    if (this.ui.root.dataset.chrome === 'hidden') {
      this.chromeArmed = true;
      this.showChrome();
    } else {
      this.ui.root.dataset.chrome = 'hidden';
      if (this.chromeTimer !== null) {
        window.clearTimeout(this.chromeTimer);
        this.chromeTimer = null;
      }
    }
  }

  private pulseLockedHint(): void {
    this.ui.lockedHint.dataset.visible = 'true';
    window.setTimeout(() => {
      this.ui.lockedHint.dataset.visible = 'false';
    }, 1600);
  }

  private setLock(locked: boolean): void {
    this.locked = locked;
    this.ui.root.dataset.locked = String(locked);
    setIcon(this.ui.lockBtn, iconSvg(locked ? 'lock' : 'unlock'));
    this.ui.lockBtn.setAttribute('aria-pressed', String(locked));
    if (locked) {
      this.ui.root.dataset.chrome = 'hidden';
    } else {
      this.showChrome(true);
    }
  }

  private syncHeader(): void {
    const ref = this.current;
    this.ui.title.textContent = ref?.title || this.pageTitle || 'Aloha Player';
    const parts: string[] = [ref?.site || hostLabel(this.pageUrl)];
    if (ref?.kind === 'video') {
      if (ref.width && ref.height) parts.push(`${ref.width}×${ref.height}`);
      if (ref.duration) parts.push(formatTime(ref.duration));
      parts.push(buildDownloadPlan(ref).strategy === 'download' ? 'downloadable' : 'stream only');
    } else if (ref?.kind === 'image' && ref.width && ref.height) {
      parts.push(`${ref.width}×${ref.height}`, 'image');
    }
    this.ui.subtitle.textContent = parts.join(' · ');
    const total = this.media.length;
    this.ui.galleryCount.textContent = String(total);
    this.ui.galleryCount.hidden = total === 0;
    const plan = ref ? buildDownloadPlan(ref) : null;
    this.ui.downloadBtn.disabled = !ref || plan?.strategy === 'unsupported';
    this.ui.downloadBtn.title =
      ref?.kind === 'image' ? 'Save this image' : 'Save this video';

    // Marquee only when the title genuinely overflows, like the design guide asks.
    requestAnimationFrame(() => {
      const strong = this.ui.title;
      const overflow = strong.scrollWidth - strong.clientWidth;
      const holder = strong.parentElement;
      if (!holder) return;
      if (overflow > 6) {
        holder.dataset.marquee = 'true';
        strong.style.setProperty('--ap-marquee', `-${overflow + 12}px`);
        strong.style.setProperty('--ap-marquee-duration', `${Math.min(24, 6 + overflow / 14)}s`);
      } else {
        holder.dataset.marquee = 'false';
      }
    });
  }

  private renderMediaList(): void {
    this.renderGallery();
    this.syncHeader();
  }

  private renderGallery(): void {
    const body = this.ui.galleryBody;
    body.textContent = '';
    if (!this.media.length) {
      const empty = document.createElement('div');
      empty.className = 'ap-empty';
      empty.innerHTML = '';
      empty.textContent =
        'No media detected yet. Press play on the site once, then rescan — streams that only exist during playback are picked up on the next pass.';
      body.appendChild(empty);
      this.ui.galleryHeadCount.textContent = '0 items';
      return;
    }
    const ordered = [...this.media].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'video' ? -1 : 1;
      return (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0);
    });
    const grid = document.createElement('div');
    grid.className = 'ap-grid';
    const images = ordered.filter((item) => item.kind === 'image').length;
    this.ui.galleryHeadCount.textContent = `${ordered.length} items · ${images} images`;

    for (const ref of ordered) {
      const card = document.createElement('div');
      card.className = 'ap-card';
      card.dataset.selected = String(ref.id === this.current?.id);
      card.dataset.id = ref.id;

      const thumbSrc = ref.kind === 'image' ? ref.src : ref.poster;
      if (thumbSrc) {
        const holder = document.createElement('div');
        holder.className = 'ap-card-media';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = thumbSrc;
        img.alt = ref.title ?? '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('load', () => {
          card.dataset.loaded = 'true';
        });
        holder.appendChild(img);
        card.appendChild(holder);
      } else {
        const ph = document.createElement('div');
        ph.className = 'ap-card-ph';
        setIcon(ph, iconSvg(ref.kind === 'video' ? 'video' : 'image', 28));
        card.appendChild(ph);
      }

      const kind = document.createElement('span');
      kind.className = 'ap-kind';
      kind.textContent = ref.kind === 'video' ? 'Video' : 'Image';
      card.appendChild(kind);

      const meta = document.createElement('div');
      meta.className = 'ap-card-meta';
      const left = document.createElement('span');
      left.textContent =
        ref.kind === 'video'
          ? ref.duration
            ? formatTime(ref.duration)
            : 'video'
          : ref.width
            ? `${ref.width}×${ref.height}`
            : 'image';
      meta.appendChild(left);
      card.appendChild(meta);

      const save = document.createElement('button');
      save.className = 'ap-card-save';
      save.type = 'button';
      save.title = 'Save this file';
      save.setAttribute('aria-label', 'Save this file');
      setIcon(save, iconSvg('download', 16));
      const plan = buildDownloadPlan(ref);
      if (plan.strategy === 'unsupported') {
        save.disabled = true;
        save.title = plan.reason ?? 'Not downloadable';
      }
      save.addEventListener('click', (event) => {
        event.stopPropagation();
        void this.download(ref);
      });
      card.appendChild(save);

      card.addEventListener('click', () => {
        this.ui.galleryBody.querySelectorAll('.ap-card').forEach((node) => {
          (node as HTMLElement).dataset.selected = 'false';
        });
        card.dataset.selected = 'true';
        this.setMediaAndPlay(ref);
        this.closeSheets();
        if (ref.kind === 'video') void this.video?.play().catch(() => undefined);
      });

      grid.appendChild(card);
    }
    body.appendChild(grid);
  }

  private renderMenu(): void {
    const body = this.ui.menuBody;
    body.textContent = '';

    const heading = (title: string): void => {
      const el = document.createElement('div');
      el.className = 'ap-menu-heading';
      el.textContent = title;
      body.appendChild(el);
    };

    const row = (label: string, sub?: string): HTMLButtonElement => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'ap-menu-row';
      const text = document.createElement('div');
      text.className = 'ap-menu-label';
      text.textContent = label;
      if (sub) {
        const small = document.createElement('div');
        small.className = 'ap-menu-sub';
        small.textContent = sub;
        text.appendChild(small);
      }
      el.appendChild(text);
      body.appendChild(el);
      return el;
    };

    heading('Playback speed');
    const rateRow = document.createElement('div');
    rateRow.className = 'ap-seg';
    for (const rate of PLAYBACK_RATES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${rate}×`;
      btn.setAttribute('aria-pressed', String((this.video?.playbackRate ?? 1) === rate));
      btn.addEventListener('click', () => {
        if (this.video) this.video.playbackRate = rate;
        rateRow.querySelectorAll('button').forEach((node) => node.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
      });
      rateRow.appendChild(btn);
    }
    body.appendChild(rateRow);

    heading('Framing');
    const fitRow = document.createElement('div');
    fitRow.className = 'ap-seg';
    (['fit', 'fill', 'zoom'] as FitMode[]).forEach((mode) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = fitModeLabel(mode);
      btn.setAttribute('aria-pressed', String(this.settings.fitMode === mode));
      btn.addEventListener('click', () => {
        this.settings = { ...this.settings, fitMode: mode };
        this.ui.fitBtn.textContent = fitModeLabel(mode);
        this.syncLayout();
        fitRow.querySelectorAll('button').forEach((node) => node.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
      });
      fitRow.appendChild(btn);
    });
    body.appendChild(fitRow);

    heading('Options');
    row('Loop video', this.video?.loop ? 'On' : 'Off').addEventListener('click', () => {
      if (this.video) this.video.loop = !this.video.loop;
      this.renderMenu();
    });
    row('Start muted', this.settings.muted ? 'On' : 'Off').addEventListener('click', () => {
      this.settings = { ...this.settings, muted: !this.settings.muted };
      if (this.video) this.video.muted = this.settings.muted;
      this.renderMenu();
    });
    row('Picture-in-picture', 'Keep watching while you browse').addEventListener('click', () =>
      this.togglePip(),
    );
    row(
      'Playback engine',
      this.settings.playbackMode === 'float'
        ? 'Floating the site player (recommended)'
        : 'Moving the video into the overlay',
    ).addEventListener('click', () => {
      this.settings = {
        ...this.settings,
        playbackMode: this.settings.playbackMode === 'float' ? 'adopt' : 'float',
      };
      this.attachCurrent();
      this.renderMenu();
    });

    heading('This item');
    const ref = this.current;
    const plan = ref ? buildDownloadPlan(ref) : null;
    const saveRow = row(
      ref?.kind === 'image' ? 'Save image' : 'Save video',
      plan?.strategy === 'download' ? 'Downloads to your Aloha Player folder' : plan?.reason,
    );
    if (plan?.strategy === 'unsupported') saveRow.style.opacity = '0.55';
    saveRow.addEventListener('click', () => {
      if (ref) void this.download(ref);
    });

    if (ref?.kind === 'video' && ref.poster) {
      row('Save poster frame').addEventListener('click', () => {
        void this.download({ ...ref, kind: 'image', src: ref.poster ?? '', id: `${ref.id}-poster` });
      });
    }

    row('Open source in a new tab').addEventListener('click', () => {
      if (ref) window.open(ref.src, '_blank', 'noopener');
    });
    row('Copy source link').addEventListener('click', () => {
      if (!ref) return;
      void navigator.clipboard
        ?.writeText(ref.src)
        .then(() => this.showToast('Link copied'))
        .catch(() => this.showToast('Clipboard is blocked on this page', 'error'));
    });
    row('Rescan page for media').addEventListener('click', () => {
      void this.options.onRequestRefresh?.().then((list) => {
        this.updateMedia(list);
        this.showToast(`Found ${list.length} media item${list.length === 1 ? '' : 's'}`);
      });
    });
    row('Extension settings', 'Auto-open, theme, downloads').addEventListener('click', () => {
      window.open('options.html', '_blank', 'noopener');
    });
  }

  // ---------------------------------------------------------------- actions

  private onClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    const actionEl = target?.closest('[data-action]') as HTMLElement | null;
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    this.showChrome();

    switch (action) {
      case 'close':
        this.markDismissed();
        this.close();
        break;
      case 'play':
        this.togglePlay();
        break;
      case 'mute':
        if (this.video) {
          this.video.muted = !this.video.muted;
          if (!this.video.muted && this.video.volume === 0) this.video.volume = 0.7;
        }
        break;
      case 'rate':
        this.openSheet('menu');
        break;
      case 'fit':
        this.cycleFit();
        break;
      case 'pip':
        this.togglePip();
        break;
      case 'fullscreen':
        void this.toggleFullscreen();
        break;
      case 'lock':
        this.setLock(!this.locked);
        break;
      case 'download':
        if (this.current) void this.download(this.current);
        break;
      case 'gallery':
        this.openGallerySheet();
        break;
      case 'download-all':
        void this.downloadAll();
        break;
      case 'menu':
        this.openSheet('menu');
        break;
      case 'close-sheet':
        this.closeSheets();
        break;
      default:
        break;
    }
  }

  private cycleFit(): void {
    const order: FitMode[] = ['fit', 'fill', 'zoom'];
    const next = order[(order.indexOf(this.settings.fitMode) + 1) % order.length];
    this.settings = { ...this.settings, fitMode: next };
    this.ui.fitBtn.textContent = fitModeLabel(next);
    this.syncLayout();
    this.showToast(`Framing: ${fitModeLabel(next)}`);
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.ui.stage.requestFullscreen();
    } catch {
      this.showToast('This browser refused fullscreen for this page.', 'error');
    }
  }

  private togglePip(): void {
    const video = this.video;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) void document.exitPictureInPicture();
      else
        void video.requestPictureInPicture().catch(() => {
          this.showToast('Picture-in-picture is not available for this video.', 'error');
        });
    } catch {
      this.showToast('Picture-in-picture is not available for this video.', 'error');
    }
  }

  private syncLayout(): void {
    const video = this.video;
    if (!video) return;
    const rect = this.ui.stage.getBoundingClientRect();
    const containerAspect = rect.height ? rect.width / rect.height : 16 / 9;
    const mediaAspect =
      video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : containerAspect;
    const { objectFit, scale } = fitModeStyle(this.settings.fitMode, mediaAspect, containerAspect);
    if (this.mode === 'float') {
      video.style.setProperty('object-fit', objectFit, 'important');
      video.style.setProperty('transform', `scale(${scale.toFixed(3)})`, 'important');
    } else {
      video.style.objectFit = objectFit;
      video.style.transform = `scale(${scale.toFixed(3)})`;
    }
  }

  openGallerySheet(): void {
    this.renderGallery();
    this.openSheet('gallery');
  }

  private openSheet(which: 'gallery' | 'menu'): void {
    if (which === 'menu') this.renderMenu();
    this.ui.root.dataset.sheet = 'true';
    this.ui.scrim.dataset.visible = 'true';
    this.ui.gallerySheet.dataset.open = String(which === 'gallery');
    this.ui.menuSheet.dataset.open = String(which === 'menu');
    this.showChrome(true);
  }

  private closeSheets(): void {
    this.ui.gallerySheet.dataset.open = 'false';
    this.ui.menuSheet.dataset.open = 'false';
    this.ui.scrim.dataset.visible = 'false';
    this.ui.root.dataset.sheet = 'false';
    this.showChrome();
  }

  private async download(ref: MediaRef): Promise<void> {
    const plan = buildDownloadPlan(ref);
    if (plan.strategy === 'unsupported') {
      this.showToast(plan.reason ?? 'This item cannot be downloaded.', 'error');
      return;
    }
    if (plan.strategy === 'open-in-tab') {
      this.showToast(plan.reason ?? 'Opening the stream instead.');
      window.open(ref.src, '_blank', 'noopener');
      return;
    }
    this.showToast('Saving…');
    const result = await this.options.onDownload(ref);
    if (result.ok) this.showToast(`Saved ${result.filename ?? 'to your downloads'}`);
    else this.showToast(result.error ?? 'The download failed.', 'error');
  }

  private async downloadAll(): Promise<void> {
    const downloadable = this.media.filter((ref) => buildDownloadPlan(ref).strategy === 'download');
    if (!downloadable.length) {
      this.showToast('Nothing on this page can be saved directly.', 'error');
      return;
    }
    this.showToast(`Saving ${downloadable.length} files…`);
    let ok = 0;
    for (const ref of downloadable) {
      const result = await this.options.onDownload(ref);
      if (result.ok) {
        ok += 1;
        await new Promise((resolve) => window.setTimeout(resolve, 220));
      }
    }
    this.showToast(`Queued ${ok} of ${downloadable.length} downloads`);
  }

  private showToast(message: string, tone: 'info' | 'error' = 'info'): void {
    const toast = this.ui.toast;
    toast.textContent = message;
    toast.dataset.tone = tone;
    toast.dataset.visible = 'true';
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(
      () => {
        toast.dataset.visible = 'false';
      },
      tone === 'error' ? 4600 : 2200,
    );
  }

  // ---------------------------------------------------------------- gestures

  private onScrubPointer(event: PointerEvent): void {
    if (!this.video) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = this.ui.scrub.getBoundingClientRect();
    const apply = (clientX: number) => {
      const video = this.video;
      if (!video || !Number.isFinite(video.duration) || !video.duration) return;
      const ratio = clampUnit((clientX - rect.left) / Math.max(1, rect.width));
      video.currentTime = ratio * video.duration;
      this.renderWave(ratio);
      this.ui.timeNow.textContent = formatTime(ratio * video.duration);
    };
    apply(event.clientX);
    const move = (moveEvent: PointerEvent) => apply(moveEvent.clientX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    this.showChrome(true);
  }

  private onPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.ap-top, .ap-bottom, .ap-sheet, .ap-toast, .ap-hud')) return;
    if (this.locked) return;
    this.gesture = {
      mode: 'pending',
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      startVolume: this.video?.volume ?? 1,
      startFilter: this.brightness,
      moved: false,
      seekPreview: this.video?.currentTime ?? 0,
      dy: 0,
    };

    if (this.settings.longPressBoost && this.video && !this.video.paused) {
      const clientX = event.clientX;
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        if (this.gesture.moved || !this.video) return;
        this.boosting = { rate: this.video.playbackRate };
        this.video.playbackRate = 2;
        this.showHud('2× speed', 1, 'speed');
        void clientX;
      }, LONG_PRESS_MS);
    }
  }

  private clearLongPress(): void {
    if (this.longPressTimer) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
    if (this.boosting && this.video) {
      this.video.playbackRate = this.boosting.rate;
      this.boosting = null;
      this.hideHud();
    }
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.locked) return;
    const gesture = this.gesture;
    if (gesture.mode === 'none') return;

    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    gesture.dy = dy;
    if (!gesture.moved && Math.hypot(dx, dy) < 14) return;
    gesture.moved = true;
    this.clearLongPress();

    if (gesture.mode === 'pending') {
      const width = window.innerWidth;
      const middle = gesture.startX > width * 0.3 && gesture.startX < width * 0.7;
      if (
        this.settings.swipeToClose &&
        middle &&
        dy > 14 &&
        Math.abs(dy) > Math.abs(dx) * 1.3 &&
        gesture.startY < window.innerHeight * 0.55
      ) {
        gesture.mode = 'dismiss';
      } else if (this.settings.dragSeek && Math.abs(dx) > Math.abs(dy)) {
        gesture.mode = 'seek';
        this.ui.root.dataset.dragging = 'seek';
      } else if (Math.abs(dy) >= Math.abs(dx)) {
        if (this.settings.brightnessGesture && gesture.startX < width * 0.34) {
          gesture.mode = 'brightness';
        } else if (this.settings.volumeGesture && gesture.startX > width * 0.66) {
          gesture.mode = 'volume';
        } else if (this.settings.brightnessGesture) {
          gesture.mode = 'brightness';
        } else {
          gesture.mode = 'volume';
        }
      } else {
        return;
      }
    }

    if (gesture.mode === 'seek') {
      const video = this.video;
      if (!video) return;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const delta = gestureSeekDelta(gesture.startX, event.clientX, window.innerWidth, duration);
      const target = seekTarget(gesture.seekPreview, delta, duration);
      video.currentTime = target;
      this.onTimeUpdate();
      this.showHud(formatTime(target), duration ? clampUnit(target / duration) : 0, 'speed');
      return;
    }
    if (gesture.mode === 'volume') {
      const video = this.video;
      if (!video) return;
      const delta = gestureVolumeDelta(gesture.startY, event.clientY, window.innerHeight);
      video.volume = clampUnit(gesture.startVolume + delta);
      video.muted = video.volume === 0;
      this.showHud(`Volume ${Math.round(video.volume * 100)}%`, video.volume, 'volume');
      return;
    }
    if (gesture.mode === 'brightness') {
      const delta = gestureVolumeDelta(gesture.startY, event.clientY, window.innerHeight);
      this.brightness = clampFilter(gesture.startFilter + delta);
      this.ui.veil.style.opacity = String(1 - this.brightness);
      this.showHud(
        `Brightness ${Math.round(this.brightness * 100)}%`,
        clampUnit(this.brightness),
        'sun',
      );
      return;
    }
    if (gesture.mode === 'dismiss') {
      const progress = Math.min(1, Math.max(0, dy / 320));
      this.ui.root.style.opacity = String(1 - progress * 0.55);
      if (this.video) {
        const scale = fitModeStyle(this.settings.fitMode, 16 / 9, 16 / 9).scale;
        this.video.style.setProperty(
          'transform',
          `translateY(${dy * 0.4}px) scale(${(scale * (1 - progress * 0.08)).toFixed(3)})`,
          'important',
        );
      }
    }
  }

  private onPointerUp(event: PointerEvent): void {
    this.clearLongPress();
    const gesture = this.gesture;
    const mode = gesture.mode;
    const moved = gesture.moved;
    const dy = event.clientY - gesture.startY;
    this.gesture = { ...gesture, mode: 'none', startTime: 0, moved: false, dy: 0 };
    this.ui.root.dataset.dragging = '';
    this.hideHud();
    if (this.locked) return;

    if (mode === 'dismiss') {
      if (dy > DISMISS_THRESHOLD_PX) {
        this.markDismissed();
        this.close();
        return;
      }
      this.ui.root.style.opacity = '';
      this.syncLayout();
      return;
    }

    if (!moved) this.handleTap(event.clientX);
  }

  private handleTap(clientX: number): void {
    const width = window.innerWidth;
    const now = performance.now();
    const side = clientX < width * 0.34 ? 'left' : clientX > width * 0.66 ? 'right' : 'mid';
    const isDouble =
      now - this.lastTap.at < DOUBLE_TAP_MS &&
      Math.abs(clientX - this.lastTap.x) < Math.max(60, width * 0.12);

    this.lastTap = { at: now, x: clientX };

    if (isDouble) {
      if (this.singleTapTimer) {
        window.clearTimeout(this.singleTapTimer);
        this.singleTapTimer = null;
      }
      if (side === 'mid') this.togglePlay();
      else {
        const amount = this.settings.doubleTapSeekSeconds;
        const delta = side === 'left' ? -amount : amount;
        this.seekBy(delta);
        this.flashRipple(side, `${delta > 0 ? '+' : '−'}${amount}s`);
      }
      return;
    }

    if (this.singleTapTimer) window.clearTimeout(this.singleTapTimer);
    this.singleTapTimer = window.setTimeout(() => {
      this.singleTapTimer = null;
      this.toggleChrome();
    }, DOUBLE_TAP_MS);
  }

  private flashRipple(side: 'left' | 'right' | 'mid', label: string): void {
    if (side === 'mid') return;
    const el = side === 'left' ? this.ui.rippleLeft : this.ui.rippleRight;
    const text = el.querySelector('span');
    if (text) text.textContent = label;
    el.dataset.visible = 'true';
    window.setTimeout(() => {
      el.dataset.visible = 'false';
    }, 520);
  }

  private showHud(label: string, ratio: number, iconName = 'volume'): void {
    this.ui.hud.dataset.visible = 'true';
    const iconNode = parseHtml(iconSvg(iconName, 16))[0];
    const textNode = document.createElement('span');
    textNode.textContent = label;
    this.ui.hudLabel.replaceChildren(...(iconNode ? [iconNode, textNode] : [textNode]));
    this.ui.hudBar.style.width = `${Math.round(clampUnit(ratio) * 100)}%`;
    if (this.chromeTimer) window.clearTimeout(this.chromeTimer);
  }

  private hideHud(): void {
    this.ui.hud.dataset.visible = 'false';
    this.showChrome();
  }

  private cancelGesture(): void {
    this.clearLongPress();
    this.gesture = { ...this.gesture, mode: 'none', startTime: 0, moved: false, dy: 0 };
    this.ui.root.style.opacity = '';
    this.hideHud();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.open_) return;
    if (event.target instanceof HTMLElement && /input|textarea/i.test(event.target.tagName)) return;
    switch (event.key) {
      case 'Escape':
        if (
          this.ui.gallerySheet.dataset.open === 'true' ||
          this.ui.menuSheet.dataset.open === 'true'
        ) {
          this.closeSheets();
        } else {
          this.markDismissed();
          this.close();
        }
        event.preventDefault();
        break;
      case ' ':
        this.togglePlay();
        event.preventDefault();
        break;
      case 'ArrowLeft':
        this.seekBy(-5);
        event.preventDefault();
        break;
      case 'ArrowRight':
        this.seekBy(5);
        event.preventDefault();
        break;
      case 'ArrowUp':
        if (this.video) this.video.volume = clampUnit(this.video.volume + 0.1);
        event.preventDefault();
        break;
      case 'ArrowDown':
        if (this.video) this.video.volume = clampUnit(this.video.volume - 0.1);
        event.preventDefault();
        break;
      case 'm':
      case 'M':
        if (this.video) this.video.muted = !this.video.muted;
        break;
      case 'f':
      case 'F':
        this.cycleFit();
        break;
      case 'l':
      case 'L':
        this.setLock(!this.locked);
        break;
      default:
        break;
    }
  };
}
