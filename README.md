# Proton VPN for Firefox (MV3 Native Port)

A Firefox-native Manifest V3 Proton VPN browser extension for **Desktop Firefox 140+** and **Firefox for Android 142+**, licensed under **GNU GPL v3.0 (`GPL-3.0-only`)** as a derivative of [`ProtonVPN/proton-vpn-browser-extension`](https://github.com/ProtonVPN/proton-vpn-browser-extension).

> Independent derivative unaffiliated with Proton AG. See `LICENSE`, `NOTICE`, and `docs/LEGAL.md` for full license terms and third-party blocklist provenance.

## Features

- **Proton Session Fork Auth & Hardened Token Storage**: Zero-password sign-in via `https://account.proton.me/authorize`. `accessToken` and short-lived proxy credentials stay in memory-backed `browser.storage.session` (cleared on browser close); only `refreshToken` persists in `browser.storage.local`. On restart, hydration refreshes tokens before any proxy decision and enters `kill_switch` if refresh fails.
- **Native Firefox `proxy.onRequest` Tunnel & Fail-Closed Kill Switch**: Routes HTTPS proxy traffic with `ProxyInfo.proxyAuthorizationHeader`, eliminates HTTPS-Only Mode breakage, enforces a 15s startup hydration barrier, and blocks traffic via `127.0.0.1:9` on drops or wake-from-sleep failures.
- **NetShield (browser)**: Request-level blocking via Firefox `declarativeNetRequest` static rulesets (`netshield-ads`, `netshield-trackers`, `netshield-malware` — 27,000 rules total under Firefox's 30,000 ceiling) at levels `0` (off), `1` (ads), `2` (+trackers), and `3` (+malware). Proton API hosts are unconditionally excluded, and Options displays live per-session blocked counts (`onRuleMatchedDebug`) with manual reset and automatic reset on disconnect. Sources and pinned SHAs are documented in `docs/NETSHIELD-SOURCES.md`.
- **Custom DNS (Resolver Picker & DoH Leak Test)**: Five DoH presets (`system`, `cloudflare`, `quad9`, `mullvad`, `custom`) with strict HTTPS URL validation, a live 5-second `application/dns-json` resolver test, a one-click **Copy Firefox DoH keys** action (`network.trr.mode`, `network.trr.uri`, `network.trr.custom_uri`), and a persistent `"DNS is resolved at the exit node"` indicator while connected.
- **Connection Profiles**: Create, edit, delete (up to 20), and one-click connect named profiles bundling country/server, Secure Core, NetShield level, DNS preset, and Split Tunneling rules. Persisted under `proton_profiles_v1` with versioned JSON (`schemaVersion: 1`) export and atomic import validation.
- **Server-Change Delay Toggle**: `ignoreServerChangeDelay` (on by default) removes the client-side cooldown timer between Free-tier switches; turning it off displays the live countdown and disables connect until expiration.
- **AMOLED Theme & Accent Colour**: True-black `#000000` AMOLED mode alongside Dark, Light, and System themes, plus 8 accent presets and custom `#rrggbb` input with WCAG AA contrast fallback applied at `document_start` via `theme-init.js`.
- **Proton Free Servers Filter & Built-In No-Account Relays (IP & DNS Masking)**:
  - Dedicated **`Free`** filter chip in the popup server directory plus a `$0` **Free Proton** signup shortcut for Proton's built-in Free-tier cloud servers (NL, US, JP, RO, PL, etc.) with encrypted HTTPS proxy IP masking and zero switch cooldown.
  - Four built-in, zero-manual-config **No-Account Relays** (`Tor / Orbot` on `127.0.0.1:9050`, `Tor Browser Relay` on `127.0.0.1:9150`, `Cloudflare WARP` on `127.0.0.1:40000`, and `Local SOCKS5 (SSH -D)` on `127.0.0.1:1080`) using Firefox `proxy.onRequest` with `proxyDNS: true`, plus custom HTTPS/SOCKS5/HTTP relay support in Options (optional credentials strictly in `storage.session`) and a one-tap **`Verify IP`** tunnel check in the popup hero card.
- **Guest Shield (no tunnel)**: Activates local Firefox WebRTC (`disable_non_proxied_udp`) and speculative prefetch protection without a Proton account or active relay, clearly marked by a permanent amber **`Not encrypted · IP not masked`** badge and a single **Sign in with Proton** button.
- **Split Tunneling**: Exclude or Include modes supporting domains, subdomains, and IPv4 CIDRs, with unconditional bypass for Proton API and RFC 1918 local networks.

## Quick Start

```bash
npm install
npm run verify        # tsc --noEmit + 36 Vitest tests + Vite/esbuild build + web-ext lint
npm run pack:firefox  # builds dist-firefox/, web-ext-artifacts/, and releases/proton-vpn-firefox-1.0.3.xpi
```

To regenerate the pinned NetShield static rulesets (committed so `npm run build` needs no network):

```bash
npm run build:netshield
```

### Interactive Preview Workbench

```bash
npm run dev
```

Serves the interactive Material 3 Expressive workbench on `http://0.0.0.0:5173`.

## Second extension: Aloha Player (`aloha-player/`)

This repository also ships a **separate Firefox add-on** — an Aloha-Browser-style landscape media
player and one-tap video/image downloader. It is completely independent of the VPN add-on (own
manifest, own `gecko.id`, own build output) and lives in [`aloha-player/`](aloha-player/README.md).

- Rotate to landscape → the page's video is lifted into a full-screen player (gesture scrubbing,
  ±10 s double-tap, volume/brightness drags, lock, speed, PiP, framing).
- One-tap saving of the video, its poster and every page image through `browser.downloads`, with
  templated, sanitised filenames.
- `aloha-player/releases/aloha-player-firefox-1.1.1.xpi` · live workbench: `cd aloha-player && npm run dev` (port **5273**).

## Install in Firefox

Ready-to-install Firefox package: **`releases/proton-vpn-firefox-1.0.3.xpi`**

- **Firefox Nightly (Desktop & Firefox Nightly for Android 142+)**: See [`docs/guides/firefox-nightly-install.md`](docs/guides/firefox-nightly-install.md) (set `xpinstall.signatures.required` to `false` in `about:config`, then install `releases/proton-vpn-firefox-1.0.3.xpi` from file).
- **Desktop Firefox (Temporary Load)**: Open `about:debugging#/runtime/this-firefox` -> **Load Temporary Add-on...** -> select `dist-firefox/manifest.json`.
- **Release Firefox / Release Firefox for Android (AMO Unlisted Signing)**:

```bash
npx web-ext sign \
  --source-dir dist-firefox \
  --channel unlisted \
  --api-key "$AMO_JWT_ISSUER" \
  --api-secret "$AMO_JWT_SECRET"
```

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Proxy Server Refused Connection` after tapping a built-in relay | The local daemon the relay points at is not running (`127.0.0.1:9050` Orbot/Tor, `:9150` Tor Browser, `:40000` WARP proxy mode, `:1080` `ssh -D`) | Since v1.0.1 every relay connect is verified end-to-end and Firefox is automatically returned to a direct connection when the probe fails, with the exact port and setup hint in the popup. Install/start Orbot (Android), Tor Browser, or `warp-cli mode proxy && warp-cli connect`, then tap **Connect** again. |
| `Connection issue: No available Proton VPN server matched your plan and filter settings` or an empty server list for a Free (`$0`) account | Proton's `/vpn/v2/logicals` response omits `Status` and may omit `Servers`/`domain` details per server; the extension previously treated "missing" as "offline", hiding every Free location | Fixed in v1.0.1: availability now mirrors Proton's own client (missing `Status` is not offline, `ServicesDown` bitmask respected, logical domain used when per-server hosts are absent), and an empty/truncated payload can no longer overwrite a good cache. |
| `Free (0)` chip, or "No servers loaded yet" | Signed out, or the logicals request failed | Sign in with a free Proton account (`$0`), then use **Refresh servers**. The empty state now distinguishes "not loaded" from "filtered to nothing" and offers one-tap recovery. |
| Built-in relay card keeps showing `Testing...` | The 5 s tunnel probe is still running | Wait for the result, then tap **Connect** again after starting the local service. |
| VPN forgets the account after an hour or two of idle, or after a flaky connection | v1.0.2 treated **any** HTTP 403 (and any message containing "expired") from `auth/refresh` as a dead refresh token, so a captive portal, gateway block or Cloudflare challenge could wipe a valid session. It also let a slow in-flight refresh overwrite a newer rotated token | Fixed in v1.0.3: only Proton's `Code 10013` (or an explicit `invalid refresh token` in a 400) can end a session, the refresh result is rejected when a newer rotation already landed, and every other failure keeps the stored tokens and keeps retrying through the 15 s alarm. |
| VPN is off after restarting Firefox / reopening it on Android | `runtime.onStartup` is not guaranteed on Firefox for Android, and the boot path only auto-connected when an account session existed | Fixed in v1.0.3: **Start on Browser Launch** is on by default, runs from the top-level hydrate as well as `onStartup`, resumes only if the previous session was actually protected (a manual Disconnect stays off), and covers the guest tier too. |
| Guest mode showed a shield badge but never masked the IP | Guest mode only toggled local leak guards; `connect()` refused without a Proton session | Fixed in v1.0.3: **Use free (no account)** now probes the built-in zero-config relays (Orbot/Tor `9050`, Tor Browser `9150`, Cloudflare WARP proxy `40000`, SSH `-D 1080`), keeps the first one that actually carries traffic, and says so plainly when none is running instead of faking protection. Proton's own Free servers still require a Proton Free sign-in. |
| Signed out every time Firefox is quit and reopened | The 20-minute access token lives only in `storage.session` (by design, so it is never written to disk), so a restart has to re-mint it from the saved refresh token. A transient offline boot or a 400/401 used to be treated as "signed out" | Fixed in v1.0.2: the refresh now sends Proton's exact contract (UID + refresh token), retries cold-boot failures (800 ms / 2.5 s), signs out **only** when Proton returns `Code 10013 Invalid refresh token`, keeps the saved session on any other failure, retries automatically every 15 s, and shows a "Restoring your Proton session..." screen instead of the sign-in screen while that happens. |

## Architecture & Legal Docs

| Path | Contents |
| --- | --- |
| `LICENSE` | Verbatim GNU GPL v3.0 license |
| `NOTICE` | Upstream derivation and third-party blocklist attribution |
| `docs/LEGAL.md` | Derivation chain, client-side vs. server-enforced matrix, dependency table |
| `docs/NETSHIELD-SOURCES.md` | Pinned commit SHAs, rule counts, and ceilings for all three DNR rulesets |
| `public/manifest.json` | Firefox MV3 manifest (`gecko >= 140.0`, `gecko_android >= 142.0`, DNR static rulesets) |
| `src/shared/` | Pure domain modules (`splitTunnel`, `serverScore`, `dns`, `profiles`, `theme`, `cooldown`, `storage`, `types`) |
| `src/background/` | Event Page (`apiClient`, `authService`, `tokenService`, `serverService`, `netshieldService`, `privacyGuard`, `proxyEngine`, `stateMachine`) |
| `src/ui/` | Material 3 Expressive React 19 + Tailwind CSS v4 surfaces (`popup`, `options`, `blocked`, `preview`) |
| `tests/` | 14 Vitest suites (55 tests) covering proxy routing, live relay verification, Proton v2 logicals parsing, auth, token hardening, NetShield, DNS, profiles, cooldown, and theme contrast |
