
Focus on codecov and imrpvoing tfeatures by trestign each section liek, the teamwork pages with mock data and ru nsimualtions with. mock data

# Test each section with mock data and simulations (scheduled run, 2026-12-21)

Coverage baseline for `debate-team-collaboration` before this run: 88.64% lines / 79.09% branches
(1,044 tests). Each slice picks the least-covered Teamwork surface, drives it with an in-memory mock server
and fake timers, and fixes what the simulation turns up.

## In Progress

- [ ] **Show and retry a failed sent-speech removal** (PR #3257, branch `claude/gifted-babbage-oxly14`, started 2026-12-22) — from the
      "User settings and user data in SQL" idea; sent speeches are per-user `saved_speech_send_log` rows.
      - Goal: on `/speech-documents`, a removal the account didn't accept is visible and can be retried, and every user
        can find the Remove button.
      - Non-goals: cross-device tombstones; the same notice for coach materials and sprint sessions (under Ideas); the
        Worker routes.
      - Acceptance: a failed `DELETE` (Remove, Clear history or the page-load merge) shows an alert with the count,
        **Try again** and **Dismiss**; a retry that works clears it, one that fails brings it back; dismissing keeps the
        delete pending for the next load; Remove shows without hover and has a keyboard focus ring; docs updated.
      - [x] `useSpeechSendLogSync`: `failedDeleteCount`, `retryFailedDeletes`, `dismissFailedDeletes`
      - [x] `SpeechSendLogPanel`: the alert, and an always-visible Remove button
      - [x] Tests: `useSpeechSendLogSync.test.tsx` (+4), `speech-send-log-panel-branches.test.tsx` (+3)
      - [x] Docs: `features/flow.mdx`, `dev-docs/packages/debate-webview.mdx`
      - [x] Fix, separate commit: `storage-key-coverage.test.ts` was red on master; the merges of #3249 / #3253 dropped the
        `sprintSessions:pendingAccountDeletes` classification. Restored.
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,110 passed, 1 failed (the
        storage-key test above, 16/16 after its fix); alert, failed retry and good retry checked in Chromium against
        the built Worker with a mocked account API
      - [ ] PR review and merge

- [ ] **Show and retry a failed coach-material delete** (PR #3258, branch `claude/gifted-babbage-lqdj42`, stacked on PR #3257,
      started 2026-12-22) — from the "User settings and user data in SQL" idea; materials are per-user
      `saved_coach_materials` rows.
      - Goal: in Coach Materials, a delete the account didn't accept is visible and can be retried.
      - Non-goals: cross-device tombstones; the same notice for sprint sessions (under Ideas); the Worker routes.
      - Acceptance: a failed `DELETE` (a click or the page-load merge) shows an alert with the count, **Try again** and
        **Dismiss**, also when no materials are left; a retry that works clears it, one that fails brings it back;
        dismissing keeps the delete pending for the next load; saving the material again takes it off; docs updated.
      - [x] `account-sync/failed-account-deletes.ts` in `debate-search-evidence`: the reported-failures list
      - [x] `useCoachMaterialsSync`: `failedDeleteCount`, `retryFailedDeletes`, `dismissFailedDeletes`
      - [x] `CoachMaterialsPanel`: the alert
      - [x] Tests: `failed-account-deletes.test.ts` (3), `useCoachMaterialsSync.test.tsx` (+5),
        `CoachMaterialsPanel.test.tsx` (+1)
      - [x] Docs: `features/ai-coach.mdx`, `dev-docs/packages/debate-speech-writer.mdx`
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,120 passed, 0 failed;
        `vp lint` clean; alert, failed retry and good retry checked in Chromium against the built Worker with a mocked
        account API
      - [ ] PR review and merge

- [ ] **Show and retry a failed sprint-session cancel** (PR #3259, branch `claude/gifted-babbage-lr8qty`, stacked on PR #3258,
      started 2026-12-22) — from the Ideas list; scheduled sessions are per-user `saved_sprint_sessions` rows, part of the
      "User settings and user data in SQL" idea.
      - Goal: in Topic Sprint's **Scheduled sessions**, a cancel the account didn't accept is visible and can be retried.
      - Non-goals: cross-device tombstones (needs a D1 migration, under Ideas); the Worker routes; moving
        `pendingSprintSessionDeletes.ts` onto the shared pending-deletes helper (under Ideas).
      - Acceptance: a failed `DELETE` (Cancel, Remove or the page-load merge) shows an alert with the count, **Try again**
        and **Dismiss**, also when no sessions are left; a retry that works clears it, one that fails brings it back;
        dismissing keeps the delete pending for the next load; nothing shows when signed out; docs updated.
      - [x] `useSprintSessionsSync`: `failedDeleteCount`, `retryFailedDeletes`, `dismissFailedDeletes`, on the shared
        `account-sync/failed-account-deletes.ts`
      - [x] `TopicSprintPanel`: the alert
      - [x] Tests: `TopicSprintPanel.sessions.simulation.test.tsx` (+5)
      - [x] Docs: `features/team-collaboration.mdx`, `dev-docs/packages/debate-team-collaboration.mdx`
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; `vp lint` clean; coverage in two shards 34,101
        passed, 24 failed, all in `ranking-profile-pages.test.tsx` after a timeout under load (27/27 when run alone);
        not checked in a real browser
      - [ ] PR review and merge

## Completed

- [x] **Keep a deleted coach material deleted** (PR #3253, branch `claude/gifted-babbage-v3d89f`,
      stacked on PR #3252, started 2026-12-21). Materials are per-user `saved_coach_materials` rows.
      - Goal: a coach material deleted while signed in, with its versions, doesn't come back.
      - Non-goals: a failure notice / same-page retry; cross-device tombstones; the Worker routes.
      - Acceptance: a material deleted during the account merge, or whose `DELETE` failed, isn't adopted back
        (nor are its versions), is deleted on the next page load, then forgotten; saving it again cancels the
        pending delete; signed out records nothing; the regression tests fail on the old hook; docs updated.
      - [x] `useCoachMaterialsSync` keeps pending material ids; the account's `DELETE` removes the versions
      - [x] `pending-account-deletes.ts` (PR #3252) moved from `debate-webview` to `debate-search-evidence`'s
            `account-sync/`, so both hooks share it; key classified device-local
      - [x] Tests: `useCoachMaterialsSync.test.tsx` (+6)
      - [x] Docs: `features/ai-coach.mdx`, `dev-docs/packages/debate-speech-writer.mdx`, `debate-webview.mdx`
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,077 passed,
            0 failed; `vp lint` clean; 4 of the 6 new tests fail on the old hook
      - [x] PR review and merge (merged as `0ae5602`, 2026-12-22)

- [x] **FIAT opens the wrong flow, or none** (PR #3250, branch `claude/gifted-babbage-thckfl`, started
      2026-12-21). Listed here rather than under In Progress because open PRs #3247–#3249 all edit that section.
      - Goal: creating, deleting or linking to a flow or round always leaves the right flow open.
      - Non-goals: remembering the open flow across reloads; the account save routes; `FileExportDialog`.
      - Acceptance: New flow opens the new flow (from the start screen too); New round opens the round's flow;
        `/debate/<slug>` opens a flow of that round; deleting another flow keeps the open one, deleting the open
        one opens the nearest un-archived flow; regression tests fail on the old code; docs updated.
      - [x] `useFlowHandlers` / `DebateRoundPanel` pass an index, not a timestamp id, to `setSelected`
            (`selectedAfterDelete`); `useRoundEditorForm` and `useRoundFromSlug` now set the selection
      - [x] Tests: `flow-page-hooks`, `DebateRoundPanel`, `useRoundEditorForm`
      - [x] Docs: `features/rounds.mdx`, `dev-docs/packages/debate-round.mdx` (Which flow is open)
      - [x] Verification (with #3248's build fix, cherry-picked here): `bun run typecheck` 34/34; `bun run build` 4/4;
            package suite 2,594/2,594; `bun run coverage` 34,037 passed, 12 failed, the same 12 PR #3248 lists as
            red on master; the 7 regression tests fail on the old source
      - [x] PR review and merge (merged as `e3d0178`, 2026-12-22)

- [x] **Get master's test suite green again** (PR #3251, branch `claude/gifted-babbage-5li9vx`, started 2026-12-21).
      Listed here rather than under In Progress because open PRs #3247–#3249 all edit that section. Covers the
      "Fix three more tests red on master" and "Fix the 5 tests left red" entries below and PR #3248's "Fix 8 more tests red" entry.
      - Goal: the 12 tests red on master `2a967a1` pass, so the open PRs (#3247–#3250) can be judged on their own changes.
      - Non-goals: changing the owner's ribbon, footer, README or history edits; skipping or deleting any test.
      - Acceptance: every one of the 12 passes; real bugs are fixed in source, tests change only where the owner's
        edit was deliberate; typecheck, coverage and build pass; docs updated.
      - [x] Build fix cherry-picked unchanged from PR #3248 (master can't install or build without it)
      - [x] Bug: the icon-only ribbon rework pointed Windows, Speech, Tubs, Remove Returns, Heading and Warrants at
            `pmd-icon-*` masks that don't exist, so they were blank; they draw their Verbatim images again
      - [x] Bug: with no label span left, `applyFormattingPanel` overwrote the Create Cite / Underline / Normal /
            Emphasis icons with text at boot; new `formatting-panel-label.ts` keeps the icon
      - [x] `@debate-ai/rankings` exports regenerated (`SchoolWikipediaLink`, `school-wikipedia-link` were missing)
      - [x] `readme-media.ts` mirrors the README badges again; `sidebar-autoclick-hover` classified device-local
      - [x] Stale tests follow deliberate edits: icon-only ribbon, footer Docs link, 2014 / 2011 history entries;
            the rate-limit test now expects `null` for a missing header
      - [x] Docs: `features/index.mdx`, `dev-docs/packages/debate-editor.mdx`
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,059 passed, with no
            failure from the repo's own tests; the affected ribbon buttons checked in Chromium
      - [x] PR review and merge (merged as `e6875bc`, 2026-12-22)

- [x] **Keep a failed sprint-session cancel cancelled** (PR #3249, branch `claude/gifted-babbage-ia0qjn`, stacked on PR #3248,
      started 2026-12-21) — from the Ideas list; `saved_sprint_sessions` is per-user D1 data, the "user data in SQL"
      theme of the scheduled idea.
      - Goal: a scheduled session cancelled while signed in stays cancelled after a reload, and its account row goes
        once the account can be reached.
      - Non-goals: a failure notice or same-page retry; cross-device tombstones (both under Ideas); the Worker routes.
      - Acceptance: a cancel whose `DELETE` failed (5xx, expired login) or was never sent (account busy) isn't adopted
        back, is retried on each load until confirmed, and is then forgotten; a browser known to be signed out records
        nothing; the regression tests fail on the old hook; docs updated.
      - [x] `state/pendingSprintSessionDeletes.ts`: persisted ids (newest 500, memory fallback), key classified as
        device-local in `storage-key-coverage.test.ts`
      - [x] `useSprintSessionsSync` uses it in place of the in-memory `cancelledBeforeMerge`
      - [x] Tests: `TopicSprintPanel.sessions.simulation.test.tsx` (+5; 4 fail on the old hook),
        `pendingSprintSessionDeletes.test.ts` (4)
      - [x] Docs: `features/team-collaboration.mdx`, `dev-docs/packages/debate-team-collaboration.mdx`
      - [x] Verification: `vp lint` on the changed files clean; `bun run typecheck` 34/34 (with the
        `debate-rankings-sync-data` submodule); package suite 1,162/1,162; `bun run build` 4/4; `bun run coverage`
        34,056 passed, 12 failed, the same 12 already red on master and listed under Ideas
      - [x] PR review and merge (merged as `8b287eb`)

- [x] **Simulate scheduled sprint sessions and fix what it finds** (PR #3248, branch `claude/gifted-babbage-z0nwjs`, started
      2026-12-21) — from the Ideas list ("Simulate a topic sprint", first slice). Scheduled sessions are per-user
      `saved_sprint_sessions` D1 rows, the "user data in SQL" theme of the scheduled idea.
      - Goal: the Topic Sprint panel's **Scheduled sessions** run through the real panel, `useSprintSessionsSync`,
        state module and fetch client against an in-memory `/api/sprint-sessions`, and the bugs that turns up are fixed.
      - Non-goals: the quest board, routing, notes and whiteboard sections of the panel (follow-up below); the
        Worker routes; a persisted pending-delete list.
      - Acceptance: new `test/TopicSprintPanel.sessions.simulation.test.tsx` covers signed out, account merge both
        ways, schedule / cancel / remove-past sync, a failed write, a busy account, scheduling and cancelling during
        an in-flight merge, malformed account rows, a non-list body, malformed local entries and a cross-tab
        refresh; the regression tests fail on the old code; docs updated.
      - [x] Fix: a session cancelled while the account merge was in flight came back when the merge answered, and its
        `DELETE` was never sent. The hook now remembers those ids, skips adopting them and deletes them remotely.
      - [x] Fix: one `null` account row threw the whole merge away; a non-list body still flagged the page as
        synced. Rows failing `isValidSprintSession` are skipped and a non-list body is a failed merge.
      - [x] Fix: one malformed local entry threw in `getSessionsForTopic` and blanked the panel. The local read now
        drops entries without string `id` / `topic` / `title` / `scheduledDayKey`.
      - [x] Tests: `test/TopicSprintPanel.sessions.simulation.test.tsx` (13; 4 fail on the old code) and
        `sprintSessions.test.ts` (+1)
      - [x] Docs: `features/team-collaboration.mdx` (Team Collaboration Mode), `dev-docs/packages/debate-team-collaboration.mdx`
        (Sprint session merge guards, with Known gaps)
      - [x] Build fix, separate commit: master `2a967a1` left git conflict markers in `features/history.mdx` (the
        production build failed on it) and an unrecorded `debate-editor/src` edit (the editor's `sync-upstream`
        guard failed `bun install`, `typecheck` and `build`). Kept the "Stashed changes" side and ran
        `sync-upstream.mjs --save`.
      - [x] Verification: `vp lint` on the changed files clean; `bun run typecheck` 34/34 (after the build fix);
        focused tests 13/13 (4 fail on the old code); package suite 1,153/1,153, 95.33% lines; `bun run build`
        4/4; `bun run coverage` 34,047 passed, 12 failed, all 12 also failing on clean master `2a967a1`: the 4
        already under Ideas plus 6 `@debate-ai/editor` ribbon/toolbar tests, `history-wikipedia-summary` and
        rankings `package-exports` (follow-up below)
      - [x] PR review and merge (merged as `eaa0b1b`)

- [x] **"Load older" for long DM threads** (PR #3246, branch `claude/gifted-babbage-a663bd`, started 2026-12-21) — from the
      Ideas list; follow-up of the newest-page fix (PR #3245). `direct_messages` rows are per-user D1 data, the
      "user data in SQL" theme of the scheduled idea.
      - Goal: a chat longer than one page can be scrolled back to its first message.
      - Non-goals: search inside a thread; unread counts; any change to POST / PATCH.
      - Acceptance: `GET /api/contacts/messages?with=&before=<id>` returns the newest `DIRECT_MESSAGE_PAGE_SIZE`
        messages older than that id, oldest first; the newest page and `before` pages carry `hasOlder`;
        `before` with `after`, or a malformed `before`, is 400; `ChatWindow` shows **Load older messages** while
        `hasOlder`, prepends the page without duplicates, keeps the scroll position, and a late answer for a
        previous peer is dropped; route + simulation tests; docs updated.
      - [x] Route: `before=` query and `hasOlder` (`LIMIT 51` on newest-first pages); ids must now be whole
        numbers (`after=1.5` is a 400) (`apps/debate-web/app/api/contacts/messages/route.ts`)
      - [x] State + hook: `fetchDirectMessages({ beforeId })`, `hasOlder` / `loadingOlder` / `loadOlder()` under the
        generation rule, one request at a time; a Worker without `hasOlder` falls back to "the page was full"
      - [x] UI: **Load older messages** at the top of `ChatWindow`; a prepend adds the new height to `scrollTop`
      - [x] Tests: `messages-route.test.ts` (+4: `hasOlder`, paging back with `before`, other pairs kept out,
        malformed / combined params); `DirectMessageDock.simulation.test.tsx` (+6: page back to m1, no button for
        one page, no-`hasOlder` fallback, one request in flight + failed page, scroll position kept, late older
        page dropped after a peer switch). 9 of the 10 fail on the old code (the no-button case passes trivially).
      - [x] Docs: `features/team-collaboration.mdx` (Contacts → Messages), `dev-docs/packages/debate-team-collaboration.mdx`
        (Direct message threads; Known gaps now names the two remaining limits)
      - [x] Verification: `vp lint` on the changed files clean; `bun run typecheck` 34/34; focused tests 31/31;
        `bun run build` passed; `bun run coverage` 34,036 passed, 4 failed, all 4 also failing on clean master
        `138a55a` (`d1-ip-rate-limit`, `storage-key-coverage`, `readme-media`, `site-footer`; tracked under Ideas)
      - [x] PR review and merge (merged as `6ee559f`). Workers Builds: d-ebate-app failed in ~20s on the PR, as on
        #3242 / #3243 (PR preview build setup, not the diff; it passes on master)

- [x] **Open a long DM thread on its newest messages** (PR #3245, branch `claude/gifted-babbage-fn624w`,
      started 2026-12-21) — from the Ideas list; follow-up found by the DM simulation (PR #3244). Part of the
      "user data in SQL" theme of the scheduled idea: `direct_messages` rows are per-user D1 data.
      - Goal: opening a chat with a thread longer than 50 messages shows its latest 50, not its first 50.
      - Non-goals: a "load older" control / `before=` query (follow-up below); any change to the client hook.
      - Acceptance: `GET /api/contacts/messages?with=` without `after` returns the newest
        `DIRECT_MESSAGE_PAGE_SIZE` messages, still oldest first; with `after` it still returns the oldest page
        after that id; a malformed `after` is 400; the route regression test fails on the old route; the package
        simulation's mock route matches; docs updated.
      - [x] Route: `ORDER BY id DESC LIMIT 50` reversed when there's no `after`
        (`apps/debate-web/app/api/contacts/messages/route.ts`)
      - [x] Tests: `messages-route.test.ts` (+3: newest page, catch-up page, malformed `after`; the newest-page test
        fails on the old route); `DirectMessageDock.simulation.test.tsx` mock route serves the newest page (+1:
        a 60-message thread opens on m11–m60 and polls `after=60`)
      - [x] Docs: `features/team-collaboration.mdx` (Contacts → Messages), `dev-docs/packages/debate-team-collaboration.mdx`
        (Direct message threads; Known gaps now names the missing "load older" control)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        26/26 (the newest-page route test fails on the old route); `bun run build` passed; `bun run coverage`
        33,518 passed, 7 failed, all on clean master too: the 5 sidebar-rework tests already under Ideas, plus
        `d1-ip-rate-limit.test.ts` ("uses Cloudflare rate-limit bindings") and `readme-media.test.ts` (badge block
        out of sync after `f533390`..`f720f5e` README edits). Follow-up below.
      - [x] PR review and merge (merged as `138a55a`)

- [x] **Simulate direct messages and fix what it finds** (PR #3244, branch `claude/gifted-babbage-5r7vwi`, started 2026-12-21)
      — from the Ideas list below; DMs are per-user `direct_messages` rows, the "user data in SQL" theme of the
      scheduled idea. `useDirectMessageThread.ts` was at 60% lines, `DirectMessageDock.tsx` 56%, `directMessages.ts` 37%.
      The other slices of the "user settings and user data in SQL" idea are still waiting on the owner.
      - Goal: two contacts trade messages through the real dock, hook and state module against an in-memory
        `/api/contacts/messages` (oldest-first, 50-row page, 403 non-contact, 401 signed out) with fake timers, and
        the bugs that turns up are fixed.
      - Non-goals: the Worker route (newest-page fix is a follow-up below); unread badges elsewhere in the app.
      - Acceptance: new `test/DirectMessageDock.simulation.test.tsx` covers load / alignment / mark read, polling
        with `after=`, send by button and Enter, blank draft, failed send (server error and no body), failed
        load and recovery, minimize / expand, hidden tab, the 4-window cap, sign-out and a non-contact; the
        regression tests fail on the old hook; docs updated.
      - [x] Fix: a message sent (or polled in) while the first load was in flight vanished when that load
        answered, and never came back, since polls only ask for newer ids. A full load now keeps held messages
        newer than its snapshot.
      - [x] Fix: a failed mark-read `PATCH` was an unhandled rejection; it's now swallowed and retried on the next
        change.
      - [x] Fix: every poll during a slow mark-read fired another `PATCH`; one runs at a time, marking only the ids
        it covered.
      - [x] Fix: a load, send or mark-read that answered after the peer changed or the thread was turned off
        still wrote state (the previous peer's messages under the new one). Each is tagged with a generation.
      - [x] Tests: `test/DirectMessageDock.simulation.test.tsx` (17); 4 fail on the old hook (3 assertions, 1
        unhandled rejection)
      - [x] Docs: `features/team-collaboration.mdx` (Contacts → Messages), `dev-docs/packages/debate-team-collaboration.mdx`
        (Direct message threads, with Known gaps)
      - [x] Verification: `bun run typecheck` 34/34; focused tests 17/17 (4 fail on the old hook); package suite
        1,132/1,132 — `useDirectMessageThread.ts` 60% → 100% lines, `DirectMessageDock.tsx` 56% → 100%,
        `state/directMessages.ts` 37% → 89.5%, package lines 94.63%; `bun run build` passed; `bun run coverage`
        34,020 passed, 5 failed — the 5 sidebar-rework tests already listed under Ideas, unrelated to this change
      - [x] PR review and merge (merged as `28d52bf`)

- [x] **Fix the failing logo, dev-docs and sidebar-width tests on master** (PR #3243, branch
      `claude/gifted-babbage-op5i9p`, started 2026-12-21) — picked ahead of the Teamwork simulations because
      `bun run coverage` is red on master, so CI never writes a merged `lcov.info`.
      - Goal: `bun run coverage` on master has no failures caused by stale maps or stale tests.
      - Non-goals: new logos beyond `rice.png`; the schedule calendar itself; anything in the Teamwork backlog.
      - Acceptance: the 6 logo / dev-docs tests and the 2 sidebar-width tests logged on `f533390` pass; no other
        test regresses; typecheck and build pass.
      - [x] Map `colleges/rice.png` (Rice University, TX) — wordmark row, `@debate-ai/icons/schools` and
        `school-rank` icon exports, `SCHOOL_LOGO_MAP` key `rice` (fixes 5 tests in rankings / videos / school-rank)
      - [x] `school-logos.test.ts`: "Rice University" is no longer a college without a wordmark; the negative
        case now uses Stanford University (no logo)
      - [x] Fold the orphan `dev-docs/packages/debate-tournaments-schedule.mdx` (no such package, no frontmatter
        delimiters, `==Heading==` syntax) into `debate-tournaments.mdx` as a "Tournament schedule" section with
        GitHub links (fixes the dev-docs one-page-per-package test)
      - [x] `SIDEBAR_DEFAULT_WIDTH` was changed to 195 in `d992cec`; the two tests that pinned 244 now pin 195
      - [x] Rice now has a wordmark, so the hardcoded coverage counts move (`rank-lists.test.ts`: 76 / 56,
        colleges 33 / 16; `schools.test.ts`: 16 of 108) and the College Parli "no wordmark" fixtures use
        Stanford University instead of Rice
      - [x] Verification: `bun run typecheck` 34/34; `@debate-ai/rankings`, `school-rank` and `@debate-ai/videos`
        2,617/2,617; dev-docs package-page test passes; `bun run build` passed; `bun run coverage` 33,999 passed,
        9 failed before the count fix — 4 of them were the Rice count / fixture tests fixed above, the other 5 fail
        the same way on clean `f533390` (follow-up below)
      - [x] PR review and merge (merged as `bd7efcd`)

- [x] **Only trust YouTube player messages from the session iframe** (PR #3242, branch `claude/gifted-babbage-mnw8x2`,
      started 2026-12-21) — security follow-up from the Group Lessons simulation (PR #3236).
      - Goal: a Group Lessons page only acts on `infoDelivery` messages that the session's own YouTube iframe
        sent, so another frame or window can't move the host's published position or make a follower seek.
      - Non-goals: the Worker playback route; any other `message` listener in the app.
      - Acceptance: messages from another source or another origin are ignored; JS-API commands go to
        `https://www.youtube.com` instead of `"*"`; regression tests fail on the old page; docs updated.
      - [x] `isYoutubePlayerMessage(event, iframe)` + target origin in `src/lib/youtube-watch-sync.ts`
      - [x] `GroupWatchSessionPage` checks it before reading a message
      - [x] Tests: `test/group-watch.test.ts` (+3), `test/GroupWatchSession.simulation.test.tsx` (+3); the 3
        simulation regressions (spoofed sender / origin on the host, spoofed sender on a follower, `"*"` target
        origin) fail on the old page
      - [x] Docs: `features/team-collaboration.mdx` (Group Lessons), `dev-docs/packages/debate-team-collaboration.mdx`
        (Group lesson player messages, with Known gaps)
      - [x] Verification: `bun run typecheck` 34/34; focused tests 41/41 (3 simulation regressions fail on the old
        page); package suite 1,115/1,115; `bun run build` passed; `bun run coverage` 34,003 passed, 6 failed — the
        rice.png / wordmark logo tests in `@debate-ai/rankings`, `@debate-ai/videos`, `school-rank` and the dev-docs
        package-page test in `@debate-ai/ai-web`, which fail the same way with this change reverted (follow-up below)
      - [x] PR review and merge (merged as `f533390`)

- [x] **Cover and fix the account-synced contact groups and research goal hooks** (PR #3237, branch
      `claude/gifted-babbage-2lal1o`, started 2026-12-21) — first slice of the "user settings and user data in SQL"
      idea below; `src/hooks/useContactGroups.ts` was at 7% lines and `src/lib/research-progress-goal-sync-client.ts`
      at 0%.
      - Goal: both hooks that read and write the signed-in user's D1 rows (`contact_groups`,
        `user_settings.research_progress_goal`) are driven by a mock server, and the races that turns up are fixed.
      - Non-goals: `AccountNotificationsPanel` (follow-up below); the `/api/settings` and `/api/contacts/groups`
        routes (covered in `apps/debate-web`); changing how a local goal merges with the account goal on first
        sign-in.
      - Acceptance: new tests cover load, sign-out, failed load / write, cross-copy refetch and the client's 401 /
        error / body handling; the regression tests fail on the old hooks and pass on the fix; docs updated.
      - [x] Fix: `useContactGroups` let a load that answered after sign-out put the previous user's groups back,
        and an older load that answered last replace a newer one. Loads are now numbered and dropped once stale or
        signed out; `refresh()` is a no-op while signed out; sign-out clears `loading`.
      - [x] Fix: `useResearchProgressGoalSync` never pushed a goal saved (or cleared) before the first account load
        answered, and that load then overwrote it with the older account goal. The load now pushes the local edit
        instead.
      - [x] Tests: `test/useContactGroups.test.tsx` (9), `test/useResearchProgressGoalSync.test.tsx` (10),
        `test/research-progress-goal-sync-client.test.ts` (8); 5 fail on the old hooks
      - [x] Docs: `features/team-collaboration.mdx` (Contacts → groups), `features/research.mdx` (Research
        Progress), `dev-docs/packages/debate-team-collaboration.mdx`
      - [x] Verification: `bun run typecheck` 34/34; focused tests 27/27 (5 fail on the old hooks); `bun run build`
        passed; `bun run coverage` 33,963 passed, 7 failed — the same sidebar / footer nav tests that fail on clean
        master (follow-up below), so no merged `lcov.info` was written
      - [x] PR review and merge (merged as `7621bed`, 2026-12-21). On the PR, Workers Builds: d-ebate-app failed
        (log only in the Cloudflare dashboard) and Vitest + coverage failed only on the 7 known nav tests

- [x] **Simulate a group watch session (Group Lessons) end to end with mock data** (PR #3236, branch
      `claude/gifted-babbage-qiad28`, started 2026-12-21) — `src/panels/GroupWatchSession.tsx` had 1% line coverage.
      - Goal: a host and a follower play a whole lesson against a mock `/api/group-watch-sessions` (join, start,
        play / pause, poll, discuss, end), and anything the simulation exposes is fixed.
      - Non-goals: the Worker routes themselves (already covered in `apps/debate-web`); origin-checking YouTube
        `message` events (follow-up below).
      - Acceptance: new `test/GroupWatchSession.simulation.test.tsx` covers boot errors, join codes, host
        controls, follower seek / play / pause, polling + poll failure, chat send / blank / failure, and ending;
        the bugs below fail on the old code and pass on the fix; docs updated.
      - [x] Fix: host Start / Play / Pause / End had no `.catch` — a failed call was an unhandled rejection and the
        host saw nothing. Now the page shows the server's error (`runHostAction`).
      - [x] Fix: after the host ended the session the page kept sending `PATCH …/playback` every second (each a
        409 plus a session lookup and D1 read) until the tab closed. It now publishes only while `live`.
      - [x] Tests: `test/GroupWatchSession.simulation.test.tsx` (23 tests); 4 fail with unhandled rejections on the
        old component
      - [x] Docs: `features/team-collaboration.mdx` (Group Lessons), `dev-docs/database/app-schema.md`
        (`group_watch_sessions`)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        23/23; package suite 1,067/1,067 — `debate-team-collaboration` lines 88.64% → 91.57%, branches 79.09% →
        81.83%, `GroupWatchSession.tsx` 1% → 99% lines; `bun run build` passed; `bun run coverage` 33,936 passed,
        7 failed — sidebar / footer nav tests in `@debate-ai/videos` (`sidebar-routes`, `tool-nav-tree-sections`)
        and `@debate-ai/webview` (`site-footer`, `dock-menu-sections`), which fail the same way on clean master
        (follow-up below). No lint script exists since root `vite.config.ts` was removed in `47aa100`.
      - [x] PR review and merge (merged as `65420a5`)

- [x] **Simulate account notifications against a mock server and fix what it finds** (branch
      `claude/gifted-babbage-j8jrcv`, PR #3239, started 2026-12-21) — second slice of the "user settings and user data in SQL,
      tools wired into the UI" idea (planned in PR #3237); `src/panels/AccountNotificationsPanel.tsx` was at 7.7% lines.
      - Goal: the `/notifications` panel and `useAccountNotifications` run against an in-memory `/api/notifications`
        (GET newest first + unread count, `PATCH { id }` / `{ all: true }`, 400 / 401 / 500) with fake timers, and the
        bugs that turns up are fixed.
      - Non-goals: the Worker route (covered in `apps/debate-web`); a signed-out state for the panel; a per-account
        toast watermark (follow-ups below).
      - Acceptance: new `test/AccountNotificationsPanel.simulation.test.tsx` covers empty / loading / list, mark one
        and all read, opening a linked notification, failed writes, polling and a failed poll, one toast with the
        dock's copy mounted, and sign-out; the regression tests fail on the old code; docs updated.
      - [x] Fix: on `/notifications` both the dock's copy and the panel's copy of the hook toasted, so every
        arrival popped up twice. The panel now passes `toastOnArrival: false`.
      - [x] Fix: **Mark read** / **Mark all read** / opening a linked notification had no `.catch` — a failed write
        was an unhandled rejection and the user saw nothing. The panel shows the server's error in a `role="alert"`.
      - [x] Fix: signing out left the previous account's list and unread badge in every mounted copy, a load in
        flight at sign-out put them back, and `refresh()` fetched while signed out. Loads are now tagged with a
        generation bumped on teardown; sign-out clears the list, count and loading state; `refresh()` is a no-op.
      - [x] Tests: `test/AccountNotificationsPanel.simulation.test.tsx` (15); 7 fail on the old code
      - [x] Docs: `features/rounds.mdx` (invites & notifications), `dev-docs/packages/debate-team-collaboration.mdx`
        (Account notifications, with Known gaps)
      - [x] Verification: `bun run typecheck` 34/34; focused tests 15/15; package suite 1,082/1,082 —
        `AccountNotificationsPanel.tsx` 7.7% → 100% lines, `useAccountNotifications.ts` 93.8% → 98.5% lines,
        package lines 91.43% → 91.89%; `bun run build` passed; `bun run coverage` 33,958 passed, 7 failed —
        the same sidebar / footer nav tests that fail on clean master (follow-up below)
      - [x] PR review and merge (merged as `dad1d9e`)

- [x] **Keep a removed sent speech removed** (PR #3252, branch `claude/gifted-babbage-7k6erj`,
      stacked on PR #3251, started 2026-12-21). `/speech-documents` history is per-user `saved_speech_send_log` rows.
      - Goal: a sent speech removed (or a history cleared) while signed in doesn't come back.
      - Non-goals: a failure notice / same-page retry; cross-device tombstones; the Worker routes.
      - Acceptance: an entry removed during the account merge, or whose `DELETE` failed, isn't adopted back or
        pushed up, is deleted on the next page load, then forgotten; signed out records nothing; the
        regression tests fail on the old hook; docs updated.
      - [x] `lib/pending-account-deletes.ts` (persisted ids, storage key as a parameter), used by
            `useSpeechSendLogSync`; key classified device-local in `storage-key-coverage.test.ts`
      - [x] Fix: a local-only entry was sent twice when the same merge also adopted one
      - [x] Tests: `useSpeechSendLogSync.test.tsx` (+7), `pending-account-deletes.test.ts` (5)
      - [x] Docs: `features/flow.mdx`, `dev-docs/packages/debate-webview.mdx` (Removing a sent speech)
      - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,071 passed,
            0 failed; `vp lint` clean of errors; 6 of the 7 new hook tests fail on the old hook
      - [x] PR review and merge (merged as `aba2e42`, 2026-12-22)

## Ideas (follow-ups, least-covered Teamwork surfaces first)

- [ ] **The app dock covers the "Back to Reason Editor" link on `/speech-documents`** (seen 2026-12-22 at 1100px wide,
      signed out) — the floating dock at the top left sits over the link, so it can't be read or clicked there. Check
      other pages with a top-left back link too. The owner is reworking the sidebar / dock, so confirm the layout first.
- [ ] **"Learn to Debate" points at a page that isn't there** (found 2026-12-21) — the footer and homepage nav link to
      `/docs/debate-basics/debate-resource-links`, but `debate-help-docs` has no such page and no redirect was found.
      Needs the owner to pick the target (`tools-organizations`?).

- [ ] **Simulate the rest of a topic sprint** — `src/panels/TopicSprintPanel.tsx`: the Scheduled sessions slice is
      in progress above; the quest board, routing, sprint notes, whiteboard drag and retrospective download are
      still only covered by render tests. Drive them with mock data and fix what that finds.
- [ ] **Tell a cancelled sprint session from one never synced** (from the cancel-retry slice) — a session cancelled
      on one device is pushed back up by another device that still has it in `localStorage`. Needs a server-side
      tombstone on `saved_sprint_sessions` (a D1 migration), so the owner should agree to the schema change first.
- [ ] **User settings and user data in SQL, tools wired into the UI** (scheduled-routine idea, 2026-12-21) — "integrate
      all the tools, create user settings, link the user DB with the ability to save flows, docs and debates in SQL
      linked to users, add tools where needed in the UI and build better tool UI". Audit on `fa6fede`: the storage
      half already exists. `user_settings` holds the account settings (Settings page and `/api/settings`); flows,
      rounds, docs and vs-AI debates are per-user D1 rows (`saved_flows`, `saved_rounds`, `documents`,
      `practice_vs_ai_debates`); every other tool's list syncs through `saved_tool_records`
      (`toolRecordCollections.ts`); `storage-key-coverage.test.ts` fails if a new localStorage store joins neither;
      Settings → saved data lists, searches, deletes and exports all of it. The remaining work is correctness of the
      sync hooks and the UI half, split into slices:
      - [x] Contact groups and research goal hooks — PR #3237, merged (see Completed).
      - [ ] **In progress — Keep the user's own speeches in saved Practice vs AI rounds** (PR #3268, branch
            `claude/gifted-babbage-3g7wh8`, started 2026-12-22). Rounds are per-user `practice_vs_ai_debates` rows.
            - Goal: a signed-in round's saved transcript holds both sides. Only the bot's turns were ever stored, so Debate
              History, Download, Open as doc, Argument length and the fallacy summary never saw the user's speeches.
            - Non-goals: recovering old rounds (the speeches were never sent to storage); schema, route or UI changes.
            - Acceptance: each bot turn stores the transcript the browser sent; judging and conceding store the final one
              with the outcome; a shorter, malformed or oversized transcript never replaces the stored one mid-round or
              costs the outcome; another user's round is untouched; regression tests fail on the old code; docs updated.
            - [x] `DebateStore.saveHistory`, `OutcomeDetails.history`, `transcriptToStore`; the D1 and in-memory stores
            - [x] Tests: `handlers.test.ts`, `backend-edge-cases.test.ts`, `apps/debate-web` `store.test.ts` (real SQLite)
            - [x] Docs: `features/rounds.mdx`, `dev-docs/packages/debate-round-practice-ai.mdx`
            - [x] Verification: `vp lint` clean on the changed files; `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two
                  shards 34,113 passed, 0 failed (with #3257's `storage-key-coverage` fix and #3263's ProseMirror pin
                  cherry-picked); 8 tests fail on the old source; not played through in a browser
            - [ ] PR review and merge
      - [ ] Practice vs AI treats a failed session lookup as signed out (from the transcript slice): `withVsBotBackend` and
            `/api/vsbot/history` call `getSession`, which answers `null` when D1 is overloaded. A round started then runs as
            a guest and is never saved, and Debate History says "Sign in". Use `getSessionOrUnavailable` and answer
            503 busy, as `/api/flows` does; decide first whether a mid-round turn should wait or play on unsaved.
      - [ ] Two writes to one `practice_vs_ai_debates` row at once can drop a change (from the transcript slice): each store
            method reads the `data` blob and writes it all back. Update single fields with SQLite `json_set` instead.
      - [x] `src/panels/AccountNotificationsPanel.tsx`: driven against a mock notifications server — PR #3239, merged.
      - [ ] Show and retry a failed coach-material delete in `CoachMaterialsPanel` — in progress, see In Progress.
      - [ ] Move `useSpeechSendLogSync`'s own failed-delete list (PR #3257) onto the shared
            `account-sync/failed-account-deletes.ts`, once both PRs are merged; the two do the same thing.
      - [ ] Move `debate-practice-drills`' `pendingWordCountDeletes.ts` (and PR #3249's `pendingSprintSessionDeletes.ts`
            once merged) onto the shared `account-sync/pending-account-deletes.ts`; they are near-copies.
      - [ ] Show and retry a failed sent-speech removal on `/speech-documents` (like `useWordCountRounds`'
            `accountDeleteError` / `retryAccountDeletes`). Its Remove button is also invisible until hover, so touch
            and keyboard users can't see it.
      - [ ] **In progress — Keep a tool change that didn't reach the account** (branch `claude/gifted-babbage-s2ptdg`,
            started 2026-12-22). Every collection in `TOOL_RECORD_COLLECTIONS` is per-user `saved_tool_records` rows, and
            they share one sync engine, so this covers all of those tools at once.
            - Goal: a record edited or deleted in any synced tool isn't undone by the next page load.
            - Non-goals: a time on each pending change; cross-device tombstones; the routes or schema; new UI.
            - Acceptance: a save or delete that failed, or never went out before the tab closed, is kept and sent again
              on the next load; the sync badge says pending until then; once confirmed, another device's edit is adopted
              again; another account on the browser is unaffected; the regression tests fail on the old engine; docs updated.
            - [x] `pending-tool-record-changes.ts`, read by `hydrateToolRecords` and the watcher; key classified device-local
            - [x] The merge's own push goes up in batches and skips oversized records; what failed is retried at the next
                  tick instead of being counted as synced
            - [x] A flush that outlives a sign-out no longer leaves a baseline for the next account
            - [x] Tests: `pending-tool-record-changes.test.ts` (19; 11 fail on the old engine), `useToolRecordSync` (+3)
            - [x] Docs: `features/app-ui.mdx`, `dev-docs/packages/debate-search-evidence.mdx`, `debate-webview.mdx`
            - [ ] PR review and merge
      - [ ] Don't upload every local tool record after a reload (from the slice above): a page loaded within ten minutes of
            the tab's last merge skips the merge and has no baseline, so its first tick sends the whole store and can
            overwrite an edit another device made meanwhile. Keep a baseline across reloads, or merge on every load.
      - [ ] Dead code: `fetchRecentCloudItems` / `buildRecentCloudItems` / `deleteCloudLibraryItem`
            (`debate-round` `state/cloudLibrary*.ts`) have no caller since the "recent cloud items" widget went
            away. Either remount them in the UI (Settings → saved data or the dashboard) or delete them. If
            they're remounted, make them skip non-array bodies and rows missing string fields: today one
            malformed synced row makes `.trim()` throw and blanks the whole list. Needs the owner to choose.
      - [ ] **In progress — Keep a research goal change that didn't reach the account** (PR #3271, branch
            `claude/gifted-babbage-5a6fz3`, started 2026-12-22). The goal is `user_settings.research_progress_goal`. This is the
            research goal half of the "Remember a brainstorm timer or research goal change" follow-up in PR #3267.
            - Goal: a research goal set or cleared while signed in isn't undone by the next visit.
            - Non-goals: the brainstorm timer; a failure notice; retrying without an edit or page load; a time on the
              pending change; the first sign-in merge below; the settings route.
            - Acceptance: a goal set or cleared before the account load answered, after it failed, or whose save failed is
              kept on the next visit and sent then; once confirmed, another device's goal is adopted again; quick edits go
              out one at a time, newest last; the regression tests fail on the old hook; docs updated.
            - [x] `state/pendingResearchGoalChanges.ts` (device-local marker), used by `useResearchProgressGoalSync`
            - [x] Tests: `useResearchProgressGoalSync.test.tsx` (+7, all fail on the old hook),
                  `pendingResearchGoalChanges.test.ts`; key classified in `storage-key-coverage.test.ts`
            - [x] Docs: `features/research.mdx`, `dev-docs/packages/debate-team-collaboration.mdx`
            - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,118 passed, 1 failed
                  (a 5s timeout in `ranking-profile-pages.test.tsx`, which passes on its own); `vp lint` clean
            - [ ] PR review and merge
      - [ ] Say when a research goal change hasn't reached the account, with **Try again**, in `ResearchProgressPanel` (from
            the slice above): today it is sent again only with the next edit or page load, and the panel says nothing.
      - [ ] First sign-in merge for the research goal: a goal set while signed out is kept locally but never pushed
            when the account has none. Needs the owner to choose local-wins or account-wins.
      - [ ] **In progress — FIAT opens the wrong flow, or none** (PR #3250, branch `claude/gifted-babbage-thckfl`, started
            2026-12-21). Listed here rather than under In Progress because open PRs #3247–#3249 all edit that section.
            - Goal: creating, deleting or linking to a flow or round always leaves the right flow open.
            - Non-goals: remembering the open flow across reloads; the account save routes; `FileExportDialog`.
            - Acceptance: New flow opens the new flow (from the start screen too); New round opens the round's flow;
              `/debate/<slug>` opens a flow of that round; deleting another flow keeps the open one, deleting the open
              one opens the nearest un-archived flow; regression tests fail on the old code; docs updated.
            - [x] `useFlowHandlers` / `DebateRoundPanel` pass an index, not a timestamp id, to `setSelected`
                  (`selectedAfterDelete`); `useRoundEditorForm` and `useRoundFromSlug` now set the selection
            - [x] Tests: `flow-page-hooks`, `DebateRoundPanel`, `useRoundEditorForm`
            - [x] Docs: `features/rounds.mdx`, `dev-docs/packages/debate-round.mdx` (Which flow is open)
            - [x] Verification (with #3248's build fix, cherry-picked here): `bun run typecheck` 34/34; `bun run build` 4/4;
                  package suite 2,594/2,594; `bun run coverage` 34,037 passed, 12 failed, the same 12 PR #3248 lists as
                  red on master; the 7 regression tests fail on the old source
            - [ ] PR review and merge
      - [ ] **In progress — Keep a settings change that didn't reach the account** (PR #3265, branch `claude/gifted-babbage-wrlmxr`,
            started 2026-12-22). Listed here because the open PRs edit the In Progress section.
            Editor and flow grid settings are `user_settings` columns, and the account's copy wins on each load.
            - Goal: a setting changed while signed in isn't undone by the account's older copy on the next visit.
            - Non-goals: a "not saved" notice; remembering unsaved changes across reloads; the `/api/settings` route.
            - Acceptance: a change is saved when the page is left or hidden during the debounce; a failed save is sent
              again with the next settings change, on `online` or on leaving; a change made while the flow editor loads
              the account is kept; visiting `/settings` alone saves nothing; regression tests fail on the old hooks; docs updated.
            - [x] `useAccountFlowSettingsSync` (`debate-flow`) and `useEditorPreferencesSync` (`debate-webview`)
            - [x] Tests: `cov-ui-hooks.test.tsx`, `useEditorPreferencesSync.test.tsx`; 12 fail on the old hooks
            - [x] Docs: `features/app-ui.mdx`, `dev-docs/packages/debate-flow.mdx`
            - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; `vp lint` clean; coverage in two shards 34,118
                  passed, 0 failed (with #3257's `storage-key-coverage` fix and #3263's ProseMirror pin cherry-picked);
                  not checked in a real browser
            - [ ] PR review and merge
      - [ ] Retry reading account settings when the first load fails (from the settings slice): both hooks then stay off for
            the whole visit, and the next successful load undoes what was changed. Retry on `online`, and keep the unsent
            keys in `localStorage` so a reload doesn't lose them (classify the key in `storage-key-coverage.test.ts`).
      - [ ] Dead code: `debate-flow`'s `src/lib/sync/accountSettingsClient.ts` is a second flow settings sync that only
            `sync-menu-update.test.ts` imports. Check `src/lib/sync/accountSettings.ts` too, then delete them or say why they stay.
      - [ ] Flow import / export is unreachable: `debate-round`'s `src/dialogs/FileExportDialog.tsx` has tests but nothing
            mounts it. Either add it to Flow History or delete it. If it is mounted, check each imported row with
            `isValidFlow` first: today any JSON array replaces every flow. Needs the owner to choose.
      - [ ] **In progress — Retry a flow auto-save that failed** (PR #3260, branch `claude/gifted-babbage-h4repl`, started
            2026-12-22). Listed here rather than under In Progress because open PRs #3257–#3259 all edit that section.
            - Goal: the last edit to a `saved_flows` flow before a dropped connection still reaches the account.
            - Non-goals: auto-saving rounds; flushing on tab close (a cut-off request could land unconfirmed); the routes.
            - Acceptance: no answer, 408, 429 and 5xx are retried with a growing delay and on `online`; other refusals and
              conflicts wait for the next edit; a 409 against this browser's own unanswered save is adopted, any other
              copy is left alone; a closed page's saver never retries old content; regression tests fail on the old code;
              docs updated.
            - [x] `createFlowAutoSaver` retries, `retry()`; `useFlowAutoSave` listens for `online`; `SavedFlowRequestError`
            - [x] Tests: `flowAutoSave`, `useFlowAutoSave`, `saved-flows-client`
            - [x] Docs: `features/app-ui.mdx`, `dev-docs/packages/debate-round.mdx` (Flow auto-save)
            - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; `vp lint` clean; coverage in two shards 34,120
                  passed, 1 failed (`storage-key-coverage`, red on master; #3257's fix cherry-picked here, passes now); not
                  checked in a real browser
            - [ ] PR review and merge
      - [ ] **In progress — Auto-save rounds already on the account** (PR #3264, branch `claude/gifted-babbage-a7b09f`,
            stacked on PR #3260, started 2026-12-22). Rounds are per-user `saved_rounds` rows.
            - Goal: a changed judge, winner or grade of a saved round reaches the account without saving it again.
            - Non-goals: uploading rounds that aren't on the account (mode `"all"` included); the routes; a settings control.
            - Acceptance: only account rounds are saved, under the flow saver's retry and conflict rules; a flow or round
              removed from the account isn't put back by an edit; a manual save after an auto-save doesn't report a false
              conflict; a round loaded on a second device auto-saves there; regression tests fail on the old code; docs updated.
            - [x] Shared `createAccountAutoSaver` / `useAccountAutoSave`; `createRoundAutoSaver`, mounted in `DebateRoundPanel`
            - [x] `FlowHistoryDialog` forgets what it removes, records what it loads, and saves on the newest known version
            - [x] The saved-data restore report names the setting "Flow and round auto-save"
            - [x] Tests: `roundAutoSave` (new), `FlowHistoryDialog` (+5, all fail on the old dialog), `DebateRoundPanel`,
                  `flowAccountStatus`, `saved-rounds-client`
            - [x] Docs: `features/app-ui.mdx`, `features/rounds.mdx`, `dev-docs/packages/debate-round.mdx`
            - [x] Verification: `bun run typecheck` 34/34 (with #3263's ProseMirror pin cherry-picked); `bun run coverage` 34,137 passed,
                  0 failed; `bun run build` 4/4; `vp lint` no new warnings; auto-save, manual save and removal checked in
                  Chromium against the built Worker with a mocked account API
            - [ ] PR review and merge
      - [ ] **In progress — Don't put back an item removed on another device** (PR #3270, branch `claude/gifted-babbage-wmkoci`,
            stacked on PR #3264, started 2026-12-22). `saved_flows` / `saved_rounds` are per-user D1 rows.
            - Goal: a flow or round removed from the account on one device isn't re-created by an open tab's next edit.
            - Non-goals: remembering the removal across reloads (mode `"all"` uploads it again, as after a removal made
              here); deleting the local copy; tombstones or a migration.
            - Acceptance: an auto-save of an item the account held answers 410 when the row is gone and writes nothing;
              auto-save stops for it in every mode, and the flow tab / round card says it was removed; saving it from Flow
              History puts it back and auto-save resumes; clients that don't send the new flag are unaffected; docs updated.
            - [x] Bug found on the way, also on master (own commit, cherry-pickable): `PUT` answered an `updatedAt` with
                  milliseconds while the column holds whole seconds, so using it as `baseUpdatedAt` made nearly every later
                  save of the same flow or round, auto-saves included, a false conflict; `nextSaveStamp` fixes the stamp
            - [x] Routes: `requireExisting` on `PUT /api/flows/[clientId]` and `/api/rounds/[clientId]` updates only
            - [x] `createAccountAutoSaver` sends it for items the account held; new account status `"removed"`
            - [x] Tests: `saved-flows-rounds-routes`, `save-stamp`, `flowAutoSave`, `roundAutoSave`, `flowAccountStatus`, both clients, both markers
            - [x] Docs: `features/app-ui.mdx`, `dev-docs/packages/debate-round.mdx`
            - [x] Verification: `bun run typecheck` 34/34; `bun run build` 4/4; coverage in two shards 34,153 passed, 0 failed;
                  `vp lint` no new warnings; the stamp test fails on the old routes; not checked in a real browser
            - [ ] PR review and merge
      - [ ] Auto-save a flow loaded from the account on a second device: `handleLoadCloudFlow` records no baseline, because
            opening a flow rewrites `archived` and would save it again at once, making the first device conflict.
      - [ ] "Better tool UI" needs a concrete brief (which tools, which pages, what's wrong today) before it can
            be planned; the owner is reworking the sidebar settings / account buttons themselves (`fa6fede`).



<p align="center">
    <img src="https://i.imgur.com/eIQB4Sp.png" width="300">
</p>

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
    <img width="300" src="https://i.imgur.com/gQMOvHF.png" />
</p>

### 📝 [REASON](https://debate-ai.com/research/docs): Research Editor for Annotated Summaries in Outline Notation

Built on **[Debate Editor](https://github.com/debate/debate-editor)**, a ProseMirror engine. See the [full feature list](./packages/research/debate-editor/README.md#debate-editor-features).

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
- **[Team Rankings](https://debate-ai.com/rank)**: every season since 2015-16 for PF, LD, Policy, and college, with Elo ratings, TOC bids, and aff/neg win rates
- **Team and school pages** with a matchup simulator

### 🧩 Take It With You

- **[Chrome extension](https://chromewebstore.google.com/detail/noecbaibfhbmpapofcdkgchfifmoinfj)**: read any article, PDF, or YouTube transcript in an on-page panel, check whether a page has already been cut, search any selection, and run the editor offline
- **[Desktop and Android apps](https://debate-ai.com/#downloads)**: Windows, macOS, Linux, and Android
- **[MCP server](https://debate-ai.com/docs/features/app-ui#mcp-server)**: give Claude, ChatGPT, or Cursor access to cards, videos, and your saved rounds

Looking for the File Market, Prediction Markets, News, Rules & Glossary, or quests and leaderboards? **[All Features](https://debate-ai.com/practice/features)** lists every tool.

## Contributing

```
npx git0 debate/ai
```
- Start developing locally, develop features, open ideas in discussions, and submit a PR!
- [API Reference](https://debate-ai.com/api) — Interactive Scalar docs generated from [`debate-openapi.yml`](./packages/platform/debate-api-client/debate-openapi.yml) with [`debate-api-client`](./packages/platform/debate-api-client) ([npm](https://www.npmx.dev/package/debate-api-client))
- Open questions and larger proposals belong in
[Discussions](https://github.com/debate/debate-ai.com/discussions); bugs and scoped work
belong in Issues.
- See [LICENSE.md](./LICENSE.md); third-party packages carry their own `LICENSE` and `THIRD-PARTY-NOTICES.md`.
- 🌟 Star this repo so it will grow and get new features!

