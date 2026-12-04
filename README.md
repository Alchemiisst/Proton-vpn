# Proton VPN for Firefox (MV3 Native Port)

A complete, Firefox-native Manifest V3 Proton VPN browser extension built from scratch for **Desktop Firefox 140+** and **Firefox for Android 142+**, featuring a Material 3 Expressive (M3E) interface, zero-password Proton Session Fork authentication, HTTPS-Only Mode compatibility, WebRTC & prefetch leak hardening, Split Tunneling, and a fail-closed Kill Switch.

> **Independent personal port**: Not affiliated with or endorsed by Proton AG. Authenticates solely against official `account.proton.me` endpoints using your own Proton VPN Free or Plus account.

## Highlights

- **Zero-Password Proton Session Fork Auth**: Signs in via `https://account.proton.me/authorize` with cryptographic CSRF state and a dedicated `document_start` content relay (`src/content/authRelay.ts`). Supports 2FA, hardware security keys, and Proton Free / Plus plans.
- **Guest Mode (No Account Required)**: Instant **Local Privacy Shield** activating Firefox WebRTC (`disable_non_proxied_udp`) and speculative prefetch blocking, Split Tunneling rule management, Firefox DoH hardening checklist, and browsable Proton server explorer — with seamless one-click upgrade to a Free or Plus Proton account when you want encrypted IP-masking VPN tunneling.
- **Native Firefox `proxy.onRequest` Tunneling**: Routes HTTP/HTTPS/WS traffic over TLS HTTPS proxies (`4443 + Label`, or `443` for Secure Core) using Firefox's `ProxyInfo.proxyAuthorizationHeader` directly on `CONNECT`.
- **Fixes Official Firefox HTTPS-Only Mode Bug**: Eliminates the broken plaintext `HEAD http://<host>/vpn/v1/browser/token` credential-warming nudge (`ProtonVPN/proton-vpn-browser-extension#25`) while keeping a loop-capped `webRequest.onAuthRequired` fallback (`max 3 retries/requestId`).
- **Fail-Closed Kill Switch**: On unexpected token/network drops or wake-from-sleep timeouts (`20s` `AbortSignal.timeout`), locks traffic onto RFC 863 discard (`127.0.0.1:9`) and renders a safe recovery interstitial (`blocked.html`) instead of leaking your real IP.
- **Split Tunneling (Exclude & Include Modes)**: Supports exact domains, wildcard subdomains, and IPv4 CIDR subnets, with automatic bypass of Proton API hosts and local RFC 1918/link-local networks.
- **Privacy & Leak Protection**: Toggles `browser.privacy.network.webRTCIPHandlingPolicy` (`disable_non_proxied_udp`) and `networkPredictionEnabled` while connected, plus a one-click Firefox DNS-over-HTTPS (`network.trr.mode = 3`) hardening checklist.
- **Material 3 Expressive (M3E) UI**: Dark & Light tonal surface hierarchy, 8-scallop status emblem, shape-morphing hero controls & filter chips, segmented grouped lists, and reduced-motion support across Desktop Popup, Firefox Android, Options, and Blocked interstitial.

## Quick Start

```bash
npm install
npm run verify        # typecheck + 17 Vitest tests + Vite/esbuild build + web-ext lint
npm run pack:firefox  # builds dist-firefox/ and web-ext-artifacts/proton-vpn-firefox-1.0.0.xpi
```

### Interactive UI Preview Workbench

```bash
npm run dev
```

Opens the live Material 3 Expressive workbench on `http://localhost:5173` to test Desktop Popup, Firefox Android, Options, Split Tunneling, Kill Switch interstitial, Free vs. Plus views, and a live `proxy.onRequest` URL evaluator.

## Install in Firefox

Ready-to-install Firefox package: **`releases/proton-vpn-firefox-1.0.0.xpi`**

- **Firefox Nightly (Desktop & Firefox Nightly for Android 142+)**: See the full step-by-step guide in [`docs/guides/firefox-nightly-install.md`](docs/guides/firefox-nightly-install.md) (set `xpinstall.signatures.required` to `false` in `about:config`, then install `releases/proton-vpn-firefox-1.0.0.xpi` from file).

### Desktop Firefox (Temporary Load for Testing)
1. Run `npm run pack:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `dist-firefox/manifest.json`.
4. Open the Proton VPN toolbar icon and click **Sign in with Proton**.

### Desktop Firefox & Firefox for Android (Permanent Personal Install)
Mozilla requires add-ons on Release Firefox and Firefox for Android to be signed via AMO (Unlisted self-distribution is free and private):

```bash
npx web-ext sign \
  --source-dir dist-firefox \
  --channel unlisted \
  --api-key "$AMO_JWT_ISSUER" \
  --api-secret "$AMO_JWT_SECRET"
```

- **Desktop Firefox**: Drag the signed `.xpi` into `about:addons` (or install via Gear menu -> *Install Add-on From File*). Enable **Run in Private Windows** on the extension detail page.
- **Firefox for Android (142+)**: Open Settings -> About Firefox -> tap the Firefox logo 5 times to enable Debug Menu -> *Install extension from file* -> select the signed `.xpi`.

## Recommended Firefox DNS Hardening

Firefox WebExtensions cannot toggle DNS-over-HTTPS programmatically for HTTPS proxies. To prevent ISP DNS visibility (including DNS Type 65 HTTPS records):

1. Open `about:config` in Firefox.
2. Set `network.trr.mode` to `3` (Max Protection DoH).

## Architecture Overview

| Directory / File | Responsibility |
| --- | --- |
| `public/manifest.json` | Firefox MV3 manifest (`gecko >= 140.0`, `gecko_android >= 142.0`, `data_collection_permissions`) |
| `src/shared/` | Pure domain types, Split Tunneling CIDR/domain matcher, server scoring/port math, typed storage, runtime bridge |
| `src/background/` | Proton API client, session-fork auth, logicals/loads cache, half-life token renewal, privacy guard, `proxy.onRequest` engine, fail-closed state machine, Event Page entrypoint |
| `src/content/authRelay.ts` | Minimal `document_start` script relaying Proton session forks to the background Event Page |
| `src/ui/` | Material 3 Expressive React 19 + Tailwind CSS v4 surfaces (`popup`, `options`, `blocked`, `preview`) |
| `tests/` | 5 Vitest suites covering split tunneling, server scoring, session-fork auth, proxy engine, and fail-closed state machine |
| `docs/` | Protocol research (`docs/research/`), architecture plan (`docs/plans/`), M3E design & asset specs (`docs/design/`) |
