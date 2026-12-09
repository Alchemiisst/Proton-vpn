# Build Ledger — `proton-vpn-firefox`

| Milestone | Scope | Status | Verification Evidence |
| --- | --- | --- | --- |
| M0 | Deep research (`ProtonVPN/proton-vpn-browser-extension` v1.3.12 + Firefox MV3 APIs + DNS/HTTPS-Only quirks) & architectural plan | Done | `docs/research/proton-vpn-firefox-port-research.md`, `docs/plans/plan.md`, commit `60f89f1` |
| S1 | Scaffold MV3 manifest (`gecko >= 140`, `gecko_android >= 142`), Vite 8 + React 19 + Tailwind v4 + TypeScript 7 + esbuild + generated PNG/SVG icon set | Done | `npm install` (386 pkgs, exit 0), `public/manifest.json`, `scripts/build-extension.mjs` |
| S2 | Pure domain core (`config`, `types`, `splitTunnel`, `serverScore`, `storage`) | Done | `tests/splitTunnel.test.ts` (6/6), `tests/serverScore.test.ts` (3/3) |
| S3 | Proton API client (`20s` timeout, `Retry-After`), Session Fork auth + `content/authRelay.ts`, `logicals`/`loads` cache, half-life `browser/token` renewal | Done | `tests/authService.test.ts` (2/2), strict `tsc --noEmit` |
| S4 | Firefox MV3 Event Page (`proxy.onRequest` + 15s hydration barrier + fail-closed `127.0.0.1:9` Kill Switch + capped `onAuthRequired` + WebRTC/prefetch privacy guard + state machine) | Done | `tests/proxyEngine.test.ts` (5/5), `tests/stateMachine.test.ts` (1/1) |
| S5 | Material 3 Expressive UI/UX (Popup, Options, Blocked interstitial, Interactive Preview Workbench with live `proxy.onRequest` inspector, Dark/Light themes) | Done | Vite dev server live on `0.0.0.0:5173`, HTTP 200 on all 6 routes, `/Critic` fixes applied |
| S6 | Full verification, `web-ext lint` (0 errors, 0 notices), packaged `.xpi` (`147 KB`), refreshed README, handoff & Codex Index | Done | `npm run verify && npm run pack:firefox` green; `web-ext-artifacts/proton-vpn-firefox-1.0.2.xpi` |
| A1 | Aloha Player — separate MV3 add-on scaffold (workspace `aloha-player`, own manifest/`gecko.id`, port 5273, esbuild three-format build) | Done | `aloha-player/package.json`, `aloha-player/scripts/build-extension.mjs`, `aloha-player/public/manifest.json` |
| A2 | Media detector (`video`/`source`/poster, og, JSON-LD, links, srcset/picture/background images, dedupe, size filters, caps) + orientation decision table | Done | `tests/detectMedia.test.ts` (16), `tests/geometry.test.ts` (auto-enter matrix) |
| A3 | Shadow-DOM landscape player (element adoption + restore, gestures, lock, sheets, gallery, toasts, keyboard) | Done | `tests/player.test.ts` (8), `tests/geometry.test.ts`, `tests/orientation.test.ts` |
| A4 | Background downloads queue, filename templating/sanitising, context menus, command toggle; popup + options UI | Done | `tests/media.test.ts` (20), `tests/settings.test.ts` (17) |
| A5 | Verification + packaging: 102 tests / 6 files, `web-ext lint` 0 errors / 0 notices, `releases/aloha-player-firefox-1.0.0.xpi` (214 KB) | Done | `npm run verify && npm run pack:firefox` in `aloha-player/` |
| A6 | Aloha 1.1.0 — float-in-place playback engine (MSE-safe), PixelStyle chrome + sheets + wavy scrubber, popup/options/workbench restyle, rotation auto-open reliability, 3–20 s chrome timeout | Done | 108 tests / 6 files, lint 0/0, `releases/aloha-player-firefox-1.1.0.xpi` |
| A7 | Aloha 1.1.1 — theater mode replaces the z-index backdrop (video could sit under it), stacking-context neutralising, chrome never auto-hides before the first tap, dash-based scrubber, narrow-phone control row | Done | 109 tests / 6 files, lint 0/0, `releases/aloha-player-firefox-1.1.1.xpi` |
| B6 | VPN 1.0.3 — session-expiry hardening (403 no longer fatal, rotated-token guard), start-at-launch from top-level hydrate + protected-state guard, real guest relay tier with probing | Done | 59 tests / 14 files, lint 0/0, `releases/proton-vpn-firefox-1.0.3.xpi` |

