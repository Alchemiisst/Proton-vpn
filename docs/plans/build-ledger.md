# Build Ledger: Proton VPN Port for Firefox

Target Tier: T2 Product (Firefox-native MV3 Extension + .xpi Package + Interactive Preview)
Plan Reference: `docs/plans/plan.md`

## Milestones

- [x] **M0: Research & Architectural Plan** — Deep primary-source verification of Proton VPN browser proxy protocol, Firefox MV3 proxy/auth/privacy APIs, and slice-by-slice blueprint (`docs/research/proton-vpn-firefox-port-research.md`, `docs/plans/plan.md`).
- [ ] **S1: Project Skeleton, Manifest, Design System & Icons** — Initialize Vite 8 + TypeScript + React 19 + Tailwind 4, Firefox MV3 manifest (`gecko` + `gecko_android`), `docs/design/DESIGN.md`, generated toolbar/state icons, and `web-ext lint` pipeline.
- [ ] **S2: Pure Domain Core & Unit Tests** — Implement `types.ts`, `splitTunnel.ts` (domain/CIDR normalization & matching), `serverScore.ts` (port math, scoring, filtering), and green Vitest unit tests.
- [ ] **S3: Proton API Client, Session-Fork Auth & Token Service** — Implement timeout-hardened `apiClient.ts`, `authService.ts`, `content/authRelay.ts`, `serverService.ts`, `tokenService.ts` (`browser.alarms`), and unit tests.
- [ ] **S4: Firefox Proxy Engine, Kill Switch, Privacy Guard & State Machine** — Implement top-level MV3 event page, `proxy.onRequest`, startup hydration barrier, fail-closed `:9` kill switch, 407 `onAuthRequired` fallback, WebRTC/prefetch protection, and tests.
- [ ] **S5: Extension UI (Popup, Options, Blocked Page) & Live Dev Preview** — Build responsive high-craft Popup, Options (Split Tunneling + Firefox DoH DNS checklist), Kill-Switch interstitial, and live interactive preview server on `0.0.0.0:5173`.
- [ ] **S6: Packaging (`.xpi`), `web-ext lint`, Stress Test, Red-Team Critic & README** — Package installable Firefox extension, pass `web-ext lint` + full Vitest + typecheck + build, run `/BreakUI` & `/Critic`, and document local Desktop + Android install steps.
