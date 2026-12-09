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
import { DEFAULT_SETTINGS, PLAYBACK_RATES, type AlohaSettings, type FitMode } from '../shared/settings';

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
  spinner: HTMLDivElement;
  top: HTMLElement;
  bottom: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
  galleryCount: HTMLElement;
  scrub: HTMLDivElement;
  fill: HTMLDivElement;
  buffer: HTMLDivElement;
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
  toast: HTMLDivElement;
  lockedHint: HTMLDivElement;
  downloadBtn: HTMLButtonElement;
  fullscreenBtn: HTMLButtonElement;
}

type GestureMode = 'none' | 'seek' | 'volume' | 'brightness';

function escapeAttributeValue(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (input: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/["\\\]]/g, (char) => `\\${char}`);
}

const CHROME_TIMEOUT_MS = 3600;
const DOUBLE_TAP_MS = 320;

export class AlohaPlayer {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private ui!: UiRefs;

  private settings: AlohaSettings;
  private media: MediaRef[] = [];
  private current: MediaRef | null = null;
  private pageUrl: string;
  private pageTitle: string;

  private video: HTMLVideoElement | null = null;
  private imageEl: HTMLImageElement | null = null;
  private createdVideo = false;
  private adopted:
    | {
        el: HTMLVideoElement;
        parent: Node;
        next: Node | null;
        placeholder: Comment;
        style: string;
        controls: boolean | null;
        muted: boolean;
        volume: number;
        rate: number;
        loop: boolean;
      }
    | null = null;

  private open_ = false;
  private locked = false;
  private dismissed = false;

  private chromeTimer: number | null = null;
  private toastTimer: number | null = null;
  private singleTapTimer: number | null = null;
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
  } = {
    mode: 'none',
    startX: 0,
    startY: 0,
    startTime: 0,
    startVolume: 1,
    startFilter: 1,
    moved: false,
    seekPreview: 0,
  };

  private brightness = 1;
  private keyHandler: (event: KeyboardEvent) => void;
  private resizeHandler: () => void;

  constructor(options: PlayerOptions) {
    this.settings = options.settings ?? { ...DEFAULT_SETTINGS };
    this.media = options.media ?? [];
    this.pageUrl = options.pageUrl;
    this.pageTitle = options.pageTitle ?? '';
    this.options = options;

    this.host = document.createElement('div');
    this.host.id = 'aloha-player-host';
    this.host.style.cssText =
      'position:fixed;inset:0;z-index:2147483646;display:block;pointer-events:none;';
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

  private options: PlayerOptions;

  // ---------------------------------------------------------------- build

  private build(): void {
    const style = document.createElement('style');
    style.textContent = PLAYER_CSS;
    this.shadow.appendChild(style);

    const root = document.createElement('div');
    root.className = 'ap-root';
    root.dataset.open = 'false';
    root.dataset.chrome = 'visible';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Aloha Player');
    setMarkup(root, `
      <div class="ap-stage">
        <div class="ap-poster" hidden></div>
        <div class="ap-center" data-visible="false">${iconSvg('play', 34)}</div>
        <div class="ap-spinner" data-visible="false"></div>
        <div class="ap-locked-hint" data-visible="false">Locked · tap the lock to unlock</div>
      </div>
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
        <div class="ap-times"><span data-ref="timeNow">0:00</span><span data-ref="timeTotal">--:--</span></div>
        <div class="ap-scrub" data-ref="scrub" data-action="scrub" role="slider" aria-label="Seek" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="ap-scrub-track">
            <div class="ap-scrub-buffer"></div>
            <div class="ap-scrub-fill"><div class="ap-scrub-knob"></div></div>
          </div>
        </div>
        <div class="ap-row">
          <button class="ap-btn" data-action="play" aria-label="Play or pause">${iconSvg('play')}</button>
          <button class="ap-btn" data-action="mute" aria-label="Mute">${iconSvg('volume')}</button>
          <button class="ap-chip" data-action="rate" title="Playback speed">1×</button>
          <button class="ap-chip" data-action="fit" title="Framing">Fit</button>
          <span class="ap-spacer"></span>
          <button class="ap-btn" data-action="pip" title="Picture-in-picture" aria-label="Picture-in-picture">${iconSvg('pip')}</button>
          <button class="ap-btn" data-action="fullscreen" title="Fullscreen" aria-label="Fullscreen">${iconSvg('fullscreen')}</button>
          <button class="ap-btn" data-action="lock" title="Lock controls" aria-label="Lock controls">${iconSvg('unlock')}</button>
        </div>
      </footer>

      <section class="ap-sheet ap-gallery" data-ref="gallerySheet" data-open="false" aria-label="Gallery">
        <div class="ap-grabber"></div>
        <div class="ap-sheet-head">
          <h2>Gallery</h2>
          <small data-ref="galleryHeadCount">0 items</small>
          <button class="ap-chip" data-action="download-all">${iconSvg('download', 16)} Save all</button>
          <button class="ap-btn" data-action="close-sheet" aria-label="Close gallery">${iconSvg('close', 18)}</button>
        </div>
        <div class="ap-sheet-body" data-ref="galleryBody"></div>
      </section>

      <section class="ap-sheet" data-ref="menuSheet" data-open="false" aria-label="Player options">
        <div class="ap-grabber"></div>
        <div class="ap-sheet-head">
          <h2>Player</h2>
          <small>${this.escape(this.pageTitle || 'Aloha Player')}</small>
          <button class="ap-btn" data-action="close-sheet" aria-label="Close options">${iconSvg('close', 18)}</button>
        </div>
        <div class="ap-sheet-body" data-ref="menuBody"></div>
      </section>

      <div class="ap-lock-dock">
        <button class="ap-btn ap-round" data-action="lock" title="Unlock controls" aria-label="Unlock controls">${iconSvg('lock')}</button>
      </div>

      <div class="ap-toast" data-visible="false"></div>
    `);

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
      spinner: root.querySelector('.ap-spinner') as HTMLDivElement,
      top: root.querySelector('.ap-top') as HTMLElement,
      bottom: root.querySelector('.ap-bottom') as HTMLElement,
      title: root.querySelector('.ap-title strong') as HTMLElement,
      subtitle: root.querySelector('.ap-title span') as HTMLElement,
      galleryCount: q<HTMLElement>('galleryCount'),
      scrub: q<HTMLDivElement>('scrub'),
      fill: root.querySelector('.ap-scrub-fill') as HTMLDivElement,
      buffer: root.querySelector('.ap-scrub-buffer') as HTMLDivElement,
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
      toast: root.querySelector('.ap-toast') as HTMLDivElement,
      lockedHint: root.querySelector('.ap-locked-hint') as HTMLDivElement,
      downloadBtn: root.querySelector('[data-action="download"]') as HTMLButtonElement,
      fullscreenBtn: root.querySelector('[data-action="fullscreen"]') as HTMLButtonElement,
    };

    // Scrub is captured before the generic click handler sees it.
    this.ui.scrub.addEventListener('pointerdown', (event) => this.onScrubPointer(event));

    root.addEventListener('click', (event) => this.onClick(event));
    root.addEventListener('pointerdown', (event) => this.onPointerDown(event), { passive: true });
    root.addEventListener('pointermove', (event) => this.onPointerMove(event), { passive: true });
    root.addEventListener('pointerup', (event) => this.onPointerUp(event), { passive: true });
    root.addEventListener('pointercancel', () => this.cancelGesture(), { passive: true });

    this.applySettings();
    this.renderMediaList();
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
    this.showChrome();
    if (this.settings.showGestureHints) {
      this.showToast('Tap to show controls · double-tap a side to skip · drag vertically for sound & brightness');
    }
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.ui.root.dataset.open = 'false';
    this.ui.gallerySheet.dataset.open = 'false';
    this.ui.menuSheet.dataset.open = 'false';
    this.host.style.pointerEvents = 'none';
    this.detachVideo();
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
    if (playing) {
      const stillThere = media.find((item) => item.id === playing.id);
      this.current = stillThere ?? this.pickInitial();
    } else {
      this.current = this.pickInitial();
    }
    this.renderMediaList();
    this.renderGallery();
    this.syncHeader();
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
    this.ui.muteBtn.hidden = false;
    this.ui.fitBtn.textContent = fitModeLabel(this.settings.fitMode);
    this.ui.rateBtn.textContent = `${this.settings.defaultRate}×`;
    this.syncLayout();
  }

  private syncLayout(): void {
    if (!this.video) return;
    const rect = this.ui.stage.getBoundingClientRect();
    const containerAspect = rect.height ? rect.width / rect.height : 16 / 9;
    const mediaAspect = this.video.videoWidth && this.video.videoHeight
      ? this.video.videoWidth / this.video.videoHeight
      : containerAspect;
    const { objectFit, scale } = fitModeStyle(this.settings.fitMode, mediaAspect, containerAspect);
    this.video.style.objectFit = objectFit;
    this.video.style.transform = `scale(${scale.toFixed(3)})`;
  }

  // ---------------------------------------------------------------- media

  private pickVideoElement(ref: MediaRef | null): HTMLVideoElement | null {
    if (!ref) return null;
    const selector = `video[data-aloha-media="${escapeAttributeValue(ref.id)}"]`;
    const element = document.querySelector(selector);
    return element instanceof HTMLVideoElement ? element : null;
  }

  private attachCurrent(): void {
    const ref = this.current;
    this.detachVideo();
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
    const usePageElement =
      pageVideo !== null &&
      (ref.src.startsWith('blob:') ||
        pageVideo.currentSrc === ref.src ||
        pageVideo.getAttribute('src') === ref.src ||
        Array.from(pageVideo.querySelectorAll('source')).some(
          (source) => source.getAttribute('src') === ref.src,
        ));

    if (pageVideo && usePageElement) {
      this.adoptVideo(pageVideo, ref);
    } else {
      this.createVideo(ref);
      // Avoid two audio tracks: pause the page element while we mirror it.
      document.querySelectorAll('video').forEach((el) => {
        if (el !== this.video) el.pause();
      });
    }
  }

  private adoptVideo(el: HTMLVideoElement, ref: MediaRef): void {
    const placeholder = document.createComment('aloha-player-video-placeholder');
    const parent = el.parentNode;
    if (!parent) {
      this.createVideo(ref);
      return;
    }
    this.adopted = {
      el,
      parent,
      next: el.nextSibling,
      placeholder,
      style: el.getAttribute('style') ?? '',
      controls: el.hasAttribute('controls') ? true : false,
      muted: el.muted,
      volume: el.volume,
      rate: el.playbackRate,
      loop: el.loop,
    };

    parent.insertBefore(placeholder, el);
    el.classList.add('ap-video');
    el.removeAttribute('width');
    el.removeAttribute('height');
    el.setAttribute('style', 'width:100%;height:100%;display:block;background:#000;object-fit:contain;transform:scale(1);');
    el.controls = false;
    el.setAttribute('playsinline', '');
    el.muted = this.settings.muted;
    el.loop = this.settings.loop;
    if (Number.isFinite(el.duration)) {
      el.playbackRate = this.settings.defaultRate;
    }

    this.ui.stage.insertBefore(el, this.ui.center);
    this.video = el;
    this.createdVideo = false;
    this.bindVideo(el);
    if (this.settings.autoplay) void el.play().catch(() => undefined);
    this.syncLayout();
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
    this.ui.stage.insertBefore(video, this.ui.center);
    this.video = video;
    this.createdVideo = true;
    this.bindVideo(video);
    if (classifySource(ref.src) === 'hls') {
      this.showToast(
        'This is an HLS playlist. Firefox needs the site player for it — switch back if playback stays black.',
        'error',
      );
    }
    if (this.settings.autoplay) void video.play().catch(() => undefined);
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
    if (!video) {
      this.resetChromeState();
      return;
    }
    this.unbindVideo(video);
    if (this.adopted && this.adopted.el === video) {
      const info = this.adopted;
      video.pause();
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
    } else if (this.createdVideo) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    }
    this.video = null;
    this.createdVideo = false;
    this.ui.veil.style.opacity = '0';
    this.resetChromeState();
  }

  private resetChromeState(): void {
    this.ui.playBtn.disabled = false;
    this.ui.pipBtn.disabled = false;
    this.ui.center.dataset.visible = 'false';
    this.ui.spinner.dataset.visible = 'false';
    this.ui.timeTotal.textContent = '--:--';
    this.ui.timeNow.textContent = '0:00';
    this.ui.fill.style.width = '0%';
    this.ui.buffer.style.width = '0%';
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
    img.style.zIndex = '1';
    this.ui.stage.insertBefore(img, this.ui.center);
    this.ui.playBtn.disabled = true;
    this.ui.pipBtn.disabled = true;
    this.ui.center.dataset.visible = 'false';
    this.ui.spinner.dataset.visible = 'false';
    this.ui.timeNow.textContent = '0:00';
    this.ui.timeTotal.textContent = `${ref.width ?? '?'}×${ref.height ?? '?'}`;
  }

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
    setIcon(this.ui.center, iconSvg(playing ? 'pause' : 'play', 34));
    this.ui.center.dataset.visible = playing ? 'false' : 'true';
    if (!playing) this.showChrome(true);
  };

  private onEnded = (): void => {
    setIcon(this.ui.center, iconSvg('replay', 34));
    this.ui.center.dataset.visible = 'true';
    this.showChrome(true);
  };

  private onVideoError = (): void => {
    this.ui.spinner.dataset.visible = 'false';
    this.showToast(
      'This stream could not be played directly. Go back and use the player candidate list to pick a different source.',
      'error',
    );
  };

  private onTimeUpdate = (): void => {
    const video = this.video;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const ratio = duration ? video.currentTime / duration : 0;
    this.ui.fill.style.width = `${clampUnit(ratio) * 100}%`;
    this.ui.timeNow.textContent = formatTime(video.currentTime);
    this.ui.timeTotal.textContent = duration ? formatTime(duration) : '--:--';
    this.ui.scrub.setAttribute('aria-valuenow', String(Math.round(clampUnit(ratio) * 100)));
    this.syncHeader();
  };

  private onProgress = (): void => {
    const video = this.video;
    if (!video || !video.buffered.length || !Number.isFinite(video.duration) || !video.duration) return;
    const end = video.buffered.end(video.buffered.length - 1);
    this.ui.buffer.style.width = `${clampUnit(end / video.duration) * 100}%`;
  };

  private onWaiting = (): void => {
    this.ui.spinner.dataset.visible = 'true';
  };

  private onPlaying = (): void => {
    this.ui.spinner.dataset.visible = 'false';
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

  private togglePlay = (): void => {
    const video = this.video;
    if (!video) {
      if (this.current?.kind === 'image') this.showToast('This item is an image — use the download button to save it.');
      return;
    }
    if (video.paused) {
      void video.play().catch(() => this.showToast('Playback was blocked by the page.', 'error'));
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

  private showChrome(keep = false): void {
    if (this.locked) return;
    this.ui.root.dataset.chrome = 'visible';
    if (this.chromeTimer) window.clearTimeout(this.chromeTimer);
    const videoPlaying = this.video ? !this.video.paused : false;
    if (!keep && videoPlaying) {
      this.chromeTimer = window.setTimeout(() => {
        if (!this.locked) this.ui.root.dataset.chrome = 'hidden';
      }, CHROME_TIMEOUT_MS);
    }
  }

  private toggleChrome(): void {
    if (this.locked) {
      this.ui.lockedHint.dataset.visible = 'true';
      window.setTimeout(() => {
        this.ui.lockedHint.dataset.visible = 'false';
      }, 1400);
      return;
    }
    const current = this.ui.root.dataset.chrome;
    if (current === 'hidden') this.showChrome();
    else this.ui.root.dataset.chrome = 'hidden';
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
    const title = ref?.title || this.pageTitle || 'Aloha Player';
    this.ui.title.textContent = title;
    const parts: string[] = [];
    parts.push(ref?.site || hostLabel(this.pageUrl));
    if (ref?.kind === 'video') {
      if (ref.width && ref.height) parts.push(`${ref.width}×${ref.height}`);
      if (ref.duration) parts.push(formatTime(ref.duration));
      const plan = buildDownloadPlan(ref);
      parts.push(plan.strategy === 'download' ? 'downloadable' : 'stream only');
    } else if (ref?.kind === 'image' && ref.width && ref.height) {
      parts.push(`${ref.width}×${ref.height}`);
      parts.push('image');
    }
    this.ui.subtitle.textContent = parts.join(' · ');
    const total = this.media.length;
    this.ui.galleryCount.textContent = String(total);
    this.ui.galleryCount.hidden = total === 0;
    this.ui.downloadBtn.disabled = !ref || buildDownloadPlan(ref).strategy === 'unsupported';
    this.ui.downloadBtn.title = ref?.kind === 'video' ? 'Save this video' : 'Save this image';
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
      empty.textContent =
        'No media was detected on this page yet. Try pressing play on the site first — streams that only exist after playback are picked up on the next scan.';
      body.appendChild(empty);
      this.ui.galleryHeadCount.textContent = '0 items';
      return;
    }
    // Videos first so "save all" never buries the main item.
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

      if (ref.kind === 'image') {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = ref.src;
        img.alt = ref.title ?? '';
        img.referrerPolicy = 'no-referrer';
        card.appendChild(img);
      } else if (ref.poster) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = ref.poster;
        img.alt = '';
        card.appendChild(img);
      } else {
        const ph = document.createElement('div');
        ph.className = 'ap-card-ph';
        setIcon(ph, iconSvg('video', 30));
        card.appendChild(ph);
      }

      const kind = document.createElement('span');
      kind.className = 'ap-kind';
      kind.textContent = ref.kind === 'video' ? 'Video' : 'Image';
      card.appendChild(kind);

      const meta = document.createElement('div');
      meta.className = 'ap-card-meta';
      const left = document.createElement('span');
      left.textContent = ref.kind === 'video'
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
        save.style.opacity = '0.45';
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
        if (ref.kind === 'video') {
          void this.video?.play().catch(() => undefined);
        }
      });

      grid.appendChild(card);
    }
    body.appendChild(grid);
  }

  private renderMenu(): void {
    const body = this.ui.menuBody;
    body.textContent = '';

    const section = (title: string): HTMLElement => {
      const heading = document.createElement('div');
      heading.className = 'ap-menu-sub';
      heading.style.padding = '8px 6px 4px';
      heading.textContent = title;
      body.appendChild(heading);
      return heading;
    };

    const row = (label: string, sub?: string): HTMLDivElement => {
      const el = document.createElement('div');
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

    section('Playback speed');
    const rateRow = document.createElement('div');
    rateRow.className = 'ap-seg';
    rateRow.style.marginBottom = '6px';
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

    section('Framing');
    const fitRow = document.createElement('div');
    fitRow.className = 'ap-seg';
    fitRow.style.marginBottom = '6px';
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

    section('Options');
    const loopRow = row('Loop video', this.video?.loop ? 'On' : 'Off');
    loopRow.addEventListener('click', () => {
      if (this.video) this.video.loop = !this.video.loop;
      this.renderMenu();
    });

    const muteRow = row('Start muted', this.settings.muted ? 'On' : 'Off');
    muteRow.addEventListener('click', () => {
      this.settings = { ...this.settings, muted: !this.settings.muted };
      if (this.video) this.video.muted = this.settings.muted;
      this.renderMenu();
    });

    const pipRow = row('Picture-in-picture', 'Keep watching while you browse');
    pipRow.addEventListener('click', () => this.togglePip());

    section('This item');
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
      const posterRow = row('Save poster frame');
      posterRow.addEventListener('click', () => {
        void this.download({ ...ref, kind: 'image', src: ref.poster ?? '', id: `${ref.id}-poster` });
      });
    }

    const openRow = row('Open source in a new tab');
    openRow.addEventListener('click', () => {
      if (!ref) return;
      window.open(ref.src, '_blank', 'noopener');
    });

    const copyRow = row('Copy source link');
    copyRow.addEventListener('click', () => {
      if (!ref) return;
      void navigator.clipboard
        ?.writeText(ref.src)
        .then(() => this.showToast('Link copied'))
        .catch(() => this.showToast('Clipboard is blocked on this page', 'error'));
    });

    const scanRow = row('Rescan page for media');
    scanRow.addEventListener('click', () => {
      void this.options.onRequestRefresh?.().then((list) => {
        this.updateMedia(list);
        this.showToast(`Found ${list.length} media item${list.length === 1 ? '' : 's'}`);
      });
    });

    const optionsRow = row('Extension settings', 'Auto-open, theme, downloads');
    optionsRow.addEventListener('click', () => {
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
        this.openMenu('speed');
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
        this.openMenu();
        break;
      case 'close-sheet':
        this.closeSheets();
        break;
      case 'scrub':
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
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await this.ui.stage.requestFullscreen();
      }
    } catch {
      this.showToast('This browser refused fullscreen for this page.', 'error');
    }
  }

  private togglePip(): void {
    const video = this.video;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        void document.exitPictureInPicture();
      } else {
        void video.requestPictureInPicture().catch(() => {
          this.showToast('Picture-in-picture is not available for this video.', 'error');
        });
      }
    } catch {
      this.showToast('Picture-in-picture is not available for this video.', 'error');
    }
  }

  /** Public so the page launcher can jump straight into the media grid. */
  openGallerySheet(): void {
    this.renderGallery();
    this.ui.menuSheet.dataset.open = 'false';
    this.ui.gallerySheet.dataset.open = 'true';
    this.showChrome(true);
  }

  private openMenu(_focus?: string): void {
    this.renderMenu();
    this.ui.gallerySheet.dataset.open = 'false';
    this.ui.menuSheet.dataset.open = 'true';
    this.showChrome(true);
  }

  private closeSheets(): void {
    this.ui.gallerySheet.dataset.open = 'false';
    this.ui.menuSheet.dataset.open = 'false';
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
    if (result.ok) {
      this.showToast(`Saved ${result.filename ?? 'to your downloads'}`);
    } else {
      this.showToast(result.error ?? 'The download failed.', 'error');
    }
  }

  private async downloadAll(): Promise<void> {
    const downloadable = this.media.filter(
      (ref) => buildDownloadPlan(ref).strategy === 'download',
    );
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
        // Small gap keeps Firefox from folding them into one download prompt.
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
    this.toastTimer = window.setTimeout(() => {
      toast.dataset.visible = 'false';
    }, tone === 'error' ? 5200 : 2600);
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
      this.ui.fill.style.width = `${ratio * 100}%`;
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
      mode: 'none',
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      startVolume: this.video?.volume ?? 1,
      startFilter: this.brightness,
      moved: false,
      seekPreview: this.video?.currentTime ?? 0,
    };
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.locked) return;
    const gesture = this.gesture;
    if (gesture.startTime === 0) return;

    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved && Math.hypot(dx, dy) < 12) return;
    gesture.moved = true;

    if (gesture.mode === 'none') {
      if (this.settings.dragSeek && Math.abs(dx) > Math.abs(dy)) {
        gesture.mode = 'seek';
        this.ui.root.dataset.dragging = 'seek';
      } else if (Math.abs(dy) >= Math.abs(dx)) {
        const width = window.innerWidth;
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
    } else if (gesture.mode === 'volume') {
      const video = this.video;
      if (!video) return;
      const delta = gestureVolumeDelta(gesture.startY, event.clientY, window.innerHeight);
      video.volume = clampUnit(gesture.startVolume + delta);
      video.muted = video.volume === 0;
      this.showHud(`Volume ${Math.round(video.volume * 100)}%`, video.volume, 'volume');
    } else if (gesture.mode === 'brightness') {
      const delta = gestureVolumeDelta(gesture.startY, event.clientY, window.innerHeight);
      this.brightness = clampFilter(gesture.startFilter + delta);
      // Screen brightness is not writable from an extension: dim with a veil instead.
      this.ui.veil.style.opacity = String(1 - this.brightness);
      this.showHud(`Brightness ${Math.round(this.brightness * 100)}%`, clampUnit(this.brightness), 'sun');
    }
  }

  private onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    const wasMode = gesture.mode;
    const moved = gesture.moved;
    this.gesture = { ...gesture, mode: 'none', startTime: 0, moved: false };
    this.ui.root.dataset.dragging = '';
    this.hideHud();
    if (this.locked) return;

    if (!moved && wasMode === 'none') {
      this.handleTap(event.clientX);
    }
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
      if (side === 'mid') {
        this.togglePlay();
      } else {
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
    this.gesture = { ...this.gesture, mode: 'none', startTime: 0, moved: false };
    this.hideHud();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.open_) return;
    if (event.target instanceof HTMLElement && /input|textarea/i.test(event.target.tagName)) return;
    switch (event.key) {
      case 'Escape':
        if (this.ui.gallerySheet.dataset.open === 'true' || this.ui.menuSheet.dataset.open === 'true') {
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
