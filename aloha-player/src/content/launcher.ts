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
  font-family: "Google Sans", "Roboto Flex", "Segoe UI", system-ui, sans-serif;
  transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1), transform 220ms cubic-bezier(0.2, 0, 0, 1);
  opacity: 0;
  transform: translateY(10px) scale(0.94);
  pointer-events: none;
}
.wrap[data-visible="true"] { opacity: 1; transform: none; pointer-events: auto; }

.pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 48px;
  padding: 0 16px 0 14px;
  border: 0;
  border-radius: 999px;
  background: #cfbcff;
  color: #381e72;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(11, 6, 22, 0.45), 0 0 0 1px rgba(207, 188, 255, 0.16);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  transition: transform 140ms cubic-bezier(0.2, 0.85, 0.3, 1), background 140ms ease;
}
.pill:hover { background: #d8c9ff; }
.pill:active { transform: scale(0.95); }
.pill:focus-visible { outline: 2px solid #eaddff; outline-offset: 3px; }
.pill svg { color: #381e72; }

.count {
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 11px;
  background: rgba(56, 30, 114, 0.16);
  color: #381e72;
  font-size: 11px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}
.hint {
  position: absolute;
  right: 0;
  bottom: 58px;
  padding: 8px 12px;
  border-radius: 12px;
  background: #2a2230;
  color: #e8e0f0;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 160ms ease, transform 160ms ease;
  pointer-events: none;
}
.hint[data-visible="true"] { opacity: 1; transform: none; }
@media (max-width: 420px) {
  .label { display: none; }
  .pill { padding: 0 12px; height: 46px; }
}
@media (prefers-reduced-motion: reduce) {
  .wrap, .pill, .hint { transition: none; }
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
