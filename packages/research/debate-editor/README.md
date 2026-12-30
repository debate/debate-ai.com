<!-- template-git-repo:badges:start -->
<p align="center">
    <a href="https://debate-ai.com/docs"><img src="https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white" alt="Documentation" /></a>
    <br />
    <a href="https://github.com/debate/debate-ai.com/stargazers"><img src="https://img.shields.io/github/stars/debate/debate-ai.com" alt="GitHub Stars" /></a>
    <br />
    <a href="https://github.com/debate/debate-ai.com/issues"><img src="https://img.shields.io/github/issues/debate/debate-ai.com?logo=github" alt="GitHub Issues" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls"><img src="https://img.shields.io/github/issues-pr/debate/debate-ai.com?logo=github&label=PRs" alt="Open Pull Requests" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls?q=is%3Apr+is%3Aclosed"><img src="https://img.shields.io/github/issues-pr-closed/debate/debate-ai.com?logo=github&label=PRs%20merged&color=8957e5" alt="Merged Pull Requests" /></a>
    <a href="https://github.com/debate/debate-ai.com/discussions"><img src="https://img.shields.io/github/discussions/debate/debate-ai.com" alt="GitHub Discussions" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/last-commit/debate/debate-ai.com.svg" alt="GitHub last commit" /></a>
    <br />
    <a href="https://stackblitz.com/github/debate/debate-ai.com/tree/master/packages/research/debate-editor"><img height="20px" src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open in StackBlitz" /></a>
    <img src="https://img.shields.io/badge/Bun-14151A?logo=bun&logoColor=white" alt="Bun" /> <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" /> <img src="https://img.shields.io/badge/React-20232A?logo=react&logoColor=white" alt="React" /> <img src="https://img.shields.io/badge/ProseMirror-000000" alt="ProseMirror" /> <img src="https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white" alt="Vitest" />
</p>
<!-- template-git-repo:badges:end -->

# debate-editor

Debate Editor, the debate-card editor embedded in debate-ai.com. The package exposes the
ProseMirror engine, Verbatim `.docx` interop helpers, and React editor shell used by the
site's speech-doc and reason-editor surfaces.

## Debate Editor features

Debate Editor packs roughly 500 editing commands into ~30 thematic groups (see
[`src/editor/ribbon-groups.ts`](./src/editor/ribbon-groups.ts), the single source of truth
shared by the in-app Keyboard Shortcuts reference and the Settings → Keybindings editor).
The list below groups the same command set into feature highlights — 50+ in total.

### Document model

- **Structured outline** — pockets, hats, blocks, tags, cards, analytics, and undertags as
  first-class node types for organizing a debate case
- **Footnotes** with plain-text rendering for export and read-only tooling
- **Tables** as full ProseMirror nodes, not just pasted HTML
- **Live zones** — transcluded content that mirrors and can refresh from another document
- **Deterministic heading IDs** and Word-bookmark-compatible anchors for stable cross-document links
- **Versioned schema migration** so documents saved by older builds upgrade safely
- **Paste/drop integrity checks** ("slice check") that reject content that would corrupt the schema

### File formats & interop

- **Lossless Verbatim `.docx` round-trip** — import and export Word documents (styles,
  numbering, comments, footnotes) without losing fidelity
- **Native `.cmir` format** — a gzip-compressed native save format with no `.docx` round-trip needed
- **Encrypted `.docx` decryption** (AES + SHA-512 per the OOXML spec) so password-protected Word files still open
- **Damaged-file salvage** for corrupted `.cmir` documents, plus a dedicated doc-repair pass for common structural issues
- **Bulk document conversion** and **bulk compression** commands
- **Automatic `.docx` style cleanup** on import/save
- **`cardmirror-read`** — a headless CLI, MCP server, and mirror-mode tool giving AI
  assistants and scripts read-only JSON or markdown-flavored text access to `.cmir`/`.docx`
  files without opening the app

### Speech documents

- **Mark any open document as the speech doc** — the live send target
- **Send to speech doc at cursor or at document end**, each with its own keyboard shortcut
- **Speech-send history log** (capped, sanitized) viewable on `/speech-documents`
- **Speech-doc banner** so the active send target is always visible

### Dropzone & card exchange

- **Send to dropzone** or to a starred/favorites list
- **Insert received cards** at the cursor or at the document end

### Real-time collaboration

- **Start or join a live collaboration session**, CRDT-backed via [Loro](https://loro.dev)
- **Share codes and invite links**, plus direct invites to starred contacts
- **End a session** and **recover a previous version** after conflicting edits

### Quick Cards

- **Add a quick card** from the current selection
- **Manage, tag-filter, and search** quick cards from the command bar

### Structural & character styling

- **One-click structural styles** — Pocket, Hat, Block, Tag, Analytic, Undertag
- **Citation, underline, and emphasis marks**, including acronym-aware variants
- **Highlight and shading colors** with live pickers, standardization commands, and a paintbrush mode
- **Font color and font size pickers** with keyboard step controls
- **Highlight locking** to protect finished color-coding from accidental edits
- **Standard inline formatting** — bold, italic, strikethrough, superscript, subscript

### Card numbering

- **Number a card's role**, mark it as **substructure** (a, b, c…), **restart numbering**
  at a point, and **toggle number visibility**

### Condensing

- **Multiple condense modes** — default, no-integrity, no-integrity-with-pilcrows, with-warning — plus **uncondense**
- **Case toggle** and **paragraph-integrity toggle** for cleanup after condensing

### Editing utilities

- **Paste as plain text** or **paste-condensed**
- **Shrink, smart-shrink, and regrow** text to fit
- **Copy the previous citation**, **insert a short cite**, or **create a cross-document reference**
- **Extract an undertag** into its own block
- **Insert images, footnotes, and live zones** — with refresh-one, refresh-all, source-check, and detach commands
- **Select, delete, or copy** the current heading's whole section
- **Move a container up or down** in the document
- **Flip a quotation's direction** (curly-quote orientation)

### Find, search & select

- **Find**, **find & replace**, and **find by proximity**
- **Unified command-bar search** across cards, the dropzone, commands, settings, and files
  (a `t`-prefix jumps straight to any of ~50 other site tools)
- **Select-similar** to grab every run sharing the same formatting

### View & navigation

- **Read mode**, a collapsible **navigation pane** with in-outline heading search, and a **morph mode** view — read mode shows
  each card's tag, its author's last name and year ("Smith 21", parsed from the cite), then only
  its highlighting, or only its underlining when the card has no highlighting
- **Word count for the current selection**, with a read-aloud time estimate
- **Theme cycling**, an in-app **UI tour**, and a full **keyboard-shortcuts reference** modal
- **Heading breadcrumb bar** showing the current outline position

### Timers

- **Timer panel** with start/pause, three configurable presets, and one-key cycling
- Dedicated **Aff-prep** and **Neg-prep** timers with reset

### Zoom & scale

- **Independent document zoom** and **chrome (UI) scale** controls, each with its own reset

### Comments & notes

- **Threaded comments** on a selection, shown in a dedicated comments column
- **Private notes** visible only to their author

### Multi-pane workspace

- **Up to three focusable document slots** side by side
- **Send the active document to any slot**, expand a slot, and cycle or close open documents

### AI tools

- **Ask AI about the current selection**
- **AI-generated citations**, with a bulk "reformat all cites" pass
- **Translate** selected text
- **AI-assisted repair** of garbled text or formatting

### Flow integration

- **Send a card, or a whole heading's cards, to a Flow column or a specific Flow cell**
- **Pull content back from Flow** into the document
- **Create a new Flow** or **start a Flow host session** directly from the editor

### Voice, reading & learning

- **Voice dictation toggle**
- **Reading-marker mode** for tracking place while reading a card aloud
- **Flashcards** — create from a selection, manage the deck, and review due cards with spaced repetition

### Card Cutter

- **In-editor card cutter panel** with guidance, plus adding page context for cutting from a live source

### Cleanup tools

- **Convert analytics to tags** (optionally cited-only)
- **Fix formatting gaps** and **repair broken paragraph integrity** in bulk
- **Remove stray hyperlinks**

### Tables

- **Insert a table**; add/delete rows and columns; merge or split cells; delete the whole table

### Extensibility & chrome

- **Runtime plugin registry** — third-party commands surface automatically in their own
  Plugins menu section and in the command palette
- **Menu bar** (File, Speech, Card, Edit, Format, Color, Insert, AI, View, Panes, Tools,
  Flow, Plugins) bucketing all ~500 ribbon commands for a compact embedded panel, with the
  Send / Receive card-sharing pills just under the Tools menu. It is a shadcn `Menubar`
  (Radix): once a menu is open, hovering or ←/→ switches menus, and each menu fades, zooms
  and slides in from its trigger with its rows cascading in (off under reduced motion)
- **Customizable keybindings editor**, grouped by the same ~30 thematic command groups as
  the shortcuts reference
- **Per-user preferences** (general, appearance, accessibility) synced through the site's account settings
- **Autosave with journal-based crash recovery**, and a full **undo/redo** stack
- **Debate Editor Lite** — a no-AI, no-network build variant for school environments with strict vendor-audit requirements
- **Legacy Verbatim keyboard-shortcut compatibility mode**
- **Runs identically inside the native desktop/mobile wrapper** ([Tauri](https://tauri.app)) — same editor, no browser chrome

## Package layout

This package holds no copy of the editor; `src/` is generated. Tests live under `test/`.

```
debate-editor/
├── upstream.json     # the upstream Debate Editor commit the patch applies to
├── patches/          # debate-ai.patch — every debate-ai.com edit to an upstream file
├── overlay/          # files upstream doesn't have (React shell, menu bar, sync clients, …)
├── scripts/          # sync-upstream.mjs — assemble src/, record edits, rebase onto the submodule
├── src/              # generated + committed: upstream src/ + the patch + overlay/
├── vendor/           # notes on the upstream import (see vendor/README.md)
└── test/             # Vitest suites for editor data-model helpers
```

## Upstream Debate Editor (CardMirror)

This package is an adapter over upstream CardMirror, vendored at
[`vendor/cardmirror`](./vendor/cardmirror) (formerly the standalone
`packages/debate-editor-cm` / `@debate-ai/cardmirror` workspace package, from
[ant981228/cardmirror](https://github.com/ant981228/cardmirror) /
[debate/debate-editor](https://github.com/debate/debate-editor)). Git tracks
debate-ai.com's changes to it, plus the assembled `src/` tree used at runtime
and in coverage (same idea as Tabroom's `packages/tournaments/debate-tabroom/src/`), in two edit
forms:

- **Edits to upstream files**, recorded in `patches/debate-ai.patch`: the single
  left↔right scrolling toolbar strip (`editor/index.ts`, `style.css`), the embed hooks the React shell needs
  (`adoptEmbeddedDoc`, `hostPlugins()`, `chromeHost()`, narrow chrome), the settings
  sidebar, the File-menu commands that replaced the Home screen, and the account-sync
  wiring.
- **Files upstream doesn't have**, in `overlay/`: the React shell (`react/` —
  `DebateEditor`, the dropdown `MenuBar`, `ribbon-template.ts`,
  `DebateEditorSettingsSection`), its UI primitives (`ui/`), our engine modules
  (`editor/chrome-host.ts`, `editor/host-plugins.ts`, `editor/settings-tabs.ts`, the
  learn / quick-card sync clients, …), and `web-docx.ts` — the `importDocx` /
  `exportDocxBlob` / `outlineOf` / `cardsOf` helpers merged in from the former
  `debate-editor-cm-adapter` package and exported from `@debate-ai/editor/engine`.

The toolbar is a Microsoft Word-style ribbon: tabs (Debate / Standard)
sit before the File menu, with one row of grouped icon buttons labeled
underneath (`overlay/react/ribbon-template.ts`, `overlay/editor/ribbon-tabs.ts`,
`overlay/editor/ribbon-shadcn.css`). Debate leads with Paperless, then one Main
group that holds Paste, Formatting, Advanced, and File Search, with
`@debate-ai/icons/editor` glyphs and flyouts for the dropdown commands.
Standard is its own tab: font, paragraph, and the Font / Paragraph / Page /
Style dialogs. Undo / Redo sit on Debate after Main. Speech (New speech
document, Speech document, Send to speech at cursor, Send to speech at
end, Dropzone) sits at the end of Debate after Reading. The File strip group
(Open, New, Save, Save as, Autosave) left the ribbon; those commands stay
on the File menu. Quick Cards left the strip; those commands stay on the Card menu. The
dropdown `MenuBar` still lists every command (including ones with no ribbon
button). Debate Editor's settings
categories are exported for host pages (`@debate-ai/editor/settings-tabs`,
`@debate-ai/editor/settings-section`) and listed in the site's Settings sidebars.

`scripts/sync-upstream.mjs` assembles upstream's `src/` at the commit in `upstream.json`,
the patch and the overlay into `src/`, which the package exports point at. It runs on
`bun install` and before `build` and `test` against the vendored
`vendor/cardmirror` tree (no submodule checkout). `typecheck` only runs `tsc`:
turbo orders it after this package's `build`, so the two never rewrite `src/` at the
same time. Codecov measures `packages/research/debate-editor/src/**` only — not
`vendor/cardmirror/src/**`.

Edit `src/` as usual, then record the change (CI fails otherwise, via
`test/upstream-sync.test.ts`, and an assemble refuses to overwrite unrecorded edits):

```bash
bun run sync-upstream:save    # upstream files → patches/debate-ai.patch, ours → overlay/
bun run assemble              # rebuild src/ (a no-op when current; --force discards edits)
```

To take new upstream releases, refresh the vendored CardMirror tree and rebase (a
temporary git checkout at `vendor/cardmirror` helps three-way merge):

```bash
# refresh vendor/cardmirror to the new commit, update its upstream.json
bun run sync-upstream -- --rebase --ref <sha>
```

Conflicts are left in `src/` with `<<<<<<< src` markers and listed; resolve them, run
`sync-upstream:save`, then run the tests. `test/engine-boot.test.ts` boots the real engine
inside `ribbon-template.ts`'s markup, so a new element upstream's `index.html` added (and
the engine binds at load) fails there — copy it into the template. The same test checks
every toolbar button is wired. A new `RIBBON_GROUPS` group must be placed in a menu in
`react/menu-bar-categories.ts` (its drift guard throws at load otherwise).

## Tests

```bash
bun run test        # or: npx vitest run
```

Suites live in `test/` and mirror the `src/` layout. Coverage for every package is merged
at the repo root by `bun run coverage` and uploaded to
[Codecov](https://app.codecov.io/gh/debate/debate-ai.com) by CI.

Current Codecov package coverage on `master` at commit `50322f5` is **1.75%** (tracked under
the `debate-editor` flag).
