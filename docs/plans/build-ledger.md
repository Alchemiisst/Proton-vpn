# Build Ledger — `proton-vpn-firefox`

| Milestone | Scope | Status | Verification Evidence |
| --- | --- | --- | --- |
| M0 | Deep research (`ProtonVPN/proton-vpn-browser-extension` v1.3.12 + Firefox MV3 APIs + DNS/HTTPS-Only quirks) & architectural plan | Done | `docs/research/proton-vpn-firefox-port-research.md`, `docs/plans/plan.md`, commit `60f89f1` |
| S1 | Scaffold MV3 manifest (`gecko >= 140`, `gecko_android >= 142`), Vite 8 + React 19 + Tailwind v4 + TypeScript 7 + esbuild + generated PNG/SVG icon set | Done | `npm install` (386 pkgs, exit 0), `public/manifest.json`, `scripts/build-extension.mjs` |
| S2 | Pure domain core (`config`, `types`, `splitTunnel`, `serverScore`, `storage`) | Done | `tests/splitTunnel.test.ts` (6/6), `tests/serverScore.test.ts` (3/3) |
| S3 | Proton API client (`20s` timeout, `Retry-After`), Session Fork auth + `content/authRelay.ts`, `logicals`/`loads` cache, half-life `browser/token` renewal | Done | `tests/authService.test.ts` (2/2), strict `tsc --noEmit` |
| S4 | Firefox MV3 Event Page (`proxy.onRequest` + 15s hydration barrier + fail-closed `127.0.0.1:9` Kill Switch + capped `onAuthRequired` + WebRTC/prefetch privacy guard + state machine) | Done | `tests/proxyEngine.test.ts` (5/5), `tests/stateMachine.test.ts` (1/1) |
| S5 | Material 3 Expressive UI/UX (Popup, Options, Blocked interstitial, Interactive Preview Workbench with live `proxy.onRequest` inspector, Dark/Light themes) | Done | Vite dev server live on `0.0.0.0:5173`, HTTP 200 on all 6 routes, `/Critic` fixes applied |
| S6 | Full verification, `web-ext lint` (0 errors, 0 notices), packaged `.xpi` (`147 KB`), refreshed README, handoff & Codex Index | Done | `npm run verify && npm run pack:firefox` green; `web-ext-artifacts/proton-vpn-firefox-1.0.0.xpi` |
