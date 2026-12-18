# The web stack (webapp/)

Decided 2026-12-15: GPUI stays for the desktop app only. The web client (app.quiet.md), the phone
apps and the Codex / Claude panel are rebuilt on one web stack in `webapp/`. The reasoning, every
option weighed and what the maintainer still has to settle are in the Quiet document
「审核/Quiet Web 端架构方案 · 12-15」; this file is the working contract for the code.

## Shape

- **UI**: TypeScript, React 19, Vite, Tailwind v4 on CSS variables exported from `Theme` and
  `crate::design` (tools/web-tokens), shadcn/Radix components (webapp/packages/ui).
- **Engine**: `fdl_core` compiled to wasm (`crates/web-core`) is the only model, format, editing
  core, library and table engine. The editor view (webapp/packages/editor) renders blocks as DOM
  and turns `beforeinput` into `Op`s; during IME composition the browser owns the DOM and the text
  is read back and committed with `replaceInBlock`. Offsets are UTF-16 in TypeScript, UTF-8 bytes
  in Rust; the binding converts. Contract: `webapp/packages/core/src/index.ts`.
- **Backend** (`webapp/packages/backend/src/index.ts`), one per host: the browser (the existing
  sync Worker, crates/web-sync, over OPFS), the phone (Tauri 2, fdl_core natively), the panel
  (MCP tools/call to `quiet mcp --app`; no localhost server, its CSP is blocked in Claude).
- **Board**: the official `@excalidraw/excalidraw`, converted through `fdl_core::whiteboard`.
- **数据库**: `table::sqlite` on SQLite in wasm (OPFS) in the Worker.

## Lines

Each line is one session on its own worktree branched from `feat/web-stack`, touching only its
directories; the lead (L0) merges them into `feat/web-stack`. Changes to the two contract files,
`webapp/package.json`, the root `Cargo.toml` or `docs/design/web-stack.md` go through L0.

| Line | Owns |
|---|---|
| L0 lead | `webapp/` root config, `webapp/apps/web/src/{main,App}.tsx`, the contracts, this file |
| L1 wasm binding | `crates/web-core`, `webapp/packages/core` (implementation beside the contract) |
| L2 editor | `webapp/packages/editor` except `src/input/` |
| L12 input & touch | `webapp/packages/editor/src/input/` |
| L3 rich blocks | `webapp/packages/blocks` |
| L4 design system | `webapp/packages/ui`, `tools/web-tokens`, l10n export |
| L5 shell | `webapp/packages/shell` (@quiet/shell: src/ the app's frame; dev/ its page and cases, mock/ the in-memory backend) |
| L6 storage & sync | `webapp/packages/backend-web` (uses crates/web-sync as it is; changes there are additive) |
| L7 数据库 | `webapp/packages/table`, the wasm storage layer under `crates/core/src/table/` |
| L8 board | `webapp/packages/board` |
| L9 phone | `webapp/apps/mobile` (Tauri 2) |
| L10 panel | `webapp/apps/panel`, `crates/cli/src/panel` |
| L11 tests, CI, perf, deploy | `webapp/e2e`, `.github/workflows/web*.yml`, preview deploys |

## Rules

- Nothing here goes to main or to app.quiet.md until the maintainer has seen it. Preview deploys
  go to a separate staging address.
- `crates/core/tests/fixtures/all-blocks.xml` and the guide libraries must round-trip byte for
  byte through the web engine as through the desktop.
- "Done" means screenshots (desktop browser and phone width, light and dark) in the review
  document showing it working, not code written.
- Tests use temporary libraries; never the maintainer's real one.

## Next, after the web client is done: shared links (decided 2026-12-15, not built yet)

「分享」in the document menu publishes a read-only public link opened in any browser with the web
client's reading view. Plain by default (stored in clear, indexable, link previews show title and
summary); an optional, folded 「端到端加密」 keeps the key after `#` and the server holds only
ciphertext, decrypted in the browser. Follows the document's edits or is frozen at a version;
revocable, optional expiry and password; a mark in the sidebar, all links managed in Settings; needs
a cloud account. Editable collaboration links come later. What the architecture keeps room for now:
- the reading view loads on its own (its own entry, no editor, no input layer, no sync Worker):
  the block renderers in packages/editor and packages/blocks must render read-only without the
  editing machinery;
- the server side has a place for share records and their permission model (cloud/), designed
  alongside the sync API but not deployed.
  The design: docs/design/cloud-share.md (D1 `shares` and `share_tickets`, content published by the
  client into R2 `shares/<id>/…`, owner routes `/v1/shares`, reader routes `/v1/s/:id`, the reading
  page `app.quiet.md/s/<id>` as its own entry `share.html`).
