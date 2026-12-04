# Installing Proton VPN for Firefox in Firefox Nightly (Desktop & Android)

This extension ships in Firefox's native **`.xpi`** package format at:

- `releases/proton-vpn-firefox-1.0.0.xpi` (ready to download and install directly)
- `web-ext-artifacts/proton-vpn-firefox-1.0.0.xpi` (rebuilt locally via `npm run pack:firefox`)

Because Firefox Nightly supports installing unsigned `.xpi` packages directly for personal testing (verified against [Mozilla Add-on Signing docs](https://support.mozilla.org/en-US/kb/add-on-signing-in-firefox) and [Firefox Extension Workshop](https://extensionworkshop.com/documentation/publish/install-self-distributed/)), you can install it permanently in under 60 seconds without submitting it to AMO.

---

## Option A: Desktop Firefox Nightly (Permanent Install)

1. **Allow unsigned add-ons in Firefox Nightly**
   - Type `about:config` in the Firefox Nightly address bar and press **Enter**.
   - Click **Accept the Risk and Continue**.
   - Search for:
     ```text
     xpinstall.signatures.required
     ```
   - Double-click (or click the toggle button) to change its value from `true` to **`false`**.
2. **Install the `.xpi` file**
   - Open `about:addons` (or press `Ctrl+Shift+A` / `Cmd+Shift+A`).
   - Click the **Gear icon** in the top-right corner and select **Install Add-on From File...** (or drag and drop `proton-vpn-firefox-1.0.0.xpi` directly onto the Add-ons tab).
   - Select **`releases/proton-vpn-firefox-1.0.0.xpi`**.
   - Click **Add** when Firefox prompts for permissions (`proxy`, `privacy`, `webRequest`, `webRequestBlocking`, `alarms`, `storage`).
3. **Allow in Private Windows (Recommended)**
   - In `about:addons`, click **Proton VPN for Firefox**.
   - Set **Run in Private Windows** to **Allow**.
4. **Pin to Toolbar & Open**
   - Click the Extensions puzzle icon in the toolbar, click the gear next to **Proton VPN for Firefox**, and select **Pin to Toolbar**.
   - Open the popup and choose either **Sign in with Proton** (Free or Plus account) or **Continue as Guest**.

> **Quick Temporary Load (without changing `about:config`)**: Open `about:debugging#/runtime/this-firefox` -> click **Load Temporary Add-on...** -> select `dist-firefox/manifest.json` (stays loaded until Firefox restarts).

---

## Option B: Firefox Nightly for Android (142+)

1. **Download the `.xpi` to your Android phone**
   - Save `releases/proton-vpn-firefox-1.0.0.xpi` to your device's **Downloads** folder.
2. **Disable signature check in Firefox Nightly for Android**
   - Type `about:config` in the Firefox Nightly address bar.
   - Search for `xpinstall.signatures.required` and toggle it to **`false`**.
3. **Unlock the Hidden Install-from-File Menu**
   - Open **Menu (⋮)** -> **Settings** -> **About Firefox Nightly**.
   - Tap the **Firefox Nightly logo 5 times** quickly until you see *"Debug menu enabled"*.
4. **Install `proton-vpn-firefox-1.0.0.xpi`**
   - Go back to **Settings** -> tap **Install extension from file**.
   - Select `proton-vpn-firefox-1.0.0.xpi` from your Downloads folder.
   - Tap **Add** on the permissions prompt, then confirm **Allow in private browsing** if desired.

---

## Option C: Standard Release Firefox / Release Firefox for Android

Standard Release builds enforce `xpinstall.signatures.required = true`. To install permanently on Release Firefox, sign the bundle privately via Mozilla AMO Unlisted (free):

```bash
npm run build
npx web-ext sign \
  --source-dir dist-firefox \
  --channel unlisted \
  --api-key "$AMO_JWT_ISSUER" \
  --api-secret "$AMO_JWT_SECRET"
```

Then install the signed `.xpi` via `about:addons` -> **Install Add-on From File...** (Desktop) or **Settings -> Install extension from file** (Android).

---

## Recommended One-Time Firefox DNS Hardening

To prevent ISP DNS visibility (including DNS Type 65 HTTPS records) alongside the HTTPS VPN tunnel:

1. Open `about:config` in Firefox Nightly.
2. Set `network.trr.mode` to **`3`** (DNS-over-HTTPS Max Protection).

---

## Guest Shield (no tunnel) vs. Proton Free vs. Proton Plus

| Capability | Guest Shield (no tunnel) | Proton Free Account | Proton Plus Account |
| --- | :---: | :---: | :---: |
| Popup Status Badge | `Not encrypted · IP not masked` | `Protected` (while connected) | `Protected` (while connected) |
| NetShield (browser) DNR Blocking (L0-L3) | Full access | Full access | Full access |
| WebRTC IP Leak Guard (`disable_non_proxied_udp`) | Active (`Guest Shield`) | Active while connected | Active while connected |
| Speculative Prefetch / Pre-DNS Blocking | Active (`Guest Shield`) | Active while connected | Active while connected |
| Custom DNS Picker, DoH Test & Profiles | Full access | Full access | Full access |
| Split Tunneling Rules & AMOLED/Accent Theme | Full access | Full access | Full access |
| Encrypted HTTPS Proxy Tunnel (IP Masking) | Requires sign-in | Free countries (10+ regions) | All 120+ countries + Streaming/P2P |
| Secure Core Double-Hop (Port 443) | Explorer preview | Plus required | Full access |
| Fail-Closed Kill Switch (`127.0.0.1:9`) | Ready on sign-in | Full access | Full access |

*\*Proton's browser extension proxy-token endpoint (`GET /api/vpn/v1/browser/token`) requires an authenticated Proton session (`x-pm-uid` + Bearer token); accountless VPN tunneling is currently limited by Proton to their native Android/iOS apps. Guest Mode activates real Firefox WebRTC & prefetch leak protection immediately and keeps all your Split Tunneling and theme settings intact when you click **Sign in for VPN Tunnel**.*
