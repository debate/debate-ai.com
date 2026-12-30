# Packages

Workspace libraries live under **domain subfolders** (`packages/<domain>/<pkg>`).
Package names (`@debate-ai/*`) are unchanged; only the filesystem layout nests
them. Bun workspaces use `packages/*/*`.

| Domain | Holds |
| --- | --- |
| `research` | Evidence search, card parser, Debate Editor, reading mode, reason docs, QwkSearch, speech writer, comments |
| `round` | FIAT round workspace, ebb flow editor, flow2 PF flow sheet, timers |
| `practice` | Practice drills / AI coach, versus-AI rounds |
| `videos` | LEARN video library and video admin |
| `rankings` | Rankings UI/data, school/scholar rank |
| `tournaments` | Tournament hosting, Tabroom, prediction markets |
| `community` | Contributor progress, team collaboration, file market |
| `platform` | Webview shell (incl. admin site config editor), API client, emails, help docs, icons |

Excluded from the bun workspace (git submodules / optional upstream clones):
`rankings/debate-rankings-sync-data`, `research/debate-editor-cardmirror`,
`tournaments/debate-tournaments-tabroom`.

---

## debate-webview

The debate-ai.com frontend UI as a standalone React package — the video archive, card
search, the card reuse check over any URL, season standings, and the catalog of every
tool in the app — with no Next.js, no router and no session of its own, so it mounts
anywhere React runs. It reaches the server only through `debate-api-client`, and ships
one scoped stylesheet rather than depending on the host's design system.
`apps/debate-web-ext`'s Options page is its first host.
It also holds the app's pure server helpers (Stripe webhook verification, the leaderboard
resolver, Tabroom proxies, the `/api/tts` backends, QwkSearch connect, `.docx` → `.cmir`
import, the admin zip/7z/gzip writers and import log, the git-backed site config patchers and first-run empty-config check (`lib/site-config`, formerly `@debate-ai/site-config`; editor UI in `components/admin/config`), the video title-field reader, the
Amplitude identity and replay settings, SVG badge rendering, chunk-reload recovery, digest
content building and schedule/drill mapping, D1 bound-param and query-budget chunking plus
error/retry helpers, wrangler JSONC parsing, bulk-email batching, docs favicon proxy helpers,
service-login crypto, onboarding school search, round-decision lookup, referral constants,
card-rating keys, and the like) that the app calls; anything touching D1 bindings, auth or
env wiring, and the Worker's own request plumbing (Turnstile, host redirects, SEO, the
service worker), stays in `apps/debate-web/lib` (often as a thin re-export of the shared
helper).

## debate-api-client

Typed SDK for the [Debate AI API](https://debate-ai.com/api), generated from
`packages/platform/debate-api-client/debate-openapi.yml` with Hey API. Calls run through `grab-url`
instead of fetch/axios, so every operation gets caching, retries, rate limiting, and
request dedupe. Each `operationId` has a matching function that resolves to
`{ data?, error? }` and never throws on an HTTP error. It also ships `mcp-tools.json`, the
hosted MCP server's tool list, which [api2ai](https://www.npmx.dev/package/api2ai)
generates from the same spec (`bun run generate:mcp`); the web app serves it at `/api/mcp`.

## debate-card-parser

Parser for debate evidence cards, turning Verbatim `.docx` files and HTML into structured
cards with citations and highlighting. Used to import evidence into the site's card-based
tools.

## debate-contributor-progress

Package name `debate-community`. Community and contributor-progress panels: contribution
leaderboard, news stream, contributor awards, daily best card, progress unlocks, quest
streaks, daily quests, and Debater Level XP (including extension article-read awards).
Split out of `debate-card-search` alongside `debate-search-evidence` and
`debate-team-collaboration`, and depends on both.

## debate-editor

Debate Editor, the debate-card editor embedded across debate-ai.com. Exposes the
ProseMirror engine, Verbatim `.docx` interop (lossless round-trip, encrypted-file
decryption, the native `.cmir` format, the `cardmirror-read` headless CLI/MCP server), and
a React editor shell sized for the site's speech-doc and `/reason-editor` surfaces.

Its engine is assembled from vendored CardMirror at
`packages/research/debate-editor/vendor/cardmirror` (formerly the standalone
`debate-editor-cm` / `@debate-ai/cardmirror` workspace package),
`patches/debate-ai.patch`, and `overlay/` into a committed `src/` (font binaries
git-ignored) so Codecov maps executed lines to one package folder.
`upstream.json` pins the upstream commit; `bun run assemble` /
`scripts/sync-upstream.mjs` refreshes `src/`, `bun run sync-upstream:save`
records edits made in `src/`, and `bun run sync-upstream` rebases onto a newer
vendored commit. The former `debate-editor-cm-adapter` helpers
(`importDocx`, `exportDocxBlob`, `outlineOf`, `cardsOf`) live on
`@debate-ai/editor/engine`.

## debate-editor-cardmirror

Git submodule of [debate/debate-editor](https://github.com/debate/debate-editor)
(the org fork of CardMirror / Debate Editor), kept out of the bun workspace.
Use it to pull upstream editor commits (`bun run up`), then refresh
`packages/research/debate-editor/vendor/cardmirror` and run that package's
`sync-upstream --rebase`. Runtime and CI still use the vendored tree under
`debate-editor`, not this checkout.

## debate-emails

Package name `@debate-ai/emails`. The site's transactional emails as React Email
(`@react-email/components`) templates: welcome, file collaboration invite (Debate Editor
card shares), debate round invite, topic announcement, and the coach feature tour.
`renderEmail(id, props)` returns `{ subject, html, text }` and runs on Cloudflare Workers
(`@react-email/render`'s `workerd` build). Each template carries sample data that the admin
Emails section previews. Depends on no other `debate-*` package; used by `apps/debate-web`
(`/api/rounds/invite`, `/api/card-shares`, `/api/admin/emails`).

## debate-file-market

Selling research files for wallet balance, mounted at `/research/market` and on the Files sidebar's
"Sell…" menu item. The framework-free core: the free table-of-contents preview read from a file's
headings (`outline.ts`; impact files keep only the short cite on a cite line), prices and the sell request (`pricing.ts`), the $10 Stripe Payment Link top-up and
the parsing of their webhook events (`topups.ts`), wire types, a browser client
(`debate-file-market/client`), and the D1 migration for its four tables (`migrations/`, applied by
`.github/scripts/migrate-d1.ts`). The market pages (`debate-file-market/ui`: the board, a listing's preview
and Buy button, the wallet card and the outline preview) live here too; the Sell dialog stays in
`debate-webview` beside the Files sidebar it opens from, and the routes and queries are in `apps/debate-ai.com`.
Research publishers live here too (`publishers.ts`, `ui/PublisherView`): a research group's page at
`/research/publishers/<slug>` with its students, seasons and published files, and a monthly subscription paid
from the same wallet. A file's publication details (author, publisher, research group, students, dates) are
edited from the docs sidebar's file-details note in `debate-reason-docs`.

## debate-flow

Package name `debate-flow-ebb`. The `ebb` local-first, keyboard-first flow editor, ported
in as a workspace package. `EbbFlowEmbed` mounts the flow grid as one column of a host
page, such as `debate-round`'s live round editor, while keeping the editor's state,
bridge, palette, and scoped styles here.

## debate-flow2

Package name `@debate-ai/flow2`. **flow2** at [`/flow2`](https://debate-ai.com/flow2): a one-page,
beginner-friendly Public Forum flow for lay judges, with per-speech coaching, speech and prep timers,
one sheet per team (💤 dropped / ➜ extended / ⭐ deciding marks), unanswered-argument hints, a ballot
helper, and optional AI feedback on the judge's own OpenRouter key (`openrouter/free`). The round being
written stays in localStorage; rounds the judge saves sync to their account (`flow2SavedRounds`). Depends on `debate-rankings` for the current PF topic. Separate from `debate-flow`.

## debate-help-docs

Package name `debate-help-docs`. The Debate AI documentation site, built on the Fumadocs
starter template. Publishes the product's feature pages (`content/docs/features/`) as a searchable
docs site at `/docs`, and the developer docs (`dev-docs/`) as a second, separate docs
site at [`/docs/dev`](https://debate-ai.com/docs/dev). The product blog is a
separate collection at [`/blog`](https://debate-ai.com/blog) (`content/blog/`),
with the same docs chrome. The web
app mounts its route modules at `app/docs` and compiles its MDX in the app's own Vite build, so it is
served at [debate-ai.com/docs](https://debate-ai.com/docs) rather than deployed on its own.
Depends on `debate-editor` only for its read-aloud voice client (`@debate-ai/editor/read-voice`),
which the Synergy Slayer pages' Voice button uses, and on `debate-videos` only for the toolbar's
page **Flow chart** (`@debate-ai/videos/page-flow-chart`, lazy-loaded).

## debate-help-docs/dev-docs

Not a package: a folder of `debate-help-docs`, compiled as its own Fumadocs collection and served
as a separate docs site at [`/docs/dev`](https://debate-ai.com/docs/dev) (linked from the user docs
nav, docs home, and README; left out of the sitemap and `noindex`). Sections: setup and deployment
(local development, D1 schema, Cloudflare deploy, every environment variable, scheduled jobs), a
column-by-column reference for every database table (the app's Drizzle schema and the Tabroom
tables), a page per package (its README plus a dependency graph and file tree scanned from the
source at build time, with code-tree-graph's views vendored into `components/code-graph/`), and the
feature internals notes.

## debate-practice-drills

Package name `debate-practice-rounds`. Practice and AI round tooling: AI drill generator,
AI coach mode, judge paradigm picker, AI judge decision, opponent persona picker,
word-count speeches, practice round simulator, speech transcript summaries, argument-tree
outline with Kialo-style pro/con map views (d3: tiered tree, sunburst, mind map, bubble
map, sankey), flow annotations, and AI response-outcome charts. Also practice partners (challenges, the
match finder; `src/practice-partners`), the judge pool (`src/judge-pool`, including
pairing hosted tournament judge openings with listed availability), and Online
Challenges (`src/debate-challenges`: async written debates against players or the AI, with
XP, win-streak boosts and trophies) and Rebuttal Playlists (`src/rebuttal-playlists`: ten curated
playlists of famous rounds where students redo the Aff or Neg final rebuttal, paired with another
student or the AI, with an AI coach, an AI judge and per-playlist progress) and Topic Sign-ups
(`src/topic-signups`: sign up to debate any listed resolution, find partners, start a research
squad and add research), whose types,
validation, rules and rewards the app's API routes import by path. Composes `debate-round`,
`debate-speech-writer`, `debate-timer`, `debate-search-evidence`, and
`debate-contributor-progress`.

## debate-predictions

Play-money and real-money prediction markets on debates, tournament winners and team rating moves, mounted at
`/practice/predictions`. The framework-free core: LMSR price discovery (`lmsr.ts`), the Kuest-backed order
engine facade (`engine.ts`, depending on `kuest-prediction-market`), payouts and the rules that settle a market
from hosted Tabroom ballots, hosted event results or a `debate-rankings-sync-data` rating (`settle.ts`), the
markets the site opens itself — each division's top five and the season's major tournaments (`presets.ts`) —
request validation and wire types, a browser client (`debate-predictions/client`), and the D1 migration for its
tables (`migrations/`, applied by `.github/scripts/migrate-d1.ts`). The page itself (`debate-predictions/ui`) is
here too and reads team ratings from `debate-rankings`; `debate-webview` mounts it and the routes and queries
are in `apps/debate-ai.com`.

## kuest-prediction-market

Package name `@debate-ai/kuest-prediction-market`. Vendored
[kuest/prediction-market](https://github.com/kuest/prediction-market) engine modules (order amounts, micro-unit
money math, binary outcome helpers) pinned by `upstream.json`. Used by `debate-predictions` for play and
real-money fills; Debate AI does not run Kuest's on-chain CLOB. See that package's `LICENSE` (Modified MIT with
Commons Clause).

## debate-qwksearch

Package name `@debate-ai/qwksearch`. The QwkSearch research workspace at `/doc`: the REASON docs editor
with research chat tabs, the research-agent settings screens, "Sign in with QwkSearch" (and the hook a
host such as the browser extension uses to run it), the `/doc/<slug>` path helpers and the API base-URL
wiring. Moved out of `debate-webview`, which still supplies the sidebar with the app dock (a prop) and
mounts the route. Depends on `debate-reason-docs`; depended on by `debate-webview`, the
web app and the browser extension.

## debate-rankings-sync-data

Ballot-level Bradley-Terry rankings for HS PF, LD, Policy and college policy — a git submodule of
[debate/debate-rankings](https://github.com/debate/debate-rankings), kept as upstream ships it. It has its own
Python toolchain (`src/main.py` fits every ballot of the season into CSVs under `output/`), so it stays out of the
bun workspace and its `config/` and `output/` files are read by path rather than by package name — see
`debate-rankings`, which holds the dataset list and the lazy, typed CSV loader. Read by the `/rank` panel in
`debate-videos` and by `debate-round`'s Create New Round team picker, through `debate-rankings`.

## debate-rankings

What the web UI imports for rankings: the official loader (`loadRankingDataset(id, seasonYear?)` in
`extinction.ts`), which reads the live Elo ratings and TOC bids for HS PF, LD, Policy and
College Policy from 2015-16 on and merges the current season's aff/neg win rates from the typed CSV
loader over `debate-rankings-sync-data`' output; ratings moved onto the site's scale (`rating-offset.ts`), plus the
site-only team-label lookup (`findTeamRanking("Harker LL")` and friends) that matches a round
video's team to its rankings row, the tournament-entry lookup (`matchTournamentEntry`,
`rankingDatasetsForEvent`) that `/tournament` pairings and results use to show an entry's
rank in its own format's rankings, and past-season college policy tables (2009-10 to 2025-26)
scraped from debatedata.weebly.com (`college-history.ts`). Site additions live here so the
submodule never diverges from upstream.

Team pages show an inferred class year (Freshman / Sophomore / Junior /
Senior) in muted gray under each HS or college debater's name from prior
Extinction.GG seasons (`hs-class-year.ts`, including `collegepolicy`); admins
bulk-fill guesses from Imports via `/api/admin/hs-class-year-sync`.
They also list major-tournament records, newest first, from Tabroom and
College Debate Results (`team-records.ts`, `/api/rankings/team-records`).

The rankings UI lives here too, under its own entry point `@debate-ai/rankings/leaderboard`
(the root stays React-free for the Worker): the `/practice/rankings` leaderboard, team and school
profile pages, the matchup simulator, team labels and school logos, follows, "my ranked
teams" and the Tournament results page (`TournamentResultsPanel`, mounted at `/coaching/standings`;
high school and college results score with Entries × DTM × PWM × ESM, unpublished multiplier
tiers stay unscored, tournaments rank by the sum of those scored team performances, and a cutoff saved to the
account marks which teams qualify). Profile pages get their Videos section from the host through `ProfileVideosProvider`
(the grid itself is `ProfileVideos` in `debate-videos`, which depends on this package). Also owns
what used to be `debate-data-sync`'s rankings half: the ranking/results sync scripts
(`src/sync/`, including `OpponentTeamProfile`), the qualification and tournament-results
stores (`src/state/`), the topic formatters (`src/topics/`) and the bundled topics, champions,
tournaments, NDT history and school-name data (`data/`, exported as `./data/*`). Depends on
`debate-search-evidence` for account sync only (the Tournament results page), so the root entry stays free of it.

Also holds the school-claim rules and owner UI (`src/schools/`) that used to sit in `debate-webview`: claim
codes, member and logo validation, "My school" settings and the owner panel. The school profile page that
embeds videos stays in `debate-webview`. The `/rank` panel's high-school parliamentary tab is HS Parli
(`/rank/PARLI`, NPDL published ranks). College Parli is a separate tab (`/rank/COLLEGE-PARLI`) whose
season and all-time team and school lists are counted NPTE head-to-head records
stored in D1 (`college_parli_h2h` and `rankings_data_files`).

## debate-reading-mode

Package name `@debate-ai/reading-mode`. The host-independent half of the browser extension's reading
mode: marking passages (`highlights`), the Ask / Questions prompts and reply parsing
(`questions`, each host passes its own model call), loading a section's rendered pages as one
document (`sections`), and Flesch readability / difficulty (`readability`) shared with docs Doc
Metrics and extension article-read XP. No dependencies; used by the browser extension's article
panel and by `debate-help-docs`' Synergy Slayer "Questions" and Reading mode.

## debate-reason-docs

Package name `@debate-ai/reason-docs`. The REASON docs workspace moved out of
`debate-webview`: the sidebar file tree and tabs, the file manager, the editor screen,
sharing a file with contacts, selling it (`SellFileDialog`), Topic Starters, and the
helpers for slugs, paths, the save queue and the stored `.cmir` format. Signed-in state
arrives through `ReasonSessionProvider`, which the shell mounts. Depends on
`debate-editor`, `debate-file-market`, `debate-team-collaboration`, `debate-data-sync`,
and `debate-card-parser`; depended on by `debate-webview` and
`debate-webview-admin`.

## debate-round

FIAT, the live debate round workspace. Includes the ag-Grid flow spreadsheet, column
navigation and split view, round setup dialogs (tournament, teams, judges, spectators,
winner), speech doc panels, export/history tooling, and the flow/settings stores. Also
exports the roster panels (prep notes, opponent team profiles, drill sets, pre-round
briefings, coaching sessions, flow summaries) that render persisted records from the
practice tools.
The Create New Round dialog reads current tournaments and their fields through
`debate-tournaments`' API client (`@debate-ai/tournaments/client`). Its **Live stream**
checkbox puts the speaker on air during their speeches (`round/useLiveRoundBroadcast.ts`).
Debaters can grade each speech on four 1.0–5.0 tenth categories (/20), and each judge on
Flowing, Decision, and Feedback (1–5, /15).

## debate-round-practice-ai

Package name `debate-practice-vs-ai`. A full timed debate round against an AI opponent,
mounted at `/practice/versus-ai` (the Practice Round Simulator's `/practice` redirects there, and
`debate-webview`'s `PracticeVsAiSections` mounts the simulator panels below the round). Setup is a
difficulty → topic → opponent wizard, then a prep step where the opponent turns cards and caselist
outlines found for the topic into a case brief (`backend/case-prep.ts`, `POST /api/vsbot/prep`).
Node/TypeScript port of the Go `arguehub` vs-bot backend (13 bot
personalities, prompt construction, AI judging, gamification) plus the React round UI;
plain `fetch`, no Go/Mongo/Gin, runs under Next.js or a Cloudflare Worker.

## debate-search-evidence

Package name `debate-research-evidence`. The evidence card research interface (search bar,
result list, card content viewer with a source-article reader that pulls a card's full
article through qwksearch, research and AI-analysis sidebars) plus the shared
evidence/argument library, LLM card scoring, revision incentives, review queue, and topic
coverage dashboard. It also classifies cards into source types/outlets for `/source/{slug}`
browse pages (`nytimes`, `slate`, `books`, `journals`). The foundation that
`debate-contributor-progress` and `debate-team-collaboration` split off from and still
build on.

Also holds what used to be `debate-data-sync`'s caselist and account-sync halves:
the openCaselist bulk-archive sync and CLIs (`src/caselist/`), the tool-record account sync
every tool's `localStorage` store rides on, the IndexedDB bulk store and the sign-in prompt
(`src/account-sync/`), and the old-path redirect table (`src/routes/category-paths.ts`). It is
the lowest package the tool packages already share, so `debate-editor` depends on it for those.

## debate-speech-writer

The AI prompt library behind FIAT's speech and flow features. Includes flow extraction,
judge decisions, flaw finding, research outlines, and a batch quote-analysis helper.

## debate-team-collaboration

Team prep and collaboration tools: task inbox, prep room, topic sprints, team brainstorm
assist, group challenges, research-progress tracking, sprint notes, the team calendar
(tasks, assignments, deadlines and group-only virtual tournaments per coaching group),
group lessons (watch a round or lecture with the team, discuss it, and plan sessions
on a calendar),
and (moved from
`debate-round`) prep notes and account/prep-note notifications. Split out of
`debate-card-search` and `debate-round`; depends on `debate-search-evidence` and
`debate-round`.

## debate-timer

Speech and prep timers for live rounds, with per-format speech times built in. Also
includes an in-round speech recorder with mic selection, live waveform, playback and
optional webcam video, and the joined round recording: every speech in one MP3
(`@breezystack/lamejs`), optional Kokoro announcements and Moonshine captions
(`@moonshine-ai/moonshine-js`), and the speech-start modal shared with `debate-videos`.
Also owns the circular progress timer face (`CircularTimerFace`), shared by the round
sidebar's Timer section and the browser extension's timer window, and the live round
radio protocol (`recorder/live-radio.ts`) shared by `debate-round`'s broadcaster and
`debate-videos`' player.

## debate-tabroom

Package name `@debate-ai/tabroom`. Vendored [Tabroom](https://github.com/debate/debate-tournaments)
(also `debate-tournament-tabroom`) — the reachable API subset Debate AI imports — as a
first-class `packages/` tree with `src/` (synced upstream) and `test/` outside that source
tree so Codecov maps coverage like every other package. `@debate-ai/tournaments` depends on
it. Refresh with `packages/tournaments/debate-tournaments`'s `bun run sync-upstream` (writes
`packages/tournaments/debate-tabroom/src/`).

## debate-tournaments

Upstream [Tabroom](https://github.com/debate/debate-tournaments) adapted to Cloudflare
Workers + D1 via `@debate-ai/tabroom`: its public API as a fetch handler
(`debate-tournaments/server`, mounted at `/api/tabroom`), a React port of its
invite/pairings/results pages (mounted at `/tournament`), the route table, its
`@tabroom/types` Zod schemas and inferred types (`debate-tournaments/types`, with
`tabroomSchemas` — every schema keyed by record name — and a non-throwing
`parseTabroom(schema, data)`), and the D1 schema. Its own `/host` API creates
tournaments on this site (never on Tabroom), serves each one's admin web view, and lets the
creator or an admin delete one they run. A demo
tournament loads itself for anyone to browse as the mock admin `demo.admin`.
Pairings and results take optional host lookups (`lookupTeamRating`,
`lookupJudgeParadigm` and `lookupJudgeProfile` on `<TournamentsApp>`, see
`src/ui/enrichment.tsx`): the site passes rankings matches, a Tabroom paradigm search and its
judge paradigm cache, so entries show logo, last names and rank and every judge opens a
dialog with their paradigm and voting record. `@debate-ai/tournaments/paradigms` parses Tabroom's
paradigm and judging-record answers, and `fetchTabroomJudge` (in `/server`) reads them from
Tabroom's API with a signed-in session. A judge's own hosted paradigm lives here as well: its
types, Markdown rendering and browser calls (`@debate-ai/tournaments/judge-paradigms/*`) and the
`/practice/paradigm` editor (`@debate-ai/tournaments/paradigm-editor`). Depends on
`@debate-ai/tabroom`.
`scripts/sync-upstream.mjs` re-clones upstream and re-applies this package's patches and
`overlay/` into `packages/tournaments/debate-tabroom/src/`, so upstream changes keep flowing in.

## debate-tournaments-tabroom

Git submodule of upstream Tabroom
([debate/debate-tournaments](https://github.com/debate/debate-tournaments)), kept out of the
bun workspace. It is only the source `debate-tournaments`'s `scripts/sync-upstream.mjs`
patches and vendors from; nothing imports it at runtime. The committed tree under
`packages/tournaments/debate-tabroom/src/` is what the app and tests use. `bun run up` advances the
pin; the sync script can also clone the path on demand when the submodule is missing.

## debate-videos

LEARN, the debate video library. Covers video search and filtering, grids and cards, a
persistent YouTube player with picture-in-picture, a per-video watch page at
`/videos/watch/<title-slug>` (player, synced transcript, related videos) and
lecture pages. Its read-side data layer (`src/data/`: row conversion, the shared
filter/sort/facet query, the local index, stacks, lecture and round-level classifiers) is what
both `/api/videos` and the in-browser index run. The leaderboard and team profiles moved to
`debate-rankings`; the admin panels and the YouTube sync to `debate-videos-admin`. Also
plays live-streamed rounds and their replays (`components/videos/live/`, `/videos/live/<id>`).
The watch page's "Do the full speech" dialog lazy-loads `debate-editor` (the
Debate Editor) and reuses `debate-timer`'s speech timer and recorder.

## debate-videos-admin

Package name `@debate-ai/videos-admin`. The video library's admin side: every panel of the
admin page's video sections (round queue, video library and reports, YouTube sync, speech AI,
transcript scraper) and their dialogs; the `/api/admin/videos` and `/api/admin/youtube` handlers
(under `./api`, run against the app's `@/` modules like `debate-webview-admin`'s); and the
YouTube ingest that used to live in `debate-data-sync` — channel config, title parsers, the
sync/view-count CLIs (`bun run sync-youtube` and friends), the curated round queue, the
seed/stack/view-count SQL builders and the video D1 migrations (still
tracked as `debate-data-sync/<file>` by `migrate-d1.ts`). Depends on `debate-videos`; the admin
page in `debate-webview` mounts its panels. The YouTube sync section also matches
each round video to a College Debate Results or Tabroom tournament bracket.

## school-rank

Package name `@debate-ai/school-rank`. The top U.S. colleges (U.S. News 2027 Best National Universities,
ranks 1-100) and the top public and private high schools (U.S. News 2026-2027 Best High Schools where
sourced, plus the Niche 2027 public and private lists that `debate-rankings` bundles), a Fuse.js fuzzy
search that filters by level (college / high school), type, state or wordmark, URL-param parsing for it, and
each school's wordmark logo under `colleges` and `high-schools` (png URLs behind
`./wordmarks`, so the main entry stays image-free; `@debate-ai/icons/schools` re-exports them for
existing imports). Its README holds the top 10 per division, wordmark coverage of each top 100, the
trademark disclaimer for the privacy policy and use cases. Depends on `debate-rankings`.

