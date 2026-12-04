# Architectural Plan: Proton VPN Port for Firefox Browser VPN

Date: 2026-12-04
Research Reference: `docs/research/proton-vpn-firefox-port-research.md`
Assumptions Reference: `docs/plans/assumptions.md`

## 1. Objective

Build a complete, personal, Firefox-native Manifest V3 browser VPN extension (`proton-vpn-firefox`) that connects to Proton VPN's HTTPS proxy network using a real Proton account (Free or Plus), fixes Firefox's official extension pain points (HTTPS-Only mode breakage, sleep-wake hangs, silent IP leaks on error, missing Firefox for Android support), packages cleanly into an installable Firefox `.xpi` / `dist/` bundle via `web-ext`, and includes an interactive web preview harness + full automated test suite.

---

## 2. 6-Rung Ponytail Minimalism Evaluation

| Requirement | Rung Chosen | Decision |
|---|---|---|
| Per-request TLS proxy routing + auth | Rung 4 (Platform native) | Native Firefox `browser.proxy.onRequest` + `ProxyInfo.proxyAuthorizationHeader` + `webRequest.onAuthRequired` fallback. No PAC script generation, no Chrome proxy shims. |
| Account authentication (with 2FA/WebAuthn) | Rung 4 (Platform native) | Proton's own web session-fork flow (`account.proton.me/authorize` + tiny 25-line content script relay). Zero custom SRP crypto needed. |
| Background scheduling across event-page sleep | Rung 4 (Platform native) | `browser.alarms` + `browser.storage.local`/`session` instead of persistent `setInterval`. |
| Request timeouts & sleep resilience | Rung 3 (Stdlib) | Native `AbortSignal.timeout(20_000)` + `fetch`. Zero HTTP client libraries (`axios`, `whatwg-fetch`, etc.). |
| Split tunneling & LAN CIDR bypass | Rung 6 (Minimal direct code) | Pure, deterministic TypeScript matcher (~80 lines) supporting normalized hostnames, optional subdomain matching, and IPv4/IPv6 LAN CIDRs. |
| WebRTC & prefetch leak prevention | Rung 4 (Platform native) | `browser.privacy.network.webRTCIPHandlingPolicy` + `networkPredictionEnabled`. |
| UI & Icons | Rung 5 (Minimal modern stack) | React 19 + Tailwind CSS 4 + `lucide-react` compiled by Vite 8 into static extension pages (`popup.html`, `options.html`, `blocked.html`). |
| Telemetry / Promotions / i18n PO pipeline | Rung 1 (YAGNI) | Omitted completely for a lean, private personal port. |

---

## 3. Verified Tech Stack & Versions

All versions verified live from npm on 2026-12-04:
- Runtime / Build: `vite@8.4.1`, `typescript@7.0.2`, `esbuild@0.28.2`
- UI: `react@19.3.1`, `react-dom@19.3.1`, `tailwindcss@4.3.5`, `lucide-react@1.87.0`
- Firefox Types & Packaging: `@types/firefox-webext-browser@143.0.1`, `web-ext@10.9.0`
- Testing: `vitest@5.1.2`

---

## 4. Target Directory & File Contract

```text
/home/user/Proton-vpn/
├── package.json
├── tsconfig.json
├── vite.config.ts               # Multi-entry build (popup, options, blocked, background, content-auth-relay) + dev preview on 0.0.0.0
├── public/
│   ├── manifest.json            # Firefox MV3 manifest (gecko 140+ & gecko_android 142+, data_collection_permissions)
│   └── icons/                   # Generated crisp PNG/SVG toolbar & state icons (idle, connected, warning, blocked)
├── src/
│   ├── config.ts                # Proton API base URL, appVersion, proxy ports (4443–4454, 443 Secure Core), LAN bypass list, timeouts
│   ├── shared/
│   │   ├── types.ts             # Frozen contracts: Session, ProxyCredentials, LogicalServer, ActiveConnection, SplitTunnelConfig, VpnState, RuntimeMessage
│   │   ├── storage.ts           # Typed wrapper over browser.storage.local & session with safe fallbacks
│   │   ├── splitTunnel.ts       # Domain normalizer, subdomain matcher, IPv4/IPv6 private CIDR bypass checker
│   │   ├── serverScore.ts       # Fastest server selection, country/city grouping, search scoring, Secure Core filtering, Free tier support
│   │   └── browserApi.ts        # Unified Firefox `browser` accessor + clean dev preview mock adapter when running outside Firefox
│   ├── background/
│   │   ├── index.ts             # Top-level synchronous MV3 event page listener registration (proxy, webRequest, runtime, alarms, idle, startup)
│   │   ├── apiClient.ts         # Fetch wrapper with AbortSignal.timeout(20s), x-pm-uid/Bearer headers, 401 refresh lock, retry-after backoff
│   │   ├── authService.ts       # requestFork(), consumeFork(), refreshSession(), logout(), session verification
│   │   ├── serverService.ts     # GET vpn/v2/logicals (If-Modified-Since caching), GET vpn/v1/loads, toProxyServer() port calculation
│   │   ├── tokenService.ts      # GET vpn/v1/browser/token?Duration=1200, half-life renewal via browser.alarms, deduped in-flight fetches
│   │   ├── proxyEngine.ts       # browser.proxy.onRequest router, startup hydration barrier (15s), fail-closed kill switch (127.0.0.1:9), 407 onAuthRequired fallback
│   │   ├── privacyGuard.ts      # WebRTC IP handling policy, networkPredictionEnabled toggle, optional desktop proxy.settings conflict detector
│   │   └── stateMachine.ts      # Central VPN state store (logged_out | disconnected | connecting | connected | kill_switch | error), badge & icon sync
│   ├── content/
│   │   └── authRelay.ts         # document_start content script for account.proton.me/* -> relays session fork postMessage to background
│   ├── ui/
│   │   ├── styles.css           # Tailwind CSS 4 + dark-first Proton-inspired design tokens (docs/design/DESIGN.md)
│   │   ├── popup/
│   │   │   ├── main.tsx         # Popup entrypoint
│   │   │   ├── PopupApp.tsx     # Sign-in view, Connected hero card, Quick Connect, Country/City/Server browser, Search, Recents, Kill Switch banner
│   │   │   └── components/      # ConnectionHeader, ServerList, FeatureDrawer, StatusBanner, PermissionsPrompt
│   │   ├── options/
│   │   │   ├── main.tsx         # Options/Settings entrypoint
│   │   │   └── OptionsApp.tsx   # Split Tunneling manager (Exclude/Include), Kill Switch, Auto-Connect, Secure Core, WebRTC & DNS Leak Checklist, Session info
│   │   ├── blocked/
│   │   │   ├── main.tsx         # Kill Switch interstitial entrypoint
│   │   │   └── BlockedApp.tsx   # Shown when Kill Switch blocks a request: explains block + Reconnect / Disconnect buttons
│   │   └── preview/
│   │       └── PreviewShell.tsx # Dev-only sandbox preview shell showing Popup, Options, and Kill-Switch views side by side with interactive simulated VPN state
├── popup.html                   # Extension popup HTML
├── options.html                 # Extension options HTML
├── blocked.html                 # Kill switch interstitial HTML
├── index.html                   # Dev-only interactive preview shell (excluded from dist-firefox package)
├── scripts/
│   └── build-extension.mjs      # Copies manifest/icons, bundles background & content scripts cleanly for Firefox MV3, verifies bundle integrity
└── tests/
    ├── splitTunnel.test.ts      # Domain normalization, exclude/include modes, LAN CIDR, Proton API bypass
    ├── serverScore.test.ts      # Port calculation (4443+Label vs 443 Secure Core), server ranking, search, Free vs Plus filtering
    ├── proxyEngine.test.ts      # proxy.onRequest routing, Basic auth header, fail-closed kill switch, startup hydration race, 407 loop cap
    ├── authService.test.ts      # Fork state CSRF validation, token refresh deduping, timeout handling
    └── stateMachine.test.ts     # Connect/disconnect transitions, error -> kill switch activation, explicit disconnect lifts kill switch
```

---

## 5. Frozen Type & Message Contracts

### 5.1 Core Domain Types (`src/shared/types.ts`)

```ts
export type VpnStatus =
  | 'logged_out'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'kill_switch'
  | 'error';

export interface ProtonSession {
  uid: string;
  accessToken: string;
  refreshToken: string;
  username?: string;
  planName?: string;
  maxTier: 0 | 1 | 2;
  savedAt: number;
}

export interface ProxyCredentials {
  username: string;
  password: string;
  expiresAt: number;      // epoch ms
  renewAt: number;        // epoch ms (half-life)
  sessionUid: string;
}

export interface ProxyTarget {
  logicalId: string;
  name: string;           // e.g. "NL-FREE#12" or "CH#45"
  entryCountry: string;   // ISO-2
  exitCountry: string;    // ISO-2
  city: string | null;
  exitIp: string;
  proxyHost: string;      // server.Domain
  proxyPort: number;      // 443 (Secure Core) or 4443 + numeric label
  secureCore: boolean;
  tier: number;
  load: number;
  score: number;
}

export interface SplitTunnelRule {
  domain: string;         // normalized lowercase host or IPv4 CIDR
  includeSubdomains: boolean;
}

export interface SplitTunnelConfig {
  enabled: boolean;
  mode: 'exclude' | 'include';
  rules: SplitTunnelRule[];
}

export interface ExtensionSettings {
  autoConnect: boolean;
  killSwitch: boolean;
  secureCore: boolean;
  webrtcProtection: boolean;
  disableNetworkPrediction: boolean;
  notifications: boolean;
  splitTunnel: SplitTunnelConfig;
}

export interface VpnPublicState {
  status: VpnStatus;
  session: Pick<ProtonSession, 'uid' | 'username' | 'planName' | 'maxTier'> | null;
  activeTarget: ProxyTarget | null;
  lastError: string | null;
  connectedSince: number | null;
  settings: ExtensionSettings;
  recentLogicalIds: string[];
  proxyConflictWarning: string | null;
}
```

### 5.2 Background <-> UI Message Protocol (`browser.runtime.sendMessage`)

- `{ type: 'GET_STATE' }` -> `VpnPublicState`
- `{ type: 'START_SIGN_IN' }` -> `{ ok: true; authorizeUrl: string }`
- `{ type: 'SIGN_OUT' }` -> `VpnPublicState`
- `{ type: 'GET_SERVERS', forceRefresh?: boolean }` -> `{ servers: LogicalServer[]; cachedAt: number }`
- `{ type: 'CONNECT', logicalId?: string, country?: string }` -> `VpnPublicState`
- `{ type: 'DISCONNECT' }` -> `VpnPublicState`
- `{ type: 'UPDATE_SETTINGS', patch: Partial<ExtensionSettings> }` -> `VpnPublicState`
- `{ type: 'CHECK_PERMISSIONS' }` -> `{ hasProxy: boolean; hasAllUrls: boolean; privateAllowed: boolean }`
- `{ type: 'PROTON_FORK_RELAY', payload: { selector: string; state: string; persistent?: boolean } }` -> `{ type: 'success' | 'error'; message?: string }`

---

## 6. Atomic Vertical Slices & Verification Commands

Each slice delivers runnable, tested functionality and ends in a green git checkpoint.

| Slice | Scope | Key Files | Verification Command |
|---|---|---|---|
| **S1: Project Skeleton & Build Pipeline** | `package.json`, `tsconfig.json`, `vite.config.ts`, `public/manifest.json`, extension build script, design tokens (`docs/design/DESIGN.md`), generated PNG/SVG toolbar icons | `package.json`, `vite.config.ts`, `public/manifest.json`, `public/icons/*`, `scripts/build-extension.mjs` | `npm run build && npx web-ext lint --source-dir dist-firefox` |
| **S2: Pure Domain Core (Split Tunnel, Scoring, Types)** | Frozen types, domain/CIDR normalizer & matcher, Proton port calculator (`4443+Label` / `443`), server scoring & Free/Plus/Secure Core filtering | `src/shared/types.ts`, `src/shared/splitTunnel.ts`, `src/shared/serverScore.ts`, `tests/splitTunnel.test.ts`, `tests/serverScore.test.ts` | `npx vitest run tests/splitTunnel.test.ts tests/serverScore.test.ts` |
| **S3: Proton API, Session Fork Auth & Token Renewal** | Timeout-safe `apiClient.ts` (`AbortSignal.timeout`), session-fork auth + `content/authRelay.ts`, `vpn/v2/logicals` cache, `vpn/v1/browser/token` + `browser.alarms` renewal | `src/background/apiClient.ts`, `src/background/authService.ts`, `src/background/serverService.ts`, `src/background/tokenService.ts`, `src/content/authRelay.ts`, `tests/authService.test.ts` | `npx vitest run tests/authService.test.ts` |
| **S4: Firefox Proxy Engine, Kill Switch & Privacy Guard** | Top-level MV3 event page (`src/background/index.ts`), `proxy.onRequest` routing with `proxyAuthorizationHeader`, startup hydration lock, fail-closed `:9` kill switch, 407 `onAuthRequired` loop-capped fallback, WebRTC & prefetch guards, state machine | `src/background/proxyEngine.ts`, `src/background/privacyGuard.ts`, `src/background/stateMachine.ts`, `src/background/index.ts`, `tests/proxyEngine.test.ts`, `tests/stateMachine.test.ts` | `npx vitest run tests/proxyEngine.test.ts tests/stateMachine.test.ts` |
| **S5: High-Craft Extension UI (Popup, Options, Blocked) + Live Preview** | Responsive Popup (Sign-in, Quick Connect, Country/City/Server search, Recents, Kill Switch controls), Options (Split Tunneling, Privacy & Firefox DNS Leak Checklist), Kill-Switch interstitial (`blocked.html`), and interactive Preview Shell on `0.0.0.0:5173` | `src/ui/popup/*`, `src/ui/options/*`, `src/ui/blocked/*`, `src/ui/preview/*`, `src/shared/browserApi.ts` | `npm run typecheck && npm run build && npm run test` + live preview smoke check |
| **S6: Firefox Packaging (`.xpi`), `web-ext lint`, `/BreakUI`, `/Critic` & Docs** | Production `.xpi` / `.zip` build via `web-ext build`, zero `web-ext lint` errors, 375/768/1024/1440 stress check, red-team `/Critic` audit, complete `README.md` with step-by-step Firefox Desktop (`about:debugging` / `web-ext run`) and Firefox Android install instructions | `dist-firefox/`, `README.md`, `docs/handoff/handoff.md` | `npm run verify && npm run pack:firefox` |

---

## 7. Security & Trust-Boundary Checklist

- Never store or log Proton account passwords; rely exclusively on Proton's official session-fork tab.
- Validate `state` nonce on fork consumption and delete single-use state immediately to prevent CSRF/replay.
- Validate `event.source === window` and `https://*.proton.me` origin strictly in `content/authRelay.ts`.
- Never log `AccessToken`, `RefreshToken`, `Proxy-Authorization`, or proxy credentials in console/error messages.
- Cap `webRequest.onAuthRequired` retries per `requestId` to prevent infinite 407 challenge loops.
- Always bypass `account.proton.me`, `account.protonvpn.com`, and private/loopback CIDRs (`localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `[::1]`) using `null` so the extension can never lock itself out of renewing credentials even while Kill Switch is active.
- Strict MV3 CSP (`script-src 'self'; object-src 'self'`), zero `innerHTML`/`eval`, React auto-escaping everywhere.
