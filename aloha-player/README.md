# Aloha Player — landscape media player & downloader for Firefox

A **second, independent Firefox add-on** in this repository: rotate your phone and the video on the
page slides into an Aloha-style full-screen landscape player, with gesture controls and one-tap
saving for the video, its poster and every image on the page.

It shares nothing with the Proton VPN add-on at the repository root — different manifest, different
`browser_specific_settings.gecko.id` (`aloha-player@alchemiisst.github.io`), different build output
(`aloha-player/releases/aloha-player-firefox-1.0.0.xpi`) and no network code at all.

**Requires Firefox 142+** on desktop or Android (that is the first release that accepts
`data_collection_permissions` on Firefox for Android).

```
aloha-player/
├── public/manifest.json      MV3 manifest (Firefox + Firefox for Android)
├── public/icons/             generated 16…128px icons
├── src/content/              detector, orientation watcher, overlay player, launcher
├── src/background/           downloads queue, context menus, message router
├── src/ui/{popup,options}    React UI for the toolbar button and settings
├── src/ui/preview/           live workbench (npm run dev)
└── tests/                    102 Vitest specs (jsdom for DOM behaviour)
```

## Why it exists

Firefox for Android has no "rotate to fullscreen" media gesture, and saving a video or a photo from
a random site usually means long-pressing and hoping. Aloha Browser solves this with a dedicated
landscape player and a media downloader. Aloha's own GitHub organisation only publishes Chromium
forks and VLCKit — there is no reference implementation to port — so this add-on re-creates the
behaviour from scratch on top of Firefox's WebExtensions APIs.

## Features

- **Landscape auto-open** — a debounced `screen.orientation` / `matchMedia` / `visualViewport`
  watcher opens the player when the device turns sideways, if the page has a video. Android-only by
  default; a floating pill covers desktop and portrait use.
- **Real element adoption** — the page's own `<video>` element is *moved* into the overlay instead
  of re-loading the URL. `blob:`/MSE streams, signed URLs and DRM keep working, and the element is
  put back exactly as it was (inline style, `controls`, volume, rate, loop) when you close.
- **Aloha-style chrome** — dark immersive bar, title + source badge, a scrub track with buffer,
  speed, framing (Fit / Fill / Zoom), picture-in-picture, native fullscreen and a lock mode that
  hides everything except the unlock button.
- **Gestures** — horizontal drag scrubs live, double-tap on the left/right third skips ±10 s
  (configurable), vertical drag on the left edge dims the picture, on the right edge changes volume,
  single tap toggles the chrome, tap the middle twice to play/pause.
- **Gallery** — videos and images from the page in one grid: `og:image`, `srcset` (largest
  candidate wins), `<picture>` sources, CSS `background-image`, JSON-LD `VideoObject`, `og:video`,
  direct links to `.mp4/.webm/.m3u8`, all deduplicated and size-filtered.
- **Downloads through Firefox** — `browser.downloads` with the `uniquify` conflict policy, a
  configurable subfolder and a filename template with `{site} {name} {date} {index} {kind}`.
  A `downloads.onChanged` listener records progress and failures in the popup.
- **Honest failure states** — HLS playlists are opened rather than mis-saved, `blob:`/`data:`
  sources are marked "stream only", and the player says so instead of writing a 0-byte file.
- **Context menus** — "Open in Aloha Player", "Save video", "Save image" on right-click.
- **Keyboard** — `Alt+Shift+A` toggles the player; `Space`, `←/→`, `↑/↓`, `F`, `L`, `Esc` work
  inside it.

## Install

### Temporary (any Firefox, recommended while testing)

1. `cd aloha-player && npm install`
2. `npm run build`
3. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick
   `aloha-player/dist-firefox/manifest.json`.

### Firefox for Android

Firefox for Android only installs signed add-ons from collections. Either sign the package
(`web-ext sign --channel unlisted`) or install the packaged
`releases/aloha-player-firefox-1.0.0.xpi` on a Firefox build that allows unsigned add-ons
(Nightly / Beta with the debug menu). Once installed, rotating to landscape with a video on the page
opens the player.

## Gestures & shortcuts

| Gesture | Action |
| --- | --- |
| Rotate to landscape | Open the player automatically (Android, video pages) |
| Single tap | Show / hide the chrome |
| Double tap left / right | Skip −10 s / +10 s |
| Double tap middle | Play / pause |
| Drag horizontally | Scrub, with a live time HUD |
| Drag vertically (left) | Dim or brighten the picture |
| Drag vertically (right) | Volume |
| Lock button | Hide all controls except the unlock button |
| `Esc` / chevron-down | Close and return to the page |

Long-press the floating pill to jump straight into the gallery.

## Permissions and privacy

| Permission | Why |
| --- | --- |
| `storage` | Settings and the local recent-downloads list |
| `downloads` | The entire point: saving media through Firefox's download manager |
| `menus` | The three right-click items |
| `activeTab` + `scripting` | Re-open the overlay from the toolbar button |
| `<all_urls>` | Content script that detects media on any page you visit |

No analytics, no remote configuration, no account, no upload of page URLs or media. The add-on
declares `data_collection_permissions.required = ["none"]` to Mozilla, and the only outbound
requests are the ones Firefox makes to download a file *you* asked for.

## Development

```bash
npm install            # from the repository root (npm workspace)
npm run dev            # live workbench on 0.0.0.0:5273
npm run typecheck      # tsc --noEmit
npm run test           # 102 Vitest specs, jsdom
npm run build          # esbuild → dist-firefox/
npm run lint:ext       # web-ext lint (expects 0 errors)
npm run verify         # typecheck + test + build + lint
npm run pack:firefox   # releases/aloha-player-firefox-1.0.0.xpi
npm run icons          # regenerate PNG icons and workbench photos
```

The bundle is built with **esbuild**, not one Vite pass, because the three targets need different
module formats: `content.js` is an IIFE injected into pages, `background.js` is an ESM script
declared with `"type": "module"`, and the popup/options pages are IIFE bundles with extracted CSS.
Vite only serves the preview workbench.

### Tests

| File | Covers |
| --- | --- |
| `tests/media.test.ts` | filename sanitising, templates, MIME/extension resolution, download plans, formatting |
| `tests/detectMedia.test.ts` | `<video>`/`<source>`/poster, og/JSON-LD, links, srcset/picture/background images, dedupe, size filters, caps |
| `tests/geometry.test.ts` | fit maths, seek clamping, gesture deltas, the auto-open decision table |
| `tests/settings.test.ts` | clamping, enum validation, template/folder sanitising, `__proto__` safety |
| `tests/orientation.test.ts` | `screen.orientation` → `matchMedia` → viewport fallback chain, watcher debounce |
| `tests/player.test.ts` | float and adopt engines, exact restore, ancestor neutralising, mirror fallback, gallery rendering, double-tap seek |

## v1.1.1 — "the picture was there all along"

v1.1.0 floated the page's `<video>` above a full-screen blurred backdrop that sat at
`z-index: 2147483644`. The video was pinned at `2147483645`, but it still lived inside the
site's own stacking contexts, so any ancestor with `isolation`, `opacity < 1`, `clip-path`
or a z-index kept it **under** that backdrop. The chrome rendered perfectly and the picture
stayed invisible.

- **The page is hidden instead of painted over.** Every sibling along the video's ancestor
  chain gets `visibility: hidden`, the document turns the player's ink colour, scrolling is
  frozen and the scroll position is restored on exit. No stacking context can out-rank the
  picture, nothing peeks around the controls, and every touched element is restored
  byte-for-byte. The page-level `#aloha-backdrop` element is gone.
- **More stacking traps neutralised:** besides `transform/filter/perspective/contain/
  will-change`, the float engine now also clears `isolation`, `mix-blend-mode`, `clip-path`,
  `mask`, `opacity < 1` and stray z-indexes on the way up to `<html>`.
- **The right element is floated:** if the marked `<video>` is invisible or empty, the
  largest *playing* element is used instead (blob/MSE elements are trusted), so a stray ad
  or preview tag can no longer be the thing that fills the screen.
- **Controls wait for you.** The bar opens pinned and no longer auto-hides until *you* tap
  the picture once. The default timeout is 10 s (3–30 s in Options) and every touch on the
  bars, sheets or the screen edges restarts it. Sheets and paused playback never time out.
- **Scrubber rebuilt:** the SVG `clipPath` (fragment URLs are unreliable inside shadow
  roots) is replaced by `pathLength="100"` + `stroke-dasharray`, with
  `vector-effect="non-scaling-stroke"` so the wave never stretches or turns ragged.
- **Narrow-phone layout:** below 560 px the secondary chips and PiP collapse into the menu
  instead of overflowing the control row; below 400 px the rate chip follows.

## v1.1.0 — what changed

The first release adopted (moved) the page's `<video>` into the overlay. That is what broke YouTube:
moving an MSE-backed element away from its script context gave black video with audio, or audio with a
frozen frame, and sometimes wedged the tab. v1.1.0 changes the default engine:

- **Float in place (new default).** The site keeps its own element and its own decoder. The player
  strips `transform`, `filter`, `perspective`, `contain` and `will-change` from the ancestors that trap
  `position: fixed`, pins the element to the viewport with `!important` geometry, and puts transparent
  chrome on top. Nothing is moved, nothing is re-created, audio never detaches, and the original inline
  styles are restored byte-for-byte on close. "Move into player" is still available as an opt-in engine
  for pages with broken layouts.
- **PixelStyle chrome** (Material 3 Expressive): tonal top gradient, wavy sine scrubber with a morphing
  thumb, pill controls, 28 dp bottom sheets for gallery and settings, shimmering card skeletons while a
  thumbnail decodes, gradient-less tonal surfaces (no pure black), display face only for titles, tabular
  numerals, and motion that honours `prefers-reduced-motion`.
- **Auto-open actually fires on rotation.** Opening is now one decision function used by the rotation
  watcher *and* every rescan, so a video that only appears after the device is already sideways still
  opens by itself. Two late re-checks (0.9 s, 2.6 s) cover lazy players.
- **Controls stay up.** The chrome timeout is configurable (3–20 s, default 6 s) and pausing keeps the
  chrome up. Toasts are held much longer, so a "Saved to Downloads" message cannot vanish mid-read.
- **Full-viewport overlay.** `inset: 0` on a fixed root plus a page-level blurred backdrop layer; no
  black bands, no page peeking under the controls, no URL-bar overlap (safe-area insets included).
- **Gesture truth.** Double-tap seeks relative to the tapped third, vertical drag is volume on the right
  and a dimming veil on the left, swipe-down (140 px) closes, long-press is 2×, and every gesture has a
  matching HUD/ripple.

New options: playback engine, resume position, swipe-to-close, hold-to-boost, chrome timeout.

## Known limits

- **HLS/DASH** playlists cannot be muxed into a single file by a WebExtension; the player opens them
  and the download button says "stream only". If the site plays HLS via MSE, element adoption still
  gives you the full player — only the *save* action is unavailable.
- **DRM (EME)** content plays (the site's element moves as-is) but can never be downloaded.
- Firefox blocks content scripts on `about:`, AMO pages, the PDF viewer and extension pages; the
  popup explains this instead of failing silently.
- Desktop Firefox has no rotation event, so auto-open is Android-only by default. The floating pill
  and `Alt+Shift+A` cover desktop.
- "Brightness" is implemented as a dimming veil: the web platform cannot change screen backlight.

## Licence

GPL-3.0-only, matching the rest of this repository.
