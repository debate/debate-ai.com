# Site fixes (Alexa, 2026-11-21)

Worked through one at a time; ticked when done on master. The daily school precompute was already on master (school_rankings_snapshots + school seasons); the school directory now rebuilds daily with it.

- [x] Video page copy menu: Chicago bibliography citation ("Video.", full posting date, running time)
- [x] "AI Write" label next to the Do the full speech button icon
- [x] Move Speech starts and Skip breaks next to Auto-scroll in the speech tabs
- [x] openCaselist: admin login that takes `username:password` as the key and logs in for the session cookie
- [x] Remove "Best season" from team pages
- [x] Video lengths show as `2:11`, not `2h 11m`
- [x] debate-openapi.yml: add the debate-tournaments package's API
- [x] School pages for every school in the last 10 seasons: valid unified slugs, aliases list
- [x] Precompute every school's rankings and stats daily (recompute when older than a day) so pages load instantly
- [x] Greatest-of-all-time partners: every listed team links to its team page
- [x] New-video check also finds lectures (e.g. Michigan) and classifies new videos as rounds or lectures
- [x] Do not show the Organization submenu in the user menu
- [x] PF speech names: CF1 / CF2 / CF3 crossfires, and read YouTube timestamp lists like "1st Cross 1CF", "Aff Summary (1AR)"
- [x] University pages: NDT Shirley results before 2000 dropped from championship lists, counts and totals (still count for points)
- [x] Older college ratings on a 10-point scale, no Mu / Sigma columns
- [x] Rank change: snapshot ranking positions every 90 days and use that as the baseline for places moved
- [x] Rank change: places moved are versus last month's ranking snapshot (or the last available one), blank when none exists
- [x] Rankings for all 4 formats: Elite 8 becomes Top 10 of the last decade
- [x] School page section labels get lucide icons or the tournament logo
- [x] School pages: videos in a scrolling marquee in the top banner row (newest first), removed from their current spot
- [x] Rename "Team Rankings" to "Policy Advocate National Rankings"
- [x] Remove the "You own the tech risk" and "Generative AI" items
- [x] Tournament pairings: click any judge for a modal with their extinction.gg judge info
- [x] Remove "Champion / Best finish" everywhere
- [x] Synergy docs reading mode: export as PDF, .docx, Markdown or Google Doc
- [x] Docs features sections: merge small pages into one page per section (keep Tournament admin as is)
- [x] High schools: Niche 2027 position as the only academics rank

# Ideas for New Contributors


###  **Real-time Debate Rooms with WebSockets**

- **Description**: Implement live debate rooms where multiple users can join and debate in real-time with typing indicators, presence, and instant message delivery
- **Tech Stack**: WebSockets (Socket.io or native WS), Redis for pub/sub, React/Vue frontend
- **Difficulty**: Medium-High
- **Good First Issue**: Start with basic room creation/joining, then add real-time messaging

### **AI-Powered Argument Analysis & Feedback**

- **Description**: Build a feature that analyzes debate arguments for logical fallacies, evidence quality, and rhetorical strength, providing constructive feedback
- **use the llm in debate-speech-writer**
- **Difficulty**: High
- **Good First Issue**: Implement fallacy detection for common fallacies (ad hominem, straw man, false dichotomy)

---

## Additional Ideas (Bonus)

###   **Offline Support**

- Service workers, IndexedDB for offline drafting, push notifications for debate updates

###  **Voice Debate Mode**

- Speech-to-text for arguments, text-to-speech for reading opponent arguments, voice activity detection

### \. **User Settings & Saved Work in SQL**

- Integrate the tools with account-linked user settings; save flows, docs and debates to SQL rows linked to the user, and surface the tools in the UI where they're needed
- Already on `master` before this slice: `user_settings`, `saved_flows` / `saved_rounds` / `documents` / `practice_vs_ai_debates` and the other `saved_*` tables, and Settings → Saved to your account (counts, per-item open / export / delete, Export all, Restore from export)
- **Completed** (2026-11-30, PR [#2249](https://github.com/debate/debate-ai.com/pull/2249), merged in `fc7ccc9d`) — slice: **Restore from export brings back opponent personas**
  - [x] `customOpponentPersonas` joins `RESTORABLE_SQL_TOOLS`, insert-only, always restored private (`shared: false`)
  - [x] Settings marks the table restorable; docs in `features/app-ui.mdx` and `dev-docs/setup/app-schema.md`; Vitest in `saved-data-restore.test.ts`
- **Completed** (2026-11-30, branch `claude/gifted-babbage-yccdoz`, PR [#2251](https://github.com/debate/debate-ai.com/pull/2251), merged in `a4bcbf5f`) — slice: **Restore from export brings back coach materials with their versions** (the follow-up left by #2249)
  - Goal: a coach material exported from Settings (Export all, the table's Export, or one row's Export) comes back on Restore together with its earlier versions, so a deleted material isn't lost and its version history isn't either
  - Non-goals: restoring `saved_tournament_results`; changing how the Coaching page merges materials; overwriting anything still in the account
  - [x] Export: every `coachMaterials` row in `moreSavedWork` carries `versions` (its `saved_coach_material_versions` records, oldest first), owner-scoped
  - [x] Restore: `coachMaterials` joins `RESTORABLE_SQL_TOOLS` (insert-only under the material's id, `isValidCoachMaterialRecord` + `MAX_SAVED_COACH_MATERIAL_BYTES`, like `PUT /api/coach-materials/[materialId]`)
  - [x] Restore: a material's versions come back under their own ids (`isValidCoachMaterialVersionRecord`, `MAX_SAVED_COACH_MATERIAL_VERSION_BYTES`, `material_id` must be that material's), insert-only, also filling gaps for a material still in the account; at most `MAX_VERSIONS_PER_MATERIAL` per material; skips reported one line per reason
  - [x] Settings: the table is marked restorable, the report names coach materials / earlier versions and says where they show up
  - [x] Vitest: export carries versions, restore, never-overwrite / invalid / oversized / foreign-version skips, Export → delete → Restore round trip
  - [x] Docs (`features/app-ui.mdx`, `dev-docs/setup/app-schema.md`). Verified: saved-data + Settings suites 395/395, `apps/debate-web` and `debate-webview` typecheck clean, `bun run build` 5/5. The full `bun run test` has the same 35 unrelated failures as master (docs routes, native wrapper, school logos, sidebar, rebuttal playlists)
  - [x] PR opened ([#2251](https://github.com/debate/debate-ai.com/pull/2251))
  - [x] Reviewed and merged
  - Follow-ups: a page that opens `saved_tournament_results` (taken by open PR #2252)
- **In Progress** (2026-11-30, branch `claude/gifted-babbage-9z9fxl`, PR [#2257](https://github.com/debate/debate-ai.com/pull/2257)) — slice: **Settings → Tool data → Manage: see each synced tool's records one by one**
  - Goal: the ~90 synced tool stores (`saved_tool_records`: judge profiles, pinned debates, prep notes…) showed only a count and a whole-tool Export under Settings → Tool data, so a user couldn't see *which* records were in their account. Give each tool row the same read-only **Manage** list More saved work has
  - Non-goals: deleting records from Settings (each tool's localStorage copy would push them back); per-record deep links into each tool; changing the sync itself
  - [x] `lib/saved-data/saved-tool-record-items.ts`: `toolRecordItemTitle` (first of `title`/`name`/`label`/`topic`/… in the record, else `<tool> · <id>`), `listOwnToolRecordItemsPage` (owner-scoped, newest first, paged, title search), `exportOwnToolRecordItem` (one record in Export all's `toolRecords` shape, so Restore reads it back); watch history stays unlisted
  - [x] `GET /api/settings/saved-data/tools/[collection]` (same params and errors as `/more/[key]`: 404 unknown, 401 signed out, 400 bad paging / search / id)
  - [x] Settings: each Tool data row gets **Manage** → search, open, per-record Export, and a "remove it in the tool" hint; no Delete
  - [x] Vitest: titles, paging, search, owner scoping, export, Export one → delete → Restore round trip, the route, and the Settings UI (open / search / retry / no toggle at 0)
  - [x] Docs: `features/app-ui.mdx`, `dev-docs/setup/app-schema.md` (with Known gaps)
  - [x] Verified: saved-data suites 185/185, Settings suites 247/247, `debate-webview` typecheck clean, `apps/debate-web` clean outside help-docs `.source`, `bun run build` 5/5; full `bun run test` has the same 16 unrelated failing files as master
  - [x] PR opened ([#2257](https://github.com/debate/debate-ai.com/pull/2257))
  - [ ] Review and merge (moves to Completed once merged)
  - Follow-ups (not started): per-record deep links for the most-used collections (judge profiles, prep notes, pinned debates), so a Manage row opens the record, not just the tool

### \. **Debate Coaching AI Persona**

- Configurable AI personas (Socratic, Devil's Advocate, Fact-Checker) for practice sessions

### \. **Evidence Library & Citation Manager**

- Shared evidence database, auto-citation formatting, source credibility scoring

### \. **Analytics Dashboard for Debaters**

- Personal stats: win rate, fallacy frequency, argument length, topic expertise, improvement trends
- **Completed** (2026-11-30, PR [#2247](https://github.com/debate/debate-ai.com/pull/2247), `8498cc85`) — first slice: **Your progress** in Practice vs AI → Debate History, from the rounds already saved to the account in SQL (`practice_vs_ai_debates`)
  - [x] Win rate over the rounds shown, and per opponent level (Easy → Legends) — `packages/debate-round-practice-ai/src/ui/history-progress.ts`
  - [x] Recent form: last 5 finished rounds vs the 5 before (up / down / steady)
  - [x] Follows Debate History's search and result filter (search a topic = topic expertise)
  - [x] Vitest coverage (`test/history-progress.test.ts`, `test/debate-history.test.tsx`); docs in `features/rounds.mdx` and `dev-docs/packages/debate-round-practice-ai.mdx`
  - [x] Merged via #2247. Verified: `practice-vs-ai` tests 513/513, package typecheck clean, `bun run build` 5/5. Repo-wide typecheck/test failures are pre-existing on `master` (head-to-head bad merge, fixed by open #2243; rankings path flakiness). Fallacy frequency was already in Debate History.
  - Follow-ups: ~~argument length per speech~~ (In Progress below); a win-rate-over-time chart; stats across drills, judge decisions and live rounds on one page; stats over every saved round, not only the loaded pages

- **In Progress** (2026-11-30, branch `claude/gifted-babbage-b3zbrw`, PR [#2256](https://github.com/debate/debate-ai.com/pull/2256)) — slice: **Argument length per speech** in Your progress (the first follow-up of #2247)
  - Goal: see how long your speeches run in each phase next to the opponent's, from the rounds already saved to the account (`practice_vs_ai_debates`)
  - Non-goals: counting arguments per speech; stats across drills / live rounds; a chart; anything stored or fetched
  - [x] `speechLengthByPhase` / `countSpeechWords` in `history-progress.ts`: average words per speech per phase, yours (`User`) beside the opponent's (judge lines skipped), phases in first-seen order, blank/malformed lines skipped, phases you never spoke in left out
  - [x] **Argument length** table in `DebateHistoryProgress`; the panel also shows for rounds still in progress once they hold a speech of yours; follows search and filter
  - [x] Vitest: `test/history-progress.test.ts`, `test/debate-history.test.tsx`
  - [x] Docs: `features/rounds.mdx`, `dev-docs/packages/debate-round-practice-ai.mdx` (Known gaps)
  - [x] Verified: `practice-vs-ai` tests 519/519, package `tsc --noEmit` clean
  - [x] PR opened ([#2256](https://github.com/debate/debate-ai.com/pull/2256))
  - [ ] Review and merge (moves to Completed once merged)

1. ability to challenge legends - and speculators bet
2. random pair webcam debate matching on mutual pref topics




### 🎥 [LEARN](https://debate-ai.com/videos): Lectures from Educators, Archive of Rounds & Notes

- **3,600 debate videos**: about 2,700 recorded rounds and 900 lectures, free to watch
- **Every format**: ~1,450 college, ~525 Policy, ~510 Public Forum, and ~350 Lincoln-Douglas videos
- **~230 hand-picked top videos**: the highest-value rounds and lectures to study first
- **Search and filter** by title, channel, year, or view count
- **Keep watching while you work**: a persistent YouTube player with picture-in-picture

<p align="center">
    <img src="https://i.imgur.com/VbJF0Bx.png" width="300">
</p>

### 📚 [CARDS](https://debate-ai.com/research/cards): Crowdsourced Annotated Research for Debating Solutions

- **Full-text search** over millions of research quotes, in summaries, cites, highlighted text, or the full card
- **Scout what teams read**: filter by school, team, tournament, event, or year, and sort by how often a card was read in speeches
- **AI analysis per card**: summaries, logic flaws, and warrant extensions
- **Three reading modes**: plain text, highlighted, and underlined
- **Read the source beside the card**: pull the full article with a formatted citation, and see at a glance whether the link still works
- **[Research Agents](https://debate-ai.com/research/agents)**: the quick-search research agents, opened beside the main sidebar
- **[Research Workspace](https://debate-ai.com/research)**: one page for topic coverage, the evidence library, the prep room, task routing, peer review, and round prep (briefings, scout-to-strategy, opponent and judge profiles)

<p align="center">
    <img src="https://i.imgur.com/6GGd87d.png" width="300">
</p>

### ⚖️ [FIAT](https://debate-ai.com/debate): Forum for Issue Analysis on Topic

- **Flow spreadsheet**: format-specific speech columns for PF, LD, Policy, and NDT, with inline editing and split view
- **Shareable rounds**: every round gets a permanent link, and judges and teammates can be invited to it
- **[Speech docs](https://debate-ai.com/speech-documents)**: send evidence into your speech doc as you prep and speak
- **Timers and recording**: format-aware speech and prep timers, plus an in-round recorder
- **[AI Judge Decision](https://debate-ai.com/practice/judge-decision)**: a decision grounded in the round's saved judge paradigm and flow summary
- **Saved rounds**: flows sync to your account, with round history and export

### 🤖 [Practice vs AI](https://debate-ai.com/practice/versus-ai): Debate an AI Opponent

- **Full timed rounds**: opening statements, cross-examination, and closing statements, ending in an AI-judged scorecard
- **13 opponent personas** across difficulty levels from Easy to Legends
- **Your topic, your arguments**: use the current topic or write your own resolution, then choose exactly which arguments each side runs
- **[Coach Workspace](https://debate-ai.com/coaching)**: AI coach mode, coaching programs, a team calendar, and coach materials

<p align="center">
    <img width="300" src="https://i.imgur.com/aTwWxWz.png" />
</p>

### 📝 [REASON](https://debate-ai.com/research/docs): Research Editor for Annotated Summaries in Outline Notation

Built on **[Debate Editor](https://github.com/debate/debate-editor)**, a ProseMirror engine. See the [full feature list](./packages/debate-editor/README.md#debate-editor-features).

- **Research chat beside your docs**: search the web and ask about your sources in tabs next to the document (formerly STREAM)
- **Structured outlines**: pockets, hats, blocks, tags, cards, and analytics as first-class parts of the document
- **Lossless `.docx` round-trip**: open and save Verbatim Word files, including encrypted and damaged ones
- **Real-time collaboration** with share codes, invite links, and version recovery
- **Built for the round**: mark a live speech doc and send cards to it, or straight to a flow column
- **AI tools**: a card cutter, AI citations, translation, and ask-about-selection
- **Command bar**: one search across cards, commands, settings, and files

### 🏆 Tournaments & Rankings

- **[Tournaments](https://debate-ai.com/tournaments)**: search live Tabroom tournaments by name, state, circuit, or event, then follow invitations, pairings, and results
- **Host your own** tournament on the site, and read judge paradigms before the round
- **[Team Rankings](https://debate-ai.com/coaching/rankings)**: every season since 2015-16 for PF, LD, Policy, and college, with Elo ratings, TOC bids, and aff/neg win rates
- **Team and school pages** with a matchup simulator

