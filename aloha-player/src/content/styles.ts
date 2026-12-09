/**
 * Aloha Player styles — PixelStyle / Material 3 Expressive.
 *
 * Palette and motion follow docs/design/PIXELSTYLE-UI-GUIDE.md:
 * tonal surfaces instead of pure black, 16/28dp shape scale, pill buttons,
 * emphasized display type for hero moments, springs approximated with transforms
 * only, wavy scrubber, gradient top bar, morphing loading indicator.
 *
 * The overlay is transparent by design: the page's own <video> is floated
 * *under* this chrome (z-index 2147483645) and a separate backdrop sits below it.
 */
export const PLAYER_CSS = String.raw`
:host {
  --ap-primary: #cfbcff;
  --ap-on-primary: #381e72;
  --ap-primary-container: #4f378b;
  --ap-on-primary-container: #eaddff;
  --ap-secondary: #f0b6cf;
  --ap-secondary-container: #633b52;
  --ap-tertiary: #ffb59a;
  --ap-surface: #141018;
  --ap-surface-container: #1e1822;
  --ap-surface-container-high: #2a2230;
  --ap-surface-container-highest: #352c3c;
  --ap-on-surface: #e8e0f0;
  --ap-on-surface-variant: #cbbfd8;
  --ap-outline: rgba(232, 224, 240, 0.18);
  --ap-outline-strong: rgba(232, 224, 240, 0.34);
  --ap-error: #ffb4ab;
  --ap-radius-sm: 8px;
  --ap-radius-md: 16px;
  --ap-radius-xl: 28px;
  --ap-spring: cubic-bezier(0.2, 0, 0, 1);
  --ap-spring-fast: cubic-bezier(0.2, 0.85, 0.3, 1);
  --ap-display: "Google Sans", "Google Sans Flex", "Product Sans", "Montserrat",
    "Segoe UI", system-ui, sans-serif;
  all: initial;
  font-family: "Roboto Flex", "Roboto", "Segoe UI", system-ui, -apple-system, sans-serif;
  direction: ltr;
  -webkit-tap-highlight-color: transparent;
  font-variant-numeric: tabular-nums;
}

:host([data-theme="midnight"]) {
  --ap-primary: #9fc2ff;
  --ap-on-primary: #00286b;
  --ap-primary-container: #22406f;
  --ap-on-primary-container: #d8e6ff;
  --ap-secondary: #d9c2ff;
  --ap-surface: #0c1018;
  --ap-surface-container: #151b26;
  --ap-surface-container-high: #1f2734;
}

* { box-sizing: border-box; }
[hidden] { display: none !important; }

.ap-root {
  position: fixed;
  inset: 0;
  display: block;
  background: transparent;
  color: var(--ap-on-surface);
  overflow: hidden;
  touch-action: none;
  user-select: none;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: scale(0.985);
  transition:
    opacity 200ms var(--ap-spring),
    transform 260ms var(--ap-spring),
    visibility 200ms var(--ap-spring);
}

.ap-root[data-open="true"] {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: none;
}
.ap-root[data-dragging="seek"] { cursor: ew-resize; }

.ap-stage {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
}

.ap-stage video, .ap-video {
  width: 100%;
  height: 100%;
  display: block;
  background: transparent;
  object-fit: contain;
  transition: transform 180ms var(--ap-spring);
}

.ap-poster {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.35;
  filter: blur(40px) saturate(1.2);
  transform: scale(1.06);
  z-index: 0;
}

/* ---- top bar: gradient from the primary container ---- */
.ap-top {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 10px 26px;
  background: linear-gradient(
    180deg,
    rgba(79, 55, 139, 0.92) 0%,
    rgba(30, 24, 34, 0.62) 52%,
    rgba(20, 16, 24, 0) 100%
  );
  transition: opacity 200ms var(--ap-spring), transform 240ms var(--ap-spring);
}

/* ---- bottom bar ---- */
.ap-bottom {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 6;
  padding: 18px 14px calc(12px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(
    0deg,
    rgba(20, 16, 24, 0.94) 0%,
    rgba(20, 16, 24, 0.66) 46%,
    rgba(20, 16, 24, 0) 100%
  );
  transition: opacity 200ms var(--ap-spring), transform 240ms var(--ap-spring);
}

.ap-root[data-chrome="hidden"] .ap-top { opacity: 0; transform: translateY(-12px); pointer-events: none; }
.ap-root[data-chrome="hidden"] .ap-bottom { opacity: 0; transform: translateY(14px); pointer-events: none; }
.ap-root[data-chrome="hidden"] { cursor: none; }

/* ---- buttons ---- */
.ap-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ap-on-surface);
  width: 44px;
  height: 44px;
  min-width: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  transition: background 140ms var(--ap-spring-fast), transform 120ms var(--ap-spring-fast),
    color 140ms var(--ap-spring-fast);
}

.ap-btn:hover { background: rgba(232, 224, 240, 0.1); }
.ap-btn:active { transform: scale(0.92); }
.ap-btn:focus-visible { outline: 2px solid var(--ap-primary); outline-offset: 2px; }
.ap-btn[aria-pressed="true"] { color: var(--ap-primary); background: rgba(207, 188, 255, 0.16); }
.ap-btn[disabled] { opacity: 0.4; pointer-events: none; }

.ap-btn.ap-round {
  background: rgba(30, 24, 34, 0.78);
  border: 1px solid var(--ap-outline);
  backdrop-filter: blur(14px);
}

.ap-play {
  background: var(--ap-primary);
  color: var(--ap-on-primary);
  width: 52px;
  height: 52px;
  min-width: 52px;
  box-shadow: 0 8px 22px rgba(207, 188, 255, 0.22);
}
.ap-play:hover { background: var(--ap-primary); filter: brightness(1.06); }

.ap-iconwrap { position: relative; display: inline-flex; }

.ap-badge-count {
  position: absolute;
  top: 2px;
  right: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--ap-secondary);
  color: #2b1120;
  font-size: 10.5px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

/* ---- title ---- */
.ap-title {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}

.ap-title strong {
  font-family: var(--ap-display);
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #f6f1fb;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.55);
  display: block;
}

.ap-title[data-marquee="true"] strong {
  text-overflow: clip;
  animation: ap-marquee var(--ap-marquee-duration, 12s) ease-in-out 1.2s infinite alternate;
}

@keyframes ap-marquee {
  from { transform: translateX(0); }
  to { transform: translateX(var(--ap-marquee, -40px)); }
}

.ap-title span {
  font-size: 10.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ap-on-surface-variant);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.9;
}

.ap-actions { display: flex; align-items: center; gap: 2px; }

/* ---- center glyph / loader / lock ---- */
.ap-center {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) scale(0.86);
  z-index: 3;
  width: 84px;
  height: 84px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  border: 1px solid var(--ap-outline);
  background: rgba(30, 24, 34, 0.55);
  backdrop-filter: blur(16px);
  color: #fff;
  opacity: 0;
  pointer-events: none;
  transition: opacity 200ms var(--ap-spring), transform 260ms var(--ap-spring);
}
.ap-center[data-visible="true"] { opacity: 1; transform: translate(-50%, -50%) scale(1); }

.ap-loader {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 3;
  display: none;
  gap: 7px;
  padding: 16px 20px;
  border-radius: 999px;
  background: rgba(30, 24, 34, 0.72);
  backdrop-filter: blur(16px);
  border: 1px solid var(--ap-outline);
}
.ap-loader[data-visible="true"] { display: flex; }
.ap-loader span {
  width: 11px;
  height: 11px;
  background: var(--ap-primary);
  border-radius: 50%;
  animation: ap-morph 900ms var(--ap-spring) infinite;
}
.ap-loader span:nth-child(2) { animation-delay: 110ms; background: var(--ap-secondary); }
.ap-loader span:nth-child(3) { animation-delay: 220ms; background: var(--ap-tertiary); }

@keyframes ap-morph {
  0%, 100% { border-radius: 50%; transform: translateY(0) scale(0.78); }
  50% { border-radius: 4px; transform: translateY(-7px) scale(1); }
}

.ap-locked-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 5;
  padding: 10px 16px;
  border-radius: 999px;
  background: rgba(30, 24, 34, 0.86);
  border: 1px solid var(--ap-outline);
  color: var(--ap-on-surface);
  font-size: 12px;
  display: none;
}
.ap-locked-hint[data-visible="true"] { display: block; }

/* ---- wavy scrubber ---- */
.ap-wavewrap {
  position: relative;
  height: 34px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
  padding: 0 3px;
}

.ap-wave {
  width: 100%;
  height: 16px;
  display: block;
  overflow: visible;
  /* Keep the stroke crisp; the viewBox is stretched with preserveAspectRatio=none. */
  shape-rendering: geometricPrecision;
}
.ap-wave-track {
  fill: none;
  stroke: rgba(232, 224, 240, 0.26);
  stroke-width: 2;
  stroke-linecap: round;
}
.ap-wave-fill {
  fill: none;
  stroke: var(--ap-primary);
  stroke-width: 3.2;
  stroke-linecap: round;
  /* pathLength=100 → progress is exact at any viewport width, no SVG clipPath
     (fragment URLs are unreliable inside shadow roots). */
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  transition: stroke-dashoffset 120ms linear;
}

.ap-wave-thumb {
  position: absolute;
  top: 50%;
  width: 18px;
  height: 18px;
  margin-left: -9px;
  border-radius: 50%;
  background: var(--ap-primary);
  box-shadow: 0 0 0 6px rgba(207, 188, 255, 0.16);
  transform: translateY(-50%);
  transition: border-radius 160ms var(--ap-spring), transform 140ms var(--ap-spring);
  pointer-events: none;
}
.ap-wavewrap:active .ap-wave-thumb { border-radius: 6px; transform: translateY(-50%) scale(1.12); }

.ap-times {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  letter-spacing: 0.04em;
  color: var(--ap-on-surface-variant);
  margin: 2px 2px 8px;
}

/* ---- chips / controls row ---- */
.ap-controls { display: flex; align-items: center; gap: 6px; }
.ap-spacer { flex: 1; }

.ap-chip {
  appearance: none;
  border: 1px solid var(--ap-outline);
  background: rgba(30, 24, 34, 0.7);
  color: var(--ap-on-surface);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  height: 36px;
  padding: 0 13px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background 140ms var(--ap-spring-fast), transform 120ms var(--ap-spring-fast);
}
.ap-chip:active { transform: scale(0.95); }
.ap-chip[aria-pressed="true"] { border-color: var(--ap-primary); color: var(--ap-primary); }
.ap-chip-primary {
  background: var(--ap-primary);
  color: var(--ap-on-primary);
  border-color: transparent;
  font-weight: 750;
}

/* ---- sheets ---- */
.ap-sheet-scrim {
  position: absolute;
  inset: 0;
  z-index: 7;
  background: rgba(8, 6, 12, 0.5);
  backdrop-filter: blur(18px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms var(--ap-spring);
}
.ap-sheet-scrim[data-visible="true"] { opacity: 1; pointer-events: auto; }

.ap-sheet {
  position: absolute;
  z-index: 8;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 86%;
  display: flex;
  flex-direction: column;
  background: var(--ap-surface-container);
  border-top: 1px solid var(--ap-outline);
  border-radius: var(--ap-radius-xl) var(--ap-radius-xl) 0 0;
  box-shadow: 0 -18px 60px rgba(0, 0, 0, 0.55);
  transform: translateY(103%);
  transition: transform 320ms var(--ap-spring);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}

.ap-sheet[data-open="true"] { transform: translateY(0); }

/* Depth wrapper: the player recedes while a sheet is up. */
.ap-root[data-sheet="true"] .ap-top,
.ap-root[data-sheet="true"] .ap-bottom {
  transform: scale(0.96);
  opacity: 0.4;
  filter: blur(2px);
}

.ap-grabber {
  width: 44px;
  height: 4px;
  border-radius: 999px;
  background: var(--ap-outline-strong);
  margin: 10px auto 2px;
  flex: none;
}

.ap-sheet-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px 12px;
  border-bottom: 1px solid var(--ap-outline);
}

.ap-sheet-titles { flex: 1; min-width: 0; }
.ap-sheet-titles h2 {
  margin: 0;
  font-family: var(--ap-display);
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
.ap-sheet-titles small {
  display: block;
  color: var(--ap-on-surface-variant);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 46vw;
}

.ap-sheet-body {
  overflow-y: auto;
  padding: 14px 16px 20px;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

/* ---- gallery ---- */
.ap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(138px, 1fr));
  gap: 12px;
}

.ap-card {
  position: relative;
  border-radius: var(--ap-radius-md);
  overflow: hidden;
  background: var(--ap-surface-container-high);
  border: 1px solid var(--ap-outline);
  aspect-ratio: 4 / 3;
  cursor: pointer;
  transition: transform 160ms var(--ap-spring), border-color 160ms var(--ap-spring);
}
.ap-card:active { transform: scale(0.97); }
.ap-card[data-selected="true"] { border-color: var(--ap-primary); }

.ap-card-media { position: absolute; inset: 0; overflow: hidden; }
.ap-card img { width: 100%; height: 100%; object-fit: cover; display: block; }

/* shimmer while a thumbnail decodes — never a blank tile */
.ap-card-media::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    100deg,
    transparent 18%,
    rgba(232, 224, 240, 0.09) 42%,
    transparent 66%
  );
  animation: ap-shimmer 1.5s linear infinite;
}
.ap-card[data-loaded="true"] .ap-card-media::after { display: none; }

@keyframes ap-shimmer {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}

.ap-card-ph {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--ap-on-surface-variant);
}

.ap-card-meta {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 22px 9px 7px;
  background: linear-gradient(0deg, rgba(10, 8, 14, 0.9), transparent);
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.88);
  display: flex;
  justify-content: space-between;
  gap: 6px;
}
.ap-card-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ap-card-save {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: 1px solid var(--ap-outline);
  background: rgba(20, 16, 24, 0.72);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  backdrop-filter: blur(10px);
  transition: background 140ms var(--ap-spring-fast), transform 120ms var(--ap-spring-fast);
}
.ap-card-save:hover { background: var(--ap-primary); color: var(--ap-on-primary); }
.ap-card-save:active { transform: scale(0.9); }
.ap-card-save:disabled { opacity: 0.4; cursor: not-allowed; }

.ap-kind {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(20, 16, 24, 0.72);
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--ap-primary);
  backdrop-filter: blur(8px);
}

.ap-empty {
  padding: 30px 12px;
  text-align: center;
  color: var(--ap-on-surface-variant);
  font-size: 12.5px;
  line-height: 1.65;
}

/* ---- menu ---- */
.ap-menu-heading {
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ap-on-surface-variant);
  padding: 14px 4px 6px;
}

.ap-menu-row {
  appearance: none;
  width: 100%;
  border: 0;
  background: transparent;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 8px;
  border-radius: var(--ap-radius-md);
  cursor: pointer;
  color: var(--ap-on-surface);
  font: inherit;
  transition: background 140ms var(--ap-spring-fast);
}
.ap-menu-row:hover { background: rgba(232, 224, 240, 0.07); }
.ap-menu-label { flex: 1; font-size: 13px; font-weight: 600; }
.ap-menu-sub { color: var(--ap-on-surface-variant); font-size: 11px; font-weight: 400; margin-top: 2px; }

.ap-seg {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  border: 1px solid var(--ap-outline);
  background: rgba(20, 16, 24, 0.5);
  margin-bottom: 4px;
}
.ap-seg button {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ap-on-surface-variant);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  padding: 7px 13px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 150ms var(--ap-spring-fast), color 150ms var(--ap-spring-fast),
    border-radius 200ms var(--ap-spring);
}
.ap-seg button[aria-pressed="true"] {
  background: var(--ap-primary);
  color: var(--ap-on-primary);
  border-radius: 999px;
}

/* ---- toast ---- */
.ap-toast {
  position: absolute;
  left: 50%;
  bottom: 108px;
  transform: translate(-50%, 10px);
  z-index: 10;
  max-width: min(520px, 86%);
  padding: 11px 16px;
  border-radius: 999px;
  background: var(--ap-surface-container-high);
  border: 1px solid var(--ap-outline);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.5);
  color: var(--ap-on-surface);
  font-size: 12.5px;
  line-height: 1.45;
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms var(--ap-spring), transform 180ms var(--ap-spring);
}
.ap-toast[data-visible="true"] { opacity: 1; transform: translate(-50%, 0); }
.ap-toast[data-tone="error"] { border-color: rgba(255, 180, 171, 0.5); color: #ffdad6; }

/* ---- gesture HUD / veil / ripples ---- */
.ap-veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: #000;
  opacity: 0;
  pointer-events: none;
}

.ap-hud {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) scale(0.96);
  z-index: 9;
  min-width: 140px;
  padding: 12px 16px;
  border-radius: var(--ap-radius-md);
  background: rgba(30, 24, 34, 0.9);
  border: 1px solid var(--ap-outline);
  backdrop-filter: blur(20px);
  display: none;
  gap: 10px;
  flex-direction: column;
  font-size: 13px;
  font-weight: 650;
  transition: transform 160ms var(--ap-spring);
}
.ap-hud[data-visible="true"] { display: flex; transform: translate(-50%, -50%) scale(1); }
.ap-hud-label { display: inline-flex; align-items: center; gap: 7px; }
.ap-hud-bar {
  height: 4px;
  border-radius: 999px;
  background: rgba(232, 224, 240, 0.2);
  width: 100%;
  overflow: hidden;
}
.ap-hud-bar span { display: block; height: 100%; background: var(--ap-primary); width: 50%; }

.ap-ripple {
  position: absolute;
  top: 50%;
  transform: translateY(-50%) scale(0.9);
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 14px 16px;
  border-radius: var(--ap-radius-md);
  background: rgba(30, 24, 34, 0.78);
  border: 1px solid var(--ap-outline);
  color: var(--ap-on-surface);
  font-size: 12px;
  font-weight: 650;
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms var(--ap-spring), transform 200ms var(--ap-spring);
  backdrop-filter: blur(14px);
}
.ap-ripple[data-side="left"] { left: 14px; }
.ap-ripple[data-side="right"] { right: 14px; }
.ap-ripple[data-visible="true"] { opacity: 1; transform: translateY(-50%) scale(1); }

/* ---- lock ---- */
.ap-lock-dock {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 6;
  display: none;
}
.ap-root[data-locked="true"] .ap-lock-dock { display: block; }
.ap-root[data-locked="true"] .ap-lock-dock .ap-btn {
  background: rgba(30, 24, 34, 0.8);
  border: 1px solid var(--ap-outline);
  backdrop-filter: blur(14px);
}
.ap-root[data-locked="true"] .ap-top,
.ap-root[data-locked="true"] .ap-bottom { opacity: 0; pointer-events: none; }
.ap-root[data-locked="true"] .ap-center { display: none; }

/* ---- compact landscape phones ---- */
@media (max-height: 430px) {
  .ap-btn { width: 40px; height: 40px; min-width: 40px; }
  .ap-play { width: 46px; height: 46px; min-width: 46px; }
  .ap-bottom { padding-top: 14px; }
  .ap-wavewrap { height: 28px; }
  .ap-card { aspect-ratio: 16 / 10; }
  .ap-grid { grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); }
  .ap-title strong { font-size: 14px; }
  .ap-toast { bottom: 92px; }
}

/* Narrow phones: the bottom row would otherwise overflow its own bar, which is
   what made the controls look shredded. Secondary actions live in the menu. */
@media (max-width: 560px) {
  .ap-bottom { padding-left: 8px; padding-right: 8px; }
  .ap-controls { gap: 2px; }
  .ap-btn { width: 40px; height: 40px; min-width: 40px; }
  .ap-play { width: 46px; height: 46px; min-width: 46px; }
  .ap-pip, .ap-fit { display: none; }
  .ap-chip { height: 32px; padding: 0 10px; font-size: 11px; }
  .ap-times { font-size: 11px; margin-bottom: 6px; }
}

@media (max-width: 400px) {
  .ap-rate { display: none; }
  .ap-title span { display: none; }
}

@media (max-width: 520px) {
  .ap-top { gap: 4px; padding-left: 8px; padding-right: 8px; }
  .ap-actions { gap: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .ap-root, .ap-top, .ap-bottom, .ap-sheet, .ap-toast, .ap-center, .ap-hud, .ap-card {
    transition: none !important;
    animation: none !important;
  }
  .ap-card-media::after { display: none; }
  .ap-loader span { animation: none; border-radius: 50%; }
}
`;
