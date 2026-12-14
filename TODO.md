# Account data & tool integration (scheduled run, 2026-12-14 j, challenge links past the newest 200)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up #2949 left (dev-docs `debate-practice-drills.mdx` Known gap): "The board reads at most the
viewer's newest 200 challenges (`CHALLENGE_LIMIT`); a link to an older one shows the 'isn't on your board' note."
Settings → Saved data links every `debate_challenges` row the user is in, and every challenge notification carries
the same link. No product call. (Tracker sync: #2949 has merged; open PRs #2927–#2948 touch the homepage, NSDA
topics admin, footer, Research Team copy, rankings, signup, help-doc pages, sidebar spacing and theme colors, none of
these files.)

- [ ] **Challenge links open challenges older than the board's newest 200** (branch `claude/gifted-babbage-equ15x`, PR #2950, started 2026-12-14)
      - Goal: `?challenge=<id>` for the viewer's challenge that the board's 200-challenge read leaves out looks it up
        by id once and lists it last in its group, outlined, expanded and scrolled to; a challenge that isn't
        theirs keeps the note.
      - Scope: `apps/debate-web` — `GET /api/debate-challenges/[challengeId]` (debaters only, settles an overdue
        round, no reward or `claim` for a round off the board); `packages/debate-practice-drills` —
        `debate-challenges/client.ts` (`fetchDebateChallenge`), `debate-challenges/ui/ChallengesPanel.tsx`
        (`loadChallenge` prop, one lookup per linked id, `useLinkedItem` `settled` while it runs,
        `challenge-link-status` lines).
      - Non-goals: raising `CHALLENGE_LIMIT` or paging the board; counting the looked-up round toward the record,
        streak, trophies or XP claims.
      - [x] Acceptance: GET answers `{ challenge }` to either debater, 404 to anyone else or an unknown id, 400 for
            a malformed id, 401 signed out, settles an overdue round; a round off the board has `reward: null` and
            no `claim`. A link the board lacks calls the lookup once and lists the round last in its group,
            outlined and scrolled to, never claimed; no lookup when the board holds it, without a link, signed out
            or on a board error; "Looking for…" while it runs; 404 / wrong id → "isn't on your board"; a thrown
            lookup says looking it up didn't work, with the reason.
      - [x] Tests: `test/debate-challenges/ChallengesPanel.deep-link.test.tsx` (7 "older than the board" cases),
            `test/debate-challenges/client.test.ts` (1 `fetchDebateChallenge` case); app
            `debate-challenges-routes.test.ts` (4 GET cases, 1 extended 404 case).
      - [x] Docs: `features/rounds.mdx` (Online Challenges notification bullet); dev-docs
            `packages/debate-practice-drills.mdx` (one-challenge lookup paragraph; Known gap narrowed to the record
            and claims counting the newest 200).
      - [x] `bun run typecheck` (35/35) passes; `bun run coverage`: 32135 passed, 0 failed (2476 files passed,
            4 skipped); `bun run build` (4/4) passes. No lint script.
      - [ ] PR review (PR #2950).

# Account data & tool integration (scheduled run, 2026-12-14 i, rebuttal drill links past the newest 300)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-practice-drills.mdx` (Rebuttal Playlists deep links): "The board reads at
most the viewer's newest 300 drills (`DRILL_LIMIT`); a link to an older one shows the 'isn't on your board' note."
Settings → Saved data → Rebuttal drills links every `rebuttal_drills` row the user is in, so those links told a user
their own drill wasn't theirs. `GET /api/rebuttal-drills/<id>` already answers one drill to its debaters, so this is
client-only. No product call. (Tracker sync: #2947 has merged; open PRs #2920, #2927, #2929, #2931, #2932, #2934,
#2935, #2937, #2938, #2943, #2945, #2946, #2948 touch the homepage, NSDA topics admin, footer, Research Team copy,
rankings, signup, help-doc pages, sidebar spacing and theme colors, none of these files.)

- [x] **Rebuttal drill links open drills older than the board's newest 300** (branch `claude/gifted-babbage-31qyr0`, PR #2949, started 2026-12-14, merged 2026-12-14)
      - Goal: `?rebuttalDrill=<id>` for the viewer's drill that the board's 300-drill read leaves out looks it up by
        id once, lists it last in Your drills, outlined and scrolled to; a drill that isn't theirs keeps the note.
      - Scope: `packages/debate-practice-drills` — `rebuttal-playlists/client.ts` (`fetchRebuttalDrill`),
        `rebuttal-playlists/ui/RebuttalPlaylistsPanel.tsx` (`loadDrill` prop, one lookup per linked id,
        `useLinkedItem` `settled` while it runs, `rebuttal-drill-link-status` lines).
      - Non-goals: raising `DRILL_LIMIT` or paging the board; counting the looked-up drill toward progress or XP; the
        same lookup for Online Challenges (`CHALLENGE_LIMIT` 200) — follow-up below.
      - [x] Acceptance: a link to a drill the board lacks calls the lookup once and lists the drill last, outlined and
            scrolled to, with no status line and no XP paid for it; no lookup when the board holds it, without a
            link, signed out or on a board error; "Looking for…" while it runs; 404 / wrong id → "isn't on your
            board"; a thrown lookup says looking it up didn't work, with the reason.
      - [x] Tests: `test/rebuttal-playlists/RebuttalPlaylistsPanel.deep-link.test.tsx` (7 "older than the board"
            cases; existing cases inject `loadDrill`), `test/rebuttal-playlists/client.test.ts` (1
            `fetchRebuttalDrill` case).
      - [x] Docs: `features/rounds.mdx` (Rebuttal Playlists paragraph); dev-docs `packages/debate-practice-drills.mdx`
            (one-drill lookup paragraph; Known gap narrowed to progress / Your drills counting the newest 300).
      - [x] `bun run typecheck` (35/35) passes; `bun run coverage`: 32122 passed, 0 failed (2476 files passed,
            4 skipped); `bun run build` (4/4) passes. No lint script.
      - [x] PR review (PR #2949, merged).
      - Follow-up: the same one-item lookup for Online Challenges `?challenge=` links past `CHALLENGE_LIMIT`
        (200) — taken by run j above.

# Account data & tool integration (scheduled run, 2026-12-14 h, look up one linked round by id)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up #2944 left (dev-docs `debate-round-practice-ai.mdx` Known gap): "a `GET /vsbot/history?id=`
single-round lookup so a link to a very old round opens without paging through the list." Settings → Saved data
links every saved Practice vs AI round (`practice_vs_ai_debates`); past the ~550 newest the link gave up. No product
call. (Tracker sync: #2944 has merged; open PRs #2920, #2927, #2929, #2931, #2932, #2934, #2935, #2937, #2938, #2943,
#2945 touch the homepage, NSDA topics admin, footer, Research Team copy, rankings, signup, help-doc pages and
sidebar spacing, none of these files.)

- [x] **Debate History opens a linked round older than the pages it searches** (branch `claude/gifted-babbage-f676s0`, PR #2947, started 2026-12-14, merged 2026-12-14)
      - Goal: once the 10-page link search is spent, Debate History asks for the round by id and opens it at the end
        of the list; a round that isn't the user's says so.
      - Scope: `packages/debate-round-practice-ai` — `DebateStore.getOwnDebate?` (in-memory), `getHistoryDebate`
        handler, `DebateHistoryItem` type, `getDebateFromHistory` client, `DebateHistory.tsx` (one lookup after the
        budget; `appendOlderDebates` moves a round a later page holds); `apps/debate-web` — D1 store `getOwnDebate`
        (owner-scoped, `dropMissingSavedDocs`), `GET /api/vsbot/history?id=`.
      - Non-goals: asking by id before paging; server-side search; changing page size or the Saved data links.
      - [x] Acceptance: `GET ?id=` answers `{ debate }` for the caller's round, 404 for another user's / removed /
            guest-store round, 400 for a blank or malformed id, 401 signed out; without `id` it still lists a page.
            After 11 pages without the round, one lookup appends and expands it with no status line; a later page
            that holds it moves it into place, listed once; a 404 says "isn't in your account"; a failed lookup keeps
            the "Load older rounds" line; no lookup when found on the first page or after a failed page.
      - [x] Tests: `test/handlers.test.ts` (4 `getHistoryDebate` cases), `test/export-and-client-edge-cases.test.ts`
            (1 client case), `test/debate-history.test.tsx` (3 deep-link cases, 1 `appendOlderDebates` case); app
            `store.test.ts` (3 `getOwnDebate` cases), `history-route.test.ts` (4 GET cases).
      - [x] Docs: `features/rounds.mdx` (Reach every round bullet); dev-docs `packages/debate-round-practice-ai.mdx`
            (one-round lookup bullet; Known gap narrowed to paging before the lookup).
      - [x] `bun run typecheck` (35/35) passes; `bun run coverage`: 32114 passed, 0 failed (2476 files passed,
            4 skipped); `bun run build` (4/4) passes. No lint script.
      - [x] PR review (PR #2947, merged).

# Account data & tool integration (scheduled run, 2026-12-14 g, Debate History links to older rounds)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-round-practice-ai.mdx` (Paging Debate History): "A `?debate=` deep link to a
round older than the first page doesn't expand it until that page is loaded." Settings → Saved data links every saved
Practice vs AI round (`practice_vs_ai_debates`) there, so a link to round #51 or older landed on a list without it and
said nothing. No product call. (Tracker sync: #2942 has merged; open PRs #2920, #2927, #2929, #2931, #2932, #2934,
#2935, #2937, #2938 touch the homepage, NSDA topics admin, footer, Research Team copy, rankings, signup, the Features
doc and sidebar labels, none of these files.)

- [ ] **Debate History links find rounds past the first page** (branch `claude/gifted-babbage-mb82bo`, PR #2944, started 2026-12-14)
      - Goal: `/practice/versus-ai?debate=<id>` for a round not on the first page of 50 loads older pages on its own
        until the round turns up, then expands and scrolls to it; when it can't, a status line says why.
      - Scope: `packages/debate-round-practice-ai` — `ui/history-link.ts` (`debateLinkLookup`,
        `DEBATE_LINK_MAX_OLDER_PAGES` = 10), `ui/DebateHistory.tsx` (`loadOlder({ forLink })`, link search effect,
        in-flight ref, `debate-history-link-status` line).
      - Non-goals: a server-side "one round by id" lookup or search; changing the page size; the Saved data links.
      - [x] Acceptance: a linked round on page 3 is fetched (cursors c1, c2) and expanded with no status line left;
            a link found on the first page fetches nothing more; every page loaded without it says "isn't in your
            account"; after 10 older pages it stops and points to Load older rounds; a failed page stops the search
            and says so, with the error under the button; link-driven pages aren't announced as manual loads.
      - [x] Tests: `test/history-link.test.ts` (5 `debateLinkLookup` cases); `test/debate-history.test.tsx` (5 deep-link
            cases).
      - [x] Docs: `features/rounds.mdx` (Reach every round bullet); dev-docs `packages/debate-round-practice-ai.mdx`
            (Paging bullet; Known gap narrowed to rounds past the ~550 newest and the missing by-id lookup).
      - [x] `bun run typecheck` (35/35, after `git submodule update --init`) passes; `bun run coverage`: 32099 passed,
            0 failed (2476 files passed, 4 skipped); `bun run build` (4/4) passes. No lint script.
      - [ ] PR review (PR #2944).
      - Follow-up (not started): a `GET /vsbot/history?id=` single-round lookup so a link to a very old round opens
        without paging through the list.

# Account data & tool integration (scheduled run, 2026-12-14 f, deck and flashcard links that arrive late)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up #2941 left (dev-docs `debate-editor.mdx` Known gaps): "unlike quick cards, a deck that arrives
after the merge isn't picked up" and "as for decks, a card that arrives after the merge isn't picked up." The Manage
lists for Flashcard decks and Flashcards send users down `/reason-editor?flashcardDeck=<id>` / `?flashcard=<id>`; both
notices say the item may "not [be] synced here yet", and both links give up on the merge after 15 s. No product call.
(Tracker sync: #2941 has merged; open PRs #2920, #2927, #2929, #2931, #2932, #2934, #2935, #2937, #2938 touch the
homepage, NSDA topics admin, footer, Research Team copy, rankings, signup, the Features doc and sidebar labels, none
of these files.)

- [x] **Linked flashcard decks and flashcards that arrive late still open** (branch `claude/gifted-babbage-hf3ats`, PR #2942, started 2026-12-14, merged 2026-12-14)
      - Goal: after `?flashcardDeck=<id>` or `?flashcard=<id>` posted its "not found" notice, the item arriving in
        this window's Learn store (the account merge finishing after the 15 s wait, another window's change) opens
        Decks / Manage flashcards on it and clears the notice — as long as the user hasn't dismissed that notice.
      - Scope: `packages/debate-editor` — new `overlay/editor/link-late-arrival.ts` (`LateArrivalWatch`,
        `watchForLateArrival`, moved out of `quick-card-link-open.ts`, which keeps `QuickCardLateArrivalWatch` as an
        alias); optional `watch` dep on `flashcard-deck-link-open.ts` and `flashcard-link-open.ts`, wired to
        `learnStore.subscribe` / `hasNotice` / `clearNotice`.
      - Non-goals: pages where the editor never boots; surviving a reload; tombstones; changing the 15 s wait.
      - [x] Acceptance: a missing deck/card that later appears opens once (`openDeckManageAt` / `openLearnManageAt`)
            and its notice is cleared; the watch stops after that; a dismissed notice stops the watch without
            opening; unrelated store changes open nothing; the item the merge brings in after the timeout opens; the
            found-at-once path and quick-card behaviour are unchanged; the URL param is still dropped right away.
      - [x] Tests: new `test/link-late-arrival.test.ts` (4 cases); `test/flashcard-deck-link.test.ts` and
            `test/flashcard-link.test.ts` (3 location cases each); `test/quick-card-link.test.ts` unchanged and passing.
      - [x] Docs: `features/research.mdx` (deck and flashcard link paragraphs); dev-docs `packages/debate-editor.mdx`
            (shared helper, two behaviour paragraphs, both Known gaps narrowed to the boot/reload limits).
      - [x] `bun run typecheck` (35/35) passes; `sync-upstream.mjs --check` ok. No lint script.
      - [x] `bun run coverage`: 32089 passed, 0 failed (2476 files passed, 4 skipped); `bun run build` (4/4) passes.
      - [x] PR review (PR #2942, merged 2026-12-14).

# Account data & tool integration (scheduled run, 2026-12-14 e, quick card that arrives after the link)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-editor.mdx` (quick card deep links): "a card that arrives in a later merge
(another tab's change after load) isn't picked up — the link has already said 'not found'." The Manage list sends
users down `/reason-editor?quickCard=<id>`; the notice tells them the card may "not [be] synced here yet", so the page
should open it once it does arrive. Same shape as #2936 for playlists. No product call. (Tracker sync: #2940 has
merged; open PRs #2920, #2927, #2929, #2931, #2932, #2934, #2935, #2937, #2938 touch the homepage, NSDA topics admin,
footer, Research Team copy, rankings, signup, the Features doc and sidebar labels, none of these files.)

- [x] **A linked quick card that arrives late still opens** (branch `claude/gifted-babbage-z9ay87`, PR #2941, started 2026-12-14, merged 2026-12-14)
      - Goal: after `?quickCard=<id>` posted "Quick card not found", the card arriving in this tab's library (another
        tab's save, an Electron host change, a sync conflict adoption) opens Quick Cards with it selected and clears
        the notice — as long as the user hasn't dismissed that notice.
      - Scope: `packages/debate-editor` — `overlay/editor/quick-card-link-open.ts` (optional `watch` dep:
        `subscribe` / `stillWaiting` / `clear`), `status-notices.ts` (new `hasNotice(key)`, recorded in
        `patches/debate-ai.patch`).
      - Non-goals: flashcard decks and flashcards (same gap, follow-up below); pages where the editor never boots;
        tombstones; a time limit beyond the notice's life.
      - [x] Acceptance: a missing card that later appears in the store opens once (manage overlay, `selectId`) and
            its notice is cleared; the watch stops after that; a dismissed notice (no longer in the chip list) stops
            the watch without opening; unrelated store changes don't open anything; the found-at-once path is
            unchanged; the URL param is still dropped right away.
      - [x] Tests: `test/quick-card-link.test.ts` (5 "arrives later" cases, 2 location cases);
            `test/status-notices.test.ts` (2 `hasNotice` cases).
      - [x] Docs: `features/app-ui.mdx` (Quick Cards link sentence); dev-docs `packages/debate-editor.mdx` (behaviour
            paragraph; quick-card Known gap replaced, deck/flashcard gaps reworded).
      - [x] `bun run typecheck` (35/35), `bun run build` (4/4) pass; `bun run coverage`: 32079 passed, 0 failed
            (2475 files passed, 4 skipped). `sync-upstream.mjs --check` ok. No lint script.
      - [x] PR review (PR #2941, merged 2026-12-14).
      - Follow-up: the same late-arrival open for `?flashcardDeck=` and `?flashcard=` — taken by run 2026-12-14 f.

# Account data & tool integration (scheduled run, 2026-12-14 d, File manager explains refused moves)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-reason-docs.mdx` (refused saves): "The refusal line lives in the sidebar, so a
move refused from the File manager dialog is undone in the dialog but explained only once it is closed." Upload and
download failures from the dialog had the same problem. No product call. (Tracker sync: #2939 has merged; open PRs
#2920, #2927, #2929, #2931, #2932, #2934, #2935, #2937, #2938 touch the homepage, NSDA topics admin, footer, Research
Team copy, rankings, signup, the Features doc and sidebar labels, none of these files.)

- [x] **File manager dialog explains refused moves and failed transfers** (branch `claude/gifted-babbage-ddvmdb`, PR #2940, started 2026-12-14, merged 2026-12-14)
      - Goal: while the REASON File manager is open, the refusal line (with its unsaved-copy download and Dismiss),
        upload failures and download failures show at the top of the dialog, not only under the sidebar trees it
        covers.
      - Scope: `packages/debate-reason-docs` — new `src/docs/file-manager/FileNotices.tsx` (`SaveRefusalLine`,
        `FileNotices`, `hasFileNotices`), `FileManagerDialog` `notice` prop, `ReasonDocsSidebarPanels` uses both.
      - Non-goals: changing the refusal rules or wording; repairing already-orphaned rows; gone files this tab already
        holds; moving the sidebar's own lines.
      - [x] Acceptance: a refusal shows in the open dialog as `role="alert"` with Dismiss and (when copies were kept)
            the unsaved-copy download, both wired to the provider; upload and files/Topic Starters download errors are
            listed (blank skipped); with nothing to say the dialog shows no notice; the sidebar line is unchanged.
      - [x] Tests: new `test/docs/file-notices.test.tsx` (8 cases); `file-manager-view.test.tsx` (dialog renders
            `notice` above the widget only while open); `sidebar-panels.test.tsx` (2 File manager cases; existing
            sidebar refusal cases unchanged and passing).
      - [x] Docs: `features/research.mdx` (refused-move bullet), dev-docs `packages/debate-reason-docs.mdx` (behaviour
            paragraph; Known gap removed).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): first run 32064 passed, 6 failed — all in
            `sidebar-split.test.tsx`, whose provider stub lacked `unsavedCopies` (the sidebar now reads its length on
            every render); stub completed, and the package's suite re-run passes (77 files, 914 tests).
      - [x] PR review (PR #2940, merged 2026-12-14).

# Account data & tool integration (scheduled run, 2026-12-14 c, narrow derived-title searches in SQL)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-webview.mdx` (saved-work search): "Searching those four kinds [word-count
rounds, drills, judge decisions, sent speeches] reads all of the caller's rows of each … and filters in memory, once
per paused query." Every Ctrl/Cmd-K pause and every Manage-list search did that. No product call: results stay the
same, SQL just stops returning rows that can't match. (Tracker sync: #2936 has merged; open PRs #2920, #2927, #2929,
#2931, #2932, #2934, #2935, #2937, #2938 touch the homepage, NSDA topics admin, footer, Research Team copy, rankings,
signup, the Features doc and sidebar labels, none of these files.)

- [x] **Narrow derived-title searches in SQL** (branch `claude/gifted-babbage-qgluvg`, PR #2939, started 2026-12-14, merged 2026-12-14)
      - Goal: a search of word-count rounds, drill sets, judge decisions or sent speeches reads only the caller's rows
        whose stored JSON (and, for drill sets, round id) holds each word the title can only get from the row.
      - Scope: `apps/debate-web/lib/saved-data/saved-data-items.ts` — new `derivedTitleRowWords(kind, q)` /
        `derivedTitleRowFilter(kind, columns, q)`, used by the four derived cases of `listOwnSavedItems`; word-count
        rounds page in SQL without a query like the other three.
      - Non-goals: storing titles in a column (schema change); full-text search; content search; the palette or Manage
        UI; non-ASCII narrowing.
      - [x] Acceptance: same results as the in-memory match for every query (fixed title words like "round"/"drills"/
            "wins", count digits, quotes, backslashes, non-ASCII and "…" are never used to narrow); SQL gets one
            `LIKE` per other word; a query with no such word reads as before; only the caller's rows.
      - [x] Tests: `saved-data-items.test.ts` ("derived-title search narrowing": 4 new cases; existing derived-title
            search cases unchanged and passing).
      - [x] Docs: dev-docs `packages/debate-webview.mdx` (narrowing paragraph; Known gap narrowed to what still reads
            everything, plus the ASCII-only `LIKE` folding; dropped the stale "strip refreshes only on tab switch" gap —
            `ContinueWork` already reloads on window focus). No user-facing change, so `features/` is unchanged.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): 32059 passed, 0 failed (2474 files passed, 4
            skipped).
      - [x] PR review (PR #2939, merged 2026-12-14).

# Account data & tool integration (scheduled run, 2026-12-14 b, playlist that arrives after the give-up)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the Known gap #2933 left in dev-docs `debate-videos.mdx` (opening one playlist by link): "a playlist that arrives
after the give-up (another tab's later change) isn't opened — follow the link again." The "isn't on this device or in
your account" note can be wrong a moment later (another tab or device syncs the playlist in); the page should then
open it rather than leave a stale note. No product call. (Tracker sync: #2933 has merged; open PRs #2920, #2927,
#2929, #2931, #2932, #2934 touch the homepage, NSDA topics admin, footer, Research Team copy, rankings and signup,
none of these files.)

- [x] **A linked playlist that arrives late still opens** (branch `claude/gifted-babbage-lexwnf`, PR #2936, started 2026-12-14, merged 2026-12-14)
      - Goal: while the missing-playlist note is showing on `/videos/favorites`, the playlist it names arriving on this
        device (another tab's change, a later sync) selects it, puts it in `?playlist=` and clears the note.
      - Scope: `packages/debate-videos/src/hooks/usePlaylistFromQuery.ts` only.
      - Non-goals: reopening after the note was dismissed or another playlist was picked (the user moved on); off My
        Playlists; tombstones; the public `/videos/playlists/<id>` page; the sync itself.
      - [x] Acceptance: a given-up id that later resolves (own playlist or followed channel) while its note shows is
            selected once and the note clears; after Dismiss, or after picking another playlist, a late arrival does
            nothing; an unrelated playlist arriving keeps the note.
      - [x] Tests: `playlist-from-query.test.tsx` (6 new "arrives late" cases; the 2 opening cases fail without the fix).
      - [x] Docs: `features/videos.mdx` (My Playlists link paragraph), dev-docs `packages/debate-videos.mdx` (Known gap
            replaced by the behaviour).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): 32055 passed, 0 failed (2474 files passed, 4
            skipped).
      - [x] PR review (PR #2936, merged 2026-12-14).

# Account data & tool integration (scheduled run, 2026-12-14, playlist links that never arrive)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-videos.mdx` (opening one playlist by link): "an id that never arrives (a
deleted playlist, a link from another account) leaves the parameter in the URL with no message." The Manage list
(`saved-tool-record-items.ts`) and the public page's **Open in My Playlists** both send users down that link, and the
tool-record pull signal (`tool-record-pull-state`) already tells "not here yet" from "not anywhere". No product call.
(Tracker sync: #2930 has merged; open PRs #2920, #2927, #2929, #2931, #2932 touch the homepage, NSDA topics admin,
footer, Research Team copy and rankings, none of these files.)

- [x] **Playlist links that never arrive say so** (branch `claude/gifted-babbage-bot2z1`, PR #2933, started 2026-12-14, merged 2026-12-14)
      - Goal: `/videos/favorites?playlist=<id>` for a playlist that isn't on this device or in the account stops
        waiting once the account pull has finished, shows why, and puts the shown playlist back in the URL.
      - Scope: `packages/debate-videos` — `usePlaylistFromQuery` (`pullStatus` option, returns `pendingId` /
        `missingId` / `missingChecked` / `dismissMissing`), new `hooks/useToolRecordPullStatus.ts`
        (`combineToolRecordPullStatuses`), new `components/videos/playlists/PlaylistLinkNote.tsx`, wired in
        `LecturesPage`.
      - Non-goals: opening a playlist that arrives after the give-up; tombstones for deleted playlists; the public
        `/videos/playlists/<id>` page; the sync itself.
      - [x] Acceptance: while the pull of `debateVideoPlaylists` + `debateVideoFollowedChannels` is pending the link
            waits (and says "Looking…"); after it, an unknown id isn't selected, the URL shows the current playlist,
            and a `role="status"` note says it isn't on this device or in the account (or that the account couldn't
            be checked), with Dismiss; picking another playlist or a later link that opens clears it; a playlist that
            arrives during the pull still opens with no note; off My Playlists nothing changes.
      - [x] Tests: `playlist-from-query.test.tsx` (9 new hook cases, `combineToolRecordPullStatuses`, 4
            `PlaylistLinkNote` cases).
      - [x] Docs: `features/videos.mdx` (My Playlists link paragraph), dev-docs `packages/debate-videos.mdx` (Known
            gap replaced by the behaviour; remaining gaps listed).
      - [x] `bun run typecheck` (35/35) passes. No lint script.
      - [x] `bun run build` (4/4) passes.
      - [x] `bun run coverage`: 32049 passed, 0 failed (2474 files passed, 4 skipped).
      - [x] PR review (PR #2933, merged 2026-12-14).

# Account data & tool integration (scheduled run, 2026-12-13 s, online debate rows link their challenge)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-practice-drills.mdx` (challenge deep links): "Online debate rows from
`GET /api/settings/saved-data/…` (key `onlineDebates`) still link the board, not the one challenge." The board already
outlines a `?challenge=<id>` link (every challenge notification carries one), so each SQL-backed row should use it.
No product call. (Tracker sync: #2926 and #2928 have merged; open PRs #2920, #2927, #2929 touch the homepage, NSDA
topics admin and the footer, none of these files.)

- [x] **Online debate rows link their own challenge** (branch `claude/gifted-babbage-jqyyef`, PR #2930, started 2026-12-13, merged 2026-12-13)
      - Goal: each row of the account's Online debates list (`/api/settings/saved-data/onlineDebates`) opens that
        challenge on the board (outlined, expanded, scrolled to), not just the board.
      - Scope: `apps/debate-web/lib/saved-data/saved-online-debates.ts` — new `onlineDebateHref(id)`
        (= `buildChallengeOpenHref`), used by `listOwnOnlineDebatesPage`.
      - Non-goals: the kind's summary row (`ONLINE_DEBATES_HREF`, still the board); the board's 200-challenge read
        limit; rewriting old notifications; adding online debates to the palette's saved-work search.
      - [x] Acceptance: each listed row's `href` is `/practice/debates?section=challenges&challenge=<id>` (id
            URL-encoded), on plain pages and on title searches; the summary row is unchanged; other accounts'
            challenges are still never listed.
      - [x] Tests: `saved-online-debates.test.ts` (1 new case, 2 updated).
      - [x] Docs: `features/rounds.mdx` (challenge links bullet), dev-docs `packages/debate-practice-drills.mdx` (Known
            gap replaced by the behaviour).
      - [x] `bun run typecheck` (35/35) passes. No lint script.
      - [x] `bun run build` (4/4) passes.
      - [x] `bun run coverage` (after `git submodule update --init`): 32035 passed, 0 failed (2474 files passed, 4
            skipped).
      - [x] PR review (PR #2930, merged 2026-12-13).

# Account data & tool integration (scheduled run, 2026-12-13 r, pending coach material deep links)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-speech-writer.mdx` (coach material deep links): "a material waiting for review
is outlined in the main list, not in **Pending review**." The Settings → More saved work → **Manage** link to a saved
coach material (`saved_coach_materials`) landed away from the Approve/Reject buttons a reviewer opened it for. No
product call: the outline moves to the row that already lists the material. (Tracker sync: #2926 has merged; open PR
#2920 touches the homepage Features list, none of these files.)

- [x] **Pending coach material links land in Pending review** (branch `claude/gifted-babbage-0uo94e`, PR #2928, started 2026-12-13, merged 2026-12-13)
      - Goal: opening `/research?section=materials&material=<id>` for a material still waiting for review outlines and
        scrolls to its **Pending review** row, next to Approve/Reject.
      - Scope: `packages/debate-speech-writer/src/panels/CoachMaterialsPanel.tsx` (`linkedInPending`, `isLinkedRow`).
      - Non-goals: any change to the link URL, the sync hook, `saved_coach_materials`, or the review workflow.
      - [x] Acceptance: a pending linked material is outlined (`data-linked`, `aria-current`) and scrolled to once in
            Pending review, never also in the main list; a search/tag filter doesn't hide it or show the "hidden" note;
            after Approve the outline moves to the main-list row without a second scroll; it works when the material
            only arrives with the account merge; approved/legacy materials behave as before.
      - [x] Tests: `CoachMaterialsPanel.deep-link.test.tsx` (4 new cases under "a material waiting for review").
      - [x] Docs: `features/ai-coach.mdx` (coach material links), dev-docs `packages/debate-speech-writer.mdx` (Known
            gap replaced by the behaviour).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage`: 32034 passed, 0 failed (2474 files passed, 4 skipped).
      - [x] PR review (PR #2928, merged 2026-12-13).

# Account data & tool integration (scheduled run, 2026-12-13 q, saved-work search matches kind labels)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-webview.mdx` (saved-work search): the account-wide search "matches titles
only … and unlike the palette's match over the newest five it doesn't match the kind label ("flow", "drills")". So
"aff flow" listed a flow named "Aff" only while it was among the newest five, and "drills" found no drill set whose
title lacked the word. No product call: the palette already matches the label locally; this makes the SQL side agree.
(Tracker sync: #2918, #2921–#2925 have merged; open PR #2920 touches the homepage Features list, none of these files.)

- [x] **Saved-work search matches kind labels** (branch `claude/gifted-babbage-5b4qbs`, PR #2926, started 2026-12-13, merged 2026-12-13)
      - Goal: in the Ctrl/Cmd-K palette, a signed-in debater can narrow the account-wide saved-work search by what an
        item is ("aff flow", "drills", "decision neg", "vs ai"), as the newest-five match already does.
      - Scope: `apps/debate-web/lib/saved-data/saved-recent-work.ts` — `SAVED_WORK_KIND_LABELS` (mirrors
        `recentKindLabel`) and `kindSearchQuery(kind, q)`: each kind is read with `q` minus the words its label
        contains; `listRecentSavedWork` uses it.
      - Non-goals: the per-kind Manage list's `?q=` (`/api/settings/saved-data/<kind>`, still titles only); content
        search; a word that only matches across "title + label" joined; any schema or route change.
      - [x] Acceptance: "aff flow" finds flows titled "Aff…" and no other kind; "flow" alone lists the newest flows;
            "drills" / "word count" / "sent speech" / "decision <name>" find those tool results; a word in neither title
            nor label still finds nothing; only the caller's rows; a blank query and the 8-word cap are unchanged.
      - [x] Tests: `saved-recent-work.test.ts` (`kindSearchQuery`: 3 cases incl. labels equal `recentKindLabel`;
            `listRecentSavedWork`: 2 new).
      - [x] Docs: `features/app-ui.mdx` (palette Saved work), dev-docs `packages/debate-webview.mdx` (search paragraph,
            Known gap reworded).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): 32030 passed, 0 failed (2474 files passed, 4
            skipped). `history-wikipedia-summary.test.ts` no longer fails on master.
      - [x] PR review (PR #2926, merged 2026-12-13).

# Account data & tool integration (scheduled run, 2026-12-13 p, open round Download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap in `debate-webview.mdx` (tool downloads): "An open round or flow has no Download in its
top bar; go back to the start screen." No product call: `DebateFlowPage` already had an unused `roundActions` slot
for the open workspace's top bar, and the link is the same `/debate` export the start screen offers. (Tracker sync:
#2913 has merged; open PRs #2917, #2918, #2920–#2924 touch other gaps and none of these files' lines.)

- [x] **Account Download in an open round's top bar** (branch `claude/gifted-babbage-2xjlnl`, PR #2925, started 2026-12-13, merged 2026-12-13)
      - Goal: while a round or flow is open on `/debate`, a signed-in debater can download what Debate FIAT saved to
        their account (saved flows and rounds plus its synced collections) without going back to the start screen.
      - Scope: new `packages/debate-round/src/utils/round-workspace-actions.ts` (`roundWorkspaceActions`);
        `DebateRoundPanel.tsx` routes `roundActions` through it; `ViewerDebateFlowPage.tsx` passes
        `ToolDataDownloadLink` as `roundActions`; `ToolDataDownloadLink` gains `size="xs"` (h-7).
      - Non-goals: a Download on the ebb Flow tab (separate local-first store, not in the `/debate` file); a
        per-round export; any `/api/settings/saved-data` or schema change.
      - [x] Acceptance: signed in, an open round/flow shows **Download** first in its top bar, linking
            `toolDataExportHref("/debate", "Debate FIAT")`; signed out it's absent; the start screen still shows
            exactly one (its header's); the ebb Flow tab shows none; a caller's own `roundActions` come first.
      - [x] Tests: new `debate-round/test/round-workspace-actions.test.tsx` (4 cases);
            `viewer-debate-flow-page.test.tsx` (3 new); `tool-data-download-link.test.tsx` (`xs` size).
      - [x] Docs: `features/app-ui.mdx` (Download one tool's data), dev-docs `packages/debate-webview.mdx` (Known
            gap replaced) and `packages/debate-round.mdx` (new Host slots section).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): 31990 passed, 2 failed (2470 files passed, 2
            failed, 4 skipped). Both failures are on master and outside this change: `history-wikipedia-summary.test.ts`
            (tracked in the 2026-12-13 h entry) and `debate-rankings/test/package-exports.test.ts` (follow-up below).
      - [x] PR review (PR #2925, merged).
- [x] Follow-up: `debate-rankings` `package.json` `exports` lacks `./src/leaderboard/profile/ProfileCaselistArgStats`
      and `./src/leaderboard/profile/roundReportArgs` (added by f728ea6, "aggregate caselist round-report args"), so
      `test/package-exports.test.ts` fails on master. Add both (bare and with extension) to the exports map. (Already on
      master by 2026-12-13 q: both entries are in the map and the test passes.)

# Account data & tool integration (scheduled run, 2026-12-13 o, section tool tab stars)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap left by the 2026-12-13 n run: "a section tool has no header star: it opens a section of
`/research`, which skips `ToolPageHeader`, so the palette is the one place it can be starred". No product call: the
star is the same `FavoriteToolButton` every tool page header has, placed in the tab's intro card. (Tracker sync: #2910
and #2912 have merged; no PRs were open.)

- [x] **Section tools get a star on their own `/research` tab** (branch `claude/gifted-babbage-2561ih`, PR #2913, started 2026-12-13, merged 2026-12-13)
      - Goal: on Prep Tools, the six tabs that are `/tools` catalog entries (Debater Level, AI Coach Mode, Laptop-less
        Debating, Coaching Programs, Team Calendar, Coach Materials) show a favorite star in their intro card that
        toggles the same `user_settings.favorite_tools` entry as the palette star.
      - Scope: new `packages/debate-webview/src/components/research/research-section-tool.ts`
        (`researchSectionHref`, `researchSectionTool`); `ResearchHub.tsx` passes a `FavoriteToolButton` as
        `HubSectionIntro`'s `actions`; doc comments in `routes/research/page.tsx` and `FavoriteToolButton.tsx`.
      - Non-goals: recording a section tool under Recent when its tab is opened from the tab strip (new Known gap);
        stars on tabs that are no catalog tool; the Coach Workspace tab (hides its intro, no catalog entry); any
        schema or `/api/settings` change.
      - [x] Acceptance: each of the six tabs shows a star named for its tool, pressed when already a favorite; clicking
            toggles `/research?section=<id>`; switching tabs moves the star; non-catalog tabs have none; every catalog
            `?section=` href maps to a real, starrable workspace tab.
      - [x] Tests: new `debate-webview/test/components/research/research-section-tool.test.ts` (5 cases);
            `cov-app-research-hub.test.tsx` (4 new: star + toggle, pressed state, follows tab, none on other tabs).
      - [x] Docs: `features/app-ui.mdx` (Star any tool), dev-docs `packages/debate-webview.mdx` (Known gap replaced).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script.
      - [x] `bun run coverage` (after `git submodule update --init`): 31941 passed, 1 failed (2463 files passed, 1
            failed, 4 skipped) — the one failure is `history-wikipedia-summary.test.ts`, pre-existing on master and
            tracked in the 2026-12-13 h entry.
      - [x] PR review (PR #2913, merged).
- [x] Follow-up: opening a section tool from the `/research` tab strip records only `/research` under Recent (the
      palette records the section href). `RecordToolVisit` on the page could record the active tab's catalog href too.
      (Done in PR #2918, merged 2026-12-13.)

# Account data & tool integration (scheduled run, 2026-12-13 n, star section tools)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
The remaining tracker follow-ups are product or maintainer calls (direct messages, `history-wikipedia-summary.test.ts`,
YouTube Start clips, speech redos), so this run takes the dev-docs Known gap "a tool whose catalog href carries a query
(`/research?section=level`) can't be starred anywhere" (`debate-webview.mdx`, command palette stars). Six catalog tools
(Debater Level, AI Coach Mode, Laptop-less Debating, Coaching Programs, Team Calendar, Coach Materials) could not be
starred or recorded as recents, in the palette or in `user_settings`. No product call: the user-facing page already
said "can't be starred yet". (Tracker sync: #2910 has merged; no PRs were open.)

- [x] **Section tools can be starred** (branch `claude/gifted-babbage-dwr05b`, PR #2912, started 2026-12-13, merged 2026-12-13)
      - Goal: every `/tools` catalog entry, including the `?section=` ones, gets a palette star, lists under
        Favorites, syncs to `user_settings.favorite_tools`, and is recorded under Recent when opened from the palette.
      - Scope: `packages/debate-round/src/state/favoriteTools.ts` (`TOOL_HREF_PATTERN` takes one optional
        `?section=<slug>`); `palette-favorites.ts` doc comment.
      - Non-goals: other query shapes (a second param, `tab=`, a hash) stay refused; a header star on `/research`
        sections (that page has no `ToolPageHeader`); any schema change (the column already holds strings).
      - [x] Acceptance: `isValidToolHref` accepts `/research?section=programs` and still refuses `?section=`,
            uppercase, a second param, a hash, any other key; `/api/settings`' op validator (`normalizeFavoriteToolOpPatch`)
            accepts it and the column round-trips it; every catalog href is starrable; the palette stars Coaching
            Programs and lists it under Favorites.
      - [x] Tests: `debate-round/test/favoriteTools.test.ts` (3 accepted + 9 refused shapes, 2 op/column cases);
            `palette-favorites.test.ts` (section tools kept, every catalog href starrable, browse-row value);
            `global-command-palette-star.test.tsx` (the old "no star on Coaching Programs" case now stars it).
      - [x] Docs: `features/app-ui.mdx` (Star any tool), dev-docs `packages/debate-webview.mdx` (Known gaps replaced)
            and `database/app-schema.md` (`favorite_tools`).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31931 passed, 1 failed (2462 files passed, 1 failed, 4 skipped) — the one
            failure is `history-wikipedia-summary.test.ts`, pre-existing on master and tracked in the 2026-12-13 h
            entry. No lint script.
      - [x] PR review (PR #2912, merged).

# Account data & tool integration (scheduled run, 2026-12-13 m, rebuttal redos download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up "rebuttal redos (`rebuttal_redos`, student matched by email before they have an account) are still
in no download", carried since the 2026-12-06 d run. The product call ("which fields are the caller's", "does a
pre-account email match count") is settled the way the judge hire run settled its own: the file holds what the
Rebuttal Redos board (`loadRedoBoard`) already shows that person — everything they judge, and redos sent to them
(`assigned` / `submitted` / `reviewed`, by account or an unclaimed redo with their email, which the board claims on its
next read). Both people by display name only; never ids, emails, the round key or the recording key. (Tracker sync:
#2907 has merged; no PRs were open.)

- [x] **Rebuttal redos in the Practice Debates download** (branch `claude/gifted-babbage-g7wrwo`, PR #2910, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater's Practice Debates download, Download everything and the per-table export
        (`?export=sql&key=rebuttalRedos`) hold every Rebuttal Redo they judge or were sent.
      - Scope: new `apps/debate-web/lib/saved-data/saved-rebuttal-redos.ts` (`exportOwnRebuttalRedoRows`,
        `exportOwnRebuttalRedos`); `saved-data-items.ts` (Export all, `PRACTICE_DEBATES_PARTS`, per-table key);
        `saved-data-restore.ts` (skip with a reason).
      - Non-goals: restoring redos; the recordings themselves (R2 audio; the file says `hasAudio`); claiming unclaimed
        rows on export (read-only); direct messages.
      - [x] Acceptance: only the caller's redos are read; a debater's file leaves out unsent drafts and skipped redos;
            an unclaimed redo with the caller's email is included but not claimed (never for an anonymous account);
            no ids, emails, round keys or audio keys; oldest first, capped and flagged; a missing table reads as
            empty; the same list in all three files; Restore skips it and leaves live rows alone.
      - [x] Tests: new `saved-rebuttal-redos.test.ts` (13 cases); `settings-saved-data-sql-export-route.test.ts`
            (route by key), `settings-saved-data-practice-debates-export-route.test.ts`, `saved-data-items.test.ts`
            and `storage-key-coverage.test.ts` updated for the new key.
      - [x] Docs: `features/rounds.mdx` (Rebuttal Redos), `features/app-ui.mdx`, dev-docs `database/app-schema.md` and
            `packages/debate-webview.mdx` (shape, Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31914 passed, 1 failed (2462 files passed, 1 failed, 4 skipped) — the one
            failure is `history-wikipedia-summary.test.ts`, pre-existing on master and tracked in the 2026-12-13 h
            entry. No lint script.
      - [x] PR review (PR #2910, merged).
- [ ] Follow-up (product call, unchanged): direct messages (`direct_messages`) are in no download.

# Account data & tool integration (scheduled run, 2026-12-13 l, decrypt-docx test timeouts)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up "`decrypt-docx.test.ts` (\"decrypts with the correct password…\") is flaky", carried from the
2026-12-13 k run (and the 2026-12-13 b run before it). It ranks first: a red `bun run coverage` hides real failures
in the account-data work. No product call: the test is correct, only its time budget is too tight.
(Tracker sync: #2906 has merged; no PRs were open.)

- [x] **`decrypt-docx` tests get a timeout sized to the key derivation** (branch `claude/gifted-babbage-h9i7xr`, PR #2907, started 2026-12-13, merged 2026-12-13)
      - Goal: `bun run coverage` no longer passes or fails by machine load on `debate-editor`'s encrypted-.docx tests.
      - Scope: `packages/debate-editor/test/decrypt-docx.test.ts` only — one `PER_DERIVATION_TIMEOUT_MS` (15 s); the
        correct-password case (one derivation, had Vitest's 5 s default) gets 15 s; the wrong-password and determinism
        cases (two derivations each, had 20 s) get 30 s. The stray "slow under coverage" comment moves into the
        constant's note.
      - Non-goals: a cheaper fixture (the 100k-spin file is a real Word export; re-encrypting it with a lower spin
        count would stop testing what Word produces); the decrypt code itself; `history-wikipedia-summary.test.ts`
        (maintainer's call, tracked below).
      - [x] Acceptance: no case in the file relies on Vitest's 5 s default while running a key derivation; no test
            skipped or weakened (all 8 assertions unchanged).
      - [x] Tests: measured locally — correct password 5.0 s (was at the 5 s line), wrong password 7.2 s, determinism
            10.9 s (was 20 s budget for two derivations); 8/8 pass.
      - [x] Docs: none — test-only; no features or internals page describes the test's timeout.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31884 passed, 1 failed (2459 files passed, 1 failed, 4 skipped) —
            `decrypt-docx.test.ts` passes; the one failure is `history-wikipedia-summary.test.ts`, pre-existing on
            master and tracked below. No lint script.
      - [x] PR review (PR #2907, merged).

# Account data & tool integration (scheduled run, 2026-12-13 k, round-tool cross-links skip redirects)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up "`debate-round`'s `round/flow-tool-links.ts` still links Practice Drills as `/practice/drills`",
carried from the 2026-12-13 j run. No product call: the link should open the Drills tab itself, not the 308 to it.
(Tracker sync: #2897 has merged; no PRs were open.)

- [x] **Round-tool cross-links open the Drills tab directly** (branch `claude/gifted-babbage-v29o3y`, PR #2906, started 2026-12-13, merged 2026-12-13)
      - Goal: the "Other round tools" row (`FLOW_TOOL_LINKS`) on `/outline`, Outcomes and AI Coach links Practice
        Drills to `/practice/debates?section=drills`, and the Drills tab still hides its own entry.
      - Scope: `packages/debate-round/src/round/flow-tool-links.ts` (Practice Drills href);
        `packages/debate-webview/src/components/practice/PracticeDebates.tsx` (`currentHref` →
        `practiceDebatesHref("drills")`, the same string).
      - Non-goals: other `/practice/drills` references (recent-tools records, sidebar active matching, the redirect).
      - [x] Acceptance: no `FLOW_TOOL_LINKS` entry is a redirect-only address; Drills tab hides only its own entry and
            keeps Rebuttal Redos.
      - [x] Tests: `packages/debate-round/test/flowToolLinks.test.ts` (3 new; all 3 fail against the old href, checked);
            new `packages/debate-webview/test/components/practice/practice-drills-cross-links.test.tsx` (renders the
            Drills tab: own entry hidden, no `/practice/drills` link).
      - [x] Docs: dev-docs `packages/debate-round.mdx` ("Cloud library links": Known gap closed). No features page names
            this href.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31883 passed, 2 failed (2458 files passed, 2 failed, 4 skipped) — both
            pre-existing on master (checked on a detached `origin/master`): `history-wikipedia-summary.test.ts` and
            `debate-editor`'s `decrypt-docx.test.ts` (flaky: runs at ~5.0–5.2 s against Vitest's 5 s default timeout,
            passing or failing on master alike). No lint script.
      - [x] PR review (PR #2906, merged).

- [x] Follow-up (pre-existing, not caused by this run): `packages/debate-editor/test/decrypt-docx.test.ts` ("decrypts
      with the correct password to a valid .docx the importer reads") is flaky — the real ECMA-376 key derivation runs
      ~5 s, right at Vitest's default timeout, so it passes or fails by machine load (seen both ways on master). Give
      that one case an explicit timeout or a cheaper fixture (lower spin count) rather than skipping it.
      (Taken by the 2026-12-13 l run above.)

# Account data & tool integration (scheduled run, 2026-12-13 j, round library links skip redirects)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up "`debate-round`'s round library still defaults `customOpponentPersonaHref` (and
`practiceRoundHref`) to `/practice`, which redirects to `/practice/versus-ai`", carried from the 2026-12-13 i run. The
same block's `drillSetHref` (`/practice/drills`, a 308 to `/practice/debates?section=drills`) is the same defect and is
taken with it. No product call: each saved item should open the page that holds it, not a redirect to that page.
(Tracker sync: #2891 has merged; the one open PR, #2895, is a docs topbar change outside these lines.)

- [x] **Round library links open the tool page directly** (branch `claude/gifted-babbage-461moy`, PR #2897, started 2026-12-13, merged 2026-12-13)
      - Goal: every saved-work link `debate-round`'s cloud library builds by default (`buildRecentCloudItems`,
        `fetchRecentCloudItems`, `getSampleCloudLibraryItems`) points at a real page, never at an address
        `next.config.mjs` only 308-redirects.
      - Scope: `packages/debate-round/src/state/cloudLibrary.ts` defaults — `customOpponentPersonaHref` and
        `practiceRoundHref` → `/practice/versus-ai`; `drillSetHref` (both functions) →
        `/practice/debates?section=drills`.
      - Non-goals: `round/flow-tool-links.ts` (its `/practice/drills` href is also how the Drills tab hides its own
        cross-link, so it needs its own change); favorite-tools lists users already saved; the redirects themselves.
      - [x] Acceptance: personas and practice rounds link to `/practice/versus-ai`, drill sets (real and sample) to
            `/practice/debates?section=drills`; caller overrides still win; a guard test fails if any default is one of
            the redirect-only `/practice/*` addresses.
      - [x] Tests: `packages/debate-round/test/cloudLibrary.test.ts` — defaults updated; 2 new cases (no default of
            `buildRecentCloudItems` across all 21 kinds, nor of `getSampleCloudLibraryItems`, is a redirect-only
            `/practice/*` address). Against the old defaults 3 cases fail (checked); 59/59 pass with the fix.
      - [x] Docs: dev-docs `packages/debate-round.mdx` (new "Cloud library links" section, Known gaps). No features
            page names these links, so none changes.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31878 passed, 2 failed (2457 files passed, 2 failed, 4 skipped) — both
            pre-existing on master (checked by re-running with this change stashed): `history-wikipedia-summary.test.ts`
            and `site-footer.test.tsx` (follow-ups below). No lint script.
      - [x] PR review (PR #2897, merged).

- [x] Follow-up (pre-existing on master, not caused by this run): `debate-webview/test/components/layout/site-footer.test.tsx`
      ("closes with a Learn column") failed on master after the nav-label renames (#2893 / #2894). Fixed on master by
      #2896, which the conflict bot merged into this branch; it passes here now.
- [x] Follow-up (small): `debate-round`'s `round/flow-tool-links.ts` still links Practice Drills as `/practice/drills`
      (a 308 to `/practice/debates?section=drills`). Change it together with `PracticeDebates.tsx`'s
      `RoundToolsCrossLinks currentHref="/practice/drills"`, which relies on the same string to hide the Drills tab's
      own entry, and with `flowToolLinks.test.ts` / `round-tools-and-ai-parsing.coverage.test.tsx`.
      (Taken by the 2026-12-13 k run above.)

# Account data & tool integration (scheduled run, 2026-12-13 i, opponent personas in the Practice vs AI download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the last entry of `TOOLS_WITH_UNEXPORTED_SQL` (`/practice`, opponent personas), carried since the 2026-12-12
combined-downloads run ("`/practice` has no tool page with storage"). It does have one: `/practice` redirects to
`/practice/versus-ai` (`next.config.mjs`), whose Practice Round Simulator is where personas are built, and each persona
already opens there (`sqlToolItemHref`). So that page's header **Download** said it held everything the tool keeps
while leaving the personas out. No product call: personas are the caller's own rows, exported and restored by Export
all already. (Tracker sync: #2889 has merged; no PRs were open.)

- [x] **Opponent personas in the Practice vs AI download** (branch `claude/gifted-babbage-q7f07n`, PR #2891, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater's Practice vs AI header Download holds their custom opponent personas with their
        practice debates, and restores them through Restore.
      - Scope: `SAVED_SQL_TOOLS.customOpponentPersonas.href` → `/practice/versus-ai` (the page that makes them, not
        the redirect); `TOOL_SQL_BUNDLE_KEYS["/practice/versus-ai"]` gains `tables: ["customOpponentPersonas"]`;
        `TOOLS_WITH_UNEXPORTED_SQL` is left empty (kept as the guard for a future table).
      - Non-goals: the Coach Hub (`/coaching`, no synced collections, so no header Download); the round library's
        `customOpponentPersonaHref` default in `debate-round` (still `/practice`, which redirects); restore changes.
      - [x] Acceptance: the Practice vs AI link carries its collections, `kind=practiceRounds` and
            `table=customOpponentPersonas`; the file holds only the caller's personas and restores them; Settings →
            More saved work opens personas on `/practice/versus-ai`; the guard test fails if the table is dropped.
      - [x] Tests: `tool-data-export.test.ts` (1 new: the link's kinds and tables),
            `settings-saved-data-tool-export-route.test.ts` (1 new: the page's own link holds only the caller's personas
            and restores them). `saved-data-tool-storage.test.ts` already guards it: dropping the table from the bundle
            fails 2 cases (checked).
      - [x] Docs: `features/app-ui.mdx` (Download one tool's data), dev-docs `packages/debate-webview.mdx` (Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31871 passed, 1 failed (2458 files passed, 1 failed, 4 skipped) — the one
            failure is the pre-existing `history-wikipedia-summary.test.ts` follow-up below. No lint script.
      - [x] PR review (PR #2891, merged).
- [x] Follow-up (small, optional): `debate-round`'s round library still defaults `customOpponentPersonaHref` (and
      `practiceRoundHref`) to `/practice`, which redirects to `/practice/versus-ai`; point them at the page directly.
      (Taken by the 2026-12-13 j run above.)

# Account data & tool integration (scheduled run, 2026-12-13 h, judge hire requests download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the judge-hire half of the follow-up "rebuttal redos and judge hire requests (`judge_hire_requests`, organizer
and judge) are still in no download", carried since the 2026-12-12 h run. The product call ("which fields are the
caller's") is settled the way the practice challenges run settled its own: the file holds what the Judge Pool already
shows both people (`listHiresFor`) — the caller's side, both people by display name (judges are listed by name and a
request is a message between the two), tournament, weekend, offer, message, status, dates; never ids, emails or
pictures. (Tracker sync: #2887 has merged; no PRs were open.)

- [x] **Judge hire requests in the Practice Debates download** (branch `claude/gifted-babbage-wgqlfj`, PR #2889, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater's Practice Debates download, Download everything and the per-table export
        (`?export=sql&key=judgeHireRequests`) hold every Judge Pool hire request they sent or received.
      - Scope: new `apps/debate-web/lib/saved-data/saved-judge-hires.ts` (`exportOwnJudgeHireRows`,
        `exportOwnJudgeHires`, `isMissingJudgeHireTable`, `JUDGE_HIRE_REQUESTS_KEY`); `moreSavedWork.judgeHireRequests`
        in Export all and `exportOwnPracticeDebates` (`PRACTICE_DEBATES_PARTS`); `exportOwnSqlTool` serves the key;
        Restore skips it with a reason.
      - Non-goals: rebuttal redos (student matched by email before they have an account — still a product call);
        direct messages; restoring hire requests.
      - [x] Acceptance: only requests the caller sent or received; `role` is their side; both people by name, a gone
            account as "Deleted account" (as the page); no ids or emails; oldest first, capped, cut-off flagged; a
            missing table reads as empty; same list in all three files; Restore skips it and leaves live rows alone.
      - [x] Tests: new `saved-judge-hires.test.ts` (11 cases); `settings-saved-data-sql-export-route.test.ts` (route by
            key), `settings-saved-data-practice-debates-export-route.test.ts`, `saved-data-items.test.ts` and
            `storage-key-coverage.test.ts` updated for the new key.
      - [x] Docs: `features/team-collaboration.mdx`, `features/app-ui.mdx`, dev-docs `database/app-schema.md` and
            `packages/debate-webview.mdx` (shape, Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31881 passed, 1 failed (2458 files passed, 1 failed, 4 skipped) — the one
            failure is pre-existing on master (see follow-up below). No lint script.
      - [x] PR review (PR #2889, merged).
- [x] Follow-up (pre-existing on master, not caused by this run): `debate-help-docs/test/history-wikipedia-summary.test.ts`
      fails since master commit `f7783d7` edited `features/history.mdx` (the "Competitive debate in the United States"
      summary no longer sits between "## 2008 — Structured online debates" and "# Commit totals" as the test expects).
      Either restore the section's place or update the test — the maintainer's call, since the edit was deliberate.
      (Passes on master as of the 2026-12-13 q run's full coverage.)
- [x] Follow-up (product call, unchanged): rebuttal redos (`rebuttal_redos`, student matched by email before they have
      an account) are still in no download. (Taken by the 2026-12-13 m run above.)
- [ ] Follow-up (product call, unchanged): direct messages (`direct_messages`) are in no download.

# Account data & tool integration (scheduled run, 2026-12-13 g, referral program download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the follow-up "referral codes / referrals (`referral_codes`, `referrals`) are still in no download", carried since
the 2026-12-13 c run. The product call ("what of a referral belongs to the referrer") is settled the way the earlier runs
settled theirs: the file holds what the referral dialog (`ReferralDialog`, `GET /api/referrals`) already shows the
caller — code, link, credits earned, rewarded / pending friend *counts*, and the code the caller signed up with — never
which friends. Referral credits land in the File Market wallet, so it rides in the `fileMarket` part. (Tracker sync:
#2877, #2880, #2885 and #2886 have merged; no PRs were open.)

- [x] **Referral program in the file market download** (branch `claude/gifted-babbage-blf8fy`, PR #2887, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater's File Market download (and Download everything) also holds their Give $50, Get $50
        referral details.
      - Scope: `saved-file-market.ts` gains `readOwnReferral` and a `referral` field on `fileMarket` (`null` when there
        is none); `hasFileMarketData` counts it; Restore's message names referrals; `isMissingFileMarketTable` knows
        the referral tables (created on first use).
      - Non-goals: referred friends' identities; restoring referrals; minting a code on export; direct messages.
      - [x] Acceptance: only the caller's code, ledger and referral rows are read; friends appear as counts only; the
            link encodes the code; no code and no referrer → `referral: null`; exporting never inserts a
            `referral_codes` row; missing referral tables read as `null`; the list cap doesn't cut it.
      - [x] Tests: `saved-file-market.test.ts` (4 new: dialog contents and no friend names, null + never mints, link
            encoding under a cap, Restore / `hasFileMarketData`; missing-table case drops the referral tables too);
            `settings-saved-data-file-market-export-route.test.ts` shape updated.
      - [x] Docs: `features/research.mdx` (File Market Download), `features/app-ui.mdx`, dev-docs
            `packages/debate-webview.mdx` (Tool page downloads, Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` pass. `bun run coverage` (after
            `git submodule update --init`): 31870 passed, 0 failed (2458 files passed, 4 skipped). No lint script.
      - [x] PR review (PR #2887, merged).
- [ ] Follow-up (product call, unchanged): direct messages (`direct_messages`) are in no download.

# Account data & tool integration (scheduled run, 2026-12-13 f, restore publication details)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-13 e follow-up "Restore could write a document's `publication` back when its publisher is one the
restorer runs". No product call is left: the rule is the one **Edit details** already applies (`saveFileMetadata`: you
can only publish under a publisher you run). (Tracker sync: #2885 has merged; no PRs were open.)

- [x] **Restore publication details** (branch `claude/gifted-babbage-lapnf5`, PR #2886, started 2026-12-13, merged 2026-12-13)
      - Goal: restoring a documents download (or Download everything) brings each document's publication details back
        with it, so a debater's published files keep their research group, students, seasons, date and summary.
      - Scope: `saved-document-publications.ts` gains `restoreDocumentPublication` and `publisherSlugFromHref`;
        `restoreDoc` (`saved-data-restore.ts`) calls it for each document it creates.
      - Non-goals: re-linking a publisher the restorer doesn't run (it is left out, with a `skipped` line); writing
        details onto a document skipped as already in the account; restoring `documents.author`; referral codes.
      - [x] Acceptance: details pass `parseFileMetadata`; the publisher is linked only when its page link names a
            publisher the restorer runs (matched by slug and owner, never by id); otherwise the rest is written without
            it and the report says so; blank / missing details write nothing; invalid ones stay in the file with a
            report line; existing `document_metadata` is never overwritten; a database without the tables gets them.
      - [x] Tests: `saved-document-publications.test.ts` (7 new: slug parsing, own publisher, foreign / missing
            publisher, blank and invalid details, missing tables, Download everything → Restore round trip, report line).
      - [x] Docs: `features/research.mdx`, `features/app-ui.mdx`, dev-docs `packages/debate-webview.mdx` (Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31866 passed, 0 failed (2458 files passed, 4 skipped). No lint script.
      - [x] PR review (PR #2886, merged).
- [x] Follow-up: referral codes / referrals — taken by the 2026-12-13 g run above.

# Account data & tool integration (scheduled run, 2026-12-13 e, document publication details)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-13 d follow-up "publication details of the caller's own files (`document_metadata`) are linked to the
account through `documents` yet in no download". The product call is settled the way earlier runs settled theirs: the
file holds what the file's **Edit details** dialog already shows its owner — publisher (name and page link, never its
id), research group, students, seasons, publication date, summary. (Tracker sync: #2883 has merged; no PRs were open.)

- [x] **Publication details in the documents download** (branch `claude/gifted-babbage-app3pc`, PR #2885, started 2026-12-13, merged 2026-12-13)
      - Goal: every export of a signed-in debater's documents (one file, the Reason Editor / documents header download,
        Download everything) carries each document's publication details as `publication`.
      - Scope: new `apps/debate-web/lib/saved-data/saved-document-publications.ts` (`readOwnDocumentPublications`,
        `isMissingPublicationTable`, `hasPublicationDetails`); `selectExportDocs`'s `docs` case attaches it.
      - Non-goals: restoring publication details (re-publishing needs a publisher the restorer runs, which
        `saveFileMetadata` checks); `documents.author` (left out of the export for older D1s); referral codes.
      - [x] Acceptance: only documents the caller owns carry details; another account's never appear; a deleted
            publisher reads as `publisher: null`; all-blank rows and documents with no details carry no `publication`;
            a database without `document_metadata` / `research_publishers` exports as before.
      - [x] Tests: new `saved-document-publications.test.ts` (6 cases: own-only read, deleted publisher / blank row,
            missing table, wrapped missing-table errors, `hasPublicationDetails`, single / kind / Export all files).
      - [x] Docs: `features/research.mdx` (File Market publishers), `features/app-ui.mdx` (Reason Editor download),
            dev-docs `packages/debate-webview.mdx` (Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` pass. `bun run coverage` (after
            `git submodule update --init`): 31859 passed, 0 failed (2458 files passed, 4 skipped). No lint script.
      - [x] PR review (PR #2885, merged).
- [x] Follow-up: referral codes / referrals (`referral_codes`, `referrals`) are still in no download (carried over from
      the 2026-12-13 d run); needs a call on what of a referral belongs to the referrer.
- [x] Follow-up: Restore could write a document's `publication` back when its publisher is one the restorer runs —
      taken by the 2026-12-13 f run above.

# Account data & tool integration (scheduled run, 2026-12-13 d, research publishers download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the publishers half of the 2026-12-13 c follow-up "research publishers (`research_publishers` and their
subscriptions) … are SQL rows linked to the account in no download". The product call ("what of a subscription is the
subscriber's") is settled the way the file market run settled its own: the file holds what the publisher page already
shows the caller. An owner gets each publisher they run as its page shows it (name, page link, description, research
group, students, seasons, website, monthly price, live subscriber *count*, dates), never who subscribed; a subscriber
gets each publisher they subscribe to (name, page link, price paid, started, paid-through, whether it is live). Ledger
lines for `subscription` / `subscription_sale` now name the publisher (read from `ref`, which itself stays out).
Publishers belong to the File Market tool (`debate-file-market`), so they ride in the same `fileMarket` part and the
File Market header download stays the whole of that tool's data. (Tracker sync: #2880 has merged; no PRs were open.)

- [x] **Research publishers in the file market download** (branch `claude/gifted-babbage-dh66t9`, PR #2883, started 2026-12-13)
      - Goal: a signed-in debater's File Market download (and Download everything) also holds the research publishers
        they run and the publishers they subscribe to.
      - Scope: `apps/debate-web/lib/saved-data/saved-file-market.ts` gains `publishers` and `subscriptions` lists (oldest
        first, capped, a cut-off list flags `fileMarket`; a missing publisher table — they are created on first use —
        reads as nothing saved) and a `publisher` name on ledger lines; `hasFileMarketData` counts them; Restore's
        message names them.
      - Non-goals: `document_metadata` (publication details of the caller's own files — a follow-up for the documents
        download); referral codes / referrals; restoring publishers or subscriptions; direct messages.
      - [x] Acceptance: the file holds only publishers the caller owns and subscriptions the caller holds; never
            subscriber identities, ids, emails, pictures or `ref`; subscriber count matches the page (live only); a
            lapsed subscription is `active: false`; someone with none gets empty lists; a cut-off list is flagged;
            missing tables read as empty; Restore says the part stays in the file.
      - [x] Tests: `saved-file-market.test.ts` (3 new: publishers/subscriptions export, cap, ledger `ref` parsing; the
            missing-table, Restore and `hasFileMarketData` cases extended) and
            `settings-saved-data-file-market-export-route.test.ts` (publishers and subscriptions in the file).
      - [x] Docs: `features/research.mdx` (File Market), `features/app-ui.mdx`, dev-docs `packages/debate-webview.mdx`
            (shape, Known gaps), `TOOL_EXPORT_MODES` comment.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31853 passed, 0 failed (2457 files passed, 4 skipped). No lint script is
            configured.
      - [x] PR review (PR #2883, merged).
- [x] Follow-up: publication details of the caller's own files (`document_metadata`) — taken by the 2026-12-13 e run
      below.
- [x] Follow-up: referral codes / referrals (`referral_codes`, `referrals`) are still in no download — carried into the
      2026-12-13 e run's follow-ups above.

# Account data & tool integration (scheduled run, 2026-12-13 c, file market download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-13 b / 2026-12-12 f follow-up "the file market (`wallets`, purchases, listings) is the last SQL tool
page with no header download". The product call ("what of a sale belongs to the buyer") is settled the way the
contacts and practice challenges runs settled theirs: the file holds what the market already shows the caller. A
seller gets their listings (title, price, on sale, sales count, dates) but never who bought; a buyer gets their
purchases (title, seller display name, price paid, date); ledger lines carry kind, amount, date and listing title, never
`ref` (a Stripe session id or the buyer's account id). File contents stay out (the seller's own document, the buyer's
saved copy, both in the documents download). (Tracker sync: #2877 has merged; no PRs were open.)

- [x] **File market download** (branch `claude/gifted-babbage-4lsn7k`, PR #2880, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater can download their file market wallet, its ledger, the files they sell and the files
        they bought from the File Market header, and Download everything carries the same part.
      - Scope: new `apps/debate-web/lib/saved-data/saved-file-market.ts` (`exportOwnFileMarketRows`,
        `exportOwnFileMarket`, `hasFileMarketData`, `FILE_MARKET_KEY`): `{ wallet, transactions, listings, purchases }`,
        each list oldest first and capped (a cut-off list flags `fileMarket`), a missing table reads as nothing saved.
        `GET /api/settings/saved-data?export=fileMarket`; Export all's top-level `fileMarket`; Restore says balances and
        purchases stay in the file. `TOOL_EXPORT_MODES` links `/research/market`.
      - Non-goals: research publishers and subscriptions; referral codes/referrals; restoring money or purchases; direct
        messages (still a product call).
      - [x] Acceptance: signed in, the File Market header links `?export=fileMarket` as a `download`; the file holds
            only the caller's wallet, ledger, listings and purchases (never buyers, ids, emails, pictures, `ref` or file
            contents); someone who never used the market gets `wallet: null` and empty lists; a cut-off list is flagged;
            signed out, 401; Restore says the part stays in the file.
      - [x] Tests: new `saved-file-market.test.ts` (8), new `settings-saved-data-file-market-export-route.test.ts` (3);
            `tool-data-export.test.ts` and `tool-data-download-link.test.tsx` (1 new each, `/research/market` dropped from
            the "no download" lists), `storage-key-coverage.test.ts` (`fileMarket` as `NOT_LOCAL_STORAGE`). The
            predictions route test's `TOOL_EXPORT_MODES` case now covers `/research/market` too.
      - [x] Docs: `features/app-ui.mdx` (Download one tool's data), `features/research.mdx` (File Market), dev-docs
            `packages/debate-webview.mdx` ("Tool page downloads", Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script is configured.
      - [x] `bun run coverage` (after `git submodule update --init`): 31841 passed, 0 failed (2456 files passed, 4
            skipped).
      - [x] PR review (PR #2880, merged).
- [x] Follow-up: research publishers (`research_publishers` and their subscriptions) and referral codes / referrals are
      SQL rows linked to the account in no download; each needs a call on what of a subscription is the subscriber's.
- [ ] Follow-up (product call, unchanged): direct messages (`direct_messages`) are in no download.

# Account data & tool integration (scheduled run, 2026-12-13 b, contacts download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the contacts part of the 2026-12-07 i follow-up "contacts … and the file market still have no header download".
Contacts, requests, blocks and contact groups are SQL rows linked to the account, yet in no download, and the
`/contacts` header showed no **Download**. The product call ("what of a contact belongs in a file") is settled the way
the practice challenges run settled it: the file holds what the Contacts page already shows the caller (the other
account's name and email, as `ContactsPanel` lists them), never ids, pictures or presence. (Tracker sync: #2875 and
#2876 have merged; no PRs were open.)

- [x] **Contacts download** (branch `claude/gifted-babbage-lqaqxr`, PR #2877, started 2026-12-13, merged 2026-12-13)
      - Goal: a signed-in debater can download their contacts, pending requests, blocked accounts and contact groups
        from the Contacts header, and Download everything carries the same part.
      - Scope: new `apps/debate-web/lib/saved-data/saved-contacts.ts` (`exportOwnContactRows`, `exportOwnContacts`,
        `hasContactData`, `CONTACTS_KEY`): `{ contacts, requests, blocked, groups }`, each oldest first and capped (a
        cut-off part flags `contacts`), a missing table reads as nothing saved. `GET
        /api/settings/saved-data?export=contacts`; Export all's top-level `contacts`; Restore says contacts stay in
        the file. `TOOL_EXPORT_MODES` links `/contacts`.
      - Non-goals: direct messages (two accounts' words, needs a product call); organization teammates shown as
        contacts while an org is active (organization membership, not contacts rows); restoring contacts; the file
        market.
      - [x] Acceptance: signed in, the Contacts header links `?export=contacts` as a `download`; the file holds only
            the caller's rows (accepted either way, requests both ways with direction, blocks the caller made, groups
            the caller owns with member names and emails, never ids / pictures / presence); someone with nothing gets
            empty lists; a cut-off part is flagged; signed out, 401; Restore says contacts stay in the file.
      - [x] Tests: new `saved-contacts.test.ts` (8), new `settings-saved-data-contacts-export-route.test.ts` (3);
            `tool-data-export.test.ts` and `tool-data-download-link.test.tsx` (1 new each, `/contacts` dropped from the
            "no download" lists), `storage-key-coverage.test.ts` (`contacts` as `NOT_LOCAL_STORAGE`). The predictions
            route test's `TOOL_EXPORT_MODES` case now covers `/contacts` too.
      - [x] Docs: `features/app-ui.mdx` (Download one tool's data), `features/team-collaboration.mdx` (Contacts),
            dev-docs `packages/debate-webview.mdx` ("Tool page downloads", Known gaps), `database/app-schema.md`
            (`contacts`).
      - [x] Fixed on the way (own commit): master was red. The merge of master into #2875 (`43b306e`) kept #2876's side
            of each conflict, so `saved-topic-signups.ts` landed unwired — Export all, the Practice Debates file and
            `?export=sql&key=topicSignups|topicSquads` lacked the lists, Restore lost its skip, and
            `saved-topic-signups.test.ts` (4) and `storage-key-coverage.test.ts` failed. Re-applied `98fd5bd`'s wiring,
            test and doc lines next to the practice challenges ones.
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31826 passed, 1 failed (2453 files passed, 4 skipped). The one failure is
            `debate-editor/test/decrypt-docx.test.ts` "decrypts with the correct password…", a 5 s timeout on a
            CPU-bound decrypt (6.5 s here, also alone); untouched by this change and passing in the previous run. No
            lint script is configured.
      - [x] PR review (PR #2877, merged).
- [x] Follow-up (environment): `decrypt-docx.test.ts` "decrypts with the correct password…" can exceed Vitest's 5 s
      default on a slow runner; give that test its own timeout if it fails in CI too.
      (Taken by the 2026-12-13 l run.)
- [ ] Follow-up (product call): direct messages (`direct_messages`) are in no download; each row is one account's
      words to another, so a file needs a call on whether the caller gets both sides of a conversation.
- [x] Follow-up: the file market (`wallets`, purchases, listings) is now the last SQL tool page with no header download
      (the 2026-12-12 f follow-up) — done by PR #2880.

# Account data & tool integration (scheduled run, 2026-12-13, Practice Partners challenges)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the `practice_challenges` part of the 2026-12-12 h follow-up. A challenge names up to three accounts, which
needed a call on what is the caller's; this run settles it by holding the file to what the Practice Debates board
already shows the caller (`listChallengesFor`), so a download never reveals more than the page. (Tracker sync: #2873
has merged; #2875, open, owns topic sign-ups and squads; this run adds one key next to its lines in
`saved-data-items.ts` / `saved-data-restore.ts`, so whichever merges second has a one-line conflict to resolve.)

- [x] **Downloads carry your Practice Partners challenges** (branch `claude/gifted-babbage-l6cf3k`, PR #2876, started
      2026-12-13)
      - Goal: a signed-in debater's Practice Debates download and Download everything hold every practice challenge
        they sent, received or judge, as the board shows it to them.
      - Scope: new `apps/debate-web/lib/saved-data/saved-practice-challenges.ts` (`exportOwnPracticeChallengeRows`,
        `exportOwnPracticeChallenges`; caller in any seat, oldest first, capped with `moreSavedWorkTruncated`, a
        missing table reads as nothing saved). Rows carry `role`, status, display names (the other debater anonymous
        until accepted, as on the board), judge status, format, topic, message and times — never ids, emails,
        pictures or the webcam `room_id`. Export all, `exportOwnPracticeDebates` (`PRACTICE_DEBATES_PARTS`) and
        `?export=sql&key=practiceChallenges` serve it; Restore skips it with a reason.
      - Non-goals: a Settings "More saved work" row / Manage list; restoring challenges; rebuttal redos and judge hire
        requests (still need a product call); contacts; the file market.
      - [x] Acceptance: the list is in Export all, the Practice Debates file and the per-table export, identical and
            only the caller's; pending/declined/cancelled challenges keep the other debater anonymous; a cut-off list is
            flagged; someone in no challenge (or a database without the table) gets an empty list; Restore leaves live
            rows alone and says why.
      - [x] Tests: new `saved-practice-challenges.test.ts` (10); `settings-saved-data-sql-export-route.test.ts` (1
            new), `saved-data-items.test.ts` and `settings-saved-data-practice-debates-export-route.test.ts` (key lists),
            `storage-key-coverage.test.ts` (`practiceChallenges` classified as `NOT_LOCAL_STORAGE`).
      - [x] Docs: `features/app-ui.mdx`, `features/team-collaboration.mdx` (Practice Partners), dev-docs
            `database/app-schema.md` (`practice_challenges`), `packages/debate-webview.mdx` (Practice Debates file,
            Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31800 passed, 0 failed (2451 files passed, 4 skipped). No lint script is
            configured.
      - [x] Reviewed and merged (PR #2876).
- [x] Follow-up (product call, unchanged): rebuttal redos (`rebuttal_redos`, student matched by email before they have
      an account) and judge hire requests (`judge_hire_requests`, organizer and judge) are still in no download.
      (Judge hire requests: taken by the 2026-12-13 h run; rebuttal redos: the 2026-12-13 m run.)

# Account data & tool integration (scheduled run, 2026-12-12 h, Practice Debates download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the last open piece of the 2026-12-07 i follow-up "`/practice/debates` (several lists: online challenges, drill
sets, practice profiles, judge pool) still has no header download". PR #2869 put the practice profile and judge pool
listing in Download everything, so every list that page keeps in SQL now has an exporter; one file can hold all of
them. (Tracker sync: #2869, #2870 and #2871 have merged; no PRs were open.)

- [x] **Practice Debates downloads everything its tabs keep** (branch `claude/gifted-babbage-y0o9z9`, PR #2873,
      started 2026-12-12, merged 2026-12-12)
      - Goal: a signed-in debater can download their drill sets, online debates, topic notes, rebuttal drills, partner
        profile and judge pool listing from the Practice Debates header, as one file.
      - Scope: new `exportOwnPracticeDebates` and `PRACTICE_DEBATES_PARTS` in `saved-data-items.ts` (Export all's shape
        with only those lists, each identical to Export all's; owner-only; cut-off lists flagged). `GET
        /api/settings/saved-data?export=practiceDebates`. `TOOL_EXPORT_MODES` links `/practice/debates` (every tab).
        `saved-data-tool-storage.test.ts` fails if a SQL list of that page is left out of the file.
      - Non-goals: new exporters for `practice_challenges`, topic signups / squads, rebuttal redos or judge hire
        requests (in no download today, see follow-up); restoring anything but drill sets; contacts; the file market.
      - [x] Acceptance: signed in, the Practice Debates header links `?export=practiceDebates` as a `download`; the
            file holds only the caller's lists, matches Download everything's, flags cut-off lists, and someone with
            nothing saved still gets a file; signed out, 401; Restore brings the drill sets back and leaves the rest.
      - [x] Tests: new `saved-practice-debates.test.ts` (6: owner scope, parts, same as Export all, cut-off, empty,
            Restore), new `settings-saved-data-practice-debates-export-route.test.ts` (3), `tool-data-export.test.ts`
            (1 new, 1 updated), `tool-data-download-link.test.tsx` (1 new, 1 updated), `saved-data-tool-storage.test.ts`
            (accepts the mode only when it carries every SQL list of the page). The predictions route test's
            `TOOL_EXPORT_MODES` case now covers `/practice/debates` too.
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            ("Tool page downloads" and Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31775 passed, 0 failed (2447 files). No lint script is configured.
      - [x] Reviewed and merged (PR #2873).
- [ ] Follow-up: open practice challenges (`practice_challenges`), topic signups and squads (`topic_signups`,
      `topic_squads`, `topic_squad_members`), rebuttal redos (`rebuttal_redos`) and judge hire requests
      (`judge_hire_requests`) are user-linked rows in no download. (Topic signups and squads: the 2026-12-12 i entry.) Most involve two accounts per row, so each needs a
      call on which fields are the caller's (as online debates and rebuttal drills export only the caller's seat).

# Account data & tool integration (scheduled run, 2026-12-12 g, notifications download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the notifications part of the 2026-12-07 i follow-up "contacts, notifications, predictions, the file market and
`/practice/debates` still have no header download". Every account notification is a SQL row linked to the user, yet
`notifications` was in no download, and the `/notifications` header (a `ToolPageHeader`) showed no **Download**.
Contacts (blocks need a product call) and the file market (what of a sale is the buyer's) stay out. (Tracker sync:
#2870 has merged; #2869, open, owns `/practice/debates`, so this run stays out of its lines.)

- [x] **Notifications downloads your account notifications** (branch `claude/gifted-babbage-7aecro`, PR #2871, started
      2026-12-12, merged 2026-12-12 as `d51202aa`)
      - Goal: a signed-in user can download every notification their account has from the Notifications header, and
        Download everything holds the same list.
      - Scope: new `apps/debate-web/lib/saved-data/saved-notifications.ts` (`exportOwnNotificationRows`,
        `exportOwnNotifications`; owner-only, keyset pages oldest first, never `user_id`, hidden-by-switch types
        included; a missing table reads as nothing saved). `GET /api/settings/saved-data?export=notifications`; Export
        all gains a `notifications` list and a `notifications` entry in `truncated` when cut off. Restore never writes
        them back; a notifications-only file says so. `TOOL_EXPORT_MODES` links `/notifications`.
      - Non-goals: restoring notifications; browser-only prep-note notices; contacts; the file market;
        `/practice/debates` (#2869).
      - [x] Acceptance: signed in, the Notifications header links `?export=notifications` as a `download`; the file
            holds only the caller's notifications, flags a cut-off list, and someone with none still gets a file;
            signed out, 401; Download everything carries the same list; Restore of a notifications-only file answers
            "can't be restored".
      - [x] Tests: new `saved-notifications.test.ts` (8: owner scope and fields, empty, cap, same-second order, missing
            table and rethrow, the file, Export all, Restore), new
            `settings-saved-data-notifications-export-route.test.ts` (3), `tool-data-export.test.ts` (1 new, 1 updated;
            the predictions route test's `TOOL_EXPORT_MODES` case now covers `/notifications` too),
            `tool-data-download-link.test.tsx` (1 new: the header links it; "absent" case now uses `/practice/debates`),
            `storage-key-coverage.test.ts` (`notifications` classified as `NOT_LOCAL_STORAGE`).
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            ("Tool page downloads" and Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run coverage` (after
            `git submodule update --init`): 31751 passed, 0 failed (2444 files). No lint script is configured.
      - [x] Reviewed and merged (PR #2871).

# Account data & tool integration (scheduled run, 2026-12-12 f, prediction markets download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the predictions part of the 2026-12-07 i follow-up "contacts, notifications, predictions, the file market and
`/practice/debates` still have no header download; each needs an exporter first". Every bet is a SQL row linked to the
user, yet `prediction_wallets` / `prediction_bets` were in no download at all, while the user docs said to use
**Download everything** for predictions. (Tracker sync: #2868 has merged; #2869, open, owns the `/practice/debates`
slice and the Export all `moreSavedWork` lines, so this run adds predictions as their own top-level part and stays out
of those lines and of the 2026-12-12 d entry, which #2869 marks merged.)

- [x] **Prediction Markets downloads your points and bets** (branch `claude/gifted-babbage-0dpz0d`, PR #2870,
      started 2026-12-12, merged 2026-12-12 as `3ebf5c60`)
      - Goal: a signed-in bettor can download their play-money balance and every bet (market, pick, stake, payout) from
        the Prediction Markets header, and Download everything holds the same data.
      - Scope: new `apps/debate-web/lib/saved-data/saved-predictions.ts` (`exportOwnPredictionRows`,
        `exportOwnPredictions`; owner-only, keyset pages oldest first, each bet with its market's public fields and
        outcome label, never `user_id`; a missing table reads as nothing saved). `GET /api/settings/saved-data
        ?export=predictions`; Export all gains `predictions: { wallet, bets }` and a `predictions` entry in
        `truncated` when cut off. Restore never writes them back; a predictions-only file says so. `debate-webview`'s
        new `TOOL_EXPORT_MODES` links `/practice/predictions` → `?export=predictions`.
      - Non-goals: restoring bets or points (would mint points); the file-market `wallets` (usd) balance; contacts,
        notifications, the file market, `/practice/debates` (#2869).
      - [x] Acceptance: signed in, the Prediction Markets header links `?export=predictions` as a `download`; the file
            holds only the caller's wallet and bets, flags a cut-off list, and someone with nothing saved still gets a
            file; signed out, 401; Download everything carries the same part; Restore of a predictions-only file
            answers "can't be restored".
      - [x] Tests: new `saved-predictions.test.ts` (10: labels, owner scope, empty, cap across pages, same-second order,
            missing tables, the file, Export all, Restore, `hasPredictionData`), new
            `settings-saved-data-predictions-export-route.test.ts` (4, including every `TOOL_EXPORT_MODES` link answered
            by the route), `tool-data-export.test.ts` (1 new, 2 updated), `storage-key-coverage.test.ts` (`predictions`
            classified as `NOT_LOCAL_STORAGE`, like `onlineDebates`).
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), `features/ai-coach.mdx` (Prediction
            Markets: Good to know), dev-docs `packages/debate-webview.mdx` ("Tool page downloads" and Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script is configured.
      - [x] `bun run coverage` (after `git submodule update --init`): 31737 passed, 0 failed (2442 files).
      - [x] Reviewed and merged (PR #2870).
- [ ] Follow-up: the file market (`wallets`, purchases, listings) has no header download or Export all part; the usd
      bets in the predictions file debit that balance. Needs an exporter and a call on what of a sale belongs to the buyer.

# Account data & tool integration (scheduled run, 2026-12-12 d, round workspace download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the `/debate` half of the 2026-12-12 follow-up "the Reason Editor and `/debate` have a bundle link but no
`ToolPageHeader`, so nothing shows it". The call on where it fits: the Debate FIAT **start screen** header, which
already holds New flow / New round / All rounds and lists the flows and rounds the file holds. The open round's top
bar (`SpeechControlsTopBar`) is speech controls, so it stays out. (Tracker sync: #2867 has merged; no PRs were open.)

- [x] **The round workspace shows its whole-tool Download** (branch `claude/gifted-babbage-yb4htk`, PR #2868,
      started 2026-12-12, merged 2026-12-12 as `7c364826`)
      - Goal: a signed-in debater can download everything `/debate` keeps (saved flows and rounds in SQL, plus its
        synced collections: flow history, pinned debates, speech links, AI outcome responses, flow editor settings) in
        one click from the round workspace itself.
      - Scope: `debate-webview`'s `ViewerDebateFlowPage` appends `ToolDataDownloadLink` with
        `toolDataExportHref("/debate", "Debate FIAT")` to `DebateFlowPage`'s existing `startScreenActions` slot (after
        any the caller passes). `ToolDataDownloadLink` gains `size="sm"` (h-8) to match that header's buttons.
        `debate-round` is unchanged and never imports webview.
      - Non-goals: a Download in an open round's top bar; new exporters; changing the bundle.
      - [x] Acceptance: signed in, the start screen header links the bundle as a `download` (`export=tool`,
            `kind=flows&kind=rounds`, `name=Debate FIAT`); signed out, no link; caller-passed start screen actions keep
            their place before it; default-size links elsewhere are unchanged (h-9).
      - [x] Tests: `viewer-debate-flow-page.test.tsx` (3 new: shown signed in with the bundle link; hidden signed out;
            host actions first), `tool-data-download-link.test.tsx` (1 new: default vs `sm` size).
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            (Known gaps: both header-less bundles now say where they are shown).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run test` (after
            `git submodule update --init`): 31722 passed, 0 failed (2440 files). No lint script is configured.
      - [x] Reviewed and merged (PR #2868).

# Account data & tool integration (scheduled run, 2026-12-12 c, Reason Editor download)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the Reason Editor half of the 2026-12-12 follow-up "the Reason Editor and `/debate` have a bundle link but no
`ToolPageHeader`, so nothing shows it". The call on where it fits: the docs sidebar's **My Personal Documents**
header, which already holds New document / New folder / Upload, so every file action stays in one row.
(Tracker sync: #2865 and #2866 have merged; no PRs were open.)

- [x] **The Reason Editor shows its whole-tool Download** (branch `claude/gifted-babbage-0j6wlb`, PR #2867,
      started 2026-12-12, merged 2026-12-12 as `cf20012e`)
      - Goal: a signed-in writer can download everything the Reason Editor keeps (synced collections, documents, quick
        cards, flashcard decks, flashcards) in one click from the editor itself.
      - Scope: `ReasonSession` (`debate-reason-docs/src/session.tsx`) gains optional `accountExportHref`;
        `ReasonDocsSidebarPanels` renders it as a Download icon link (`a[data-tool-data-export]`) in the files header
        while signed in. `debate-webview`'s `ReasonDocsWithSession` passes
        `toolDataExportHref("/reason-editor", "Reason Editor")`, so reason-docs never imports webview.
      - Non-goals: `/debate` (its round workspace menu needs its own call); new exporters; changing the bundle.
      - [x] Acceptance: signed in, the files header links the bundle as a `download`; signed out, or with no link from
            the host, no icon; the link is exactly the Reason Editor bundle (`kind=docs`, the three tables, `name`).
      - [x] Tests: `sidebar-panels.test.tsx` (2 new: shown signed in; hidden signed out / no link),
            `small-providers-extra.test.tsx` (1 new: the provider passes the bundle link; 1 updated to `toMatchObject`).
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-reason-docs.mdx`
            (the session's `accountExportHref`) and `packages/debate-webview.mdx` (Known gap now only `/debate`).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. `bun run test` (after
            `git submodule update --init`): 31718 passed, 0 failed (2440 files). No lint script is configured.
      - [x] Reviewed and merged (PR #2867).

# Account data & tool integration (scheduled run, 2026-12-12 b, prefix-built stores)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the "every tool store reaches the user's account" rule (`storage-key-coverage.test.ts`, the audit the 2026-12-06 h
run made of the 2026-12-05 follow-up) and closes a hole in it. Stores whose keys are built from a `*_PREFIX` constant
(`CLIP_STORAGE_PREFIX + speechKey`, `` `${MANIFEST_PREFIX}${roundId}` ``) had no literal for the scan to read. Six
stores were never audited, including Select YouTube Start clips and video speech redos, which the user made and which
never leave the browser. (Tracker sync: #2617 has merged; #2865, the combined tool downloads, is open and owns the
saved-data export files, so this run stays out of them. #2577 was closed unmerged; its follow-up is covered by
dev-docs `setup/deploy.md` step 1.)

- [x] **The storage guard audits keys built from a `*_PREFIX` constant** (branch `claude/gifted-babbage-5qoeq7`,
      PR #2866, started 2026-12-12, merged 2026-12-12)
      - Goal: a new per-item browser store can't slip past the account-sync guard just because its key is built at run
        time; each one is synced, or listed with a reason.
      - Scope: `prefixStoreKeysIn` in `packages/debate-search-evidence/test/account-sync/storage-key-coverage.test.ts`.
        A `*_PREFIX = "…"` constant that builds a string (`PREFIX +`, `${PREFIX}`) in a file making Web Storage calls is
        audited as `prefix*`. It found six stores, now classified: `debate-round-recording-*` (SYNCED_ELSEWHERE: the
        manifest goes to R2 on the Join dialog's save), `debate-editor-zoom*` (DEVICE_LOCAL, EDITOR_ONLY),
        `debate-ai:flow-chart:*` / `debate-ai:page-flow-chart:*` (MIGRATED_LEGACY into the synced chart collections),
        `debate-youtube-speech-*` and `debate-videos:speech-redo:*` (AWAITING_DECISION, see follow-ups).
      - Non-goals: syncing the clips or redos (product calls below); following imports or other constant names.
      - [x] Acceptance: the guard fails on each of the six until it is classified, and passes once they are; a prefix
            that is only compared (`startsWith`) or sits in a file with no storage calls is not counted.
      - [x] Tests: the same file, 2 new cases (the prefix rule on a fixture, including both negatives; the codebase's
            clip, manifest and redo stores are audited), 16/16. Without the classifications, "classifies every *_KEY
            store" fails listing exactly the six keys.
      - [x] Docs: dev-docs `packages/debate-search-evidence.mdx` gets a new "Account sync coverage guard" section with
            Known gaps. The guard's stale pointer to the removed `internals/tool-data-sync.mdx` now points there.
            User-facing docs already say clips are saved in this browser (`features/rounds.mdx`).
      - [x] `bun run typecheck` and `bun run build` (4/4) pass. `bun run test` (after `git submodule update --init`):
            31698 passed, 0 failed (2440 files). No lint script is configured.
      - [x] Reviewed and merged (PR #2866).
- [ ] Follow-up (product call): sync **Select YouTube Start** clips (`debate-youtube-speech-*`,
      `youtube-speech-segments.ts`). They are keyed by speech name only, so the same speech in two rounds shares a clip.
      An `audio` source URL may play only in this browser. They need a round-scoped key and one array store (the
      `TOOL_RECORD_COLLECTIONS` shape) before they can join the generic sync.
- [ ] Follow-up (product call): sync video **speech redos** (`debate-videos:speech-redo:*`, `speech-redo.ts`). Each is a
      whole speech of HTML, capped at 40 per browser. Decide whether they belong in `saved_tool_records` (size) and
      whether a redo belongs to the reader or the shared video.
- [x] Follow-up closed: "`bun run test` needs `git submodule update --init` … worth a note in the dev-docs setup page"
      (2026-12-07 entry). Dev-docs `setup/deploy.md` step 1 now says it; PR #2577 was closed unmerged.

# Account data & tool integration (scheduled run, 2026-12-12, combined tool downloads)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-07 h follow-up "tools with SQL rows besides their synced collections have no header download".
The Reason Editor, the round workspace (`/debate`), Practice vs AI, AI Judge Decision, Prep (`/research` and the
pages sharing its collections), Coaching's outcome charts and the shared cards hub (best-card comments) keep their
main items, or a "More saved work" table, in SQL linked to the user, so their header showed no **Download**. One
request now builds a single file with the tool's synced collections, its work kinds and its tables.
(Tracker sync: #2617 has merged; #2866 merged into this branch from master.)

- [x] **Tools with SQL rows offer one header Download of everything they keep** (branch
      `claude/gifted-babbage-822bs7`, PR #2865, started 2026-12-12, merged 2026-12-12 as `93bd69bf`)
      - Goal: every tool page whose saved data is split between synced collections and SQL rows links one file holding
        all of it, so the header Download never holds only part of a tool's data.
      - Scope: `GET /api/settings/saved-data?export=tool` also takes repeated `kind=<ItemKind>` and
        `table=<SAVED_SQL_TOOLS key>` (new `exportOwnToolBundle` in `saved-data-items.ts`; 400 for any unknown key or an
        empty request). `debate-webview`'s new `TOOL_SQL_BUNDLE_KEYS` maps each such tool to its kinds and tables;
        `toolDataExportHref` adds them to the link (pages sharing a tool's collections get the same bundle).
      - Non-goals: contacts, notifications, predictions, the file market, `/practice/debates` (no exporter yet);
        opponent personas (`/practice` has no tool page with storage); topic notes and rebuttal drills (`/practice/debates`).
      - [x] Acceptance: signed in, those headers link one `download` with the tool's collections, kinds and tables; the
            file holds only the caller's rows, matches Export all's lists, flags cut-off lists and restores through
            `POST`; an unknown kind or table is a 400; a collection-only link is unchanged.
      - [x] Tests: `saved-data-items.test.ts` (`exportOwnToolBundle`, 4), `settings-saved-data-tool-export-route.test.ts`
            (3: kinds and tables with restore, 400s, kinds alone), `tool-data-export.test.ts` (4 replace the two "offers
            nothing" cases), `tool-data-download-link.test.tsx` (1 new, 1 updated), `saved-data-tool-storage.test.ts` (every
            SQL list a tool page owns must be in its link; bundles name only that page's lists). Dropping `learnCards` from
            the Reason Editor bundle fails 4 guard cases.
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            ("Tool page downloads" paragraph and Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (4/4) pass. No lint script is configured. `bun run test`
            (after `git submodule update --init`): 31712 passed, 0 failed, once a dev-doc phrase that tripped
            `removed-settings-sections.test.ts` was reworded (that file re-run: 95/95).
      - [x] Reviewed and merged (PR #2865).

- [x] Follow-up: the Reason Editor and `/debate` have a bundle link (`toolDataExportHref`) but no `ToolPageHeader`, so
      nothing shows it; mount `ToolDataDownloadLink` in their own menus (needs a call on where it fits in each editor).
      (Done: Reason Editor by PR #2867, `/debate` by PR #2868.)
- [ ] Follow-up (only if it grows): bundle links carry every collection key in the query string (Prep's is ~1 KB); a
      server-side tool key would keep them short.

# Account data & tool integration (scheduled run, 2026-12-07 i, work-kind downloads)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the Word Count / Speech Documents part of the 2026-12-07 h follow-up "SQL-only tools other than Standings
have no single-table export to link". Both tools keep exactly one SQL work kind (`saved_word_count_rounds`,
`saved_speech_send_log`) that Export all already writes, so their headers can offer the same list on its own.
(Tracker sync: #2595, #2596, #2597, #2601, #2602 and #2609 have merged; #2577 and #2608 are still open.)

- [x] **Word Count and Speech Documents offer a header Download** (branch `claude/gifted-babbage-2tt0ol`, PR #2617,
      started 2026-12-07, merged 2026-12-08 as `b7413b07`): new `exportOwnSavedKind` in `apps/debate-web/lib/saved-data/saved-data-items.ts` (Export all's
      per-kind loop moved into `collectKindDocs`, so both write identical lists) behind
      `GET /api/settings/saved-data?export=kind&kind=<ItemKind>` (400 for anything not in `ITEM_KINDS`). The file is
      `{ exportedAt, <kind>: [...], truncated, limitPerKind }`, which Restore already reads. `debate-webview`'s
      `TOOL_KIND_EXPORT_KEYS` maps `/word-count` → `wordCountRounds` and `/speech-documents` → `speeches`, and
      `toolDataExportHref` links them; `ToolDataDownloadLink` (already in both headers) shows it signed in.
      - [x] Acceptance: signed in, the Word Count and Speech Documents headers link their kind's export as a
            `download`; signed out, no link; the file holds only the caller's rows of that kind, newest first, matches
            Export all's list, flags a cut-off export, and restores through `POST`; an unknown or missing kind is a
            400; contacts, notifications, predictions, the file market and `/practice/debates` still get no link.
      - [x] Tests: new `apps/debate-web/lib/database/__tests__/settings-saved-data-kind-export-route.test.ts` (4),
            `saved-data-items.test.ts` (`exportOwnSavedKind`, 3), `tool-data-export.test.ts` (2 new, 1 updated),
            `tool-data-download-link.test.tsx` (1 new, 1 updated); `saved-data-tool-storage.test.ts` now accepts a
            `?export=kind` link only for a `SAVED_DATA_KINDS` entry of the same tool, fails when a linked tool owns a
            second SQL list, and checks each `TOOL_KIND_EXPORT_KEYS` entry. 9 of the cases fail without the source change.
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            ("Tool page downloads" paragraph; the stale "no link" Known gap replaced by what still has none).
      - [x] `bun run typecheck` (36/36) and `bun run build` (6/6) pass. No lint script is configured. `bun run test`:
            29 failed tests in 22 files (down from 31 in 24 on the last run), none in the changed files: the known
            missing `content/journal` / `ld-ethics.mdx` docs tests (app and help-docs), `workspace-imports` (PR #2608),
            rankings `profile-program-strength`, videos `team-label` and webview `readme-media`.
      - [x] Reviewed and merged (PR #2617).
- [ ] Follow-up: contacts, notifications, predictions, the file market and `/practice/debates` (several lists:
      online challenges, drill sets, practice profiles, judge pool) still have no header download; each needs an
      exporter (or a multi-list file) first, and contacts / blocks may need a product call on what belongs in a file.
      (Predictions: PR #2870; notifications: PR #2871; `/practice/debates`: Download everything by PR #2869, its header
      download in the 2026-12-12 h entry; contacts: the 2026-12-13 b entry. The file market remains.)

# Account data & tool integration (scheduled run, 2026-12-07 h, per-tool downloads)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-07 f follow-up "per-tool (`?export=tool`) and per-table (`?export=sql`) exports have no link".
Each tool page now offers its own download in its header, next to **Docs**. (PR #2591, entry "g", is in review on its own branch;
this run doesn't touch the files it changes.)

- [x] **Tool pages offer a Download of what they saved** (branch `claude/gifted-babbage-mdycis`, PR #2595, started
      2026-12-07, merged 2026-12-07 as `cd87af97`): `toolDataExportHref` in `packages/debate-webview/src/lib/tools/tool-data-export.ts`;
      `ToolPageHeader` mounts the new `ToolDataDownloadLink`, which shows only while signed in (published sync
      snapshot). A synced tool links `?export=tool` with every collection it owns plus `name`; Standings links
      `?export=sql&key=tournamentResults` (`TOOL_SQL_EXPORT_KEYS`). `GET /api/settings/saved-data?export=tool` now
      takes repeated `collection` params (`exportOwnToolCollections`, one file, a list per key, 400 if any key is
      unknown). Tools that also keep SQL rows (`TOOL_SQL_ALONGSIDE`, `TOOLS_WITH_UNEXPORTED_SQL`: Reason Editor,
      Prep, Coaching, outcome charts, Practice vs AI, AI Judge Decision, best-card comments) get no link, so a file
      never holds only part of a tool's data. Headers showing it: Argument Tree Outline, Flow Annotations, Speech
      Transcript Summaries, Leaderboard, Research Progress, Standings.
      - [x] Acceptance: signed in, those headers link the export as a `download`; signed out, no link (appears on
            sign-in without reload); no link for SQL-backed, derived or unknown tools; the multi-collection file
            restores through `POST`; an unknown key in the list is a 400.
      - [x] Tests: new `debate-webview/test/lib/tools/tool-data-export.test.ts` (8) and
            `test/components/tools/tool-data-download-link.test.tsx` (4); `saved-data-items.test.ts`
            (`exportOwnToolCollections`, 3); `settings-saved-data-tool-export-route.test.ts` (2); app
            `saved-data-tool-storage.test.ts` guard: no tool owning a `SAVED_DATA_KINDS` / `SAVED_SQL_TOOLS` entry gets a
            download that leaves those rows out (it caught `/coaching/outcomes` during this run).
      - [x] Docs: `features/app-ui.mdx` (Privacy: Download one tool's data), dev-docs `packages/debate-webview.mdx`
            (new "Tool page downloads" paragraph, Known gap replaced).
      - [x] `bun run typecheck` (36/36) and `bun run build` (6/6) pass. `bun run test`: 40 failed tests in 30 files,
            none in changed files: the known journal/docs, help-docs, videos sidebar / team label, admin dashboard
            (app and webview-admin), webview `routes` / dock menu / readme-media, topic picker, rankings
            `profile-program-strength` and `workspace-imports`. Five of the webview/videos files were re-run on the base
            commit: same 8 failures. No lint script is configured.
      - [x] Reviewed and merged (PR #2595).
- [ ] Follow-up: tools with SQL rows besides their synced collections (see `TOOLS_WITH_UNEXPORTED_SQL` /
      `TOOL_SQL_ALONGSIDE`) have no header download. (In progress, see the 2026-12-12 entry.) One file would need an export that mixes `toolRecords` with
      `moreSavedWork` tables and work kinds (documents, practice debates, judge decisions), which Restore already
      reads from Export all; needs the route to take both in one request.
- [ ] Follow-up: SQL-only tools other than Standings (Word Count, Speech Documents, contacts, notifications,
      predictions, `/practice/debates`) have no single-table export to link; Word Count and Speech Documents could
      reuse the work-kind export Export all already builds. (Word Count and Speech Documents: in progress, see the
      2026-12-07 i entry, merged as PR #2617; notifications, predictions and `/practice/debates` since got their own
      export modes, contacts in the 2026-12-13 b entry.)

# Account data & tool integration (scheduled run, 2026-12-07 h)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Since #2542 removed Settings → Saved to your account, saved word-count rounds, drill sets, judge decisions and
sent speeches (all SQL rows linked to the user, all with per-item deep links) showed up nowhere in the UI. The
`debate-webview` Known gap still said they "stay in Settings". This run makes them findable from the Ctrl/Cmd-K
palette's account-wide title search. The homepage strip is unchanged: the earlier call kept tool byproducts out of
"Continue where you left off", and that still holds. Open PRs #2595, #2597, #2602, #2604, #2605, #2607 and #2608
cover other slices; none touches the recent-work route or the palette's Saved work group.

- [x] **Find saved tool results from the Ctrl/Cmd-K palette** (branch `claude/gifted-babbage-5km9gv`, PR #2609, started
      2026-12-07, merged 2026-12-07 as `1aa5db19`): `recentWorkKindsFor(q)` in `apps/debate-web/lib/saved-data/saved-recent-work.ts` adds
      `SAVED_WORK_SEARCH_KINDS` (`wordCountRounds`, `drills`, `judgeDecisions`, `speeches`) to the four working-file
      kinds whenever `GET /api/settings/saved-data/recent` gets a non-blank `?q=`. `debate-webview`'s
      `recent-work.ts` accepts the four kinds (labels "Word count", "Drills", "Decision", "Sent speech", own icons)
      and adds `loadRecentWorkFeed` (`account: true` for any 2xx list). `GlobalCommandPalette` searches whenever the
      opening read answered as an account, not only when the newest five came back full.
      - [x] Acceptance: a typed query finds a judge decision, word-count round, drill set or sent speech by title and
            opens its deep link; working files sort first on a tie; the empty-box list and homepage strip stay
            docs/flows/rounds/vs AI; a signed-in reader with a short or empty newest list still gets the search;
            signed out or a failed opening read, no search request; other users' rows are never returned.
      - [x] Tests: `saved-recent-work.test.ts` (5 new: `recentWorkKindsFor`, tie order, newest list leaves tools out,
            search finds all four with deep links, other user excluded), `recent-work.test.ts` (labels, icons,
            `parseRecentWork`, `loadRecentWorkFeed`), `global-command-palette-saved-work.test.tsx` (3 cases replace
            "doesn't search when the newest list holds everything"), `continue-work.test.tsx` (its "unknown kind"
            example was `drills`, now `toolRecords`). 13 of the new/changed cases fail without the source change.
      - [x] Docs: `features/app-ui.mdx` (palette search), dev-docs `packages/debate-webview.mdx` (new paragraph;
            Known gaps reworded, plus a gap about in-memory filtering of derived titles).
      - [x] `bun run typecheck` (36/36) and `bun run build` (6/6) pass. No lint script is configured.
      - [x] `bun run test`: 31 failed tests in 24 files, the same count as on the base `72cc2285` (31), none in the
            changed files: the known journal/docs, help-docs, `workspace-imports` (PR #2608), `topic-picker` (PR #2607),
            rankings `profile-program-strength`, `team-label`, webview `routes` (`/org`, PR #2597) and `readme-media`.
      - [x] Reviewed and merged (PR #2609).
- [ ] Follow-up (product call): should the homepage strip or the palette's empty-box list ever show tool results
      (e.g. a judge decision saved in the last hour)? Today they're search-only.
- [ ] Follow-up (perf, only if it matters): the derived-title kinds are filtered in memory per search; a title
      column (or a capped scan) would bound the cost for a user with very many sent speeches.

# Account data & tool integration (scheduled run, 2026-12-07 g)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
The open follow-ups either need a product call (Restore UI, rebuttal redos, where account-wide actions live) or are
already open as PRs (#2595 per-tool export, #2596 admin tests, #2597 `/org` routes, #2598–#2600). This run takes the
"videos sidebar" / "dock menu" failures every run since 2026-12-06 has listed as pre-existing: they are one real
navigation bug, so a tool was linked wrong everywhere the app lists it. (Synced: PR #2586 has merged.)

- [x] **Topics & Statistics links `/topics` again in the sidebar, icon rail and dock menu** (branch
      `claude/gifted-babbage-aycybm`, PR #2601, started 2026-12-07, merged 2026-12-07 as `19bb52d1`): `f0a64651` moved the page to `/topics`, but the
      #2441 merge (`de4aa08f`) put back the old `{ href: "/practice/statistics" }` row in
      `VIDEOS_SECTION_DEBATE_LINKS` (`debate-videos` `sidebar-tool-sections.ts`). Every surface derived from it (the
      desktop Debates tree, the icon rail, the mobile dock menu) linked a 301 redirect, and on `/topics` the
      sidebar opened no section. The row is `/topics` again, with `/practice/statistics` and `/research/topics` as
      aliases so the old addresses still light it.
      - [x] Acceptance: the Debates row links `/topics`; `/topics` and both old addresses open the Debates section;
            the dock menu lists `/topics` under Debates; `VIDEO_REFERENCE_LINKS` and the tree agree again.
      - [x] Tests: new case in `debate-videos/test/sidebar-routes.test.ts` (fails without the fix); the stale
            `/practice/statistics` expectations in `sidebar-routes.test.ts` / `tool-nav-tree-sections.test.tsx` now
            say `/topics`. Fixes 4 failing tests: `sidebar-active-section`, `sidebar-video-links`,
            `lectures-sidebar-shell` (`debate-videos`) and `dock-menu-sections` (`debate-webview`).
      - [x] Docs: none needed; the help docs already say `/topics` (from `f0a64651`).
      - [x] `bun run typecheck` and `bun run build` pass. `bun run test`: 36 failed tests in 26 files (down from 28),
            none in the changed files: the known journal/docs, help-docs, `workspace-imports`, rankings
            `profile-program-strength`, webview `routes` (`/org`, PR #2597) / `readme-media`, `admin-dashboard`
            (PR #2596), `team-label` (below), and `debate-round-practice-ai` `topic-picker` (a well-known resolution
            missing from `TOPIC_CATALOG`, catalog data; not navigation). No lint script is configured.
      - [x] Reviewed and merged (PR #2601).
- [ ] Follow-up (pre-existing on master): `debate-videos/test/team-label.test.tsx` "lists the team's stats for the
      tooltip" fails on master (expects `"60% / 55.5%"`, gets `"60% / 56%"`: the win-rate rounding changed or
      the test is stale); unrelated to navigation, needs the owner of the rank badge to say which is intended.

# Account data & tool integration (scheduled run, 2026-12-07 f)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
PR #2542 merged and removed Settings → Saved to your account, which also took away the only links to the account
exports (`GET /api/settings/saved-data?export=all|settings`). This run puts the two account-wide downloads in
Settings → Privacy, next to the deletion request form. It doesn't bring back counts, Manage, per-tool exports or
Restore. (Tracker sync: the Manage-link follow-ups below are obsolete now that #2542 removed those lists; the
`JudgeDecisionPanel` / `storage-key-coverage` follow-ups were done by #2552 / #2559; the submodule note is open as
PR #2577.)

- [x] **Download your data from Settings → Privacy** (branch `claude/gifted-babbage-i10tat`, PR #2586, started 2026-12-07, merged 2026-12-07 as `5a59d503`):
      `DataDownloadBox` in `packages/debate-webview/src/components/settings/sections/PrivacySettingsSection.tsx`
      lists `DATA_EXPORT_LINKS`, which are `download` links to **Download everything** (`?export=all`) and **Download
      settings only** (`?export=settings`). `EditorSettingsPanel` passes `signedIn`; signed out, the box only links
      to sign in. The settings search matches "download" / "export" to the Privacy tab.
      - [x] Acceptance: signed in, both links are shown and point at the existing exports; signed out, there's no
            link, just a sign-in prompt; the box sits between the privacy policy and the deletion request; the
            section makes no fetch of its own.
      - [x] Tests: new `debate-webview/test/components/settings/privacy-data-download.test.tsx` (6),
            `editor-settings-panel-extra.test.tsx` (`signedIn` / `accountName` passed, 1 new case),
            `settings-search.test.ts`.
      - [x] Docs: `features/app-ui.mdx` (Privacy), dev-docs `packages/debate-webview.mdx` (new paragraph + Known gaps).
      - [x] `bun run typecheck` (35/35) and `bun run build` (6/6) pass. `bun run test`: 35 failed tests in 28 files,
            none in the changed files: the known journal/docs (`content/journal`, `ld-ethics.mdx` missing), help-docs,
            videos sidebar, webview `routes` / dock menu / readme-media, `workspace-imports` and two rankings tests
            (`package-exports`, `profile-program-strength`). No lint script is configured.
      - [x] CI Vitest on the PR (merged with master `ab8eeb5`): 38 failed in 29 files. That's the list above plus
            `debate-webview/test/components/admin/admin-dashboard.test.tsx` (3 tests), which fails on master too: the admin
            code and tests are identical there, and this diff doesn't touch them. CI's Workers Builds is red on every open
            PR, including docs-only #2577.
      - [x] Reviewed and merged (PR #2586).
- [x] Follow-up (done by PR #2602, merged 2026-12-07: Settings → Privacy → Restore): no Restore UI since #2542, although `POST /api/settings/saved-data` still
      reads an export back (fill-only). It needs a decision on where account-wide actions live, the same open question
      as the 2026-12-06 f follow-up.
- [x] Follow-up (done by PR #2596, merged 2026-12-07): `admin-dashboard.test.tsx` expects the "Accounts, videos, the debate card
      library and imports" intro, the "Moderation" heading and the "YouTube channel sync" label, but the dashboard no longer
      renders any of them. The tests need updating to the current admin layout, or the copy needs restoring.
- [x] Follow-up (per-tool part done by PR #2595, merged 2026-12-07; SQL tools tracked in the 2026-12-07 h / i entries): per-tool (`?export=tool`) and per-table (`?export=sql`) exports have no link. A tool page could
      offer its own export from `ToolPageHeader`, which needs a design call on where that sits.

# Account data & tool integration (scheduled run, 2026-12-07 e)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the `storage-key-coverage` failure that every run since a16ff3b has listed as pre-existing. That test is the
guard that every tool store reaches the user's account, so while it was red it couldn't flag a new browser-only store.
PR #2542 (removes Settings → Saved to your account) is still open, so this run doesn't touch the Settings UI.

- [x] **Account-sync audit passes again** (branch `claude/gifted-babbage-p41l99`, PR #2559, started 2026-12-07, merged 2026-12-07 as `9a6e53ee8`): the scan
      flagged `onlineDebates`, but that string is `ONLINE_DEBATES_KEY` in
      `apps/debate-web/lib/saved-data/saved-online-debates.ts`. It is the Saved to your account work kind (Manage
      route / Export all key) for Online Challenges rows in the D1 `debate_challenges` table, not a `localStorage`
      store. Now listed in `NOT_LOCAL_STORAGE` with that reason, next to its siblings `rebuttalDrills` / `topicNotes`.
      - [x] Acceptance: `storage-key-coverage.test.ts` passes, and the guard still fails for the next unclassified
            store. No real browser-only store was found, so no tool needed new SQL sync.
      - [x] Tests: `packages/debate-search-evidence/test/account-sync/` passes 23 files / 482 tests (1 failed before).
      - [x] Docs: none needed (test classification only, no behaviour change).
      - [x] `bun run typecheck` (33/33) and `bun run build` (5/5) pass. `bun run test`: 32 failed tests in 25 files,
            down from 33 in 26. The rest are the known journal/docs, help-docs, videos sidebar, `routes`, dock menu,
            readme-media and `workspace-imports` failures.
      - [x] Reviewed and merged (PR #2559). Workers Builds and the tournaments typecheck (fix open as #2557) were red on
            master at the time, not from this diff.

# Account data & tool integration (scheduled run, 2026-12-07 d)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the judge-decision / sent-speech follow-up from the 2026-12-07 c run (PR #2536, tracked in PR #2539). Both
stores turned out to have their own SQL-backed account merge (`useJudgeDecisions`, `useSpeechSendLogSync`), not the
shared tool-record pull, so each hook now reports `settled` like `useWordCountRounds`. Synced: #2536 and #2537 have
merged (#2538 / #2539 mark them); PR #2542 removes Settings → Saved to your account, so the Manage-link follow-up
stays on hold; PR #2546 (shared playlists) is in review.

- [x] **Judge-decision and sent-speech deep links wait for the account merge** (branch
      `claude/gifted-babbage-p8vjob`, PR #2552, started 2026-12-07, merged 2026-12-07 as `de1537448`): `useJudgeDecisions` and `useSpeechSendLogSync` return
      `settled`. `JudgeDecisionPanel` (`?decision=`) now uses `useLinkedItem(param, ids, settled)`;
      `SpeechSendLogPanel` (`?entry=`) reads `settled` directly. While the merge runs the note says "Looking for the
      linked … in your account…", then "isn't on this device or in your account" (signed in) or "your account couldn't
      be checked (signed out or offline)".
      - [x] Acceptance: an id the merge brings in never shows the "not here" note and is outlined once adopted; an id
            nowhere shows it only after the merge; signed out / failed merge says the account wasn't checked; an item
            already on the device is outlined without waiting; no note without the param.
      - [x] Tests: new `debate-practice-drills/test/JudgeDecisionPanel.account-merge.test.tsx` (6) and
            `debate-webview/test/routes/speech-documents/speech-send-log-account-merge.test.tsx` (5), 2 `settled` cases
            each in `useJudgeDecisions.test.tsx` / `useSpeechSendLogSync.test.tsx` (12 of the 15 fail without the
            change); two panel-test mocks gain `settled: true`.
      - [x] Docs: dev-docs `packages/debate-practice-drills.mdx` (Known gap replaced) and `packages/debate-webview.mdx`
            (new "Sent-speech deep links"), `features/rounds.mdx`, `features/flow.mdx`.
      - [x] `bun run typecheck` (33/33) and `bun run build` (5/5) pass. `bun run test`: 33 failed tests in 26 files,
            none in `debate-practice-drills` or the Speech Documents tests — the known journal/docs, help-docs,
            videos sidebar, `routes`, dock menu, readme-media and `storage-key-coverage` failures (the 18 docs files fail
            identically with the base commit's docs).
      - [x] Reviewed and merged (PR #2552). Workers Builds was red on every open PR at the time, not from this diff.

# Account data & tool integration (scheduled run, 2026-12-07 b)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the SQL-tool part of the 2026-12-06 i follow-up: SQL-table tools get no Manage link. (Synced the tracker:
PR #2528 merged 2026-12-07; PR #2536 (merged, see the 2026-12-07 c entry) took the outcome-chart / flow-summaries follow-up; the `getDebate` follow-up
is closed as not needed, see that entry.)

- [x] **SQL tools link to their Saved to your account list** (branch `claude/gifted-babbage-73ep3p`, PR #2537, started
      2026-12-07, merged 2026-12-07 as `90ba47ea5`): `TOOL_SQL_MANAGE_TARGETS` + `toolManageHref` in
      `packages/debate-webview/src/lib/tools/tool-storage-overview.ts`. Signed in, "Where each tool saves" shows
      **Manage** for the Reason Editor (`items:docs`), Word Count (`items:wordCountRounds`), Practice vs AI
      (`items:practiceRounds`), AI Judge Decision (`items:judgeDecisions`), Speech Documents (`items:speeches`) and
      Standings (`more:tournamentResults`). A tool's main SQL list wins over its synced collections; single-collection
      synced tools keep `tools:<collection>`.
      - [x] Acceptance: each listed tool links its list while signed in; nothing signed out; `/debate`,
            `/practice/debates`, contacts and notifications (several lists / no list) get none; a target is only used
            for a tool the storage map backs with SQL.
      - [x] Tests: `tool-storage-overview.test.ts` (4 new cases, 1 updated); app `saved-data-tool-storage.test.ts`
            checks every target's key exists in `SAVED_DATA_KINDS` / `SAVED_SQL_TOOLS` for the same tool, and that
            every single-list work kind in the catalog has a target (4 fail without the change).
      - [x] Docs: `features/app-ui.mdx`, dev-docs `packages/debate-webview.mdx` (Known gap narrowed).
      - [x] `bun run typecheck` (33/33) and `bun run build` pass. `bun run test`: 33 failed tests in 26 files, none in
            the changed files — the pre-existing journal-content, docs, videos sidebar, routes, readme-media and
            `storage-key-coverage` failures (spot-checked two on the base commit: same failures).
      - [x] Reviewed and merged (PR #2537). Workers Builds and Vitest were red on the PR and on `master` alike.
- [x] Follow-up (obsolete, closed 2026-12-07 f: PR #2542 removed the Manage lists): multi-collection tools (Prep, the video library,
      Coaching) and SQL items across several lists (`/debate` flows + rounds, `/practice/debates`) still get no
      Manage link; needs either a per-tool "primary list" choice (product call) or opening several lists at once.

# Account data & tool integration (scheduled run, 2026-12-07 c)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-07 follow-up below: the outcome-chart and flow-summary deep links had no "first pull finished"
signal from the shared tool-record sync. (Ran alongside the 2026-12-07 b run above; this entry was dropped when
master was merged into the branch and is restored here.)

- [x] **Outcome-chart and flow-summary deep links wait for the account pull** (branch `claude/gifted-babbage-zkcsge`,
      PR #2536, started 2026-12-07, merged 2026-12-07 as `0eb6b0818`): new framework-free
      `debate-search-evidence/src/account-sync/tool-record-pull-state.ts` (`"pending" | "checked" | "unchecked"` per
      collection, idle reads `"unchecked"`); `debate-webview`'s `useToolRecordSync` reports to it (pending while the
      session loads and during the first merge, one report per collection from `hydrateToolRecords`' `synced`,
      checked when the tab merged within the TTL, reset on sign-out / unmount, a re-sync keeps the first answers).
      `debate-practice-drills`' new `useToolRecordPullStatus` feeds `useLinkedItem`'s `settled` in
      `VulnerabilityChartsPanel` (`vulnerabilityReports`) and `FlowSummariesPanel` (`flowSummaries`): "Looking for …
      in your account…" while pending, then "not on this device or in your account" or "your account couldn't be
      checked". The summary form is prefilled only once settled.
      - [x] Acceptance: a record the pull brings in never shows the "not here" note; a record nowhere shows it only
            after its own collection is pulled; failed pull / signed out says the account wasn't checked; a record
            already on the device is outlined without waiting; panels with no sync running behave as before.
      - [x] Tests: new `debate-practice-drills/test/deep-link-tool-record-pull.test.tsx` (11; 10 fail without the
            fix), new `debate-search-evidence/test/account-sync/tool-record-pull-state.test.ts` (6), 8 new cases in
            `debate-webview/test/lib/hooks/useToolRecordSync.test.tsx`.
      - [x] Docs: dev-docs `packages/debate-practice-drills.mdx` (Known gap replaced), `packages/debate-webview.mdx`,
            `features/ai-coach.mdx`, `features/flow.mdx`; `.claude/packages/debate-search-evidence/CLAUDE.md`.
      - [x] `bun run typecheck` (33/33) and `bun run build` (5/5) pass. CI's Vitest failures (26 files) are the same
            list as on the base `82389cd`, and Workers Builds is red there too.
      - [x] Reviewed and merged (PR #2536).
- [x] Follow-up (done by PR #2552, see the 2026-12-07 d entry): `JudgeDecisionPanel`'s deep link (`debate-practice-drills`) and `SpeechSendLogPanel`
      (`debate-webview`) still say "may still be syncing" before the sync settles; each can read
      `useToolRecordPullStatus` / `tool-record-pull-state` the same way.
- [x] Follow-up (done by PR #2559, see the 2026-12-07 e entry): `storage-key-coverage.test.ts` fails on `onlineDebates`, which isn't
      classified as synced or device-local; needs an owner's call on where that store belongs.

# Account data & tool integration (scheduled run, 2026-12-07)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the rest of the 2026-12-06 n follow-up ("note before the merge settles") for this package's own merges;
PR #2528 has `CoachMaterialsPanel`, and PR #2529 the deleted-doc follow-up.

- [x] **Practice-rounds deep links wait for the account merge** (branch `claude/gifted-babbage-sczgcj`, PR #2532,
      started 2026-12-07, merged 2026-12-07 as `9f9285209`): `useDrillSets`, `useWordCountRounds` and `useCustomOpponentPersonaLibrary` return
      `settled`; `debate-practice-drills`' `useLinkedItem(param, ids, settled)` adds `pending`. `DrillSetsPanel`
      (`?drillSet=`), `WordCountRoundsPanel` (`?round=`) and the persona library (`?personaEntry=`) say "Looking for
      the linked … in your account…" while pending, and the final note says whether the account was checked.
      - [x] Acceptance: an id the merge brings in never flashes the missing note; an id nowhere shows the note only
            after the merge; signed-out/failed merge says the account wasn't checked; panels with no merge unchanged.
      - [x] Tests: `test/deep-link-account-merge.test.tsx` (12; 9 fail without the fix), `test/useLinkedItem.settled.test.tsx`
            (5; 5 fail without the fix).
      - [x] Docs: dev-docs `packages/debate-practice-drills.mdx` (new section + Known gap), `features/rounds.mdx`,
            `features/tournaments-debaters.mdx`.
      - [x] `bun run typecheck` (33/33, after importing the missing `PLAYLIST_ID_MAX` in `saved-tool-record-items.test.ts`)
            and `bun run build` (5/5) pass; `bun run test` has 31 failing files, none in `debate-practice-drills`
            (missing `content/journal` and `ld-ethics.mdx`, rankings, videos sidebar, webview — tracked below).
      - [x] Reviewed and merged (PR #2532). This entry was lost in the merge and is restored here.
- [x] Follow-up (done by PR #2536, see the 2026-12-07 c entry): `VulnerabilityChartsPanel` (`?outcomeRound=`) and `FlowSummariesPanel` (`/summaries?round=`) still
      show their note before the shared tool-record sync (`debate-search-evidence` `account-sync`) settles — it has
      no completion signal a panel can read. Needs that sync to expose a "first pull finished" event or promise.
- [x] Follow-up (PR #2577 closed unmerged; covered by dev-docs `setup/deploy.md` step 1, see the 2026-12-12 b entry): `bun run test` needs `git submodule update --init` (`packages/debate-rankings-sync-data`), else
      ~280 more files fail to resolve `debate-rankings` imports; worth a note in the dev-docs setup page.

# Account data & tool integration (scheduled run, 2026-12-06 o)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the first part of PR #2522's follow-up: the dev-docs `debate-speech-writer` Known gap "the 'not on this device'
note shows before the account merge settles" for coach materials. (Also synced: PR #2522 has merged.)

- [x] **Coach material deep links wait for the account merge** (branch `claude/gifted-babbage-3wle3f`, PR #2528,
      merged 2026-12-07):
      `CoachMaterialsPanel` uses `useCoachMaterialsSync`'s existing `ready` / `synced` flags. While the one-time
      merge runs, a `?material=<id>` that isn't here yet shows "Looking for the linked material in your account…";
      after it settles the note says the material isn't on this device or in your account, or that the account
      couldn't be checked (signed out / offline). A material already on the device is outlined without waiting.
      - [x] Acceptance: an id the merge brings in never shows the "not here" note; an id nowhere shows it only after
            the merge; signed-out / failed merge says the account wasn't checked.
      - [x] Tests: four "while the account merge runs" cases in `CoachMaterialsPanel.deep-link.test.tsx` (3 of them,
            plus the updated signed-out case, fail without the fix).
      - [x] Docs: dev-docs `packages/debate-speech-writer.mdx` (Known gap removed), `features/ai-coach.mdx`.
      - [x] `bun run build` (5/5) and `turbo typecheck --filter=@debate-ai/speech-writer` (5/5) pass. The full
            `bun run typecheck` / `bun run test` fail in this checkout only because the
            `packages/debate-rankings-sync-data` git submodule isn't initialized (every typecheck error is a missing
            `debate-rankings-sync-data/config/*.json` import); no failure is in `debate-speech-writer`.
      - [x] Reviewed and merged (PR #2528).
- [x] Follow-up (done by PRs #2532 / #2536): the outcome-chart (`VulnerabilityChartsPanel`) and
      practice-rounds deep links in `debate-practice-drills` keep their own `useLinkedItem` copy without
      `settled` / `pending`; each needs its sync hook to expose `settled` and the hook copy to take it, as
      `debate-round`'s does.
      Drill sets, word-count rounds and the persona library are done by the 2026-12-07 run (PR #2532, merged); the
      outcome chart and flow summaries remain (see that run's follow-up).
- [ ] Follow-up (environment, not caused by this run): the repo has no `bun.lock`, so a fresh `bun install` picks
      up whatever was published last. On 2026-12-06 `radix-ui@1.8.3` was partly published (its `@radix-ui/*`
      deps 404'd) and installs failed; this run installed with `minimumReleaseAge` in `~/.bunfig.toml` (outside
      the repo). Committing a lockfile or a `minimumReleaseAge` in a repo `bunfig.toml` needs a maintainer call.

# Account data & tool integration (scheduled run, 2026-12-06 i)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
At the time, every open follow-up was either taken by an open PR (#2504, #2510) or waiting on a product/design call (rebuttal
redos ownership, Restore rules for shared records, where account-wide actions live, the forum reply layout). This run
takes a new slice of "surface tools in the UI": a tool's storage row had no path to the records it keeps in the account.

- [x] **Open one Saved to your account Manage list from a link** (branch `claude/gifted-babbage-gv344y`, PR #2511,
      merged 2026-12-06 as `8ef95b701`):
      new `packages/debate-webview/src/lib/settings/saved-data-manage-link.ts` builds/parses
      `/settings?manage=<items|more|tools>:<key>#saved-data` (a bare key = a work kind; malformed keys build the plain
      `#saved-data` link). `EditorSettingsPanel` passes `?manage=` to `SavedDataSection`, which opens that list once
      the counts load (`hasSavedDataManageList`), scrolls to it, applies each value once, and says "Nothing from that
      tool is saved to your account yet." for an empty/unknown target. "Where each tool saves" (`ToolStorageList`)
      shows a **Manage** link for a signed-in tool backed by exactly one synced collection (`row.manageHref` from
      `buildToolStorageOverview`).
      - [x] Acceptance: each section opens from its link; empty, unknown, malformed or unknown-section targets open
            nothing and show the note; no `manage` → no list opens; Manage links only signed in, only for
            single-collection synced tools (none for multi-collection or SQL tools).
      - [x] Tests: new `test/lib/settings/saved-data-manage-link.test.ts`; `saved-data-section.test.tsx`
            (`?manage=` deep link, `hasSavedDataManageList`), `tool-storage-overview.test.ts`,
            `tool-storage-list.test.tsx` (all in `packages/debate-webview`).
      - [x] Docs: `features/app-ui.mdx` (Saved to your account), dev-docs `packages/debate-webview.mdx` (new
            "Opening one Manage list from a link" with Known gaps).
      - [x] Verified: the affected webview Vitest files (304/304) and `bun run build` pass. CI's 30 failing test files
            and the Workers build failure are the same on `master`.
      - [x] Reviewed and merged (PR #2511). The tracker entry was lost in the branch's master merge (34f48e16) and is
            restored here.
- [x] Follow-up (obsolete since PR #2542 removed the Manage lists; see the 2026-12-07 f per-tool export follow-up): tool pages (e.g. `ToolPageHeader`) could link to their own Manage list with
      `buildSavedDataManageHref`; needs a design call on where in the header it sits.
- [x] Follow-up (obsolete since PR #2542): multi-collection tools (Prep, the video library, Coaching) and SQL-table tools get no Manage link.
      → SQL tools with one list taken by the 2026-12-07 b run; the rest is tracked there.
      Mapping a tool href to its More saved work keys (`SAVED_SQL_TOOLS` hrefs on the server) or opening several Tool
      data lists at once would cover them.

# Account data & tool integration (scheduled run, 2026-12-06 h)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the dev-docs Known gap "Practice vs AI **Open as doc** makes a new file every click".

- [x] **Practice vs AI rounds remember the doc they were opened as** (branch `claude/gifted-babbage-12xu39`, PR #2521,
      merged 2026-12-06 as `11cd8cba9`): `PATCH /api/vsbot/history` `{ debateId, docId }` (`linkDebateDoc`,
      `linkRoundDoc`) keeps `DebateVsBotRecord.savedDocId` in `practice_vs_ai_debates.data` (no schema change); the
      D1 store links only the caller's own round to a file in the caller's own `documents`. Debate History shows
      **Open saved doc** and **Save new copy**; Restore strips `savedDocId`. Tests: `debate-history-open-doc`,
      `handlers` (`linkDebateDoc`), `export-and-client-edge-cases`, app `practice-vs-ai/store`, `history-route`,
      `saved-data-restore`. Docs: `features/rounds.mdx`, dev-docs `debate-round-practice-ai.mdx`, `app-schema.md`.
      Verified with `bun run typecheck` and `bun run build`; CI's 55 Vitest failures in 31 files are identical on
      master, and Workers Builds was red on every open PR at the time (see #2509).
- [x] Follow-up (done by PR #2529): a linked doc that was later deleted still shows **Open saved doc** (the editor then can't find it).
      `GET /vsbot/history` could drop a `savedDocId` whose `documents` row is gone (one `IN (…)` lookup per page).
      → Taken by the 2026-12-06 q run below.

# Account data & tool integration (scheduled run, 2026-12-06 q)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-06 h follow-up above (no open PR held it).

- [x] **Debate History forgets a saved doc that was deleted** (branch `claude/gifted-babbage-mj3z71`, PR #2529,
      merged 2026-12-07 as `ebd34e026`):
      `dropMissingSavedDocs(db, userId, records)` in `apps/debate-web/lib/practice-vs-ai/store.ts` runs one
      `documents` lookup per page (`id IN (…)`, the caller's own, not a folder; skipped when nothing is linked) from
      `listDebatePage` / `listDebates` and removes a `savedDocId` whose file is gone, so the round shows **Open as
      doc** again. Only the response changes; a failed lookup keeps every link.
      - [x] Acceptance: deleted doc → no `savedDocId`; still-present doc keeps it; folder / another user's doc dropped;
            no lookup when nothing is linked; lookup error keeps links; stored blob untouched.
      - [x] Tests: four new cases in `lib/practice-vs-ai/__tests__/store.test.ts`.
      - [x] Docs: `features/rounds.mdx`, dev-docs `packages/debate-round-practice-ai.mdx` (Known gap replaced).
      - [x] Also fixes master's typecheck: `saved-tool-record-items.test.ts` used `PLAYLIST_ID_MAX` without importing it.
      - [x] Reviewed and merged (PR #2529). CI's 26 failing Vitest files and the Workers Builds failure are identical
            on master (see the 2026-12-06 g follow-up).
- [x] Follow-up: `getDebate` (a single round) doesn't check the linked doc; only Debate History's list does.
      Closed as not needed (2026-12-07 b run): `getDebate` is only read by the judge, concede and debrief handlers,
      none of which return `savedDocId` to the browser, so a stale link there is never shown.

# Account data & tool integration (scheduled run, 2026-12-06 n)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Open PRs #2504–#2521 already hold the other open follow-ups, so this run takes the debate-round dev-docs Known gap
"the note shows before the account merge settles" (pairing schedule and strategy history deep links).

- [x] **Deep links wait for the account merge before saying "not here"** (branch `claude/gifted-babbage-i6ylis`, PR #2522):
      `useRoundPairings` / `useStrategyRecommendations` report `settled` once their one-time account merge has
      finished (signed out and failed loads included); `useLinkedItem(param, ids, settled)` adds `pending` and only
      reports `missing` after that. `PreRoundBriefingsPanel` and `StrategyPanel` show "Looking for the linked … in
      your account…" while pending, and the final note says whether the account was checked.
      - [x] Acceptance: a `?pairing=` / `?strategy=` id that the merge brings in never flashes the missing note; an
            id nowhere shows the note only after the merge; signed-out/failed merge says the account wasn't checked.
      - [x] Tests: four "while the account merge runs" cases in each of `PreRoundBriefingsPanel.deep-link.test.tsx`
            and `StrategyPanel.deep-link.test.tsx` (6 of them fail without the fix), `settled` cases in
            `useStrategyRecommendations.hook.test.ts`. `packages/debate-round/test`: 160 files, 2337 tests pass.
      - [x] Docs: dev-docs `packages/debate-round.mdx` (Known gap removed for pairings and strategies),
            `features/tournaments-debaters.mdx` (briefings), `features/ai-coach.mdx` (Scout-to-Strategy).
      - [x] `bun run typecheck` (33/33) and `bun run build` (5/5) pass; `bun run test` has the same 55 pre-existing
            failures in 31 files as master (none in `debate-round`).
      - [x] Reviewed and merged (PR #2522).
- [x] Follow-up (done by PRs #2528 / #2532 / #2536): the same "note before
      the merge settles" Known gap remains for `CoachMaterialsPanel` (`debate-speech-writer`) and the outcome-chart / practice-rounds deep links, which keep their own
      `useLinkedItem` copies; each needs its hook to expose `settled` the same way.

# Account data & tool integration (scheduled run, 2026-12-06 g)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
Takes the 2026-12-06 e follow-up unblocked by PR #2487 merging: board notifications open the drill they're about.
(Also synced the tracker: #2481, #2487 and #2489 have merged.)

- [x] **Rebuttal drill notifications open that drill** (branch `claude/gifted-babbage-hpm41l`, PR #2503, merged):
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

- [x] **Export settings on their own** (branch `claude/gifted-babbage-1j7vq6`, PR #2489): `GET /api/settings/saved-data?export=settings`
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
- [x] Follow-up (covered by PR #2586, see the 2026-12-07 f entry: Settings → Privacy → **Download settings only**): a
      settings-only export could be offered from the Settings page header (next to theme/fonts) as well as from Saved
      to your account; needs a design call on where account-wide actions live.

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
- [x] Follow-up: list **rebuttal redos** (`rebuttal_redos`) the same way. (Exported by the 2026-12-13 m run; not
      listed in Manage.) Needs a product call on ownership — a redo
      belongs to a judge and a student, and the student is matched by `student_email` before they have an account —
      and on whether the judge's instructions/feedback belong in the student's export.
- [x] Follow-up: Restore doesn't write topic-board notes or rebuttal drills back (both are shared/live records,
      so a restore needs its own rules). The Manage deep link to one drill is taken by the 2026-12-06 e run below.
      → Superseded by the 2026-12-07 f follow-up (no Restore UI since #2542; needs a product call).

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
- [x] Follow-up: board notifications (`REBUTTAL_DRILLS_LINK` in `apps/debate-web/lib/rebuttal-drills/store.ts`)
      could open the drill they are about with `buildRebuttalDrillOpenHref`. Done by the 2026-12-06 g run (PR #2503).
- [x] Follow-up (pre-existing, not caused by this run): 10 tests in
      `debate-practice-drills/test/rebuttal-playlists/RebuttalPlaylistsPanel.flows.test.tsx` fail on master with
      jsdom 31's `'set value' called on an object that is not a valid instance of HTMLInputElement` from the
      `type()` helper in `test/helpers/mount.tsx`. Taken by the 2026-12-06 h run above: the tests were stale (the
      card's textarea is gone), not a realm bug.
      → Done by the 2026-12-06 h run.

# Account data & tool integration (scheduled run, 2026-12-06 e)

Takes the 2026-12-06 c follow-up unblocked by #2443 merging:

- [x] **Manage links speech summaries and round-wide prep notes** (branch `claude/gifted-babbage-40izdy`, PR #2486, merged):
      `LINKED_RECORD_COLLECTIONS` in `apps/debate-web/lib/saved-data/saved-tool-record-items.ts` now opens a
      `flowSummaries` record (its `roundId`, else the row's client id) and a round-wide `prepNotes` record (a
      `roundId`, no `flowId`) at `buildFlowSummaryOpenHref(roundId)` → `/summaries?round=<id>`. Round ids are free
      text: any non-blank string ≤ `FLOW_SUMMARY_ROUND_ID_MAX` (200) without control characters, or a positive
      integer; a malformed `flowId` keeps the tool page. Tests: `saved-tool-record-items.test.ts`. Docs:
      `app-ui.mdx`, dev-docs `app-schema.md` and `packages/debate-practice-drills.mdx` (Known gap removed).
- [x] Follow-up: dev-docs `debate-practice-drills.mdx` Known gaps still says a summary the account merge brings in
      mid-visit needs a reload; 2026-12-06 d found the merge dispatches a same-tab `storage` event the panel accepts.
      Correct or remove that bullet after confirming in a browser. Taken by the 2026-12-06 k run above.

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
- [x] Follow-up: show account-linked tables outside `SAVED_SQL_TOOLS` in **More saved work** — topic-board notes (`topic_notes`), rebuttal drills (`rebuttal_drills`) and rebuttal redos. They have no `data`/`client_id` columns and are created on first use by their `ensure-tables.ts`, so counting them needs the table guard first and its own title/export shape.
      → Closed 2026-12-07 g: PR #2542 removed More saved work; topic notes and rebuttal drills are in the saved-data API's `more` list.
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

