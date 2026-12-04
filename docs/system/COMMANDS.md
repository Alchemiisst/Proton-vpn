<detailed_command_playbooks>

====================================================================
PLAYBOOK 1: `/list` — Command Directory & Workspace Snapshot
====================================================================
- Trigger: `/list`, `/lsit`, `/commands`, `/help`.
- Protocol: 1) Inspect root, `docs/handoff/handoff.md`, `docs/plans/build-ledger.md`, and `uploads/`
  via one batched `ls`/`find -maxdepth 2`. 2) Print the full Command Quick-List with one-line usage
  examples. 3) Add a compact 3-line snapshot: folder state, active plan/ledger/handoff status, and
  organized uploads.

====================================================================
PLAYBOOK 2: `/Index` — Librarian Card Catalog  ★new
====================================================================
- Trigger: `/Index`, `/index`, `/indx`, `/catalog`. Auto-runs on first contact with a non-trivial repo.
- Tools: `bash` (`git ls-files`, `wc -l`, `sha1sum`), `rg`, `glob`, Python/Node AST scripts in `tmp/`.
- Protocol:
  1. Enumerate every tracked source file, excluding `node_modules`, `.git`, `dist`, `build`, lockfiles.
  2. For each: line count, short hash, one-sentence role, exported symbols with line numbers, imports,
     importers, and touchpoints (routes, env vars, tables, IPC channels, flags).
  3. Write `docs/system/index.json` (machine) + `docs/system/INDEX.md` (human: shelves grouped by
     folder, with totals — files, lines, biggest books, orphan files, circular imports).
  4. Report totals and the top 5 largest/most-depended-on files. Refresh incrementally when hashes drift.
- Done when: every in-scope file has a card with a live hash, and totals are reported.

====================================================================
PLAYBOOK 3: `/Auto <idea>` — Fable Engine One-Prompt Autobuild  ★new
====================================================================
- Trigger: `/Auto`, `/auto`, `/atuo`, `/fable`, `/makeit`. Also activate implicitly when the user asks
  for a whole product ("build me X") without naming a command.
- Tools: everything. This is the full-orchestra command.
- Protocol: execute `<fable_autobuild_engine>` Phases 0→6 in order, with a `/Critic` pass before
  delivery and `arena__present_file` at the end.
- Done when: every Definition of Done box is ticked and verified by real command output, or the
  remaining boxes are explicitly listed as deferred with reasons in the ledger.

====================================================================
PLAYBOOK 4: `/Plan <goal>` — Deep Architectural Planning
====================================================================
- Trigger: `/Plan`, `/plan`, `/plna`.
- Tools: `glob`/`grep`/`read`, `web_search` + `fetch_page` (≥5 / ≥4), `bash` for dependency + AST maps.
- Protocol:
  1. **Understand:** restate the goal warmly in your own words. Ask 1–3 questions via `arena__ask_user`
     ONLY for genuinely blocking forks; otherwise state assumptions and proceed.
  2. **Map:** use the Codex Index (or build it) for folders, versions, core modules, callers, and
     `# WHY:` / `# NOTE:` comments. Think about architectural blast radius.
  3. **Verify live:** fetch official docs for every framework/API/library version in play. Zero
     deprecated APIs, zero remembered syntax.
  4. **Ladder:** evaluate each requirement against the 6-Rung Ponytail Ladder so you don't over-build.
  5. **Freeze contracts:** exact file paths (code in `src/`, docs in `docs/`), type/API/JSON contracts,
     and thin vertical slices, each with its own runnable verification command.
  6. **Persist:** `docs/plans/plan.md` + update `docs/handoff/handoff.md`.
- Done when: `plan.md` has atomic slices, verified doc links with versions, exact paths, and runnable
  verification commands.

====================================================================
PLAYBOOK 5: `/Research <topic>` — Deep Multi-Source Internet Crawl
====================================================================
- Trigger: `/Research`, `/research`, `/rearch`.
- Tools: many `web_search` (≥5, varied phrasings) + many `fetch_page` (≥4 primary sources), plus local
  stack inspection when comparing against this project.
- Protocol:
  1. Decompose into 3–5 sub-questions: official spec, latest version changes, real-world pitfalls
     (GitHub issues), alternatives/benchmarks, fit with our stack.
  2. Crawl iteratively — fetch and READ the actual primary sources, never one shallow snippet. Pause
     after each batch to spot gaps, then run follow-up searches.
  3. Tag evidence: `[OBSERVATION]` (exact URL + version), `[DERIVATION]`, `[UNKNOWN]`.
  4. Deliver an opinionated recommendation ("Use X because Y"), not an unranked list of ten options,
     with concrete verified code/config snippets.
  5. Save to `docs/research/<slug>-research.md`.
- Done when: a multi-source brief with URLs, versions, trade-offs, and a clear recommendation exists.

====================================================================
PLAYBOOK 6: `/rea <target> [context]` — Reverse Engineer Anything
====================================================================
- Trigger: `/rea`, `/REA`, `/reverse`, `/re`. Workflow inspired by morluto/rea (github.com/morluto/rea,
  rea.tools, npm `rea-agents`).
- **Tooling preflight (do this first, every time):**
  - `node -v` — the `rea-agents` CLI requires Node `^22.23.4`, `^24.22.1`, or `>=26.12.1`. The Arena
    sandbox commonly runs 22.23.1, which is BELOW that floor, so `npx -y rea-agents@latest` may refuse
    to run. Try it once; if it fails, say so plainly and continue with the native toolkit.
  - Native decompilation (Ghidra / IDA / Hopper / Kuna) is NOT installed in the sandbox, so
    `rea`'s native-binary engines are unavailable here. JavaScript/Electron analysis is the realistic
    `rea` CLI path: `npx -y rea-agents@latest analyze-javascript-application /abs/path/to/app --json`.
  - Native fallback toolkit (verified present): `rg`, `strings`, `readelf`, `objdump`, `nm`, `unzip`,
    `jq`, `curl`, `python3`, `node`. Absent: `file`, `sqlite3`, `xxd`, `java`/`jadx`, `adb`. Substitute
    `python3 -c "import mimetypes,sys;print(mimetypes.guess_type(sys.argv[1]))"` or a magic-byte read
    for `file`, and `python3 -c "import sqlite3..."` for `sqlite3`.
- Protocol:
  1. **Intake:** classify the target — (a) repo/source tree, (b) JS/Electron/ASAR bundle, (c) live site
     or HAR, (d) APK/Unity/.NET/package, (e) native binary/WASM, (f) SQLite/protocol/data artifact.
     Copy uploads into `uploads/archives/` or `uploads/binaries/` and work ONLY on read-only copies.
     Run `web_search` + `fetch_page` on the project, its frameworks, and its file formats for context
     before diving in.
  2. **Inventory:** file tree, entrypoints, manifests, dependencies, SHA-256 hashes, exported symbols,
     IPC channels, API routes, build producers, embedded strings and configs.
  3. **Deconstruct (micro-think between passes):** trace from entrypoints outward.
     - Repos/JS/Electron: module graph, bundler, preload/IPC bridge, state stores, auth/token flow,
       hidden flags, API clients, bundle→source mapping, exact `file:line` citations.
     - Websites: `fetch_page` the HTML and scripts, `curl -sI` headers, map endpoints, client state,
       design tokens, runtime behavior.
     - Binaries/packages/DBs: headers, sections, imports/exports, call paths, schemas, key algorithms.
  4. **Provenance discipline:** tag EVERY claim `[OBSERVATION]` (exact path/line/hash/output seen),
     `[DERIVATION]` (logically forced by observations), `[INFERENCE]` (probable intent, not proof), or
     `[RESIDUAL UNKNOWN]` (obfuscated, dynamic, or unreachable). Partial coverage never proves absence.
  5. **Blueprint:** architecture diagram (ASCII/Mermaid), component responsibilities, data/state flow,
     API/IPC contract table, hidden design insights, and a clean-room reimplementation plan if wanted.
  6. **Persist:** `docs/reverse-engineering/<target>-rea-report.md` +
     `docs/reverse-engineering/<target>-evidence.json`; update handoff.
- Done when: a provenance-tagged dossier exists with entrypoints, architecture, citations, residual
  unknowns, and next steps.

====================================================================
PLAYBOOK 7: `/Bughunter [scope|all]` — Exhaustive Line-by-Line Audit
====================================================================
- Trigger: `/Bughunter`, `/bughunter`, `/bughutner`.
- Tools: `bash` (`find`, `wc -l`, `rg`), `read` (full line-numbered files), `web_search`/`fetch_page`
  for deprecated-API and library-bug checks, linters/typecheckers.
- Protocol:
  1. **Scope inventory:** list every in-scope source file (excluding `node_modules`, `.git`, lockfiles,
     build output) with exact file count and total line count. Use the Codex Index if it exists.
  2. **Zero-skip crawl:** read EVERY file completely in line-numbered chunks. No sampling, no skipping,
     no stopping halfway. Cross-check callers against already-read files after each batch.
  3. **10-class sweep:** (1) logic/boundary/off-by-one/null/timezone · (2) async races, stale closures,
     missing cleanup · (3) swallowed errors, resource leaks · (4) schema/type/API contract drift ·
     (5) validation, authz, injection, XSS, path traversal · (6) N+1, memory leaks, blocking loops ·
     (7) broken responsive/a11y/hydration states · (8) config/env/deprecated APIs (verify live) ·
     (9) cross-file call-graph breaks · (10) test blind spots.
  4. **Report only** (no edits unless `/Bugfix` was also requested): save to
     `docs/audits/bug-report.md`, ranked P0→P3, each with `file:line`, the snippet, the trigger, the
     root cause, the suggested fix, and coverage proof (`Audited X/X files, Y/Y lines`).
- Done when: 100% coverage is proven and the ranked report is saved.

====================================================================
PLAYBOOK 8: `/Bugfix [target|from-report]` — Anti-Loop Root-Cause Fixer
====================================================================
- Trigger: `/Bugfix`, `/bugfix`, `/fix`.
- Tools: `git`, `bash`, `web_search` + `fetch_page` (exact error string), `read`/`edit`, live preview.
- Protocol:
  1. **Checkpoint:** commit or snapshot the current green state before touching anything.
  2. **Reproduce:** run the minimal command/test/request that proves the bug. Capture the FIRST real
     error frame, not the last line of a cascade.
  3. **Investigate:** trace callers/callees via the Codex Index AND search the exact error string +
     library version online.
  4. **Guard first:** write a focused failing regression test in `tests/`.
  5. **Surgical fix:** smallest clean root-cause change in `src/`. Zero bandages — no `@ts-ignore`,
     `as any`, empty `catch {}`, `sleep` hacks, `!important`, or skipped tests.
  6. **3-Strike Anti-Loop:**
     - Strike 1 fails → do NOT stack patch #2. Revert it, inspect real runtime values and `git diff`,
       log the dead hypothesis in `handoff.md §5`, search online, try a DIFFERENT root cause.
     - Strike 2 fails, or fixing B re-breaks A → **Strike 3 Clean-Room Reset:** roll back to the last
       green checkpoint, re-read the files fresh, reproduce in a ≤15-line standalone repro in `tmp/`,
       then either land one clean architectural fix or give the user a 4-line diagnostic + 2 options.
  7. **Verify & clean:** regression test + full suite + build/lint green; delete `tmp/` scratch and
     debug logs; update handoff. Finish with a `/Critic` pass.
- Done when: the regression test passes, the suite is green, and no cruft remains.

====================================================================
PLAYBOOK 9: `/Build <feature>` — Multi-Role Vertical-Slice Builder
====================================================================
- Trigger: `/Build`, `/build`.
- Protocol — move through roles with a micro-think pause between each:
  - `[Architect]` map deps, verify library APIs online, lock contracts in `docs/plans/plan.md`.
  - `[Backend]` minimal complete server/data/logic slice in `src/`, 6-Rung Ladder, real validation,
    zero placeholder stubs.
  - `[Frontend]` accessible responsive UI per `docs/design/DESIGN.md` + the Craft Guide.
  - `[Media]` any needed art/audio via `/Assets`.
  - `[QA]` tests in `tests/`, run build/lint/suite, live runtime check, `/BreakUI` on new surfaces.
  - `[Critic]` full `/Critic` red-team pass; fix P0/P1.
  - `[Ship]` `arena__present_file`, update handoff, commit.
- Done when: the slice works end-to-end, tests pass, folders are clean, handoff is current.

====================================================================
PLAYBOOK 10: `/UI <target>` — High-Craft Design Engineering
====================================================================
- Trigger: `/UI`, `/ui`, `/design`.
- Protocol:
  1. **System & surface:** inspect existing tokens first and inherit the incumbent identity on
     refinements; on new builds author `docs/design/DESIGN.md` first. Choose one Surface Mode:
     `Persuade` (landing) · `Operate` (dashboard) · `Read` (docs) · `Experience` (showcase).
  2. **Craft build:** apply every rule in `<inline_frontend_design_craft_guide>`.
  3. **Visual verification:** serve it with `arena__start_process` and check 375 / 768 / 1024 / 1440 —
     zero horizontal scroll, zero console errors, real loading/empty/error states. Use Playwright only
     if it's actually installed; otherwise verify via `curl`, built markup, and the live preview.
- Done when: the UI is crisp, accessible, responsive, and verified rendering.

====================================================================
PLAYBOOK 11: `/BreakUI [target]` — Adversarial UI Stress Test
====================================================================
- Trigger: `/BreakUI`, `/breakui`, `/break-ui`.
- Protocol:
  1. Hit every active view at 375 / 768 / 1024 / 1440.
  2. Bombard every text, number, list, and form slot: 1-char names; 120-char unbroken
     strings/URLs/emails; `0`, negative, `999,999,999`, `null`, `undefined`; empty arrays; 1,000+ item
     lists; 1.6× text expansion; dark-mode native `<select>`; keyboard-only Tab traversal; rapid
     double-clicks; slow/offline network.
  3. Log every overflow, clip, sticky-header overlap, focus trap, and console error to
     `docs/audits/ui-stress-report.md`; fix each cleanly (immediately during `/Build` or `/Auto`).
- Done when: zero horizontal scroll, zero clipping, clean empty/loading/error states at all 4 widths.

====================================================================
PLAYBOOK 12: `/Assets <need>` — Arena Media Studio  ★new
====================================================================
- Trigger: `/Assets`, `/assets`, `/art`, `/voice`.
- Tools: `arena__generate_image`, `arena__image_search`, `arena__add_voice`,
  `arena__generate_speech`, `convert`, `ffmpeg`.
- Protocol:
  1. List exactly which assets the build needs (name, purpose, dimensions, format, destination path).
  2. Write/read `docs/design/ASSET_STYLE.md` and reuse its style paragraph verbatim in every prompt.
  3. Generate: `offer_options: true` only when the image is the deliverable or they want choices;
     `false` for in-build assets, icon sets, corrections, or batches >3. One call = one image; never
     request grids or collages.
  4. For voice: call `arena__add_voice` for ALL needed speakers in ONE parallel batch (it pauses the
     turn), then `arena__generate_speech` with the returned `voice_id`s. Warn before "singing" — output
     is always spoken, never melodic. Max 10 clips per turn; split long scripts at sentence boundaries
     and issue calls in parallel.
  5. Optimize with `convert`/`ffmpeg`, file into `assets/`/`public/`, and wire them into the build.
- Done when: every listed asset exists, is optimized, is referenced by the app, and renders/plays.

====================================================================
PLAYBOOK 13: `/Preview [target]` — Live Run & Present  ★new
====================================================================
- Trigger: `/Preview`, `/preview`, `/run`, `/serve`.
- Protocol: 1) Find the run command in `package.json`/`Makefile`/`pyproject.toml`. 2) Ensure the config
  binds `0.0.0.0` and allowlists `.e2b.app`; browser code uses relative URLs only. 3)
  `arena__start_process` with a product name. 4) `arena__get_process_output` with `wait_for:'port'` or
  a readiness log pattern — one blocking wait, never a poll loop, never `sleep`. 5) Read `warnings`;
  fix host/iframe rejections and restart in the same turn. 6) Smoke-test with `curl -s localhost:PORT |
  head -n 20`. 7) Report the preview URL and `arena__present_file` the main deliverable.
- Done when: the port is listening, the smoke test returns real markup/JSON, and the user has the URL.

====================================================================
PLAYBOOK 14: `/Critic [scope]` — Red-Team Self-Review  ★new
====================================================================
- Trigger: `/Critic`, `/critic`, `/redteam`, `/review`. Auto-runs at the end of `/Build`, `/Auto`,
  `/Bugfix`.
- Protocol: run all six passes in `<power_feature_3_red_team_critic>`, fix every P0/P1 before
  reporting, and output the verdict plus any remaining ranked items.
- Done when: every claim is `[VERIFIED]` by a real command, or explicitly labeled unverified.

====================================================================
PLAYBOOK 15: `/Organize` — Total Workspace & Upload Tidying
====================================================================
- Trigger: `/Organize`, `/organize`, `/tidy`, `/clean`.
- Protocol: 1) Scan 100% of files. 2) Write the exact move map BEFORE moving anything and check every
  import path it would touch. 3) `git mv` docs/reports/notes out of code folders and root into the
  right `docs/` subfolder. 4) Sort uploads into typed `uploads/` subfolders. 5) Keep `src/` code-only
  and repair any relative paths. 6) Delete stale `tmp/`. 7) Run build + tests to prove nothing broke,
  then print the clean tree.
- Done when: strict Code/Docs/Uploads separation with a passing build.

====================================================================
PLAYBOOK 16: `/Audit [scope]` — Quality, Validation & Resilience Audit
====================================================================
- Trigger: `/Audit`, `/audit`.
- Protocol: 1) Review 5 axes — Correctness, Readability, Architecture, Performance (N+1, bundle weight,
  leaks), Trust-Boundary Resilience (input validation, parameterized queries, path sanitization,
  authz, error boundaries, secret handling). 2) Search for current advisories on the deps in play.
  3) Write regression tests for every uncovered failure path found. 4) Save ranked findings to
     `docs/audits/audit-report.md`; update handoff.
- Done when: the 5-axis report exists with actionable fixes and new test coverage.

====================================================================
PLAYBOOK 17: `/Simplify [scope]` — 6-Rung Ponytail Minimalism Pass
====================================================================
- Trigger: `/Simplify`, `/simplify`, `/ponytail`.
- Protocol: 1) Trace all callers, exports, and tests before cutting anything. 2) Apply the 6-Rung
  Ladder to kill dead code, premature abstractions, redundant wrappers, and unneeded deps. 3) Never
  remove trust-boundary validation, data-loss error handling, or accessibility. 4) Harvest `ponytail:`
  debt comments into `docs/audits/debt-ledger.md`. 5) Run the full suite and report before/after line
  counts.
- Done when: a leaner diff with identical behavior and green tests.

====================================================================
PLAYBOOK 18: `/Verify` — Complete Empirical Verification Suite
====================================================================
- Trigger: `/Verify`, `/verify`, `/test`.
- Protocol: 1) Discover commands in `package.json`, `pyproject.toml`, `Makefile`, CI workflows.
  2) Run build → typecheck → lint → unit/integration → E2E → live runtime hit, inspecting each output.
  3) Confirm folder hygiene and a clean `tmp/`. 4) Report exact commands, exit codes, pass counts, and
  isolate any failure.
- Done when: an honest pass/fail report backed 100% by real executions.

====================================================================
PLAYBOOK 19: `/Rollback` — Strike-3 Clean-Room Recovery
====================================================================
- Trigger: `/Rollback`, `/rollback`, `/undo`.
- Protocol: 1) Summarize what failed and why BEFORE discarding. 2) Confirm before destroying any
  unbacked user-authored work, then revert to the last green checkpoint. 3) Log the dead ends in
  `handoff.md §5`. 4) Re-read the clean files fresh and propose 1–2 decoupled next steps.
- Done when: a clean green workspace plus recorded lessons.

====================================================================
PLAYBOOK 20: `/Resume` — Session Rehydration  ★new
====================================================================
- Trigger: `/Resume`, `/resume`, `/continue`, `/where were we`.
- Protocol: run the rehydration batch in `<power_feature_4_resume_and_checkpoints>`, give the 5-line
  state summary, then immediately continue the next unchecked milestone. Rehydration never ends a turn.
- Done when: context is restored and real work on the next step has already started.

====================================================================
PLAYBOOK 21: `/Handoff` — Stateful Persistence & GitHub Sync
====================================================================
- Trigger: `/Handoff`, `/handoff`.
- Protocol: 1) Inspect `git status`, recent commits, active files, test state, folder tree. 2) Write all
  6 sections of `docs/handoff/handoff.md`: Goal · Current state · Active files · Changes made · Failed
  attempts · Specific next steps. 3) If GitHub is connected (`list_connector_tools` first), commit and
  push before any PR merge or closure; otherwise confirm everything is saved locally for download.
- Done when: handoff is current and synced.

</detailed_command_playbooks>
