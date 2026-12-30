# Architecture Overview

One product, three shells, sixteen libraries. Almost every behaviour a debater
can see is implemented in a `packages/<domain>/debate-*` library and merely
*mounted* by a route in `apps/debate-web`. Packages are grouped under domain
folders (`research`, `round`, `practice`, `videos`, `rankings`, `tournaments`,
`community`, `platform`) — see [`packages/README.md`](../../packages/README.md).
Finding the owning package is the first step of nearly every task here.

## The product

Tooling for competitive debate (Public Forum, Lincoln-Douglas, Policy), in four
named surfaces:

- **CARDS** — crowdsourced annotated research: evidence search, card scoring,
  review queue, topic coverage, and Debate Editor with lossless Verbatim
  `.docx` round-trip.
- **FIAT** — the live round workspace: an ag-Grid flow spreadsheet, column
  navigation and split view, round setup, speech docs, export and history.
- **LEARN** — the video library: search, grids, a persistent YouTube player with
  picture-in-picture, lecture pages, rankings.
- **Practice** — drills, AI coach mode, AI judging, and a full timed round
  against an AI opponent at `/practice/versus-ai`.

## Shells

| Shell | Workspace? | Stack |
| --- | --- | --- |
| `apps/debate-ai.com` | **yes** | Next.js + vinext → Cloudflare Workers, D1 via Drizzle. The deployed product. See [web-app.md](web-app.md). |
| `apps/debate-web-ext` | **yes** | WXT MV3 browser extension: round timer with prep clocks, the on-page card reuse check, and the app's own UI (`debate-webview`) on its Options page. React 18, deduped against the monorepo's 19. |
| `apps/debate-native-wrapper` | no | Generic Tauri wrapper packaging the site as a native app |

`apps/debate-native-wrapper` has its own CI (`native-wrapper-ci.yml`,
`native-wrapper-release.yml`) and is not installed by a root `bun install`.

## Packages

Every package here is public and publishable to npm under the `@debate-ai/` scope; the apps stay private.

| Directory | Package name | Owns |
| --- | --- | --- |
| `debate-webview` | *(same)* | The debate-ai.com frontend UI as a mountable React component — videos, card search, reuse check, standings, tool catalog — with no Next.js, router or session of its own. Reaches the server **only** through `debate-api-client`, and ships one scoped stylesheet so it renders inside a host with a different design system. Hosted by `apps/debate-web-ext`'s Options page. |
| `debate-api-client` | *(same)* | **Published.** Typed SDK generated from `packages/platform/debate-api-client/debate-openapi.yml` with Hey API. Calls run through **`grab-url`**, not fetch/axios, so every operation gets caching, retries, rate limiting and dedupe. Resolves to `{ data?, error? }` — **never throws on an HTTP error.** |
| `debate-card-parser` | *(same)* | Verbatim `.docx` and HTML → structured cards with citations and highlighting |
| `debate-contributor-progress` | `debate-community` | Leaderboard, news stream, awards, daily best card, progress unlocks, quest streaks, daily quests |
| `debate-editor` | *(same)* | Debate Editor: the ProseMirror engine, Verbatim `.docx` interop (lossless round-trip, encrypted-file decryption, the native `.cmir` format, the `cardmirror-read` headless CLI/MCP server), and the React editor shell |
| `debate-flow` | `debate-flow-ebb` | `ebb`, the local-first keyboard-first flow editor. `EbbFlowEmbed` mounts it as one column of a host page. |
| `debate-help-docs` | *(same)* | The documentation site. See [documentation.md](documentation.md). |
| `debate-predictions` | *(same)* | Play-money prediction markets: LMSR pricing, payouts, settlement rules (hosted Tabroom ballots and results, `debate-rankings-sync-data` ratings), validation, wire types, browser client and the D1 migration for its tables. No dependencies of its own. |
| `debate-practice-drills` | `debate-practice-rounds` | Drill generator, AI coach, AI judge decision, practice round simulator, transcript summaries, argument-tree outline, flow annotations, response-outcome charts |
| `debate-round` | *(same)* | FIAT: ag-Grid flow spreadsheet, column nav and split view, round setup dialogs, speech doc panels, export/history, flow and settings stores, plus the roster panels that render persisted practice records |
| `debate-round-practice-ai` | `debate-practice-vs-ai` | `/practice/versus-ai`: a Node/TS port of the Go `arguehub` vs-bot backend (13 bot personalities, prompt construction, AI judging, gamification) + the React round UI. Plain `fetch`; no Go/Mongo/Gin. |
| `debate-search-evidence` | `debate-research-evidence` | Search bar, result list, card viewer, research and AI-analysis sidebars, the shared evidence/argument library, LLM card scoring, revision incentives, review queue, topic coverage dashboard; also the openCaselist sync (`src/caselist/`), the tool-record account sync and bulk storage (`src/account-sync/`) and the old-path redirect table |
| `debate-speech-writer` | *(same)* | The AI prompt library: flow extraction, judge decisions, flaw finding, research outlines, batch quote analysis |
| `debate-team-collaboration` | *(same)* | Task inbox, prep room, topic sprints, brainstorm assist, group challenges, research-progress tracking, sprint notes, prep notes and notifications |
| `debate-timer` | *(same)* | Speech and prep timers with per-format speech times; in-round recorder with mic selection, live waveform, playback |
| `debate-videos` | *(same)* | LEARN: video search and filtering, grids and cards, the persistent YouTube player with PiP, lecture pages, and the video read model (`src/data/`) |
| `debate-videos-admin` | `@debate-ai/videos-admin` | The video admin: round queue, library, reports, YouTube sync and speech AI panels, the `/api/admin/videos` and `/api/admin/youtube` handlers, and the YouTube ingest scripts, SQL builders and migrations |
| `debate-rankings` | `@debate-ai/rankings` | Typed loader over the `debate-rankings` submodule, the site's rating scale, team/tournament lookups, and (under `./leaderboard`) the rankings UI: leaderboard, team and school profiles, matchup simulator, team labels; also the rankings sync scripts, `OpponentTeamProfile`, the topic formatters and bundled topics/champions/tournaments data (`data/*`) |
| `school-rank` | `@debate-ai/school-rank` | Top colleges (U.S. News 2027 top 100) and public/private high schools (U.S. News 2026-27 where sourced, Niche 2027 lists from `debate-rankings`), Fuse.js search with a college/high-school filter, and wordmark logos from `debate-icons`. |

## The dependency edges

These are real and they are the reason a "small" change can ripple. Know them
before adding another.

```
debate-search-evidence ──┬─► debate-contributor-progress
                         └─► debate-team-collaboration
        (both were split out of the old debate-card-search and still build on it)

debate-round ────────────► debate-team-collaboration
                           (prep notes and notifications moved out of debate-round)

debate-practice-drills ──► debate-round, debate-speech-writer, debate-timer,
                           debate-search-evidence, debate-contributor-progress

debate-flow ─────────────► embedded by debate-round (EbbFlowEmbed)

debate-round ────────────► debate-tournaments (only its API client,
                           `@debate-ai/tournaments/client`, for Create New Round)

debate-webview ──────────► debate-predictions, debate-rankings
                           (the /practice/predictions page; the app's routes
                           also import debate-predictions)

debate-webview ──────────► debate-videos-admin ──► debate-videos ──► debate-rankings
                           (the admin page mounts      (profile pages take the video
                           the video panels)           grid through ProfileVideosProvider)

debate-help-docs ────────► debate-videos (only `@debate-ai/videos/page-flow-chart`,
                           the docs toolbar's Flow chart button), debate-editor
                           (read-aloud voice)

debate-videos ───────────► debate-editor (lazy-loaded, only for the watch page's
                           "Do the full speech" dialog), debate-timer

debate-editor, debate-round, debate-videos, debate-speech-writer,
debate-team-collaboration, debate-practice-drills, debate-rankings,
debate-webview ──────────► debate-search-evidence (account sync, bulk storage,
                           category-paths; it imports none of them back)
```

`debate-search-evidence` and `debate-round` are the two load-bearing packages:
changing their public exports moves several others.

There is deliberately no shared UI package. Every package and app owns its own
`ui/` folder — `src/ui/` in a package, `lib/ui/` in the web app — holding only
the primitives, icons and `cn`/URL-state helpers it actually renders. A
primitive change is therefore local to one surface; a fix worth having
everywhere has to be carried to each copy that renders it.

## `debate-api-client` never throws

Worth stating on its own, because it inverts the usual habit: every operation
resolves to `{ data?, error? }`. A `try/catch` around a call is dead code, and
code that assumes a rejected promise on a 4xx will silently treat an error as
success. Check `error` first.
