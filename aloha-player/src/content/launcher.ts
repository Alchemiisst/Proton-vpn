import { iconSvg } from './icons';
import { setIcon, setMarkup } from './dom';

const LAUNCHER_CSS = String.raw`
:host { all: initial; }
.wrap {
  position: fixed;
  right: 14px;
  bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  z-index: 2147483645;
  display: flex;
  align-items: flex-end;
  gap: 8px;
  font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
  transition: opacity 160ms ease, transform 160ms ease;
  opacity: 0;
  transform: translateY(8px) scale(0.96);
  pointer-events: none;
}
.wrap[data-visible="true"] { opacity: 1; transform: none; pointer-events: auto; }

.pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 46px;
  padding: 0 14px 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(18, 226, 197, 0.96), rgba(93, 65, 214, 0.96));
  color: #04120f;
  font: inherit;
  font-size: 12.5px;
  font-weight: 750;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow: 0 10px 30px rgba(4, 8, 20, 0.45);
  backdrop-filter: blur(10px);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
}
.pill:hover { filter: brightness(1.06); }
.pill:active { transform: scale(0.96); }
.pill svg { color: #04120f; }

.count {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: rgba(4, 18, 15, 0.22);
  color: #04120f;
  font-size: 11px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.hint {
  position: absolute;
  right: 0;
  bottom: 56px;
  padding: 7px 10px;
  border-radius: 10px;
  background: rgba(8, 12, 22, 0.94);
  color: #eef3fb;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 140ms ease, transform 140ms ease;
  pointer-events: none;
}
.hint[data-visible="true"] { opacity: 1; transform: none; }
@media (max-width: 420px) {
  .label { display: none; }
  .pill { padding: 0 10px; height: 44px; }
}
`;

export interface LauncherOptions {
  onOpen: () => void;
  onOpenGallery: () => void;
  onDismiss: () => void;
}

export class Launcher {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private wrap!: HTMLDivElement;
  private pill!: HTMLButtonElement;
  private labelEl!: HTMLSpanElement;
  private countEl!: HTMLSpanElement;
  private hint!: HTMLDivElement;
  private longPressTimer: number | null = null;
  private hintTimer: number | null = null;
  private visible = false;

  constructor(private readonly options: LauncherOptions) {
    this.host = document.createElement('div');
    this.host.id = 'aloha-launcher-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    this.build();
  }

  private build(): void {
    const style = document.createElement('style');
    style.textContent = LAUNCHER_CSS;

    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.dataset.visible = 'false';
    setMarkup(wrap, `
      <div class="hint" data-visible="false">Hold for the gallery</div>
      <button class="pill" type="button" aria-label="Open Aloha Player">
        <span class="icon">${iconSvg('play', 20)}</span>
        <span class="label">Aloha</span>
        <span class="count" hidden>0</span>
      </button>
    `);
    this.shadow.append(style, wrap);

    this.wrap = wrap;
    this.pill = wrap.querySelector('.pill') as HTMLButtonElement;
    this.labelEl = wrap.querySelector('.label') as HTMLSpanElement;
    this.countEl = wrap.querySelector('.count') as HTMLSpanElement;
    this.hint = wrap.querySelector('.hint') as HTMLDivElement;

    this.pill.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.longPressTimer) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
        return;
      }
      this.options.onOpen();
    });

    this.pill.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        this.options.onOpenGallery();
      }, 560);
    });

    const clear = () => {
      if (this.longPressTimer) {
        window.clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
    };
    this.pill.addEventListener('pointerup', clear);
    this.pill.addEventListener('pointerleave', clear);
    this.pill.addEventListener('pointercancel', clear);
    this.pill.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      this.options.onOpenGallery();
    });
  }

  update(count: number, kind: 'video' | 'image'): void {
    this.countEl.textContent = String(count);
    this.countEl.hidden = count <= 0;
    this.labelEl.textContent = kind === 'video' ? 'Aloha' : 'Gallery';
    this.pill.setAttribute(
      'aria-label',
      kind === 'video' ? `Open Aloha Player (${count} videos)` : `Open the image gallery (${count} images)`,
    );
    const iconHolder = this.pill.querySelector('.icon') as HTMLSpanElement;
    setIcon(iconHolder, iconSvg(kind === 'video' ? 'play' : 'gallery', 20));
  }

  show(count: number, kind: 'video' | 'image'): void {
    this.update(count, kind);
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
    this.visible = true;
    this.wrap.dataset.visible = 'true';
  }

  hide(): void {
    this.visible = false;
    this.wrap.dataset.visible = 'false';
  }

  isVisible(): boolean {
    return this.visible;
  }

  flashHint(text: string): void {
    this.hint.textContent = text;
    this.hint.dataset.visible = 'true';
    if (this.hintTimer) window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => {
      this.hint.dataset.visible = 'false';
    }, 1800);
  }

  destroy(): void {
    if (this.longPressTimer) window.clearTimeout(this.longPressTimer);
    if (this.hintTimer) window.clearTimeout(this.hintTimer);
    this.host.remove();
  }

  element(): HTMLElement {
    return this.host;
  }

  /** Dismiss is exposed so the options page can hide the pill on a per-site basis. */
  dismiss(): void {
    this.hide();
    this.options.onDismiss();
  }
}
