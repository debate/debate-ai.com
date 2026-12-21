# Account data & tool integration (scheduled run, 2026-12-19)

Idea: "integrate all the tools, user settings, link flows/docs/debates to users in SQL, surface tools in the UI."
PRs #3034–#3231 merged. This run (2026-12-21, twenty-fourth): answer 503, not 401, on notifications and
referrals (`/api/notifications`, `/api/referrals`) when the session lookup fails.

## In Progress

- [ ] **Answer 503, not 401, on notifications and referrals when the session lookup fails** (PR #3235, branch
      `claude/gifted-babbage-t1c774`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. `/api/notifications` (feed `GET`, mark-read `PATCH`), `/api/referrals` (`GET`) and
      `/api/referrals/claim` (`POST`) — the user's account notification feed and their referral link / claimed code —
      read a failed session lookup as "signed out" and answered 401; `/api/notifications` was not in
      `withRouteErrors`.
      - Goal: every verb answers `503 busy` + `Retry-After` and marks no notification read, mints no referral code
        and claims no referral when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 in the notifications poller or the referral dialog; the other route families
        (still in the follow-up).
      - Acceptance: the 3 files use `getUserIdOrUnavailable` inside `withRouteErrors`; Vitest covers 503 / 401 for
        all 4 verbs (PATCH both shapes), 200 for the reads, and writes-nothing (readAt, referral codes, referrals);
        dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 3 route files; wrap `/api/notifications` in
        `withRouteErrors`
      - [x] Tests: new `lib/api/__tests__/notifications-referrals-routes-session-unavailable.test.ts`; the existing
        `notifications-route.test.ts` and `settings-notifications-preferences.test.ts` mock the new helper
      - [x] Docs: `dev-docs/database/app-schema.md` (Notifications and referrals session failures)
      - [x] Fix master (separate commit): `0016a0b` added `runTabroomHistoricalScrapeCron` calling
        `getDBFromContext`, which `lib/tournaments/tabroom-historical-scrape.ts` imported with `import type` —
        `bun run typecheck` failed (TS1361) and the cron would throw a `ReferenceError`; now a value import
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule, after the
        type-import fix); focused tests 37/37 (4 notifications / referrals files); `bun run build` passed;
        `bun run coverage` 33,908 passed, 9 failed (school-logo tests for `valley-high.png` and
        `colleyville-heritage.png`, pre-existing on master and tracked below)
      - [ ] PR review and merge

## Completed

- [x] **Answer 503, not 401, on Online Challenges when the session lookup fails** (PR #3231, branch
      `claude/gifted-babbage-y6r7ao`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. `/api/debate-challenges` (board `GET`, send `POST`) and `/[challengeId]` (`GET`,
      `PATCH`) — the user's asynchronous written debates and their XP — read a failed session lookup as "signed out"
      and answered 401. Both files were already in `withRouteErrors`.
      - Goal: every verb answers `503 busy` + `Retry-After` and sends, settles or moves no challenge, runs no AI turn
        and notifies nobody when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 in the Online Challenges board; the other route families (still in the
        follow-up).
      - Acceptance: the 2 files use `getUserIdOrUnavailable`; Vitest covers 503 / 401 for all 4 verbs, 200 for the
        board, and writes-nothing (challenge row, notifications, no model call); dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 2 route files
      - [x] Tests: new `lib/api/__tests__/debate-challenges-routes-session-unavailable.test.ts`; the existing
        `lib/debate-challenges/__tests__/debate-challenges-routes.test.ts` mocks the new helper
      - [x] Docs: `dev-docs/database/app-schema.md` (Online Challenges session failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        23/23 (2 debate-challenges route files); `bun run build` passed; `bun run coverage` 33,892 passed, 9 failed
        (school-logo tests for `valley-high.png` and `colleyville-heritage.png`, pre-existing on master and tracked below)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on the judge pool when the session lookup fails** (PR #3229, branch
      `claude/gifted-babbage-fah1iz`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. `/api/judge-pool` (pool `GET`), `/listing` (`PUT`), `/hires` (`POST`) and
      `/hires/[hireId]` (`PATCH`) — the user's judge listing and the hire requests they send and answer — read a failed
      session lookup as "signed out" and answered 401. All 4 were already in `withRouteErrors`.
      - Goal: every verb answers `503 busy` + `Retry-After` and saves no listing, sends or moves no hire request and
        notifies nobody when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 in the Judge Pool panel; the other route families (still in the follow-up).
      - Acceptance: the 4 files use `getUserIdOrUnavailable`; Vitest covers 503 / 401 for all 4 verbs, 200 for the
        pool, and writes-nothing (listing, hire row, notifications); dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 4 route files
      - [x] Tests: new `lib/api/__tests__/judge-pool-routes-session-unavailable.test.ts`; the existing
        `lib/judge-pool/__tests__/judge-pool-routes.test.ts` mocks the new helper
      - [x] Docs: `dev-docs/database/app-schema.md` (Judge pool session failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        17/17 (2 judge-pool route files); `bun run build` passed; `bun run coverage` 33,882 passed, 9 failed (school-logo
        tests for `valley-high.png` and `colleyville-heritage.png`, pre-existing on master and tracked below)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on Practice Partners when the session lookup fails** (PR #3226, branch
      `claude/gifted-babbage-6npx5x`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. `/api/practice-partners` (board `GET`), `/profile` (`PUT`), `/match` (`POST`),
      `/challenges` (`POST`) and `/challenges/[challengeId]` (`PATCH`) — the user's practice profile and the
      challenges they send and answer — read a failed session lookup as "signed out" and answered 401. All 5 were
      already in `withRouteErrors`.
      - Goal: every verb answers `503 busy` + `Retry-After` and saves no profile, draws no match, sends or moves no
        challenge and notifies nobody when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 in the Practice Partners panel; the other route families (still in the
        follow-up).
      - Acceptance: the 5 files use `getUserIdOrUnavailable`; Vitest covers 503 / 401 for all 5 verbs, 200 for the
        board, and writes-nothing (profile, challenge row, notifications); dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 5 route files
      - [x] Tests: new `lib/api/__tests__/practice-partners-routes-session-unavailable.test.ts`; the 2 existing
        practice-partners route tests mock the new helper
      - [x] Docs: `dev-docs/database/app-schema.md` (Practice Partners session failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        39/39 (3 practice-partners route files); `bun run build` passed; `bun run coverage` 33,855 passed, 6 failed (school-logo
        tests for `valley-high.png`, pre-existing on master and tracked below)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on round recordings, shared video playlists and the own judge paradigm when the session
      lookup fails** (PR #3223, branch `claude/gifted-babbage-ptgwea`, started 2026-12-21) — next slice of the "Move the remaining
      account routes off `getUserId`" follow-up. `/api/round-recordings` (+ `/file`), `/api/video-playlists/[id]`
      (PUT / DELETE) and `/api/judge-paradigms/me` (+ `/verify`) — the user's saved round audio/video in R2, their
      shared playlists and their paradigm — read a failed session lookup as "signed out" and answered 401; the two
      round-recording files were not in `withRouteErrors` at all.
      - Goal: every account-only verb answers `503 busy` + `Retry-After` and uploads, lists, streams, shares, deletes,
        saves or verifies nothing when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503; the public playlist `GET` (a failed lookup stays a guest there); the other
        route families (still in the follow-up).
      - Acceptance: the 5 files use `getUserIdOrUnavailable` inside `withRouteErrors`; Vitest covers 503 / 401 for all
        8 account verbs, 200 for the reads, writes-nothing (no R2 call, no Tabroom fetch, no paradigm row, playlist
        kept on DELETE) and the guest playlist GET; dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 5 route files; wrap the round-recording `GET` / `PUT`
        and file `GET` in `withRouteErrors`
      - [x] Tests: new `lib/api/__tests__/recordings-playlists-paradigm-routes-session-unavailable.test.ts`; the 3
        existing route tests mock the new helper
      - [x] Docs: `dev-docs/database/app-schema.md` (Round recordings, shared playlists and own paradigm session
        failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        43/43 (4 route test files); `bun run build` passed; `bun run coverage` 33,840 passed, 0 failed
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on the account settings routes when the session lookup fails** (PR #3219, branch
      `claude/gifted-babbage-v78x3i`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. The 5 route files behind `/api/settings/notifications`, `/api/settings/privacy`,
      `/api/settings/privacy/deletion-requests`, `/api/settings/tabroom` and `/api/settings/welcome` (the user's
      notification, privacy, Tabroom and welcome settings) read a failed session lookup as "signed out" and answered
      401, and none were in `withRouteErrors`.
      - Goal: every verb answers `503 busy` + `Retry-After` and saves nothing (no preference, deletion request,
        Tabroom sign-in or forget, welcome flag) when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503; the generic `/api/settings` route; the other route families (still in the
        follow-up).
      - Acceptance: all 5 files use `getUserIdOrUnavailable` / `getSessionOrUnavailable` inside `withRouteErrors`;
        Vitest covers 503 / 401 for all 12 verbs, 200 for every read, and 503-writes-nothing; dev-docs updated.
      - [x] Swap `getUserId` / `getSession` → the `…OrUnavailable` helpers in the 5 route files; wrap every verb in
        `withRouteErrors`
      - [x] Tests: new `lib/api/__tests__/settings-routes-session-unavailable.test.ts` (12 verbs × 503 / 401, 5 reads
        × 200, writes-nothing incl. no Tabroom fetch); the 4 existing settings route tests mock the new helpers
      - [x] Docs: `dev-docs/database/app-schema.md` (Account settings API session failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        53/53 (5 settings route files); `bun run build` passed; `bun run coverage` 33,793 passed, 1 failed
        (`cursor-rules-from-claude`, pre-existing on master and tracked below)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on the saved-data API when the session lookup fails** (PR #3216, branch
      `claude/gifted-babbage-x0ilve`, started 2026-12-21) — next slice of the "Move the remaining account routes off
      `getUserId`" follow-up. The 6 route files under `/api/settings/saved-data` (counts + every `?export=`, restore
      `POST`, `[kind]` list / download / `DELETE`, `more/[key]`, `recent`, `tools`, `tools/[collection]`) read a
      failed session lookup as "signed out" and answered 401, and none were in `withRouteErrors`. These are the routes
      that link saved flows, docs and debates to the account, so a D1 blip told a signed-in user they were signed out.
      - Goal: every verb answers `503 busy` + `Retry-After` and restores / deletes nothing when the lookup fails; a
        real sign-out stays 401.
      - Non-goals: client retry on 503 (the readers already treat non-OK as "couldn't load"); the other route
        families (still in the follow-up).
      - Acceptance: all 6 files use `getUserIdOrUnavailable` / `getSessionOrUnavailable` inside `withRouteErrors`;
        Vitest covers 503 / 401 / 200 for every read verb and 503-writes-nothing for restore and delete; dev-docs
        updated.
      - [x] Swap `getUserId` / `getSession` → the `…OrUnavailable` helpers in the 6 route files; wrap every verb in
        `withRouteErrors`
      - [x] Tests: new `lib/api/__tests__/saved-data-routes-session-unavailable.test.ts` (7 reads × 503 / 401 / 200;
        restore `POST` and item `DELETE` 503 write nothing); the 15 existing saved-data route tests mock the new
        helpers
      - [x] Docs: `dev-docs/database/app-schema.md` (Saved-data API session failures)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        147/147 (16 saved-data route files); `bun run build` passed; `bun run coverage` 33,751 passed, 1 failed
        (`cursor-rules-from-claude`, pre-existing on master and tracked below)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on the custom persona library, sprint sessions and word-count rounds when the session
      lookup fails** (PR #3213, branch `claude/gifted-babbage-7sboid`, started 2026-12-21) — next slice of the "Move the
      remaining account routes off `getUserId`" follow-up. The 6 account-only route files behind
      `/api/custom-opponent-personas` (+ `[id]`), `/api/sprint-sessions` (+ `[sessionId]`) and
      `/api/word-count-rounds` (+ `[roundId]`) still read a failed session lookup as "signed out" and answered 401;
      the persona and sprint routes were not in `withRouteErrors` at all.
      - Goal: every verb answers `503 busy` + `Retry-After` and writes nothing when the lookup fails; a real sign-out
        stays 401.
      - Non-goals: client retry on 503 (the three clients return `null` only on 401 and throw otherwise; their hooks
        catch); the no-auth `GET /api/custom-opponent-personas/shared` (a failed lookup there only stops it filtering
        out the viewer's own shared personas, so it stays on `getUserId`); the other route families (still in the
        follow-up).
      - Acceptance: all 6 files use `getUserIdOrUnavailable` inside `withRouteErrors`; Vitest covers 503-writes-
        nothing for every verb and 200 / 401 / 503 for each list; dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 6 route files; wrap the persona and sprint `GET` /
        `PUT` / `DELETE` in `withRouteErrors`
      - [x] Tests: `synced-records-by-id-routes-more.test.ts` (persona / sprint PUT + DELETE → 503, nothing written;
        persona and sprint list 200 own-rows-only / 401 / 503), `word-count-rounds-route.test.ts` (list / PUT /
        DELETE → 503, nothing written)
      - [x] Docs: `dev-docs/packages/debate-practice-drills.mdx`, `dev-docs/packages/debate-team-collaboration.mdx`
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused tests
        38 passed / 1 skipped (Daily Best Card comments, still on `getUserId`); `bun run build` passed;
        `bun run coverage` 33,718 passed, 0 failed
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on rebuttal drills, rebuttal redos and the speech send log when the session lookup
      fails** (PR #3209, branch `claude/gifted-babbage-u2tyl9`, started 2026-12-21) — next slice of the "Move the remaining
      account routes off `getUserId`" follow-up. The 7 route files behind `/api/rebuttal-drills` (+ `[drillId]`),
      `/api/rebuttal-redos` (+ `[redoId]`, `[redoId]/audio`) and `/api/speech-send-log` (+ `[entryId]`) still read
      a failed session lookup as "signed out" and answered 401; the redo audio and send-log routes were not in
      `withRouteErrors` at all.
      - Goal: every verb answers `503 busy` + `Retry-After` and writes nothing (no drill, redo, R2 object or
        send-log row) when the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 (the clients throw on non-401 and their callers catch); the other route
        families (still in the follow-up).
      - Acceptance: all 7 files use `getUserIdOrUnavailable` inside `withRouteErrors`; Vitest covers 503-writes-
        nothing for every verb and 200 / 401 / 503 for the send-log list; dev-docs updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 7 route files; wrap the redo audio `PUT` / `GET`
        and the send-log `GET` / `PUT` / `DELETE` in `withRouteErrors`
      - [x] Tests: `rebuttal-drills-routes.test.ts` (GET / POST / GET one / PATCH → 503, nothing changed),
        `rebuttal-redos-routes.test.ts` (GET / POST / PATCH / audio PUT + GET → 503, no rows or R2 objects),
        `synced-records-by-id-routes-more.test.ts` (send-log list 200/401/503; PUT / DELETE 503 writes nothing)
      - [x] Docs: `dev-docs/packages/debate-practice-drills.mdx`, `dev-docs/packages/debate-editor.mdx`
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule); focused
        tests 40/40; `bun run build` passed; `bun run coverage` 33,677 passed, 5 failed (all pre-existing on master
        and tracked below: `d1-ip-rate-limit`, `history-december-changelog`, the 3 sidebar-rail cases)
      - [x] Merged 2026-12-21

- [x] **Answer 503, not 401, on Learn card/deck, Quick Card and coach-material sync when the session lookup fails**
      (PR #3208, branch `claude/gifted-babbage-o0ggco`, started 2026-12-20) — next slice of the "Move the
      remaining account routes off `getUserId`" follow-up. The 8 route files behind `/api/learn-cards`,
      `/api/learn-decks`, `/api/quick-cards` and `/api/coach-materials` (lists, `PUT` / `PATCH` / `DELETE` by id,
      and Quick Cards' clear-all `DELETE`) still read a failed session lookup as "signed out" and answered 401.
      - Goal: every verb answers `503 busy` + `Retry-After` and writes nothing when the lookup fails; a real
        sign-out stays 401.
      - Non-goals: client retry on 503 (the list clients throw on non-401 and their callers already catch, so no
        visible change); the other route families (still in the follow-up).
      - Acceptance: all 8 files use `getUserIdOrUnavailable` (all were already in `withRouteErrors`); Vitest covers
        503-writes-nothing for each per-record verb, 200 / 401 / 503 for each list `GET`, and the Quick Cards
        clear-all; dev-doc updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 8 route files
      - [x] Tests: `lib/api/__tests__/synced-record-routes.test.ts` (failing-session mock, 3 × 503 per-record cases,
        4 × list GET 200/401/503, quick-cards clear-all 503/401/200)
      - [x] Docs: `dev-docs/packages/debate-editor.mdx` (feature pages unchanged: no user-visible change)
      - [x] Verification: `bun run typecheck` 34/34; focused tests 93/93 (`synced-record-routes`,
        `saved-rows-corrupt-data-route`, `saved-data-restore`)
      - [x] `bun run build` passed; `bun run coverage` 33,673 passed, 5 failed (all pre-existing on master and
        tracked below: `d1-ip-rate-limit`, `history-december-changelog`, the 3 sidebar-rail cases)
      - [x] Merged 2026-12-20

- [x] **Answer 503, not 401, on the id-keyed account-sync routes when the session lookup fails** (PR #3206, branch
      `claude/gifted-babbage-qoeygw`, started 2026-12-20) — next slice of #3205's follow-up ("move the other
      `app/api` routes that still call `getUserId` on account data, a few per PR"). The 16 route files behind
      drill sets, judge decisions, counsel-panel assessments, tournament results, strategy recommendations,
      round pairings, coach-material versions and the Learn review log still read a failed session lookup
      (D1 overloaded) as "signed out" and answered 401.
      - Goal: `GET` lists and `PUT` / `DELETE` by id answer `503 busy` + `Retry-After` and write nothing when
        the lookup fails; a real sign-out stays 401.
      - Non-goals: client retry on 503 (today's hooks skip the merge on any failure, so no visible change);
        the other route families (#3202 docs, #3205 flows/rounds are open; the rest stay in the follow-up).
      - Acceptance: every one of the 16 files uses `getUserIdOrUnavailable` (all were already in
        `withRouteErrors`); Vitest covers 503 / 401 / 200 for each list and 503-writes-nothing for each PUT and
        DELETE; dev-doc updated.
      - [x] Swap `getUserId` → `getUserIdOrUnavailable` in the 16 route files
      - [x] Tests: `synced-records-by-id-routes.test.ts` (session mock can fail; 8 × PUT/DELETE 503 case;
        8 × list GET 200/401/503), `judge-decisions-round-cap-route.test.ts` mock
      - [x] Docs: `dev-docs/packages/debate-practice-drills.mdx` (feature pages unchanged: no user-visible change)
      - [x] Verification: `bun run build` passed; `bun run typecheck` red only on `7c98aef4`'s TS2322
        (`SpeechControlsTopBar`, follow-up below); `bun run coverage` 33,604 passed, 9 failed (all pre-existing,
        tracked below); the 3 touched test files 77/77
      - [x] Merged 2026-12-20

- [x] **Fix master: the speech top bar crashes on its unset date range** (PR #3204, branch
      `claude/gifted-babbage-bdx7yz`, started 2026-12-20) — `7c98aef4` fed `DateRangeSelector` a `null` range;
      its `value = defaultRange()` default only covers `undefined`, so `value.from` threw (TS2322 in
      `@debate-ai/round` too). Fix: `value={dateRange ?? undefined}`; the bar's compact-height tests read the
      bar's own class; a regression test renders the selector. Non-goal: wiring the range into a list.
      - [x] Fix + tests (`test/SpeechControlsTopBar.test.tsx` 7/7; the new case fails without the fix)
      - [x] Verification: `bun run typecheck` 34/34 (with the `debate-rankings-sync-data` submodule);
        `bun run build` passed; `bun run coverage` red only on the 5 pre-existing failures below (CI agrees)
      - [x] Merged 2026-12-20

- [x] **List and count Group Lessons sessions in Settings → Saved data (Manage)** (PR #3198, branch
      `claude/gifted-babbage-op8e1w`, merged 2026-12-20) — `GROUP_LESSONS_TOOL` in the saved-data summary,
      `more/groupLessons` list and per-row export, API-only. `bun run build` passed; coverage failures were all
      pre-existing (follow-ups below).

- [x] **Put Group Lessons sessions in Download everything; restore the group-watch exports lost in a merge** (PR #3196,
      branch `claude/gifted-babbage-l5ses0`, merged 2026-12-20) — `moreSavedWork.groupLessons` in Export all and
      `?export=sql&key=groupLessons`; Restore skips with a reason; group-watch barrel exports restored.
      `bun run build` passed; coverage failures were all pre-existing (follow-ups below).

- [x] **Open a Team Calendar entry from Manage on its group, day and tab, outlined** (PR #3194, branch
      `claude/gifted-babbage-fmnfo1`, merged 2026-12-20) — `/research?section=calendar&calendarItem=<id>`;
      `bun run typecheck` (34/34) and `bun run build` passed; `bun run coverage` 33,511 passed, 7 failed (all
      pre-existing on master). Its index exports were later dropped from master's merge of #3195 — kept, and the
      group-watch ones restored, by the In Progress item above.

- [x] **Open the AI Outcome Responses dialog itself from Manage** (PR #3193, branch `claude/gifted-babbage-4xu1v3`, 2026-12-20)
      — Manage links now add `&outcomeResponses=<SPEECH>` (`buildOutcomeResponsesOpenHref` /
      `parseOutcomeResponsesSpeech` in `state/outcomeResponsesLinks.ts`); `useOpenOutcomeResponsesFromLink` in the
      speech timer's `useAiOutcomeResponsesAction` opens that speech's dialog on the stored run once the linked round
      or flow is selected (re-checked when runs sync in), never starts a paid run, and drops the param.
      - [x] Link builder + parser + matcher + param stripper, with tests (`test/outcomeResponsesLinks.test.ts`)
      - [x] Hook in the timer menu, with jsdom tests (`test/AiOutcomeResponsesDialog.test.tsx`)
      - [x] Manage href carries the speech (`saved-tool-record-items.ts` + test)
      - [x] Docs: `features/ai-coach.mdx`, `dev-docs/database/app-schema.md`
      - `bun run typecheck` (34/34) and `bun run build` passed; `bun run coverage` 33,499 passed, 7 failed (all
        pre-existing on master, follow-ups below).

- [x] **Fix master: card-ratings "bad stars" test expects the old message** (PR #3192, branch `claude/gifted-babbage-efhufi`,
      2026-12-20) — `setCardRating` and `PUT /api/card-ratings` intentionally accept `stars: null` to clear, so
      `lib/card-ratings/__tests__/queries.test.ts` now expects "… 5 stars (or null to clear).", also rejects `0`,
      and checks a rejected write stores nothing; the stale "1–3 stars" doc comments in `queries.ts` / `route.ts`
      say 1–5. `bun run typecheck` (34/34) and `bun run build` passed; `bun run coverage` 33,487 passed, 7 failed
      (all pre-existing on master, follow-ups below).

- [x] **Open a saved AI Outcome Responses run from Manage on its round or flow** (PR #3191, branch
      `claude/gifted-babbage-19rslm`, 2026-12-20) — `bun run typecheck` (34/34) and `bun run build` passed;
      `bun run coverage` 33,476 passed, 5 failed (all pre-existing on master, follow-ups below). `aiOutcomeResponses` rows link to `/debate?roundId=<id>` /
      `/debate?flowId=<id>` from the run's `round-<id>` / `flow-<id>` scope (`state/outcomeResponsesLinks.ts` in
      `@debate-ai/round`); a malformed scope still opens `/debate`. Tests in `test/outcomeResponsesLinks.test.ts` and
      `saved-tool-record-items.test.ts`.

- [x] **Fix master: bot-checker test passes `"POST"` as the session lookup** (PR #3188, branch
      `claude/gifted-babbage-l75ge1`, 2026-12-20) — `apps/debate-web/lib/http/__tests__/bot-checker.test.ts`
      handed `enforceBotCheck` the string `"POST"` where a `GetSignedInUserId` goes (TS2345), so
      `bun run typecheck` failed for `@debate-ai/web`; it now passes `noSession`. `bun run typecheck` (34/34) and
      `bun run build` passed; the bot-checker suite is 10/10; `bun run coverage` 33,471 passed, 4 failed
      (pre-existing on master, follow-ups below).
- [x] **Validate speech and judge grades on rounds saved to the account** (PR #3185, merged 2026-12-20) —
      `isValidRound` rejects malformed `speechGrades` / `judgeGrades`; 69 tests in `test/savedRounds.test.ts`.
- [x] **Open a saved Flow Annotation from Manage, outlined on `/annotations`** (PR #3178, merged 2026-12-20) —
      `/annotations?annotation=<id>`; `bun run typecheck` and `bun run build` passed; `bun run coverage`
      33,390 passed, 4 failed (pre-existing on master, follow-up below).
- [x] **Open a saved Argument Tree Outline from Manage, outlined on `/outline`** (PR #3177, merged 2026-12-20) — `/outline?outlineRound=<roundId>`; `bun run typecheck`, `bun run coverage` (33,384 passed,
      0 failed) and `bun run build` passed.
- [x] **Open a Pasted-speech verdict from Manage, outlined in AI Judge Decision's Saved verdicts** (PR #3173, merged
      2026-12-20) — `/practice/judge-decision?verdict=<id>`; `bun run typecheck`, `bun run coverage` (33,349 passed,
      0 failed) and `bun run build` passed.
- [x] **Open a saved Judge Paradigm from Manage on AI Judge Decision with its round filled in** (PR #3170, merged
      2026-12-20) — `/practice/judge-decision?roundId=<roundId>`.
- [x] **Point Your Round History's catalog tool page at Debater Stats; restore Manage's lost vulnerability-report
      link** (PR #3164, merged 2026-12-20; the merge-duplicated handler was dropped again by #3166/#3167).
- [x] **Open a Practice Round Simulator round from Manage, outlined in the Round simulator section** (PR #3163,
      merged 2026-12-20) — `/practice/versus-ai?simRound=<roundId>#round-simulator`.
- [x] **Fix master: `history-december-changelog` / `history-wikipedia-summary` tests** — passing on master as of
      2026-12-19 (`bun run coverage`: 33,310 passed, 0 failed).
- [x] **Open a scouted opponent round from Manage, outlined in the Opponent Team Profiles "Logged rounds" list**
      (PR #3157, merged 2026-12-19) — `/research?section=opponents&opponentRound=<id>`.
- [x] **Open a logged judged round from Manage, outlined in the Judge Profiles "Logged rounds" list** (PR #3154,
      merged 2026-12-19) — `/research?section=judges&judgeRound=<id>`.
- [x] **Open a judge profile from Manage, outlined in the Judge Profiles roster** (PR #3146, merged 2026-12-19) —
      `/research?section=judges&judge=<judgeId>`.
- [x] **Open an opponent team profile from Manage, outlined in the Opponent Team Profiles roster** (PR #3141,
      merged 2026-12-19) — `/research?section=opponents&opponent=<teamId>`.
- [x] **Outline a Flow Edit Log entry without a usable flow on the Coach Workspace's Flow stage** (PR #3137, merged
      2026-12-19) — `?flowEdit=<id>#panel-flow-edit-log`.
- [x] **Open a prep note without a usable flow or round from Manage, outlined in the Prep Notes panel**
      (PR #3136, merged 2026-12-19).
- [x] **List Favorite References on a Research Workspace "References" tab, and open one there from Manage**
      (PR #3061, merged 2026-12-16).
- [x] **Title Contributor Availability profiles by contributor, skill level and task load** (PR #3059, merged
      2026-12-16) — `RECORD_TITLE_BUILDERS.contributorAvailability`, title version 16.

- [x] **Restore the Card Revision History title builder lost in a merge** (PR #3056, merged 2026-12-16) —
      `RECORD_TITLE_BUILDERS.revisionHistory` restored, title version 15.
- [x] **Fix master: `@ai-sdk/google-vertex` needs `@ai-sdk/google@4.0.141`** — resolved on master (`bun.lock` now
      resolves `@ai-sdk/google` 4.0.141; PR #3056's build passed).
- [x] **Title Favorite References by title, authors and year, else their citation** (PR #3055, merged 2026-12-16) —
      `RECORD_TITLE_BUILDERS.docsFavoriteReferences`, title version 14.
- [x] **Title Coach Workspace History snapshots by round, side, replaced day, prompt count and AI feedback** (PR #3054,
      merged 2026-12-16) — `RECORD_TITLE_BUILDERS.coachingSessionHistory`, title version 13.
- [x] **Title Contributor Flows by contributor, round, side and argument count** (PR #3050, merged 2026-12-16) —
      `RECORD_TITLE_BUILDERS.roundContributorFlows`, title version 12.
- [x] **Title Vulnerability Reports by round, argument counts and most exposed argument** (PR #3049, merged
      2026-12-16) — `RECORD_TITLE_BUILDERS.vulnerabilityReports`, title version 11.
- [x] **Title Practice Round Simulator rounds by round, day, opponent, paradigm and outcome** (PR #3048, merged
      2026-12-16) — `RECORD_TITLE_BUILDERS.practiceRounds`, title version 10.
- [x] **Outline the linked judge award on the debater's page** (PR #3047, merged 2026-12-16) — Manage links
      `judgeAwards` rows to `/coaching/leaderboard/<debaterId>?award=<awardId>`; `JudgeAwardsSection` outlines,
      marks `aria-current` and scrolls to the award.
- [x] **Open a Debate Versus AI round from Manage on its panel** (PR #3045, merged 2026-12-16) — Manage links
      `aiVersusRounds` rows to `/research?section=workspace&stage=practice&versusRound=<roundId>#panel-practice-vs-ai`;
      `AiVersusRoundPanel` opens, outlines and scrolls to the round. `bun run typecheck` passed; coverage (32,511 tests
      passed) and build were red only on master's `@ai-sdk/google` lockfile break (follow-up below).
- [x] **Title Debate Versus AI rounds by round, format, side and speech count** (PR #3042, merged 2026-12-16)
      — `bun run typecheck` and the `lib/saved-data` suites (472 tests) passed; full coverage/build were red only
      on master's `@ai-sdk/google` lockfile break (follow-up below).
- [x] **Open a judge award on its debater's page from Settings → Saved data → Manage** (PR #3034, merged 2026-12-15)
- [x] **Title Topic Coverage snapshots by topic, day and coverage counts** (PR #3039, merged 2026-12-15)
- [x] **Title Card Revision History; open coaching styles and Flow Edit Log entries; title Quest Streak History and
      Group Challenge Win Events** (PRs #3035–#3038, merged 2026-12-15)
- [x] **Let packages keep deliberate pins through the weekly `bun update --latest` job** (PR #3033, merged 2026-12-15)
- [x] **Fix master: restore the `@hey-api/openapi-ts` and `api2ai` pins in `debate-api-client`** (PR #3030, merged 2026-12-15)
- [x] **Title Judge Awards records by award, debater, judge, tournament and day** (PR #3020, merged 2026-12-15)
- [x] **Title Card Score History records by contributor, card, score and day** (PR #3017, merged 2026-12-15)
- [x] **Title Review Queue records by card, status, author and comment count** (PR #3015, merged 2026-12-15)
- [x] **Title pasted-speech verdicts by judge, day and speech count** (PR #3014, merged 2026-12-15)
- [x] **Title logged judge, opponent and own rounds by the round** (PR #3013, merged 2026-12-15)
- [x] **Open four more saved tool records on their Teamwork tab** (PR #3012, merged 2026-12-15)
- [x] **Open saved tool records on their Teamwork tab** (PR #3011, merged 2026-12-15)
- [x] **Open a followed video channel from Manage and Ctrl/Cmd-K** (PR #3009, merged 2026-12-15)
- [x] **Spread the empty-box Tool data list across tools** (PR #3000, merged 2026-12-15)
- [x] **List recently saved tool records under Tool data in the empty Ctrl/Cmd-K box** (PR #2998, merged 2026-12-15)
- [x] **Let SQL do the whole Tool data match on titled rows** (PR #2989, merged 2026-12-15)
- [x] **Refresh stored tool record titles written by an older title builder** (PR #2987, merged 2026-12-15)
- [x] **Backfill `saved_tool_records.title` for rows synced before the column** (PR #2979, merged 2026-12-15)
- [x] **Tool data search finds older records by any word of their title** (PR #2970, merged 2026-12-15)
- [x] **Ctrl/Cmd-K Tool data search finds records older than the newest 2000** (PR #2968, merged 2026-12-14)
- [x] **Ctrl/Cmd-K finds any tool's saved items by name under "Tool data"** (PR #2964, merged 2026-12-14)
- [x] **Manage titles contributor award announcements by day and winners** (PR #2960, merged 2026-12-14)
- [x] **Manage titles judge profiles by judge and rounds judged** (PR #2963, merged 2026-12-14; duplicate #2957 closed)
- [x] **Manage titles video favorites / hidden videos, video flow charts, argument trees, practice rounds and flow
      summaries** (PRs #2962, #2961, #2959, #2958, #2955, merged 2026-12-14)
- [x] **Practice vs AI "Open as doc" writes the judge's scores as a table** (PR #2965, merged 2026-12-14)
- [x] **Settings → Saved data → Manage titles an opponent team profile by its team and record** (PR #2956, merged 2026-12-14)
- [x] **Fix `readme-media.test.ts` badge mirror on master** (fixed on master by PR #2967)

## Follow-ups (Ideas)

- **Fix master: `valley-high.png` and `colleyville-heritage.png` have no school / tournament logo map entry** —
  `825d88a` (2026-12-20) added `packages/rankings/school-rank/high-schools/valley-high.png` (and `0c38bd7` later added
  `colleyville-heritage.png`, 3 more failures) without the matching wordmark entries, so 6 tests fail
  on master: `debate-rankings` `test/school-logos.test.ts` (4), `school-rank` `test/schools.test.ts` (1) and
  `debate-videos` `test/tournament-logos.test.ts` (1). Needs the maintainer to say whether the logo stays (add the
  map entries) or goes; not taken automatically.
- [x] **Fix master: `cursor-rules-from-claude` expects `debate-predictions` under `rankings/`** — `a968cfb`
  moved `packages/tournaments/debate-predictions` and `packages/tournaments/kuest-prediction-market` to
  `packages/rankings/` without updating path references. Both packages are back under `packages/tournaments/`,
  which matches the remaining docs, migration paths, and the predictions Cursor rule glob.
- ~~**Fix master: `SpeechControlsTopBar` passes `null` to `DateRangeSelector`**~~ — in progress in PR #3204 (it crashed
  the bar at runtime too).
- ~~**List and count Group Lessons sessions in Manage**~~ — done by PR #3198 (see Completed), API-only.
- **Move the remaining account routes off `getUserId`** — after #3202 (REASON docs), #3205 (flows/rounds),
  #3206 (the 8 id-keyed sync families), #3208 (Learn cards/decks, Quick Cards, coach materials), #3209
  (rebuttal drills/redos, speech send log), #3213 (custom personas, sprint sessions, word-count rounds), #3216
  (`settings/saved-data/*`), #3219 (`settings/{notifications,privacy,tabroom,welcome}`), #3223
  (`round-recordings`, `video-playlists/[id]`, `judge-paradigms/me`), #3226 (`practice-partners/*`), #3229
  (`judge-pool/*`), #3231 (`debate-challenges/*`) and this run (`notifications`, `referrals/*`), ~45 `app/api`
  route files still read a failed session lookup as signed out (e.g. `daily-best-card-comments`, `follows`,
  `market/*`, `predictions/*`). Next slice: the remaining
  `useAccountSync`-style families, a few per PR; check each is in `withRouteErrors` first.
- **Decide where "More saved work" lists live now that Settings' Manage is gone** — #2542 removed Settings →
  Saved to your account (counts, More saved work, Manage), but `loadOwnSavedData().sqlTools` and
  `GET /api/settings/saved-data/more/[key]` (topic notes, rebuttal drills, Group Lessons, `SAVED_SQL_TOOLS`)
  are still served and no page reads them. Either surface them (e.g. a Ctrl/Cmd-K "Saved work" group, like
  Tool data) or retire the endpoints; product call, so not taken automatically. Until then, stop adding
  `more/[key]` lists.

- [x] **Let named crawlers GET the public video library (master Build was blocked)** — `7f0d5d04`'s
  `enforceBotCheck` treated a named crawler UA and any `cf.verifiedBotCategory` as a bot and 403'd anonymous
  `/api/*`. The Build smoke browses as Googlebot to get past Turnstile, so `/api/videos` returned 403 and the
  videos grid never grew. Named crawlers and verified bots may now `GET` `/api/videos` and `/api/videos/…`
  without a session; scraper user-agents stay blocked, and crawlers stay blocked on other anonymous `/api/`
  reads.
- ~~**Fix master: `history-december-changelog` fails again**~~ — passes on master as of 2026-12-21 (`9434ddf`). — on master at `7f0d5d04` (2026-12-20)
  `packages/platform/debate-help-docs/test/history-december-changelog.test.ts` expects the December 2026 entry to
  match `/LD \/ PF, Debate, …/` and the regenerated changelog no longer does. Needs whoever regenerates the
  changelog to say whether the test or the generated text is right.
- ~~**Fix master: D1 IP rate-limit caps disagree with `wrangler.jsonc`**~~ — `d1-ip-rate-limit.test.ts` passes on master as of 2026-12-21 (`9434ddf`). — `c3c7e109` (2026-12-20) doubled
  `D1_IP_BURST_LIMIT` / `D1_IP_SUSTAINED_LIMIT` (150→300, 600→1200) in `apps/debate-web/lib/http/d1-ip-rate-limit.ts`
  but not the `ratelimits` bindings in `wrangler.jsonc` / `cloudflare.config.ts`, so
  `lib/http/__tests__/d1-ip-rate-limit.test.ts` fails. Deploy config, so the maintainer picks which caps are right.
- ~~**Fix master: Teamwork sidebar tests miss the new `practice-profile` tab**~~ — passes on master as of 2026-12-20 (`3ddf060c`). — `f1a7bf60` (2026-12-20) added a
  `practice-profile` Research Workspace tab; `debate-webview` `test/components/layout/teamwork-sidebar-sections.test.ts`
  and `test/components/research/cov-app-research-hub.test.tsx` still expect 26 tabs. If the tab is meant to be in the
  Teamwork sidebar, the tests' expected lists are the fix.
- ~~**Fix master: half-landed Sticker Shop / Coaching sections break typecheck and 27 tests**~~ — fixed on master by
  PR #3187 (2026-12-20).

- ~~**Fix master: card-ratings "bad stars" test expects the old message**~~ — fixed this run (see Completed).

- ~~**Fix master: sidebar rail tests**~~ — all pass on master as of 2026-12-21 (`9434ddf`). (About page test passes again as of `7f0d5d04`; the 3 sidebar cases still
  fail) — on master at `79536a99` (2026-12-20), `bun run coverage` fails
  4 tests unrelated to this backlog: `debate-videos` `test/sidebar-icon-rail.test.tsx` ("lists Forums, Lectures, AI
  Journal and Learn to Debate in the Learn stack"), `test/sidebar-rail-sections.test.ts` (two `getSidebarRailApps`
  cases), and `debate-webview` `test/routes/about/page.test.tsx` ("expands into purpose, mission and values
  sections" — `79536a99` trimmed `routes/about/page.tsx`). Needs the maintainer to say whether the tests or the
  pages are right; not taken automatically.

- ~~**Fix master: `docs-dev-code-graph.test.ts` expects one dev-docs page per package**~~ — passes on master as of 2026-12-20 (`3ddf060c`). — commit `cd0a446cf`
  (2026-12-19) deleted `packages/rankings/scholar-rank` but kept `dev-docs/packages/scholar-rank.mdx`, its
  `packages/README.md` section and the `"scholar-rank": ["out"]` entry in `debate-help-docs/lib/code-graph/index.ts`.
  Needs the maintainer to say whether the package is gone for good (drop the page, README section and entry) or
  moving (restore it); not taken automatically.
- **Open a Practice Round Simulator round in the Coach Workspace hub's copy of the panel** — `CoachHub` mounts
  `PracticeRoundSimulatorPanel` too, but `?simRound=` links always go to `/practice/versus-ai`; only worth doing if
  the hub becomes the simulator's main home.

- ~~**Open the AI Outcome Responses dialog itself from Manage**~~ — done this run (see Completed).
- **Restore brings back topic-board notes and rebuttal drills, or Manage can delete them** — needs a product
  call (see `dev-docs/database/app-schema.md` Known gap); not taken automatically.
- **Title the remaining untitled collections** — audit `TOOL_RECORD_COLLECTIONS` for records still listed as
  `<label> · <id>` or by one shared generic field, and give the next one a builder; same pattern, another
  title-version bump. (Judge Awards #3020, Topic Coverage #3039, Debate Versus AI #3042, Practice Round Simulator #3048, Vulnerability
  Reports #3049, Contributor Flows #3050, Coach Workspace History #3054, Favorite References #3055, Contributor
  Availability #3059.) Still falling back after this run's audit: none with record text worth naming —
  the rest are settings/preference records or already hold a generic title field. Re-audit
  for the next collection still falling back.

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

- Service workers, IndexedDB for offline drafting, push notifications for debate updates
- Speech-to-text for arguments, text-to-speech for reading opponent arguments, voice activity detection





<p align="center">
    <img src="https://i.imgur.com/js2vx7c.png" width="800px" />    <br />   
    <a href="https://debate-ai.com"><img height="20px" src="https://img.shields.io/badge/App-blueviolet?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website" /></a>
      <a href="https://d.ebate.app/journal"><img src="https://i.imgur.com/XlRIZzi.png" alt="DOI" /></a>
     <a href="https://www.reddit.com/r/Debate+PublicForumDebate+lincolndouglas+policydebate/"><img  height="20px" src="https://img.shields.io/badge/_Reddit-FF4500?style=for-the-badge&logo=reddit&logoColor=white" alt="Reddit Forum"></a>
    <a href="https://www.tabroom.com/"><img height="20px" src="https://img.shields.io/badge/🏆_Tournaments-informational?style=for-the-badge" alt="Tournaments"></a>
    <a href="https://debate-ai.com/docs"><img src="https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white" alt="Documentation" /></a>
    <a href="https://debate-ai.com/api"><img src="https://img.shields.io/badge/API-blue?logo=fastapi&logoColor=white" alt="API" /></a>
    <a href="https://youtu.be/XB0tzpBUEKQ"><img height="20px" src="https://img.shields.io/badge/YouTube-red?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube" /></a>
    <br />
     <a href="https://stats.uptimerobot.com/V3HfCBM9de?utm_source=status_badge&utm_medium=referral" target="_blank" rel="noopener"><picture><source media="(prefers-color-scheme: dark)" srcset="https://badge.uptimerobot.com/psp/c2c2d21885b0669b44405de2cf8d5e3a.svg?style=logo&theme=dark"><img src="https://badge.uptimerobot.com/psp/c2c2d21885b0669b44405de2cf8d5e3a.svg?style=logo&theme=light" alt="Debate AI"></picture></a>
        <a href="https://deepwiki.com/debate/debate-ai.com"><img src="https://img.shields.io/badge/Ask_DeepWiki-000?logo=github" alt="Ask DeepWiki" /></a>
    <a href="https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml"><img src="https://github.com/debate/debate-ai.com/actions/workflows/cloudflare-workers-deploy.yml/badge.svg?branch=master" alt="CI status" /></a>
    <a href="https://github.com/debate/debate-ai.com/graphs/contributors"><img src="https://img.shields.io/github/contributors/debate/debate-ai.com" alt="Contributors" /></a>
    <a href="https://github.com/debate/debate-ai.com/pulls"><img src="https://img.shields.io/github/issues-pr/debate/debate-ai.com?logo=github&label=PRs" alt="Open Pull Requests" /></a>   <a href="https://discord.gg/FmeEKc7uNP"><img src="https://img.shields.io/discord/1110227955554209923.svg?label=Chat&logo=Discord&colorB=7289da&style=flat" alt="Join Discord" /></a>       
    <br />
      <a href="https://codecov.io/gh/debate/debate-ai.com">    <img src="https://img.shields.io/badge/%EB%AA%A8%20lines-100k-yellow" /></a>
      <a href="https://codecov.io/gh/debate/debate-ai.com"><img src="https://codecov.io/gh/debate/debate-ai.com/graph/badge.svg" alt="Coverage" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/last-commit/debate/debate-ai.com.svg" alt="GitHub last commit" /></a>
    <a href="https://github.com/debate/debate-ai.com/graphs/contributors"><img src="https://img.shields.io/github/commit-activity/m/debate/debate-ai.com" alt="Commit activity" /></a>
    <a href="https://github.com/debate/debate-ai.com/commits/master/"><img src="https://img.shields.io/github/commit-activity/t/debate/debate-ai.com/master?label=commits" alt="GitHub commits" /></a>
    <br />
    <a href="https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" /></a>
       <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/debate/debate-ai.com"><img height="24px" src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare Workers" /></a>
    <img src="https://img.shields.io/badge/Claude-D97757?logo=claude&logoColor=white" alt="Claude" />  <img src="https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white" alt="Next.js" />  <img src="https://img.shields.io/badge/Cloudflare-F38020?logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" /> <img src="https://img.shields.io/badge/shadcn%2Fui-000000?logo=shadcnui&logoColor=white" alt="shadcn/ui" /><a href="https://grab.js.org"><img src="https://img.shields.io/badge/%F0%9F%91%8F%20grab--url-beige" alt="grab.js.org" /></a>
</p>


 Debate-ai is an all-in-one competitive speech and debate platform that combines round tools, practice, research, and tournament features. Its FIAT interface offers format-specific flows (PF, LD, Policy, NDT), timers, a recorder, shareable round links, and AI judge decisions based on your saved paradigms and flow summaries. You can also run timed practice rounds against 13 AI opponent personas for a scored result, with prep and coaching workspaces to support them. The research side includes about 3,600 debate videos (roughly 2,700 rounds and 900 lectures) and a crowdsourced card library with full-text search, AI analysis, and source verification. The REASON editor adds structured outlines, lossless .docx round-tripping, real-time collaboration, and AI tools like a card cutter and research chat. Tournament features cover live Tabroom search, pairings and results, hosting, judge paradigms, and rankings back to 2015-16 with Elo ratings and a matchup simulator. The platform is also available through a Chrome extension, desktop and Android apps, and an MCP server for Claude, ChatGPT, or Cursor. It is built on Next.js and shadcn/ui on Cloudflare Workers, with an API, an npm client, a File Market, Prediction Markets, forums, quests, and leaderboards. Documentation lives at debate-ai.com/docs, and community support runs through Discord and GitHub Discussions.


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

