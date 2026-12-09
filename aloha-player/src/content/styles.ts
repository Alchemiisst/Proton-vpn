/** Styles for the injected overlay. Scoped inside a shadow root, so page CSS cannot leak in. */
export const PLAYER_CSS = String.raw`
:host {
  --ap-bg: #05070d;
  --ap-surface: rgba(18, 23, 36, 0.86);
  --ap-surface-strong: rgba(11, 15, 25, 0.96);
  --ap-line: rgba(255, 255, 255, 0.1);
  --ap-text: #f2f5fb;
  --ap-muted: rgba(226, 233, 246, 0.62);
  --ap-accent: #2fe3c4;
  --ap-accent-ink: #04231f;
  --ap-danger: #ff5f7a;
  --ap-radius: 18px;
  --ap-chrome: 0 18px 48px rgba(0, 0, 0, 0.55);
  all: initial;
  direction: ltr;
  font-family: "Inter", "Segoe UI", system-ui, -apple-system, "Roboto", sans-serif;
  -webkit-tap-highlight-color: transparent;
  contain: layout style;
}

.ap-root[data-theme="midnight"] {
  --ap-bg: #01030a;
  --ap-surface: rgba(10, 14, 28, 0.9);
  --ap-accent: #7aa2ff;
  --ap-accent-ink: #06122e;
}

* { box-sizing: border-box; }

.ap-root {
  position: fixed;
  inset: 0;
  z-index: 2147483646;
  display: block;
  background: var(--ap-bg);
  color: var(--ap-text);
  overflow: hidden;
  touch-action: none;
  user-select: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 180ms ease, visibility 180ms ease;
}

.ap-root[data-open="true"] { opacity: 1; visibility: visible; }

.ap-root[data-dragging="seek"] { cursor: ew-resize; }

.ap-stage {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(120% 90% at 50% 0%, #10182a 0%, #05070d 62%, #010206 100%);
}

.ap-stage video, .ap-video {
  width: 100%;
  height: 100%;
  display: block;
  background: #000;
  object-fit: contain;
  transition: transform 160ms ease, filter 80ms ease;
}

.ap-poster {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.5;
  filter: blur(18px) saturate(1.2);
  transform: scale(1.06);
  z-index: 0;
}

/* ---- chrome ---- */
.ap-top, .ap-bottom {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 4;
  transition: opacity 200ms ease, transform 200ms ease;
}

.ap-top {
  top: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 22px;
  background: linear-gradient(180deg, rgba(2, 4, 10, 0.86) 0%, rgba(2, 4, 10, 0.55) 55%, transparent 100%);
}

.ap-bottom {
  bottom: 0;
  padding: 26px 14px calc(12px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(0deg, rgba(2, 4, 10, 0.92) 0%, rgba(2, 4, 10, 0.6) 52%, transparent 100%);
}

.ap-root[data-chrome="hidden"] .ap-top { opacity: 0; transform: translateY(-14px); pointer-events: none; }
.ap-root[data-chrome="hidden"] .ap-bottom { opacity: 0; transform: translateY(16px); pointer-events: none; }
.ap-root[data-chrome="hidden"] { cursor: none; }

.ap-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ap-text);
  width: 42px;
  height: 42px;
  min-width: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  transition: background 140ms ease, transform 120ms ease, color 140ms ease;
}

.ap-btn:hover { background: rgba(255, 255, 255, 0.1); }
.ap-btn:active { transform: scale(0.94); }
.ap-btn[aria-pressed="true"] { color: var(--ap-accent); background: rgba(47, 227, 196, 0.14); }
.ap-btn[disabled] { opacity: 0.4; pointer-events: none; }
.ap-btn[hidden] { display: none; }
.ap-btn.ap-round { border-radius: 50%; background: var(--ap-surface); border-color: var(--ap-line); }
.ap-btn.ap-wide { width: auto; padding: 0 12px; gap: 6px; }

.ap-title {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ap-title strong {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.6);
}

.ap-title span {
  font-size: 11.5px;
  color: var(--ap-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.ap-actions { display: flex; align-items: center; gap: 4px; }

.ap-badge-count {
  position: absolute;
  top: 4px;
  right: 2px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
  background: var(--ap-accent);
  color: var(--ap-accent-ink);
  font-size: 10.5px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.ap-iconwrap { position: relative; display: inline-flex; }

/* ---- centre / taps ---- */
.ap-tap {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 34%;
  z-index: 2;
}
.ap-tap-left { left: 0; }
.ap-tap-right { right: 0; }
.ap-tap-mid { left: 34%; right: 34%; width: auto; }

.ap-ripple {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 16px;
  border-radius: 20px;
  background: rgba(6, 10, 18, 0.62);
  color: var(--ap-text);
  font-size: 12px;
  font-weight: 650;
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms ease;
  backdrop-filter: blur(12px);
}
.ap-ripple[data-side="left"] { left: 12px; }
.ap-ripple[data-side="right"] { right: 12px; }
.ap-ripple[data-visible="true"] { opacity: 1; }

.ap-center {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) scale(0.9);
  z-index: 3;
  width: 74px;
  height: 74px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(8, 12, 22, 0.55);
  backdrop-filter: blur(14px);
  color: #fff;
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ap-center[data-visible="true"] { opacity: 1; transform: translate(-50%, -50%) scale(1); }

/* ---- scrub ---- */
.ap-scrub {
  position: relative;
  height: 26px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
  margin-bottom: 2px;
}

.ap-scrub-track {
  position: relative;
  height: 4px;
  width: 100%;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  overflow: visible;
}

.ap-scrub-fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  border-radius: 999px;
  background: var(--ap-accent);
}

.ap-scrub-buffer {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
}

.ap-scrub-knob {
  position: absolute;
  top: 50%;
  right: -7px;
  width: 14px;
  height: 14px;
  margin-top: -7px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 4px rgba(47, 227, 196, 0.25);
  transition: transform 120ms ease;
}

.ap-scrub:active .ap-scrub-knob { transform: scale(1.2); }

.ap-times {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--ap-muted);
  margin-bottom: 6px;
}

.ap-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ap-spacer { flex: 1; }

.ap-chip {
  appearance: none;
  border: 1px solid var(--ap-line);
  background: var(--ap-surface);
  color: var(--ap-text);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  height: 32px;
  padding: 0 11px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.ap-chip[aria-pressed="true"] { border-color: var(--ap-accent); color: var(--ap-accent); }

/* ---- sheets ---- */
.ap-sheet {
  position: absolute;
  z-index: 6;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 82%;
  display: flex;
  flex-direction: column;
  background: var(--ap-surface-strong);
  border-top: 1px solid var(--ap-line);
  border-radius: 22px 22px 0 0;
  box-shadow: var(--ap-chrome);
  transform: translateY(102%);
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  backdrop-filter: blur(26px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}

.ap-sheet[data-open="true"] { transform: translateY(0); }

.ap-sheet-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ap-line);
}

.ap-sheet-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.01em;
  flex: 1;
}

.ap-sheet-head small { color: var(--ap-muted); font-size: 11.5px; }

.ap-sheet-body {
  overflow-y: auto;
  padding: 12px 14px 16px;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.ap-grabber {
  width: 42px;
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.25);
  margin: 8px auto 0;
}

/* ---- gallery ---- */
.ap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 10px;
}

.ap-card {
  position: relative;
  border-radius: 14px;
  overflow: hidden;
  background: #0d1420;
  border: 1px solid var(--ap-line);
  aspect-ratio: 4 / 3;
  cursor: pointer;
  transition: transform 140ms ease, border-color 140ms ease;
}
.ap-card:active { transform: scale(0.97); }
.ap-card[data-selected="true"] { border-color: var(--ap-accent); }
.ap-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ap-card .ap-card-ph { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--ap-muted); }

.ap-card-meta {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 18px 8px 6px;
  background: linear-gradient(0deg, rgba(0, 0, 0, 0.86), transparent);
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.85);
  display: flex;
  justify-content: space-between;
  gap: 6px;
}

.ap-card-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ap-card-save {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(4, 8, 16, 0.66);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  backdrop-filter: blur(8px);
}
.ap-card-save:hover { background: var(--ap-accent); color: var(--ap-accent-ink); }
.ap-card-save:disabled { opacity: 0.45; cursor: not-allowed; }

.ap-kind {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 2px 7px;
  border-radius: 7px;
  background: rgba(4, 8, 16, 0.7);
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ap-accent);
}

.ap-empty {
  padding: 26px 10px;
  text-align: center;
  color: var(--ap-muted);
  font-size: 12.5px;
  line-height: 1.6;
}

/* ---- menu rows ---- */
.ap-menu-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 6px;
  border-radius: 12px;
  cursor: pointer;
  font-size: 13px;
}
.ap-menu-row:hover { background: rgba(255, 255, 255, 0.06); }
.ap-menu-row .ap-menu-label { flex: 1; }
.ap-menu-row .ap-menu-sub { color: var(--ap-muted); font-size: 11.5px; }

.ap-seg {
  display: inline-flex;
  border: 1px solid var(--ap-line);
  border-radius: 11px;
  overflow: hidden;
}
.ap-seg button {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ap-text);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  padding: 7px 11px;
  cursor: pointer;
}
.ap-seg button[aria-pressed="true"] { background: var(--ap-accent); color: var(--ap-accent-ink); }

.ap-lock-dock {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 5;
  display: none;
}
.ap-root[data-locked="true"] .ap-lock-dock { display: block; }
.ap-root[data-locked="true"] .ap-lock-dock .ap-btn {
  background: rgba(8, 12, 22, 0.72);
  border-color: var(--ap-line);
  backdrop-filter: blur(12px);
}
.ap-root[data-locked="true"] .ap-top,
.ap-root[data-locked="true"] .ap-bottom { opacity: 0; pointer-events: none; }
.ap-root[data-locked="true"] .ap-center { display: none; }

/* ---- toast ---- */
.ap-toast {
  position: absolute;
  left: 50%;
  bottom: 96px;
  transform: translate(-50%, 12px);
  z-index: 9;
  max-width: min(560px, 88%);
  padding: 10px 14px;
  border-radius: 13px;
  background: rgba(8, 12, 22, 0.94);
  border: 1px solid var(--ap-line);
  box-shadow: var(--ap-chrome);
  color: var(--ap-text);
  font-size: 12.5px;
  line-height: 1.45;
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease, transform 180ms ease;
}
.ap-toast[data-visible="true"] { opacity: 1; transform: translate(-50%, 0); }
.ap-toast[data-tone="error"] { border-color: rgba(255, 95, 122, 0.5); color: #ffd6de; }

/* ---- gesture overlays ---- */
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
  transform: translate(-50%, -50%);
  z-index: 7;
  min-width: 132px;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(6, 10, 18, 0.8);
  border: 1px solid var(--ap-line);
  backdrop-filter: blur(20px);
  display: none;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 650;
}
.ap-hud[data-visible="true"] { display: flex; }
.ap-hud-bar { height: 4px; border-radius: 999px; background: rgba(255, 255, 255, 0.2); width: 84px; overflow: hidden; }
.ap-hud-bar span { display: block; height: 100%; background: var(--ap-accent); width: 50%; }

.ap-locked-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 5;
  padding: 10px 14px;
  border-radius: 12px;
  background: rgba(6, 10, 18, 0.72);
  color: var(--ap-text);
  font-size: 12px;
  display: none;
}
.ap-locked-hint[data-visible="true"] { display: block; }

.ap-spinner {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 40px;
  height: 40px;
  margin: -20px 0 0 -20px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.18);
  border-top-color: var(--ap-accent);
  animation: ap-spin 720ms linear infinite;
  display: none;
  z-index: 5;
}
.ap-spinner[data-visible="true"] { display: block; }

@keyframes ap-spin { to { transform: rotate(360deg); } }

/* ---- compact landscape phones ---- */
@media (max-height: 420px) {
  .ap-btn { width: 38px; height: 38px; min-width: 38px; border-radius: 11px; }
  .ap-bottom { padding-top: 18px; }
  .ap-center { width: 60px; height: 60px; }
  .ap-card { aspect-ratio: 16 / 10; }
  .ap-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); }
}

@media (max-width: 520px) {
  .ap-title span { display: none; }
  .ap-top { gap: 6px; padding-left: 8px; padding-right: 8px; }
}

@media (prefers-reduced-motion: reduce) {
  .ap-root, .ap-sheet, .ap-toast, .ap-center, .ap-top, .ap-bottom { transition: none; }
}
`;
