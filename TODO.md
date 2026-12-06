# Account data & tool integration (scheduled run, 2026-12-06 h)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-05 follow-up "audit tool pages for any that still save only to `localStorage`". That audit is
automated by `packages/debate-search-evidence/test/account-sync/storage-key-coverage.test.ts`, which was failing on
master with 25 unclassified keys, so the audit could not report a new device-only store. (Also synced the tracker:
#2503 has merged.)

- [ ] **Classify every browser store again** (branch `claude/gifted-babbage-gofr7s`, PR #2510): the 25 keys added since the
      guard last passed are now each filed with a reason. None is tool data a user owns that should sync:
      - Device-local: `rebuttalDrillPaidRedos` (XP-paid flags, like `rebuttalDrillPaidWins`), the desktop app's
        local-folder keys (`debate-ai:local-folders-show-hidden`, `debate-ai:local-folder-imports` — paths on this
        disk), the three `debate-ai.referral.*` handoff flags (the claim itself is in D1),
        `admin:closing-speech-summaries-cursor`, and the forum's `debate-forum-reply-layout` view toggle.
      - Not `localStorage`: ten D1 `GUARD_KEY` schema-guard ids, the `rebuttalDrills` / `topicNotes` More saved work
        export keys, the Speech Decider's `as_given` prompt key, and four Amplitude Worker env-var names that the
        scan mistakes for keys because another file's `readKey` is a storage wrapper.
      - [x] Acceptance: the guard passes, with no stale or overlapping entries; no runtime code changed.
      - [x] Tests: `storage-key-coverage.test.ts` (14/14); `test/account-sync/` 476/476.
      - [x] Verification: `bun run build` passes. `bun run typecheck` fails only in `@debate-ai/rankings` (the
            `debate-rankings-sync-data` submodule isn't checked out in the run's container). `bun run test`: 215
            failing tests in 312 files with the change vs 217 in 314 files without it, the same list minus
            `storage-key-coverage` and a `docs-voice-reader` timing flake that passes alone; most of the rest need the
            uninitialised submodules.
      - [x] Docs: none needed (test-only; no store changed where it saves).
      - [ ] Reviewed and merged (In Progress until then).
- [ ] Follow-up: the scan resolves wrappers by bare function name across files, so any `readKey(...)` call is
      audited as a store (the Amplitude false positive above). Resolving wrappers per import would drop that class
      of entry from `NOT_LOCAL_STORAGE`.
- [ ] Follow-up: forum reply layout (threaded / flat) is filed device-local like `argumentTreeViewMode`; if it should
      follow the user, it fits a single-value `user_settings` column or codec collection like the recorder's speed.

# Account data & tool integration (scheduled run, 2026-12-06 g)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-06 e follow-up unblocked by PR #2487 merging: board notifications open the drill they're about.
(Also synced the tracker: #2481, #2487 and #2489 have merged.)

- [x] **Rebuttal drill notifications open that drill** (branch `claude/gifted-babbage-hpm41l`, PR #2503):
      `notifyDrillPlayers(db, drillId, recipients, title, body)` in `apps/debate-web/lib/rebuttal-drills/store.ts`
      stores `buildRebuttalDrillOpenHref(drillId)` (`/practice/debates?section=drills&rebuttalDrill=<id>`) as each
      `rebuttal_drill` notification's link — partner joined, rebuttal turned in, drill judged — instead of the bare
      board. `REBUTTAL_DRILLS_LINK` is now an alias of `REBUTTAL_DRILLS_PAGE_HREF` (still used by Settings).
      - [x] Acceptance: every notification of a paired drill links to that drill (ids URL-encoded); the AI partner
            and blank ids are still never notified; nothing is written when no human is left.
      - [x] Tests: `lib/rebuttal-drills/__tests__/rebuttal-drills-routes.test.ts` (paired-drill links, new
            `notifyDrillPlayers` case).
      - [x] Docs: `features/rounds.mdx` (Rebuttal Playlists), dev-docs `packages/debate-practice-drills.mdx` (Known gap
            replaced: old notifications keep the bare board link).
      - [x] Reviewed and merged (PR #2503).
- [ ] Follow-up (pre-existing on master, not caused by this run): `bun run test` has 54 failing tests in 30 files —
      mostly `ENOENT … packages/debate-help-docs/content/journal` (the journal content folder is absent from the
      checkout while ~20 docs/journal tests still read it), plus the jsdom realm failures already tracked below and
      `workspace-imports`, `storage-key-coverage`, school/tournament logo and sidebar tests. Needs triage per file.

# Account data & tool integration (scheduled run, 2026-12-06 f)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Skipped the open follow-ups already taken by PRs #2481 / #2486 (flow summaries in Manage) and #2487 (drill deep
link), and the two waiting on product calls (rebuttal redos, Restore rules for shared records). This run takes the
dev-docs Known gap "account settings are only in Export all":

- [ ] **Export settings on their own** (branch `claude/gifted-babbage-1j7vq6`, PR #2489): `GET /api/settings/saved-data?export=settings`
      (`exportOwnSettingsFile` in `apps/debate-web/lib/saved-data/saved-data-settings.ts`) downloads only the caller's
      portable settings as `{ exportedAt, settings }` (`debate-ai-settings-<date>.json`), which Restore already reads
      back (fill-only). Settings → Saved to your account shows an **Export settings** link for every signed-in user —
      Export all is hidden until an item is saved, so a settings-only account had no way to export before.
      - [x] Acceptance: signed-out → 401; only the caller's settings; `{}` when none saved; round-trips into another
            account without overwriting its values; link shows signed in with nothing saved, hidden signed out.
      - [x] Tests: `saved-data-settings.test.ts` (`exportOwnSettingsFile`), new
            `settings-saved-data-settings-export-route.test.ts`, `saved-data-section.test.tsx`.
      - [x] Docs: `features/app-ui.mdx`, dev-docs `setup/app-schema.md` (Known gap narrowed).
      - [x] Reviewed and merged (PR #2489).
- [ ] Follow-up: a settings-only export could be offered from the Settings page header (next to theme/fonts) as
      well as from Saved to your account; needs a design call on where account-wide actions live.

# Account data & tool integration (scheduled run, 2026-12-06 c)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Earlier slices are open as PRs #2431–#2443, each tracking its own follow-ups. This run takes PR #2443's follow-up
"a round-wide prep note has no page that opens one round's summary":

- [x] **Open `/summaries` on one round** (branch `claude/gifted-babbage-ozlfel`, PR #2447, merged to master):
      `buildFlowSummaryOpenHref` / `FLOW_SUMMARY_LINK_PARAM` in `debate-practice-drills/src/state/flowSummaries.ts`;
      `/summaries?round=<roundId>` outlines and scrolls to that round's card (via `useLinkedItem`), and a round with
      no summary on this device shows a note and starts the "Generate from raw speech text" Round ID on it.
      `PrepNotesPanel` takes an optional `roundNoteHref`, and `PrepNotesWithIdentity` uses it so a round-wide prep
      note links back to **Round <id> summary**.
- [x] **Link flow summaries and round-wide prep notes in Settings → Tool data → Manage** (scheduled run 2026-12-06 e,
      branch `claude/gifted-babbage-b6wbki`, PR #2481): #2443 merged, so `LINKED_RECORD_COLLECTIONS` in
      `apps/debate-web/lib/saved-data/saved-tool-record-items.ts` now sends a `flowSummaries` record (its `roundId`,
      else the row's client id) and a `prepNotes` record with a `roundId` and no `flowId` to
      `buildFlowSummaryOpenHref` (`/summaries?round=<roundId>`). Blank, over-200-character or control-character ids
      and a malformed `flowId` keep the tool page. Tests: `saved-tool-record-items.test.ts`. Docs: `app-ui.mdx`,
      dev-docs `app-schema.md` and `debate-practice-drills.mdx` (Known gap removed). Merged (PR #2481).
- [x] Follow-up: `FlowSummariesPanel` reads summaries on mount and on cross-tab `storage` events only; a summary the
      account merge brings in mid-visit needs a reload before a `?round=` link finds it. **No change needed** (checked
      2026-12-06 d): the merge's `writeLocalToolRecords` dispatches a same-tab `storage` event keyed `flowSummaries`,
      which `isFlowSummariesPanelLiveUpdateStorageEvent` accepts, and `useLinkedItem` scrolls once the card renders.

# Account data & tool integration (scheduled run, 2026-12-06 d)

Takes the 2026-12-05 follow-up "show account-linked tables outside `SAVED_SQL_TOOLS` in More saved work", rebuttal
drills slice (topic-board notes already shipped):

- [x] **Rebuttal drills in Settings → More saved work** (branch `claude/gifted-babbage-eva58h`, PR #2462, merged):
      `apps/debate-web/lib/saved-data/saved-rebuttal-drills.ts` counts, lists (searchable, paged, newest first) and
      exports the `rebuttal_drills` a user started **or joined**; titles read `<format>: <round> · <your side> ·
      <status | Won | Lost>[ vs AI]`. Exports carry only the caller's seat (never the partner's id or rebuttal).
      Wired into the summary, Export all, per-table Export, `GET /api/settings/saved-data/more/rebuttalDrills`
      (text `?id=`), a Restore skip with a reason, and a Settings remove hint. Missing table → "nothing saved".
      Tests: `saved-rebuttal-drills.test.ts`, `settings-saved-data-more-route.test.ts`. Docs: `app-ui.mdx`,
      `rounds.mdx`, dev-docs `app-schema.md`.
- [ ] Follow-up: list **rebuttal redos** (`rebuttal_redos`) the same way. Needs a product call on ownership — a redo
      belongs to a judge and a student, and the student is matched by `student_email` before they have an account —
      and on whether the judge's instructions/feedback belong in the student's export.
- [ ] Follow-up: Restore doesn't write topic-board notes or rebuttal drills back (both are shared/live records,
      so a restore needs its own rules). The Manage deep link to one drill is taken by the 2026-12-06 e run below.

# Account data & tool integration (scheduled run, 2026-12-06 e)

Takes the 2026-12-06 d follow-up "Manage has no deep link to one rebuttal drill". (The 2026-12-06 c follow-up —
flow summaries and round-wide prep notes in Tool data → Manage — is already open twice, as PRs #2481 and #2486,
so it was skipped.)

- [x] **Open one rebuttal drill from Settings → Manage** (branch `claude/gifted-babbage-wh7ld3`, PR #2487, merged to master): new
      `debate-practice-drills/src/rebuttal-playlists/links.ts` (`REBUTTAL_DRILL_LINK_PARAM = "rebuttalDrill"`,
      `buildRebuttalDrillOpenHref`); `listOwnRebuttalDrillsPage` links each row to
      `/practice/debates?section=drills&rebuttalDrill=<id>`; `RebuttalPlaylistsPanel` outlines and scrolls to that
      drill via `useLinkedItem`, adds it to **Your drills** when the board would leave it out (cancelled, or judged
      but older than the newest 15), and shows a note when it isn't on the viewer's board. Tests:
      `RebuttalPlaylistsPanel.deep-link.test.tsx`, `saved-rebuttal-drills.test.ts`,
      `settings-saved-data-more-route.test.ts`. Docs: `rounds.mdx`, `app-ui.mdx`, dev-docs `debate-practice-drills.mdx`
      and `app-schema.md`. Verified with `bun run typecheck`, `bun run build` and the affected Vitest files (37/37);
      the full suite's 51 failures are identical on master.
- [ ] Follow-up: board notifications (`REBUTTAL_DRILLS_LINK` in `apps/debate-web/lib/rebuttal-drills/store.ts`)
      could open the drill they are about with `buildRebuttalDrillOpenHref`. Taken by the 2026-12-06 g run above.
- [ ] Follow-up (pre-existing, not caused by this run): 10 tests in
      `debate-practice-drills/test/rebuttal-playlists/RebuttalPlaylistsPanel.flows.test.tsx` fail on master with
      jsdom 31's `'set value' called on an object that is not a valid instance of HTMLInputElement` from the
      `type()` helper in `test/helpers/mount.tsx` (it calls the prototype setter of a different realm).

# Account data & tool integration (scheduled run, 2026-12-06 e)

Takes the 2026-12-06 c follow-up unblocked by #2443 merging:

- [x] **Manage links speech summaries and round-wide prep notes** (branch `claude/gifted-babbage-40izdy`, PR #2486, merged):
      `LINKED_RECORD_COLLECTIONS` in `apps/debate-web/lib/saved-data/saved-tool-record-items.ts` now opens a
      `flowSummaries` record (its `roundId`, else the row's client id) and a round-wide `prepNotes` record (a
      `roundId`, no `flowId`) at `buildFlowSummaryOpenHref(roundId)` → `/summaries?round=<id>`. Round ids are free
      text: any non-blank string ≤ `FLOW_SUMMARY_ROUND_ID_MAX` (200) without control characters, or a positive
      integer; a malformed `flowId` keeps the tool page. Tests: `saved-tool-record-items.test.ts`. Docs:
      `app-ui.mdx`, dev-docs `app-schema.md` and `packages/debate-practice-drills.mdx` (Known gap removed).
- [ ] Follow-up: dev-docs `debate-practice-drills.mdx` Known gaps still says a summary the account merge brings in
      mid-visit needs a reload; 2026-12-06 d found the merge dispatches a same-tab `storage` event the panel accepts.
      Correct or remove that bullet after confirming in a browser.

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

# Account data & tool integration (scheduled run, 2026-12-05)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Audit: the core already ships — `user_settings`, `saved_flows`, `saved_rounds`, `documents`,
`practice_vs_ai_debates`, `saved_tool_records` (every synced tool) and Settings → **Saved to your account**
(counts, Manage, export, restore). Remaining work is taken as small slices:

- [x] Settings → Saved to your account → Drill sets → **Manage** search ignored the query and listed every drill set; it now filters by the shown title and pages the matches (`apps/debate-web/lib/saved-data/saved-data-items.ts`, regression test in `saved-data-items.test.ts`). Branch `claude/gifted-babbage-al1mns`.
- [x] Homepage **Continue where you left off** (`ContinueWork` in `debate-webview`) shows the signed-in user's newest docs, flows, rounds and practice debates from `GET /api/settings/saved-data/recent`. PR #2431 (merged). A follow-up removed the duplicate `listOwnRecentItems` helper and its tests that the merge left beside `saved-recent-work.ts`. Branch `claude/gifted-babbage-4b8uhs`.
- [ ] Follow-up: show account-linked tables outside `SAVED_SQL_TOOLS` in **More saved work** — topic-board notes (`topic_notes`), rebuttal drills (`rebuttal_drills`) and rebuttal redos. They have no `data`/`client_id` columns and are created on first use by their `ensure-tables.ts`, so counting them needs the table guard first and its own title/export shape.
- [x] Follow-up: audit tool pages for any that still save only to `localStorage` and are missing from `TOOL_RECORD_COLLECTIONS`. Done by the 2026-12-06 h run: `storage-key-coverage.test.ts` is the audit; it passes again, and none of the stores added since needed sync (the two still awaiting a product call stay in its `AWAITING_DECISION`).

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

### \. **Debate Coaching AI Persona**

- Configurable AI personas (Socratic, Devil's Advocate, Fact-Checker) for practice sessions

### \. **Evidence Library & Citation Manager**

- Shared evidence database, auto-citation formatting, source credibility scoring

### \. **Analytics Dashboard for Debaters**

- Personal stats: win rate, fallacy frequency, argument length, topic expertise, improvement trends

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
- **[Research Workspace](https://debate-ai.com/research)**: one page for topic coverage, the prep room, task routing, peer review, and round prep (briefings, scout-to-strategy, opponent and judge profiles)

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

