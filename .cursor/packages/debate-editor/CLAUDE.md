# CLAUDE.md — `debate-editor` (Debate Editor)

Public (`@debate-ai/` scope). The Debate Editor debate-card editor embedded across debate-ai.com.
Entry: `src/react/index.tsx` — consumed as source, no build step. Tests in
`test/`.

## Public surface — import from the subpath

| Export | What it is |
| --- | --- |
| `debate-editor` | The React editor shell |
| `debate-editor/engine` | The ProseMirror engine, plus the web `.docx` helpers (`importDocx`, `exportDocxBlob`, `outlineOf`, `cardsOf`) merged in from the former `debate-editor-cm-adapter` |
| `debate-editor/settings`, `/settings-ui`, `/settings-categories` | Settings model and UI |
| `debate-editor/settings-tabs`, `/settings-section` | Debate Editor's settings tabs and the React section that renders one, for host Settings sidebars |
| `debate-editor/collab-bridge` | Collaborative editing bridge |
| `debate-editor/quick-card-link` | `?quickCard=<id>` deep-link helpers (no imports; the app's Settings → Manage builds its links with the same shape) |
| `debate-editor/flashcard-deck-link` | `?flashcardDeck=<id>` deep-link helpers, same shape, for the Decks overlay |
| `debate-editor/flashcard-link` | `?flashcard=<id>` deep-link helpers, same shape, for the Flashcards manage overlay |
| `debate-editor/styles.css` | Styles |

Never reach past these into `src/`.

## It is an adapter — `src/` is generated

`src/` is assembled by `scripts/sync-upstream.mjs` from vendored CardMirror
(`vendor/cardmirror`, formerly `packages/debate-editor-cm`, at the commit in
`upstream.json`) + `patches/debate-ai.patch` + `overlay/` (files upstream
doesn't have: the React shell, menu bar, sync clients). See the README's
"Upstream Debate Editor" section.

- **Edited anything in `src/`?** Run `bun run sync-upstream:save` in this
  package — upstream files go into the patch, ours into `overlay/`. Otherwise
  the edit is never committed, and `test/upstream-sync.test.ts` fails CI.
  Never hand-edit the patch. Files of our own can also be edited in `overlay/`
  directly (then `bun run assemble`).
- Never put a file upstream also has in `overlay/`; the assemble refuses it.
- **Taking upstream changes:** refresh `vendor/cardmirror`,
  `bun run sync-upstream -- --rebase --ref <sha>` (or use a temporary git
  checkout at `vendor/cardmirror`), resolve `<<<<<<< src` conflicts,
  `sync-upstream:save`, then run the tests. Commit the vendored-tree bump,
  `upstream.json`, `patches/` and `overlay/` together.
- Prefer putting new debate-ai.com logic in a file of our own over growing
  the patch. Every patched line is a future merge conflict.
- After a sync: a new `RIBBON_GROUPS` group must go in a menu in
  `react/menu-bar-categories.ts` (its drift guard throws at module load). A
  new element in upstream's `index.html` must be copied into
  `react/ribbon-template.ts`; `test/engine-boot.test.ts` catches it and also
  checks every toolbar button is wired.
- The toolbar is a Word-style ribbon (tabs Debate / Standard) that
  sits before the File menu. Debate is one row of groups: Paperless,
  then one Main group that holds Paste, Formatting, Advanced, and File
  Search. Standard is its own tab and starts on Georgia and 11. Glyphs
  come from `@debate-ai/icons/editor`; flyouts call existing `runRibbon`
  commands. Undo / Redo sit on Debate after Main. Speech (New speech
  document, Speech document, Send to speech at cursor, Send to speech
  at end, Dropzone) sits at the end of Debate after Reading. The File
  strip group (Open, New, Save, Save as, Autosave) left the ribbon;
  those commands stay on the File menu. Quick Cards left the strip.
  Commands without a ribbon button belong in the dropdown `MenuBar`.
  Send / Receive stay just under the Tools menu.

## What must not regress

- **Lossless Verbatim `.docx` round-trip.** Open a Verbatim file, edit, save,
  reopen in Verbatim — nothing lost. This is the single most load-bearing claim
  the editor makes to debaters, and it is easy to break from the ProseMirror
  side without noticing. Round-trip fixtures are the test that matters.
- **Encrypted-file decryption** and the native **`.cmir`** format.
- **`cardmirror-read`**, the headless CLI / MCP server. It shares the engine,
  so an engine change that assumes a DOM breaks it. Keep `engine` free of
  browser-only assumptions.

## Where it is mounted

The site's speech-doc surfaces and `/reason-editor`. Recent history shows
`/research/cards` and `/reason-editor` are the two routes that break together when this
package regresses — check both.

Document input arrives from `debate-card-parser`; treat it as untrusted.

## Card hover actions

`overlay/editor/card-hover-actions.ts` (Summarize / Find flaws / Read aloud
beside a hovered card) is a host plugin registered in `react/singleton.ts`.
Its AI goes through `overlay/editor/card-ai-client.ts`: the user's own
Debate Editor key when set, else the app's `/api/card-ai-analysis`. Read aloud's
model voices go through `overlay/editor/card-tts-client.ts`: Kokoro voices
run in the browser first (`overlay/editor/kokoro-browser-tts.ts`, a lazy
`kokoro-js` import that downloads the q8 ONNX model from Hugging Face once and
streams one WAV clip per short text chunk), then the app's
`/api/tts` (QwkSearch Kokoro/Deepgram or Cloudflare Workers AI), then
qwksearch.com straight from the browser on a `429`, then the browser's
`speechSynthesis`. It has no
package dependency on `debate-search-evidence`; keep it that way. User doc:
`debate-help-docs/content/docs/features/research#card-hover-actions.mdx`.

## Collaboration runs on the app's account, not Debate Decoded

Card sharing and co-editing talk to the app's own relay
(`WEB_DEFAULT_RELAY_URL = '/api/collab-relay'`, server in
`apps/debate-web/lib/collab-relay`), and the credential is the signed-in
account: `overlay/editor/collab/account-sync.ts` backs `web-account.ts`'s
`webEntitlementToken` / `webAccountStatus` / `onWebAccountChanged` (patched).
The Settings → Collaboration "Account sync" row (`account-sync-ui.ts`)
replaced upstream's Debate Decoded membership link. Don't reintroduce the
connect-code / seat flow, and keep `ACCOUNT_SYNC_TOKEN` equal to the server's
`ACCOUNT_BEARER`. The settings key `pairingConnectedUntil` stays (stored
settings) though nothing writes it on web. When sharing or co-editing
starts, `ensureAccountCredentials()` refreshes that session if the cached
answer is missing; a relay 401 retries after the same refresh and must not
surface "the relay rejected your credentials". Do not send the
`account-session` marker as `Authorization` on web: the bearer plugin would
treat it as a session token and ignore the cookie. Session lookup strips
that marker. Internals:
`debate-help-docs/dev-docs/packages/debate-editor.mdx`.
