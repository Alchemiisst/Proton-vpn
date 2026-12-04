# Session Handoff

## 1. Goal
Build a personal, clean-room, Firefox-native Manifest V3 port of the Proton VPN browser extension (`proton-vpn-firefox`) supporting real Proton accounts (Free & Plus), Desktop Firefox (140+, LibreWolf, Waterfox, Zen) and Firefox for Android (142+), with fail-closed Kill Switch, HTTPS-Only mode compatibility, sleep-wake timeout hardening, WebRTC/prefetch protection, split tunneling, automated tests, and an installable `.xpi` package.

## 2. Current State
- Branch: `arena/c33af077-proton-vpn`.
- Phase M0 (`/Research` + `/Plan`) is complete and verified against primary sources (`ProtonVPN/proton-vpn-browser-extension` v1.3.12, MDN WebExtensions APIs, live npm registry versions).
- Frozen contracts, file tree, 6-Rung Ladder decisions, and 6 atomic vertical slices (S1–S6) are persisted in `docs/plans/plan.md`, `docs/plans/assumptions.md`, and `docs/plans/build-ledger.md`.
- Ready to begin Slice S1 (`package.json`, `vite.config.ts`, Firefox MV3 `manifest.json`, `docs/design/DESIGN.md`, icons, and `web-ext lint` pipeline) on user confirmation.

## 3. Active Files
- `docs/research/proton-vpn-firefox-port-research.md`
- `docs/plans/plan.md`
- `docs/plans/assumptions.md`
- `docs/plans/build-ledger.md`
- `docs/handoff/handoff.md`
- `docs/system/INDEX.md`
- `docs/system/index.json`

## 4. Changes Made
- Completed multi-source research crawl covering Proton VPN's browser proxy protocol (session-fork auth, `vpn/v2/logicals`, `vpn/v1/browser/token`, HTTPS proxy ports 4443–4454 / 443 Secure Core) and Firefox MV3 APIs (`proxy.onRequest`, `ProxyInfo.proxyAuthorizationHeader`, `webRequest.onAuthRequired`, `privacy.network`, `browser_specific_settings` for Desktop + Android).
- Wrote `docs/research/proton-vpn-firefox-port-research.md`.
- Wrote `docs/plans/assumptions.md`, `docs/plans/plan.md`, and `docs/plans/build-ledger.md`.
- Updated `docs/handoff/handoff.md` and refreshed `docs/system/INDEX.md` + `docs/system/index.json`.

## 5. Failed Attempts
- None.

## 6. Specific Next Steps
- Start Slice S1: initialize the Vite 8 + TypeScript + React 19 + Tailwind 4 + `web-ext` extension skeleton, author `docs/design/DESIGN.md`, generate crisp icons, and verify `npm run build && npx web-ext lint --source-dir dist-firefox`.
- Continue through Slices S2–S6 autonomously once the user gives the go-ahead (or adjusts any assumption in `docs/plans/assumptions.md`).
