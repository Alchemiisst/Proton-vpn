# Design System: Proton VPN for Firefox (Material 3 Expressive)

Date: 2026-12-04
Surface Mode: `Operate` (compact security control surface, 380px popup + responsive full-width Firefox Android / Options / Preview views)
Design Language: Material 3 Expressive (M3E) — verified against https://m3.material.io/foundations/usability and https://m3.material.io/styles/motion/overview/how-it-works

## 1. Visual Hierarchy & M3E Principles

- **One Hero Per Screen**: The Connection Hero Card (shield badge + status + primary Connect/Disconnect CTA) gets the boldest container, highest contrast, and expressive shape morphing. Server lists, toggles, and settings remain calm, dense, and instantly scannable.
- **Tonal Surface Elevation (no pure `#000000`)**: Depth comes from Material 3 tonal surface container steps tinted with the Proton violet seed (`#6D4AFF`), reserving shadows only for floating toolbars and popovers.
- **No Generic Slop**: No purple-to-pink neon glow gradients, no cards inside cards inside cards, no emoji icons (Lucide SVG icons only), no placeholder names.

## 2. Color Roles (`--md-sys-color-*`)

### Dark Scheme (Default)
- `--md-sys-color-surface`: `#111018`
- `--md-sys-color-surface-container-low`: `#171621`
- `--md-sys-color-surface-container`: `#1E1C2A`
- `--md-sys-color-surface-container-high`: `#282538`
- `--md-sys-color-surface-container-highest`: `#332F46`
- `--md-sys-color-on-surface`: `#ECE9F6`
- `--md-sys-color-on-surface-variant`: `#B9B3CB`
- `--md-sys-color-outline`: `#5E5873`
- `--md-sys-color-outline-variant`: `#343045`
- `--md-sys-color-primary`: `#B9A6FF` (Expressive Proton Violet light tone)
- `--md-sys-color-on-primary`: `#220F6B`
- `--md-sys-color-primary-container`: `#4930B8`
- `--md-sys-color-on-primary-container`: `#EFEAFF`
- `--md-sys-color-secondary`: `#C6C0DD`
- `--md-sys-color-secondary-container`: `#322D48`
- `--md-sys-color-on-secondary-container`: `#E5E0FA`
- `--md-sys-color-tertiary`: `#6EE7B7` (Protected Tunnel Emerald)
- `--md-sys-color-on-tertiary`: `#043927`
- `--md-sys-color-tertiary-container`: `#0E4F39`
- `--md-sys-color-on-tertiary-container`: `#C7F9E5`
- `--md-sys-color-error`: `#FFB4AB` (Kill Switch / Blocked)
- `--md-sys-color-on-error`: `#690005`
- `--md-sys-color-error-container`: `#7A1C1C`
- `--md-sys-color-on-error-container`: `#FFDAD6`
- `--md-sys-color-warning`: `#FCD34D`
- `--md-sys-color-warning-container`: `#4B380B`
- `--md-sys-color-on-warning-container`: `#FEF0C7`

### Light Scheme (`[data-theme="light"]`)
- `--md-sys-color-surface`: `#FBF8FF`
- `--md-sys-color-surface-container-low`: `#F4F0FA`
- `--md-sys-color-surface-container`: `#EDE8F5`
- `--md-sys-color-surface-container-high`: `#E6E0F0`
- `--md-sys-color-surface-container-highest`: `#DDD6EA`
- `--md-sys-color-on-surface`: `#1A1726`
- `--md-sys-color-on-surface-variant`: `#4B455D`
- `--md-sys-color-outline`: `#79728C`
- `--md-sys-color-outline-variant`: `#CCC5DC`
- `--md-sys-color-primary`: `#5B3CE6`
- `--md-sys-color-on-primary`: `#FFFFFF`
- `--md-sys-color-primary-container`: `#E6DEFF`
- `--md-sys-color-on-primary-container`: `#1F0B6E`
- `--md-sys-color-tertiary`: `#0F7A53`
- `--md-sys-color-on-tertiary`: `#FFFFFF`
- `--md-sys-color-tertiary-container`: `#C6F6E2`
- `--md-sys-color-on-tertiary-container`: `#033A25`
- `--md-sys-color-error`: `#BA1A1A`
- `--md-sys-color-on-error`: `#FFFFFF`
- `--md-sys-color-error-container`: `#FFDAD6`
- `--md-sys-color-on-error-container`: `#410002`

## 3. Shape Scale & Expressive Morphing (`--md-sys-shape-corner-*`)

- `xs`: `4px` · `sm`: `8px` · `md`: `12px` · `lg`: `16px` · `lg-inc`: `20px` · `xl`: `28px` · `xl-inc`: `32px` · `full`: `9999px`.
- **Segmented Lists (M3E)**: Grouped rows use outer corner `20px` (`lg-inc`) and inner corner `6px` with a `2px` surface gap.
- **Shape Morphing**:
  - Primary Connect CTA: `border-radius: 9999px` (disconnected) morphs to `20px` (connecting/connected) and `16px` on `:active`.
  - Filter Chips & Segmented Buttons: `9999px` unselected -> `12px` selected.
  - Status Shield Emblem: M3E 8-scallop clover/cookie SVG container that gently rotates while connecting and settles solidly when protected.

## 4. Typography

- Brand/UI stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (zero remote font requests for strict MV3 privacy & offline speed).
- Monospace numeric stack (`tabular-nums`): `ui-monospace, "Cascadia Code", "SFMono-Regular", Menlo, monospace` for IP addresses, proxy ports, load percentages, and uptime counters.
- Emphasized M3E styles: `headline-small-emphasized` (`22px`, weight `700`, `-0.02em`), `title-medium-emphasized` (`16px`, weight `650`), `body-medium` (`14px`, line-height `1.45`), `label-large` (`14px`, weight `600`). Inputs enforce `font-size: 16px` on touch/narrow viewports to prevent mobile zoom.

## 5. Motion Physics

- Spatial spring (position, scale, corner morph — controlled overshoot): `280ms cubic-bezier(0.34, 1.32, 0.64, 1)` (`--md-sys-motion-spatial-fast`), `380ms cubic-bezier(0.28, 1.24, 0.64, 1)` (`--md-sys-motion-spatial-default`).
- Effects (color, background, opacity — critically damped, zero bounce): `180ms cubic-bezier(0.2, 0, 0, 1)` (`--md-sys-motion-effects-fast`).
- Reduced motion: `@media (prefers-reduced-motion: reduce)` collapses transitions and disables keyframe rotations.

## 6. Accessibility & Breakpoints

- Semantic landmarks (`<header>`, `<main>`, `<nav>`), keyboard Tab + Enter/Space navigation, crisp `:focus-visible` 2px primary ring, `aria-pressed` / `aria-checked` / `aria-live="polite"` on connection status changes.
- Hit targets >= 44px on primary controls & mobile; verified at 375px, 768px, 1024px, and 1440px with zero horizontal overflow.
