# Architectural Assumptions

Date: 2026-12-04
Project: Proton VPN for Firefox (Personal Port)

1. **Clean-room Firefox-first build**: Rather than cloning and patching Proton's 280+ file cross-browser Webpack repo, we build a lean, zero-telemetry, Firefox-native Manifest V3 TypeScript extension compatible with real Proton VPN accounts (Free and Plus).
2. **Dual Desktop + Android Gecko support**: Target Desktop Firefox (140+, including LibreWolf, Waterfox, Zen) AND Firefox for Android (142+) by using `browser.proxy.onRequest` + `proxyAuthorizationHeader` as the core routing engine and treating `proxy.settings` as strictly feature-detected desktop-only conflict diagnostics.
3. **Real Proton Account Auth via Session Fork**: Authentication uses Proton's official browser-extension session-fork flow (`https://account.proton.me/authorize?app=proton-vpn-browser-extension...` + content script message relay + `/api/auth/sessions/forks/:selector`) so 2FA, hardware keys, and Passkeys work natively and raw passwords never touch the extension.
4. **Interactive Live Preview Mode**: Because Firefox itself is not running inside this sandbox, the popup and options UI will run both as real Firefox extension pages (`popup.html`, `options.html`, `blocked.html`) AND via a browser-previewable dev harness (`npm run dev` on `0.0.0.0:5173`) with a clean mock `browser.*` shim so the user can inspect and test every screen live before loading the `.xpi` / `dist/` into Firefox via `about:debugging`.
5. **No telemetry, no upsells, no remote code**: Zero Sentry reporting, zero marketing banners, strict MV3 CSP (`script-src 'self'; object-src 'self'`).
6. **Personal use & compliance**: Extension ID defaults to `proton-vpn-firefox@personal.local` (easily customizable in `src/config.ts` for self-signed unlisted AMO signing via `web-ext sign` or temporary loading via `about:debugging`).
