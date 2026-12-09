# Handoff — `proton-vpn-firefox`

## 1. Current Objective & Phase
Complete end-to-end build of the Firefox-native MV3 Proton VPN extension (`proton-vpn-firefox`) with Material 3 Expressive UI/UX, full real Proton API backend, automated test suite, `web-ext lint` validation, packaged `.xpi`, and live interactive workbench preview on `0.0.0.0:5173`. All 6 slices (S1–S6) are complete and verified.

## 2. Completed Milestones
- **M0 (`60f89f1`)**: Verified Proton VPN v1.3.12 browser protocol, Firefox MV3 proxy/privacy/manifest APIs, Issue #25 / PR #27, and DNS Type 65 considerations; authored `docs/research/proton-vpn-firefox-port-research.md`, `docs/plans/assumptions.md`, `docs/plans/plan.md`.
- **S1–S4**: Scaffolded Firefox MV3 manifest (`gecko >= 140`, `gecko_android >= 142`, `data_collection_permissions`), generated square PNG icons (`16..128px`) and SVG state icons, implemented pure domain core, Proton API client, session-fork auth + content relay, server/load cache, half-life token renewal, WebRTC/prefetch privacy guard, `proxy.onRequest` engine with 15s hydration barrier and fail-closed `127.0.0.1:9` Kill Switch, and persisted state machine.
- **S5**: Built full Material 3 Expressive (M3E) UI across Popup, Options, Kill-Switch Blocked interstitial, and Interactive Preview Workbench (`src/ui/preview/PreviewApp.tsx`) with Dark/Light themes, shape-morphing hero & filter chips, 8-scallop status emblem, Guest Mode (Local Privacy Shield + public server explorer + seamless sign-in upgrade), and live `proxy.onRequest` URL evaluator.
- **S6**: Passed `npm run verify` (`tsc --noEmit`, 55/55 Vitest tests across 14 suites, Vite 8 + esbuild MV3 build, `web-ext lint` with 0 errors / 0 notices) and `npm run pack:firefox` (`releases/proton-vpn-firefox-1.0.2.xpi`, 477 KB with 27,000 static DNR rules); added GPL-3.0 `LICENSE`, `NOTICE`, `docs/LEGAL.md`, `docs/NETSHIELD-SOURCES.md`, NetShield (browser) DNR rulesets, Custom DNS picker + live DoH test, Profiles CRUD + JSON import/export, Server-Change Delay toggle, AMOLED + AA-checked accent picker, Guest Shield (no tunnel) honesty badge, and `storage.session` token storage hardening.

### 1.0.1 hotfix batch (connection failures reported from Firefox for Android)
- **Empty server list / "No available Proton VPN server matched your plan"**: `/vpn/v2/logicals` omits `Status` and may omit `Servers`/per-server `Domain`; `isLogicalOnline` required `Status === 1`, so every Free location was filtered out. Availability now mirrors Proton's own client (`isServerUp` respects `ServicesDown`, missing `Status` is not offline, logical domain is the proxy-host fallback, `RESTRICTED` logicals excluded, healthy servers preferred).
- **`Proxy Server Refused Connection` black-holing the browser**: relay connects are now verified end-to-end through `proxy.onRequest` (`probeRelay` → `verifyMaskedIp`); a failed probe auto-returns Firefox to direct traffic with the exact port + setup hint instead of leaving a dead proxy installed. Bursts of `proxy.onError` and stale relays restored after a restart re-probe and recover.
- **Cache poisoning**: an empty/truncated logicals payload can no longer overwrite a populated cache.
- **State hygiene**: concurrent `hydrate()` calls are de-duplicated, overlapping `connect()` calls are ignored, sign-in clears a stale relay target, and a custom relay with expired session credentials is never reported as connected.

### 1.0.2 hotfix (signed out after quitting Firefox)
- **Root cause**: the access token intentionally lives only in `storage.session` (never written to disk). Every restart therefore needs one `/auth/refresh` round trip from storage.local. Three things made that look like "logged out": any 400/401/403 cleared the session, a cold-boot offline failure was indistinguishable from a rejected token, and the popup rendered the signed-out welcome screen from a `GET_STATE` that arrived before hydration finished.
- **Fix**: refresh now sends Proton's exact contract (`UID` + `RefreshToken` + `GrantType`), retries cold-boot failures (800 ms, 2.5 s, 7 s timeout each), signs out only on `Code 10013` (or an explicit "invalid refresh token" rejection), keeps the stored session otherwise, schedules a 15 s self-healing retry alarm, and exposes `hydrated`/`sessionExpired` in the public state.
- **UI**: "Restoring your Proton session..." instead of the sign-in screen while boot hydration runs (with a bounded 6 s poll so a missed broadcast cannot strand it), an explicit "Session expired" banner when Proton really did reject the token, actions await hydration so Connect right after boot no longer answers "sign in first", and the mobile header sign-out needs a second confirming tap.
- **Tests**: `tests/sessionPersistence.test.ts` (5 cases: restart re-mint, offline boot keeps session, 429 retry then success, definitive 10013 expiry notice, action-before-hydration). Suite total: 55 tests / 14 files.

## 2b. Aloha Player 1.0.0 (separate add-on in `aloha-player/`)

A second, independent Firefox MV3 add-on was added next to the VPN: an Aloha-Browser-style
landscape media player with one-tap video/image downloads. It does not touch `src/`, the VPN
manifest or the VPN build.

- **Rotation player**: `screen.orientation` → `matchMedia` → `visualViewport` watcher (debounced
  180 ms) opens a shadow-DOM overlay when the phone turns landscape and the page has a video;
  desktop is excluded unless the user turns off "Only on Firefox for Android".
- **Element adoption**: the page's own `<video>` is moved into the overlay and restored bit-for-bit
  (inline style, `controls`, volume, rate, loop) on close, so `blob:`/MSE streams keep playing.
- **Gestures**: drag to scrub, double-tap ±10 s (configurable), vertical drag = brightness veil
  (left) / volume (right), lock mode, speed, framing, PiP.
- **Downloads**: `browser.downloads` with `uniquify`, `{site} {name} {date} {index} {kind}`
  templates, sanitised subfolders, `downloads.onChanged` progress in the popup; HLS is opened and
  `blob:`/`data:` sources are honestly marked "stream only".
- **Verification**: `tsc` clean · **102 Vitest tests / 6 files** (media, detector, geometry,
  settings, orientation, player adoption) · esbuild bundle · `web-ext lint` **0 errors / 0 notices**
  (4 known `UNSAFE_VAR_ASSIGNMENT` warnings from React's own runtime) ·
  `releases/aloha-player-firefox-1.0.0.xpi` **214 KB**.
- **Preview**: `cd aloha-player && npm run dev` → live workbench on **port 5273** (the VPN preview
  keeps 5173).

## 3. Running Services & Verification Commands
- **Live Preview Server**: Running via `start_process` (`npm run dev`, `0.0.0.0:5173`, `allowedHosts: true` for `.e2b.app`).
- **Full Verification**: `npm run verify && npm run pack:firefox`
- **Installable Artifact**: `web-ext-artifacts/proton-vpn-firefox-1.0.2.xpi` (plus unpacked `dist-firefox/manifest.json` for `about:debugging`).

## 4. Next Steps (User-Side Real Firefox Verification)
1. Load `dist-firefox/manifest.json` in Firefox via `about:debugging#/runtime/this-firefox` (or sign `dist-firefox` via `web-ext sign --channel unlisted` for Release Firefox / Firefox for Android 142+).
2. Sign in with a real Proton Free or Plus account via `account.proton.me/authorize` and verify IP change on `https://ip.me` and WebRTC check on `https://browserleaks.com/webrtc`.
3. Optionally configure `network.trr.mode = 3` in `about:config` for full DNS-over-HTTPS leak protection.

## 5. Dead Ends & Lessons Learned
- `web-ext` / Firefox MV3 `data_collection_permissions` requires `gecko.strict_min_version >= 140.0` and `gecko_android.strict_min_version >= 142.0`; enforced in `public/manifest.json`.
- Preview-only Vite chunks (`index.html`, `preview-*.js`) are filtered out in `scripts/build-extension.mjs` so the shipped `.xpi` stays strictly extension-only.
- Floating bottom nav in `PopupApp.tsx` uses `sticky bottom-3 mx-auto` instead of `fixed` so it stays cleanly inside both the Firefox popup viewport and the embedded desktop/Android preview frames.

## 6. Round 13 (2026-12-04) — Aloha v1.1.0 + VPN v1.0.3
- **Aloha Player 1.1.0** — playback engine rebuilt around *float in place* (default) so YouTube/MSE keeps
  its own decoder: ancestors with `transform/filter/perspective/contain/will-change` are neutralised and
  restored byte-for-byte, the element is pinned with `!important` viewport geometry, `muted` is never
  forced back on (`muted` now defaults to `false`), and adoption stays available as an opt-in engine.
  PixelStyle chrome throughout (tonal top gradient, wavy sine scrubber with morphing thumb, 28 dp sheets,
  shimmer skeletons, tabular numerals, reduced-motion support), popup/options/workbench restyled, rotation
  auto-open unified behind one decision function with late re-checks at 0.9 s and 2.6 s, chrome timeout
  configurable 3–20 s (default 6 s). **108 tests / 6 files**, `web-ext lint` 0 errors / 0 notices,
  `releases/aloha-player-firefox-1.1.0.xpi`.
- **Proton VPN 1.0.3** — no unexpected sign-outs: the refresh rejection test no longer treats a bare 403
  or an "expired" substring as fatal (only `Code 10013` / explicit 400 `invalid refresh token`), a slow
  refresh can no longer clobber a newer rotated token, and the 15 s alarm keeps retrying. Start-at-launch
  now runs from the top-level hydrate too (Firefox Android often skips `runtime.onStartup`), resumes only
  when the last session was protected, and is covered by `bootAutoConnectStarted`. Guest tier: `connect()`
  without an account walks the built-in relays, probes each one, keeps the first that answers and reports
  abrupt failure honestly. **59 tests / 14 files**, `web-ext lint` 0 errors / 0 notices,
  `releases/proton-vpn-firefox-1.0.3.xpi`.

### 6b. Round 13b (2026-12-04) — Aloha 1.1.1 hotfix
- **Why the video was invisible:** v1.1.0's page-level `#aloha-backdrop` painted above the
  floated `<video>` whenever an ancestor created a stacking context (`isolation`,
  `opacity < 1`, `clip-path`, z-index). Chrome rendered; the picture did not.
- **Fix:** theater mode — hide every sibling along the video's ancestor chain plus the
  document background, freeze scroll and restore everything on close. The backdrop element
  is deleted. Ancestor neutralising now also clears isolation, mix-blend-mode, clip-path,
  mask, opacity and z-index.
- **Controls:** no auto-hide until the viewer toggles the chrome once; 10 s default
  (3–30 s), restarted by bars/sheets/edges; paused and sheets never time out.
- **Scrubber:** pathLength=100 + stroke-dasharray instead of an SVG clipPath; non-scaling
  strokes. Narrow-phone control row no longer overflows (secondary chips go to the menu).
- **Verification:** 109 tests / 6 files, `web-ext lint` 0 errors / 0 notices,
  `releases/aloha-player-firefox-1.1.1.xpi`.

