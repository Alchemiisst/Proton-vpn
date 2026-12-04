# Legal, Provenance & Scope (`proton-vpn-firefox`)

## 1. Derivation Chain

- **Upstream work**: [`ProtonVPN/proton-vpn-browser-extension`](https://github.com/ProtonVPN/proton-vpn-browser-extension), licensed under **GNU General Public License v3.0 (`GPL-3.0`)**.
- **Reference commit**: `ff5434622063287f2f82a4b50a8d838899935c09` (2026-12-02).
- **This derivative**: `Alchemiisst/Proton-vpn` ("Proton VPN for Firefox"), licensed under **`GPL-3.0-only`** (verbatim text in `LICENSE`). Modification and redistribution under GPLv3 terms are permitted.
- **Affiliation**: Independent personal Firefox MV3 derivative. Unaffiliated with Proton AG.

## 2. Client-Side Unlocks vs. Server-Enforced Limits

| Feature | Implementation Boundary | Enforced By |
| --- | --- | --- |
| **NetShield (browser)** | Local Firefox `declarativeNetRequest` static rulesets (ads, trackers, malware) | Client-side (browser) |
| **Custom DNS Helper & DoH Test** | Resolver preset picker, live DoH JSON test, copyable `about:config` keys | Client-side (browser / user) |
| **Connection Profiles** | Named profile CRUD, one-click apply, schema-versioned JSON import/export | Client-side (`storage.local`) |
| **Server-Change Delay Toggle** | Optional removal of client-side cooldown timer between server switches | Client-side |
| **AMOLED Theme & Accent Picker** | CSS custom-property theme (`amoled`) and WCAG AA contrast-checked accent | Client-side |
| **Account Tier (`MaxTier`), Paid Server Access & Proxy Credentials** | `GET /api/vpn/v1/browser/token` and `GET /api/vpn/v2/logicals` tier checks | **Server-enforced by Proton** (not bypassed) |
| **Proton Server-Side DNS NetShield** | Exit-node DNS sinkholing tied to paid account flags | **Server-enforced by Proton** (not bypassed) |

## 3. Third-Party Assets & Dependencies

| Asset / Package | Source | License | Pinned Version / SHA |
| --- | --- | --- | --- |
| Proton VPN Browser Extension (protocol reference) | `https://github.com/ProtonVPN/proton-vpn-browser-extension` | GPL-3.0 | `ff5434622063287f2f82a4b50a8d838899935c09` |
| StevenBlack/hosts (AdAway, yoyo.org, 2o7Net, Risk) | `https://github.com/StevenBlack/hosts` | MIT | `30ecf3ecd9396174674aaa968135c6168864ebf6` |
| AdGuard Filters (BaseFilter, SpywareFilter) | `https://github.com/AdguardTeam/AdguardFilters` | GPL-3.0 | `f59547881dc61e7712d11fba9ce9b6e60f2ead40` |
| HaGeZi DNS Blocklists (TIF Mini) | `https://github.com/hagezi/dns-blocklists` | GPL-3.0 | `28b8149fe798bc064e4025c54306f6fdcff52d30` |
| React / React DOM | `https://www.npmjs.com/package/react` | MIT | `^19.3.1` |
| Lucide React Icons | `https://www.npmjs.com/package/lucide-react` | ISC | `^1.87.0` |
| Tailwind CSS | `https://www.npmjs.com/package/tailwindcss` | MIT | `^4.3.5` |
