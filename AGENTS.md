# Agent Operating Guide

This repository uses the Codex Librarian + Fable Engine workspace layout.

## Key References

- Command playbooks: `docs/system/COMMANDS.md`
- Codebase card catalog (human): `docs/system/INDEX.md`
- Codebase card catalog (machine): `docs/system/index.json`
- Session handoff ledger: `docs/handoff/handoff.md`

## Workspace Folder Rules

- **Code** (`src/`, `app/`, `lib/`, `server/`, `client/`, `components/`): source code only. No markdown reports, plans, notes, screenshots, or uploads.
- **Docs** (`docs/`):
  - `docs/system/` — `COMMANDS.md`, `INDEX.md`, `index.json`, `ARCHITECTURE.md`
  - `docs/plans/` — `plan.md`, `build-ledger.md`, `assumptions.md`, `scope-ledger.md`
  - `docs/research/` — research briefs
  - `docs/reverse-engineering/` — reverse-engineering dossiers and evidence
  - `docs/audits/` — `bug-report.md`, `audit-report.md`, `ui-stress-report.md`, `debt-ledger.md`
  - `docs/design/` — `DESIGN.md`, `ASSET_STYLE.md`
  - `docs/handoff/` — `handoff.md`
- **Uploads** (`uploads/`): sorted immediately into `images/`, `docs/`, `data/`, `archives/`, `binaries/`, `misc/`.
- **Tests** (`tests/`): mirrored by feature or repo convention.
- **Assets** (`assets/` or `public/`): runtime images, icons, fonts, audio.
- **Scripts** (`scripts/`): standalone build, migration, or helper scripts.
- **Scratch** (`tmp/`): throwaway reproductions; delete once verified.
- **Root**: keep limited to `README.md`, `AGENTS.md`, manifests, lockfiles, `tsconfig.json`, `.gitignore`, `.env.example`, and framework root configs.
