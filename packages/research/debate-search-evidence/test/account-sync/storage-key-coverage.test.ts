/**
 * @fileoverview Guards the "every tool store reaches the user's account" rule.
 *
 * A tool that persists to `localStorage` under a `STORAGE_KEY` constant — or
 * any other `*_KEY` string constant, such as `SOUND_EFFECT_LEVEL_KEY` or
 * `DRAFT_KEY` — must either join `TOOL_RECORD_COLLECTIONS` (the generic account
 * sync), sync through its own route / `user_settings` column, or be declared
 * device-local here. A new store that is none of these is exactly the silent
 * gap this test names: the tool works, nothing fails, and the data never leaves
 * the browser.
 *
 * The scan is textual, so it also sees `*_KEY` constants that are not
 * `localStorage` stores at all (a sessionStorage flag, an IndexedDB record
 * key, a URL hash parameter); those go in `NOT_LOCAL_STORAGE`. Constants named
 * `*API_KEY` are credentials, not storage keys, and are skipped by name, as is
 * any value shaped like a Google API key.
 *
 * Besides constants, the scan reads every literal key passed straight to
 * `getItem / setItem / removeItem("…")`, whatever the receiver
 * (`localStorage`, `window.sessionStorage`, an injected `storage`). A
 * template-string key (`` `debate-recording-${speechName}` ``) is audited by
 * its static prefix, as `debate-recording-*`.
 *
 * A key built from a `*_PREFIX` constant (`CLIP_PREFIX + speechKey`, or a key
 * builder returning `` `${MANIFEST_PREFIX}${roundId}` ``) has no literal for
 * that scan, so it is audited by the prefix's value, as `prefix*`, when the
 * file also makes Web Storage calls (`prefixStoreKeysIn`).
 *
 * It also follows wrappers. A function that hands one of its parameters on
 * as the key of `getItem / setItem / removeItem`, or of another wrapper, is a
 * storage wrapper (`getBulkItem(key)`, `readLocalRecords(key)`,
 * `persist(value, key)`), and a literal passed in that position anywhere in
 * the audited source is a store key, so `setBulkItem("flows", …)` is audited
 * like `localStorage.setItem("flows", …)`. The key may also travel inside an
 * options object: a wrapper that passes `options.key`, or a destructured
 * `{ key }`, is called as `store({ key: "…" })`, and that property is audited.
 * Wrappers are found textually: a function body is read up to the next line,
 * indented no deeper than the definition, that starts with anything but `}`,
 * and a wrapper is known by its name across files.
 *
 * It covers every package's `src/` and the web app's `app/`, `lib/` and
 * `worker/` trees, skipping test folders.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { TOOL_RECORD_COLLECTIONS } from "../../src/account-sync/toolRecordCollections";

// packages/research/debate-search-evidence/test/account-sync → packages/
const PACKAGES_DIR = join(import.meta.dirname, "..", "..", "..", "..");
const WEB_APP_DIR = join(PACKAGES_DIR, "..", "apps", "debate-web");
/** Web-app source trees; `components/`, `public/` and build output hold no stores. */
const WEB_APP_SOURCE_DIRS = ["app", "lib", "worker"];
/** Folders whose files are tests or fixtures, not shipped stores. */
const TEST_DIRS = new Set(["__tests__", "test", "tests"]);
/** `STORAGE_KEY = "…"` and every other `SOME_NAME_KEY = "…"` constant. Group 1 is the name, group 2 the key. */
const STORAGE_KEY_PATTERN = /\b((?:[A-Z][A-Z0-9_]*_)?KEY)\s*=\s*"([A-Za-z0-9_.:-]+)"/g;
/**
 * `SOME_PREFIX = "…"` (also `SOME_KEY_PREFIX`). Group 1 is the name, group 2 the prefix. Only a prefix that
 * builds a key in a file making Web Storage calls is a store: see {@link prefixStoreKeysIn}.
 */
const PREFIX_CONSTANT_PATTERN = /\b([A-Z][A-Z0-9_]*PREFIX)\s*=\s*["'`]([A-Za-z0-9_.:-]+)["'`]/g;
/** Any Web Storage call, whatever the receiver: the file reads or writes `localStorage` / `sessionStorage` itself. */
const ANY_STORAGE_CALL = /\.(?:getItem|setItem|removeItem)\(/;
/** Names that hold a credential rather than a storage key. */
const CREDENTIAL_NAME_PATTERN = /API_KEY$/;
/** Values that are a Google API key (e.g. the public InnerTube key), whatever the constant is called. */
const CREDENTIAL_VALUE_PATTERN = /^AIza[0-9A-Za-z_-]{35}$/;
/** The Web Storage calls a key reaches: `x.getItem(`, `x?.setItem(`, `x.removeItem(`. */
const STORAGE_CALL = String.raw`\.(?:getItem|setItem|removeItem)`;
/** A literal (or template prefix) key. Group 1 is the quote, group 2 the text up to the closing quote or first `${`, group 3 the `${`. */
const LITERAL_KEY = String.raw`^(["'\`])((?:(?!\1|\$\{).)+)(\$\{)?`;
/**
 * A call that may pass a key: a Web Storage method (group 1) or a plain
 * function call (group 2), up to and including its `(`. A method of the same
 * name as a wrapper (`obj.readKey(`) is neither, and neither is prose with a
 * space before the parenthesis (a comment's ``handle (`some-team`)``).
 */
const CALL_PATTERN = new RegExp(String.raw`(${STORAGE_CALL})\(|(?<![\w$.])([A-Za-z_$][\w$]*)\(`, "g");
/**
 * A function definition, up to and including the `(` of its parameter list:
 * `function name(` or `const name = (` (optionally `async`, optionally
 * generic). Group 1 or 2 is the name.
 */
const FUNCTION_DEFINITION_PATTERN =
  /(?:function\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:<[^>]*>)?\()/g;
/** An identifier at the start of a parameter (after any `...`). */
const IDENTIFIER = /^(?:\.\.\.)?([A-Za-z_$][\w$]*)/;

/** Where a storage wrapper takes its key: the argument at `index`, or that argument's `property`. */
interface KeySlot {
  index: number;
  property?: string;
}

/** An expression passed as a key; `property` when it is an options object whose `property` holds the key. */
interface KeyPass {
  expression: string;
  property?: string;
}

/** Stores that sync through a dedicated route, `user_settings` column or saved_* table. */
const SYNCED_ELSEWHERE = new Set([
  "REASON-documents",
  "coachMaterialVersions",
  "coachMaterials",
  "counselPanelAssessments",
  "customOpponentPersonaLibrary",
  // Color theme: the `color_theme` column of `user_settings` (`ThemeDropdown`, Round settings).
  "color-theme",
  // Team Brainstorm Assist session timer: the `brainstorm_session_timer` column of `user_settings`
  // (`useBrainstormSessionTimerSync`, `PUT /api/settings { brainstormSessionTimer }`).
  "brainstormSessionTimer",
  "dailyBestCardComments",
  "debate:flow-auto-save",
  "drillSets",
  "favorite-tools",
  // Username for personal file URLs: a cache of `user_handles` (`/api/users/handle`, use-personal-username.ts).
  "debate-ai:personal-username",
  // First-sign-in welcome: a cache of `user_settings.welcome_dismissed_at` (`/api/settings/welcome`,
  // first-login-welcome.ts). `firstLoginWelcomeSynced`, whether this browser has pushed it, stays device-local.
  "firstLoginWelcomeShown",
  "fontFamily",
  "judgeDecisions",
  "myRankedTeams",
  "myTeamProfile",
  // News stream read / liked state: merged with the account's row by `newsStream.ts`.
  "newsStreamViewerState",
  "outline-filter-presets",
  "qualificationCutoff",
  "qualificationPointsTable",
  "recent-tools",
  "researchProgressGoals",
  "roundPairings",
  "saved-argument-collections",
  // Flows and rounds: kept on device by `bulk-storage.ts` (`getBulkItem("flows")`), synced to `saved_flows` / `saved_rounds`.
  "flows",
  "rounds",
  // Round settings (`debateStyle`, `fontSize`): the matching `user_settings` columns via `UserSettingsPanel`.
  "settings",
  "sprintSessions",
  "strategyRecommendations",
  "streakFreezes",
  "streakLapseReminders",
  "tournamentResults",
  "word-limit-presets",
  "wordCountRounds",
  // Speech start marks are published for every viewer (`sharedVideoAi.ts`); this copy only bridges the publish.
  "debate-videos:speech-starts",
  // A joined round recording's manifest (`round-recording.ts`, keyed by round id): the Join dialog's explicit save
  // uploads it to R2 beside the MP3 through `/api/round-recordings` (`round-recording-cloud.ts`). Until then it
  // describes webcam clips held only in this browser's IndexedDB (`debate-video-clips`).
  "debate-round-recording-*",
]);

/** Stores that describe this browser rather than this user, or hold nothing worth syncing. */
const DEVICE_LOCAL = new Set([
  // REASON file text a closing tab couldn't save (`my-files/unsent-saves.ts`): sent to the account on the next visit.
  "debate-ai:my-files:unsent:*",
  // The same for a rename or move (`my-files/unsent-details.ts`).
  "debate-ai:my-files:unsent-details:*",
  // apps/debate-web/lib/chunk-reload: when this tab last reloaded for a stale chunk.
  "dai-chunk-reload-at",
  // Drill ids whose win already paid Debater Level XP on this device; the drills themselves live in D1.
  "rebuttalDrillPaidWins",
  // Drill ids whose recorded redo already paid Debater Level XP on this device (same rule as the wins above).
  "rebuttalDrillPaidRedos",
  // Video ids whose ≥20% watch already paid Debater Level XP on this device.
  "debaterLevelPaidVideoWatches",
  // Article URLs whose ≥20% scroll in extension reading mode already paid Debater Level XP on this device.
  "debaterLevelPaidArticleReads",
  // flow2 (/flow2): the round being written. The page promises it stays on this device; Save round copies it to the synced `flow2SavedRounds`.
  "debate-ai:flow2:round-v1",

  "accountNotifications:lastSeenId",
  "admin:card-duplicate-buckets-cursor",
  "admin:detect-speeches-cursor",
  "admin:speech-analysis-prompt",
  "admin:watch-ai-cursor",
  // Admin Topics catalog: thumbs on NSDA potential LD/PF options (this browser only).
  "debate-ai.admin.nsda-potential-votes",
  "argumentTreeViewMode",
  "cardShares:lastSeenUpdatedAt",
  "caselist-sync-log",
  // Sync bookkeeping: the custom theme this browser knows the account has selected (`accountColorTheme.ts`).
  "color-theme-account",
  // next-themes light/dark/system preference, read by custom-theme bootstrap / resolveThemeMode.
  "theme",
  "debate-ai.ownAiKey",
  "debate-ai:debug",
  // packages/videos/debate-videos flow-chart modal: the viewer's edited prompt, a per-browser draft.
  "debate-ai:flow-chart:instructions",
  // packages/videos/debate-videos page flow-chart modal (docs toolbar): the reader's edited prompt, a per-browser draft.
  "debate-ai:page-flow-chart:instructions",
  // Pre-sync Response AI keys: moved into the synced `responseAiPreferences` store when the modal opens, then removed.
  "debate-ai:response-ai:prompt",
  "debate-ai:response-ai:settings",
  "debate-ai:speech-fallacy:prompt",
  "debate-ai:speech-judge-draft",
  "debate-ai:my-files:file-index",
  "debate-ai:topic-starters:file-index",
  "debate-videos:outcome-lens",
  "debate-videos:outcome-panel",
  // packages/round/debate-round: flows and rounds removed from the account, so auto-save on this browser doesn't put them back.
  "debate:account-removed-items",
  "debate:account-save-baselines",
  // The same package: content hashes of flow and round saves the account never answered (`unansweredSaves.ts`).
  "debate:account-unanswered-saves",
  "debateVideoIndex",
  // packages/videos/debate-videos My Playlists: which playlist this browser has open, a per-device view choice.
  "debateVideoSelectedPlaylist",
  "debaterDeviceId",
  "flowPresenceHeartbeats",
  "judgeRoundRecordEditHistory",
  "judgeRoundRecordRedoHistory",
  "opponentRoundRecordEditHistory",
  "opponentRoundRecordRedoHistory",
  "persistent-video-player",
  // packages/videos/debate-videos floating player: whether this browser docks the player in the sidebar.
  "persistent-video-player-docked",
  "prepNoteNotifications:lastRecipientId",
  "reason-editor-sidebar-files-open",
  "reason-editor-sidebar-sort",
  "reason-editor-sidebar-topic-split",
  "reason-editor-sidebar-topics-open",
  "round-sidebar-sections",
  "signInPromptsOptedOut",
  "signInPromptsShownAt",
  "topicPresenceHeartbeats",
  "video-timestamps",
  "visitorLocation:v1",
  // Sync bookkeeping: the ids the account held at this browser's last merge, per account (`synced-id-baseline.ts`).
  "toolRecordSyncedIds",
  // Sync bookkeeping: tool records changed here that the account hasn't confirmed, per account (`pending-tool-record-changes.ts`).
  "toolRecordPendingChanges",
  // Word-count rounds deleted here that the account hasn't confirmed removing yet (`pendingWordCountDeletes.ts`).
  "wordCountRounds:pendingAccountDeletes",
  // Practice and prep records deleted here that the account hasn't confirmed removing yet (`account-delete-queue.ts`).
  "counselPanelAssessments:pendingAccountDeletes",
  "customOpponentPersonas:pendingAccountDeletes",
  "drillSets:pendingAccountDeletes",
  "judgeDecisions:pendingAccountDeletes",
  "roundPairings:pendingAccountDeletes",
  "strategyRecommendations:pendingAccountDeletes",
  "tournamentResults:pendingAccountDeletes",
  // Sent speeches removed here that the account hasn't confirmed removing yet (`useSpeechSendLogSync.ts`).
  "speechSendLog:pendingAccountDeletes",
  // Coach materials deleted here that the account hasn't confirmed removing yet (`useCoachMaterialsSync.ts`).
  "coachMaterials:pendingAccountDeletes",
  // The same for Debate Editor quick cards (`quick-cards-store.ts`).
  "quickCards:pendingAccountDeletes",
  // The same for Debate Editor flashcards (`learn-cards-sync.ts`).
  "learnCards:pendingAccountDeletes",
  // The same for its custom decks (`learn-decks-sync.ts`), and each deck as the account last held it
  // (`learn-deck-account-copies.ts`).
  "learnDecks:pendingAccountDeletes",
  "learnDecks:accountCopies",
  // Scheduled sprint sessions cancelled here that the account hasn't confirmed removing yet (`useSprintSessionsSync.ts`).
  "sprintSessions:pendingAccountDeletes",
  // The brainstorm timer change the account hasn't confirmed yet, per account (`pendingBrainstormTimerChange.ts`).
  "brainstormSessionTimer:pendingAccountChange",
  // Argument Library collections changed here that the account hasn't confirmed yet, per account
  // (`savedArgumentCollectionsSync.ts`).
  "saved-argument-collections:pendingAccountChanges",
  // Reminder opt-ins/outs this device made that the account hasn't confirmed yet (`pendingLapseReminderChanges.ts`).
  "streakLapseReminders:pendingAccountChanges",
  // Flow editor settings changed here that the account hasn't confirmed yet, per account (`pendingAccountSettings.ts`).
  "ebb-account-settings-pending",
  // Tools starred or unstarred here that the account hasn't confirmed yet, per account (`pending-favorite-tools.ts`).
  "favorite-tools:pendingAccountChanges",
  // Word-limit and Outline filter presets changed here that the account hasn't confirmed yet, per account
  // (`accountPresetStore.ts`).
  "word-limit-presets:pendingAccountChanges",
  "outline-filter-presets:pendingAccountChanges",
  // The "My Team" profile saved here that the account hasn't confirmed yet, per account (`myTeamProfileAccount.ts`).
  "myTeamProfile:pendingAccountChange",
  // The same for the ranked "My team" picked on `/settings` (`myRankedTeamsAccount.ts`).
  "myRankedTeams:pendingAccountChange",
  // The same for the qualification cutoff on Tournament results (`qualificationCutoffAccount.ts`).
  "qualificationCutoff:pendingAccountChange",
  // Theme, mode, font, font size and debate style picked here that the account hasn't confirmed yet (`accountPreferences.ts`).
  "accountPreferences:pendingAccountChanges",
  // The same for the Debate Editor settings changed on `/settings` (`pending-editor-preferences.ts`).
  "debate-editor-preferences-pending",
  // Research-goal edits this device made that the account hasn't confirmed yet (`pendingResearchGoalChanges.ts`).
  "researchProgressGoals:pendingAccountChanges",
  // Unsent setup drafts for a practice debate vs AI: restored on this device only.
  "botSelectionState",
  "practiceSetupWizard",
  // Caches of server / AI results: rebuilt on demand, nothing the user owns.
  "cardsSearch:defaultResults:v1",
  "debate-videos:speech-segmentations",
  "debate-videos:speech-summaries",
  // Recorder: clip blobs live in this browser's IndexedDB, and recording webcam / screen is a per-browser choice.
  "debate-video-clips",
  "debate-recording-screen",
  // One speech's recorded audio as a data URL: far too large for an account row.
  "debate-recording-*",
  "debate-recording-video",
  // Layout and navigation state of this window.
  "app-dock-hidden",
  "app-sidebar-collapsed",
  "app-sidebar-width",
  "coachHubSection",
  "coachingSection",
  "debate-videos:mini-player-on-top",
  // Forum threads: threaded or flat replies in this window, a view toggle like `argumentTreeViewMode`.
  "debate-forum-reply-layout",
  "newsAndForumsSection",
  "practiceDebatesSection",
  "researchHubSection",
  "sidebar-icon-animations",
  // Hover auto-click on the sidebar rail: a per-browser pointer preference, like the icon animations.
  "sidebar-autoclick-hover",
  // Who is using this browser, and per-browser one-time flags.
  "firstLoginWelcomeSynced",
  "guestVideosWatched",
  "researchHubContributorId",
  // Cross-tab coordination: which tab owns video playback.
  "video-playback-owner",
  // Sample data: the manifest of seeded ids and the sample flow never leave the device.
  "sampleDataFlow",
  "sampleDataRecords",
  // Desktop (Tauri) flow app: dev-only memory file system, IndexedDB migration flag, updater setting.
  "df-update-settings",
  "ebb-dev-flow-files",
  "ebb-dev-recents",
  "ebb-idb-migrated",
  // Admin tools: a resume cursor for one admin's browser.
  "admin:card-sources-cursor",
  "admin:card-duplicate-buckets-cursor",
  // packages/videos/debate-videos-admin Closing speech summaries: a resume cursor for one admin's browser.
  "admin:closing-speech-summaries-cursor",
  // Desktop app local folders (packages/research/debate-reason-docs): whether this window lists hidden files, and which
  // document each file on this disk was imported as. Both describe this machine's file system, not the user.
  "debate-ai:local-folders-show-hidden",
  "debate-ai:local-folder-imports",
  // Referral `?ref=` code held across sign-up until `ReferralClaimer` posts it to `/api/referrals/claim` (the
  // claim lives in D1), plus this browser's "has seen an invite" and "invite modal shown" flags.
  "debate-ai.referral.pending-code",
  "debate-ai.referral.invite-aware",
  "debate-ai.referral.invite-modal-shown-for",
  // Debate Editor (upstream): a feature flag, a save-repair diagnostic log, the
  // navigation pane's width / depth, and collab identity / relay settings, which
  // stay per device like the flow editor's `collab*` settings.
  "cm-save-heal-log",
  "pmd-collab-web-relay-token",
  "pmd-collab-web-relay-url",
  "pmd-compress",
  "pmd-nav-max-level",
  "pmd-nav-width",
  "pmd-web-guest-name",
  // Debate Editor notes-box heights (`notes-resize.ts`): a drag preference for this window, like `pmd-nav-width`.
  "pmd-inbox-notes-height",
  "pmd-qc-notes-height",
  // Debate Editor (upstream) zoom: the last zoom % picked on this screen, already scoped per account inside the key
  // (`remembered-zoom.ts`). A display choice for this monitor, like `pmd-nav-width`.
  "debate-editor-zoom*",
  // Pending account-sync queues (`STORAGE_KEY` in pendingLapseReminderChanges.ts
  // and pendingResearchGoalChanges.ts). Device-local until the account write
  // lands; the reminder/goal itself syncs separately.
  "streakLapseReminders:pendingAccountChanges",
  "researchProgressGoals:pendingAccountChanges",
]);

/** Pre-sync keys a store migrates out of on first read; the data now lives in a synced store. */
const MIGRATED_LEGACY = new Set([
  "debate:flow-auto-save-enabled",
  "pinned-debates",
  "speech-doc-links",
  // One key per video / docs page, read once and moved into the synced `videoFlowCharts` / `pageFlowCharts`
  // collections (`flowChartStore.ts`, `pageFlowChartStore.ts`).
  "debate-ai:flow-chart:*",
  "debate-ai:page-flow-chart:*",
]);

/** `*_KEY` constants the scan finds that are not `localStorage` stores. */
const NOT_LOCAL_STORAGE = new Set([
  // sessionStorage list of rounds Rebuttal Redos already auto-drafted this session.
  "rebuttalRedosAutoDrafted",
  // IndexedDB meta record key in the Topic Starters cache.
  "__version__",
  // URL hash parameter handing the extension its token.
  "debate_ai_ext_token",
  // Tool-record collection name used to look up a sync status, not a store.
  "flowHistory",
  // sessionStorage: per-tab flags that must not outlive the tab.
  "debate-ai:stale-build-reload",
  "toolRecordSyncHydratedAt",
  // sessionStorage: Amplitude video-watch unique-event dedupe for this tab
  // (`WATCHED_DEDUPE_KEY` / `FIVE_MIN_DEDUPE_KEY` in packages/platform/debate-webview
  // video-watch analytics). Reloads in the same tab should not re-fire
  // `Video Watched` / `Video Watched 5+ Minutes`; never account-synced.
  "amplitudeVideoWatched",
  "amplitudeVideoWatchedFiveMin",
  // Demo Debates category slug (`DEMO_CATEGORY_KEY`, the `/videos/demo_debates` URL and the `category` query value), not a store.
  "demo_debates",
  // Open Public view and Open Super Debates category slugs (`OPEN_PUBLIC_CATEGORY_KEY`, `SUPER_DEBATE_CATEGORY_KEY`
  // in packages/videos/debate-videos/src/data/open-public.ts, the `/lectures/open_public` URLs), not stores.
  "open_public",
  "open_super_debates",
  // D1 schema-guard id for `debater_xp_grants` (`ensureSchemaOnce`), not a browser store.
  "debater-xp-grants",
  // More D1 schema-guard ids (`GUARD_KEY` in each `ensure-tables.ts` / store), not browser stores.
  "author-tables",
  "card-ratings-tables",
  "debate-challenge-tables",
  "forum-news-tables",
  "forum-tables",
  "qwksearch-connection-table",
  "rebuttal-drill-tables",
  "rebuttal-redo-tables",
  "referral-tables",
  "judge-certification-table",
  "synergy-slayer-mdx-table",
  "paper-concert-docs-table",
  "teammate-invites",
  "topic-signup-tables",
  "video-playlist-tables",
  // D1 schema-guard id for `pairing_debate_invites` (`GUARD_KEY` in
  // apps/debate-web/lib/pairing-invites/ensure-tables.ts), not a browser store.
  "pairing-debate-invites",
  // Settings → Saved to your account → More saved work kinds (`REBUTTAL_DRILLS_KEY`, `TOPIC_NOTES_KEY`): the export
  // and route key for rows in the `rebuttal_drills` / `topic_notes` D1 tables, not stores.
  "rebuttalDrills",
  "topicNotes",
  // Export all's `moreSavedWork` keys for the Practice Partners profile and Judge Pool listing (`PRACTICE_PROFILE_KEY`,
  // `JUDGE_POOL_LISTING_KEY` in apps/debate-web/lib/saved-data/saved-practice-listings.ts): rows in the
  // `practice_profiles` / `judge_pool_listings` D1 tables, never written to the browser.
  "practiceProfile",
  "judgePoolListing",
  // Export all's `moreSavedWork` key for the Practice Partners challenges the caller is in (`PRACTICE_CHALLENGES_KEY` in
  // apps/debate-web/lib/saved-data/saved-practice-challenges.ts): rows in the `practice_challenges` D1 table.
  "practiceChallenges",
  // Export all's `moreSavedWork` key for the Judge Pool hire requests the caller sent or received
  // (`JUDGE_HIRE_REQUESTS_KEY` in apps/debate-web/lib/saved-data/saved-judge-hires.ts): rows in the
  // `judge_hire_requests` D1 table.
  "judgeHireRequests",
  // Export all's `moreSavedWork` key for the Rebuttal Redos the caller judges or was sent (`REBUTTAL_REDOS_KEY` in
  // apps/debate-web/lib/saved-data/saved-rebuttal-redos.ts): rows in the `rebuttal_redos` D1 table.
  "rebuttalRedos",
  // Export all's `moreSavedWork` key for the Group Lessons sessions the caller hosts or joined (`GROUP_LESSONS_KEY` in
  // apps/debate-web/lib/saved-data/saved-group-lessons.ts): rows in the `group_watch_*` D1 tables.
  "groupLessons",
  // Settings → Saved to your account work kind for Online Challenges rounds (`ONLINE_DEBATES_KEY` in
  // apps/debate-web/lib/saved-data/saved-online-debates.ts): the Manage route / Export all key for rows the caller
  // sent or was challenged to in the `debate_challenges` D1 table, never written to the browser.
  "onlineDebates",
  // Export all / `?export=predictions` key for the caller's Prediction Markets wallet and bets (`PREDICTIONS_KEY` in
  // apps/debate-web/lib/saved-data/saved-predictions.ts): rows in the `prediction_wallets` / `prediction_bets` D1
  // tables, never written to the browser.
  "predictions",
  // Export all / `?export=notifications` key for the caller's account notifications (`NOTIFICATIONS_KEY` in
  // apps/debate-web/lib/saved-data/saved-notifications.ts): rows in the `notifications` D1 table.
  "notifications",
  // Export all / `?export=contacts` key for the caller's contacts, requests, blocks and contact groups (`CONTACTS_KEY`
  // in apps/debate-web/lib/saved-data/saved-contacts.ts): rows in the `contacts` / `user_blocks` / `contact_groups`
  // D1 tables, never written to the browser.
  "contacts",
  // Export all / `?export=fileMarket` key for the caller's file market wallet, ledger, listings and purchases
  // (`FILE_MARKET_KEY` in apps/debate-web/lib/saved-data/saved-file-market.ts): rows in the `wallets` /
  // `wallet_transactions` / `file_listings` / `file_purchases` D1 tables, never written to the browser.
  "fileMarket",
  // `moreSavedWork` keys for the caller's topic sign-ups and research squads (`TOPIC_SIGNUPS_KEY` / `TOPIC_SQUADS_KEY`
  // in apps/debate-web/lib/saved-data/saved-topic-signups.ts): rows in the `topic_signups` / `topic_squads` D1 tables.
  "topicSignups",
  "topicSquads",
  // Speech Decider prompt section key (`AS_GIVEN_KEY` in packages/videos/debate-videos/src/lib/speech-decider.ts), not a store.
  "as_given",
  // Worker env-var names read through `readKey` → `getEnv` in apps/debate-web/lib/admin/amplitude-users.ts. The scan
  // takes `readKey` for a storage wrapper because another file has a `readKey` that is one; these are secrets'
  // names, never stored in the browser.
  "AMPLITUDE_API_HOST",
  "AMPLITUDE_API_KEY",
  "AMPLITUDE_SECRET",
  "AMPLITUDE_SECRET_KEY",
  // Debate Editor recents (`recents-store.ts`) reads and writes through `read(key)` / `write(items, key)`.
  // The scan treats every `read("…")` / `write(n, "…")` as that store, including these unrelated calls.
  // WAV chunk ids written by `encodePcm16Wav` (`kokoro-audio-key.ts`), not browser stores.
  "RIFF",
  "WAVE",
  "fmt ",
  "data",
  // REASON editor URL search params (`route-selection.ts`), not stores.
  "doc",
  "topic",
  // Worker / CLI env-var names for the openCaselist session and the video-index sheet, never stored in the browser.
  "OPENCASELIST_API_KEY",
  "CASELIST_USERNAME",
  "CASELIST_PASSWORD",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "GOOGLE_VIDEO_INDEX_SPREADSHEET_ID",
]);

/**
 * Browser-only stores that arguably belong to the user, where syncing needs a
 * product call first. Each is a tracked follow-up (TODO.md) and a Known gap in
 * `dev-docs/packages/debate-search-evidence.mdx`; listing one here keeps the guard
 * failing for the *next* unclassified store without pretending this one is fine.
 */
const AWAITING_DECISION = new Set([
  // QwkSearch chat model choice: providers are configured per install, so a synced pick may not exist elsewhere.
  "chatModelKey",
  "chatModelProviderId",
  // Debate Editor plugin settings, one JSON bag per plugin id.
  "plugin:*",
  // Select YouTube Start clips (`youtube-speech-segments.ts`): each speech's recording (a YouTube video or an audio
  // URL) and its start / end, one key per speech name. The key carries no round id, so the same speech in another
  // round shares it, and an uploaded audio URL may only play in this browser; both need a call before it syncs.
  "debate-youtube-speech-*",
  // Speech redos (`speech-redo.ts`): a reader's edited redo of a video's speech, a whole speech of HTML each, capped
  // at 40 per browser. Syncing needs a call on size (the generic tool-record rows) and on what a redo belongs to.
  "debate-videos:speech-redo:*",
]);

/**
 * Keys that only exist in the Debate Editor's assembled `src/` (built from
 * vendored CardMirror under `debate-editor/vendor/cardmirror` plus patch and
 * overlay). A checkout that somehow lacks that tree does not classify these as
 * stale when the source is absent.
 */
const EDITOR_ONLY = new Set([
  "cm-save-heal-log",
  "debate-editor-zoom*",
  "plugin:*",
  "pmd-collab-web-relay-token",
  "pmd-collab-web-relay-url",
  "pmd-compress",
  "pmd-nav-max-level",
  "pmd-nav-width",
  "pmd-web-guest-name",
  "pmd-inbox-notes-height",
  "pmd-qc-notes-height",
]);
const EDITOR_SOURCE_DIRS = [join(PACKAGES_DIR, "research", "debate-editor", "src")];

const CLASSIFIED = [SYNCED_ELSEWHERE, DEVICE_LOCAL, MIGRATED_LEGACY, NOT_LOCAL_STORAGE, AWAITING_DECISION];

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || TEST_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(path);
  }
  return files;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Every source tree the guard audits: each package's `src/` and the web app's source folders. */
function auditedRoots(): string[] {
  const packageSrcDirs: string[] = [];
  for (const domain of readdirSync(PACKAGES_DIR)) {
    const domainPath = join(PACKAGES_DIR, domain);
    if (!isDirectory(domainPath)) continue;
    // Domain folders hold packages; skip non-directories like README.md.
    for (const pkg of readdirSync(domainPath)) {
      packageSrcDirs.push(join(domainPath, pkg, "src"));
    }
  }
  return [
    ...packageSrcDirs,
    ...WEB_APP_SOURCE_DIRS.map((dir) => join(WEB_APP_DIR, dir)),
  ].filter(isDirectory);
}

/** The index of the quote that closes the string starting at `start`, or -1. */
function stringEnd(text: string, start: number): number {
  const quote = text[start];
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === quote) return i;
    else if (text[i] === "\n" && quote !== "`") return -1;
  }
  return -1;
}

/**
 * Splits the bracketed list opening at `open` (`(`, `{` or `[`) into its
 * top-level items, skipping strings and comments. With `angle`, `<…>` nests as
 * well, for type arguments in a parameter list (`Map<string, number>`); call
 * arguments leave it off, where `<` is a comparison. Returns null when the
 * list does not close.
 */
function splitList(text: string, open: number, angle = false): { items: string[]; end: number } | null {
  const closers: Record<string, string> = { "(": ")", "[": "]", "{": "}", "<": ">" };
  const stack: string[] = [];
  const items: string[] = [];
  let start = open + 1;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = stringEnd(text, i);
      if (i < 0) return null;
    } else if (ch === "/" && text[i + 1] === "/") {
      i = text.indexOf("\n", i);
      if (i < 0) return null;
    } else if (ch === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i <= 0) return null;
    } else if (closers[ch] && (ch !== "<" || angle)) {
      stack.push(closers[ch]);
    } else if (ch === ")" || ch === "]" || ch === "}" || (ch === ">" && angle && text[i - 1] !== "=")) {
      if (stack.pop() !== ch) return null;
      if (stack.length === 0) {
        items.push(text.slice(start, i));
        const trimmed = items.map((item) => item.trim());
        if (trimmed.at(-1) === "") trimmed.pop();
        return { items: trimmed, end: i };
      }
    } else if (ch === "," && stack.length === 1) {
      items.push(text.slice(start, i));
      start = i + 1;
    }
  }
  return null;
}

/** The value an object literal gives `property`: `{ key: "x" }` → `"x"`, shorthand `{ key }` → `key`. */
function propertyValue(objectLiteral: string, property: string): string | undefined {
  for (const entry of splitList(objectLiteral, 0)?.items ?? []) {
    const match = /^(["']?)([A-Za-z_$][\w$]*)\1\s*(?::\s*([\s\S]+))?$/.exec(entry);
    if (match?.[2] === property) return match[3]?.trim() ?? property;
  }
  return undefined;
}

/**
 * Every expression `text` passes as a storage key: the first argument of a Web
 * Storage call, or the argument (or options property) in a known wrapper's
 * key slot.
 */
function keyPasses(text: string, wrappers: ReadonlyMap<string, KeySlot>): KeyPass[] {
  const passes: KeyPass[] = [];
  for (const match of text.matchAll(CALL_PATTERN)) {
    const slot: KeySlot | undefined = match[1] ? { index: 0 } : wrappers.get(match[2]);
    if (!slot) continue;
    const argument = splitList(text, match.index + match[0].length - 1)?.items[slot.index];
    if (!argument) continue;
    if (!slot.property) passes.push({ expression: argument });
    else if (argument.startsWith("{")) {
      const value = propertyValue(argument, slot.property);
      if (value) passes.push({ expression: value });
    } else passes.push({ expression: argument, property: slot.property });
  }
  return passes;
}

/** Strips a non-null assertion or `as` cast from a key expression. */
function bareExpression(expression: string): string {
  return expression.replace(/\s+as\s+[\s\S]+$/, "").replace(/!$/, "");
}

/**
 * The key slot a function's parameters fill, given what its body passes as
 * keys: a parameter passed as-is, a parameter's property (`options.key`), or a
 * name destructured from one (`{ key }`).
 */
function keySlotOf(params: readonly string[], passes: readonly KeyPass[]): KeySlot | undefined {
  for (const [index, param] of params.entries()) {
    const locals = new Map<string, string | undefined>();
    if (param.startsWith("{")) {
      for (const entry of splitList(param, 0)?.items ?? []) {
        const match = /^(?:\.\.\.)?([A-Za-z_$][\w$]*)(?:\s*:\s*([A-Za-z_$][\w$]*))?/.exec(entry);
        if (match) locals.set(match[2] ?? match[1], match[1]);
      }
    } else {
      const name = IDENTIFIER.exec(param)?.[1];
      if (name) locals.set(name, undefined);
    }
    for (const pass of passes) {
      const expression = bareExpression(pass.expression);
      if (locals.has(expression)) {
        const property = pass.property ?? locals.get(expression);
        if (pass.property && locals.get(expression)) continue;
        return property ? { index, property } : { index };
      }
      const member = /^([A-Za-z_$][\w$]*)\??\.([A-Za-z_$][\w$]*)$/.exec(expression);
      if (member && !pass.property && locals.has(member[1]) && !locals.get(member[1])) {
        return { index, property: member[2] };
      }
    }
  }
  return undefined;
}

/** The indentation of the line holding `index`. */
function indentOf(source: string, index: number): number {
  const lineStart = source.lastIndexOf("\n", index) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart))?.[0].length ?? 0;
}

/**
 * Where a definition indented by `indent` ends: the next line indented no
 * deeper that starts with anything but `}`. A top-level function ends at the
 * next column-0 line; a handler nested in a component ends with its own
 * block, not the component's.
 */
function bodyEnd(indent: number): RegExp {
  return new RegExp(String.raw`\n(?=[ \t]{0,${indent}}[^\s}])`);
}

/**
 * The storage wrappers the sources define, each with its key slot: functions
 * that pass a parameter on as a Web Storage key, or as the key of a wrapper
 * found in an earlier pass (so `setBulkItem` → `writeLegacy` →
 * `storage.setItem` counts).
 */
function storageWrappers(sources: readonly string[]): Map<string, KeySlot> {
  const wrappers = new Map<string, KeySlot>();
  for (let found = true; found; ) {
    found = false;
    for (const source of sources) {
      for (const match of source.matchAll(FUNCTION_DEFINITION_PATTERN)) {
        const name = match[1] ?? match[2];
        if (wrappers.has(name)) continue;
        const params = splitList(source, match.index + match[0].length - 1, true);
        if (!params) continue;
        const rest = source.slice(params.end + 1);
        const end = rest.search(bodyEnd(indentOf(source, match.index)));
        const slot = keySlotOf(params.items, keyPasses(end < 0 ? rest : rest.slice(0, end), wrappers));
        if (slot) {
          wrappers.set(name, slot);
          found = true;
        }
      }
    }
  }
  return wrappers;
}

/**
 * Stores whose key is built from a `*_PREFIX` constant, audited as `prefix*`:
 * `localStorage.getItem(CLIP_PREFIX + id)`, or a key builder such as
 * `` const key = (id) => `${MANIFEST_PREFIX}${id}` `` whose result reaches
 * storage through a variable or another file. Neither has a literal key for
 * the call scan to read.
 *
 * Textual like the rest of the scan: a prefix counts when its file makes Web
 * Storage calls and uses it to build a string (`PREFIX +` or `${PREFIX}`). A
 * prefix that is only compared (`key.startsWith(PREFIX)`) or lives in a file
 * with no storage calls (an id or URL prefix) is not a store.
 */
function prefixStoreKeysIn(source: string): string[] {
  if (!ANY_STORAGE_CALL.test(source)) return [];
  const keys: string[] = [];
  for (const [, name, prefix] of source.matchAll(PREFIX_CONSTANT_PATTERN)) {
    const builds = new RegExp(String.raw`\$\{\s*${name}\s*\}|\b${name}\s*\+`);
    if (builds.test(source)) keys.push(`${prefix}*`);
  }
  return keys;
}

/**
 * The storage keys one source file declares: `*_KEY` constants, keys built
 * from a `*_PREFIX` constant, and literal keys passed to
 * `getItem / setItem / removeItem` or in the key slot of any of the given
 * storage wrappers.
 */
function storageKeysIn(source: string, wrappers: ReadonlyMap<string, KeySlot> = new Map()): string[] {
  const keys: string[] = [];
  for (const [, name, key] of source.matchAll(STORAGE_KEY_PATTERN)) {
    if (!CREDENTIAL_NAME_PATTERN.test(name) && !CREDENTIAL_VALUE_PATTERN.test(key)) keys.push(key);
  }
  keys.push(...prefixStoreKeysIn(source));
  for (const pass of keyPasses(source, wrappers)) {
    const literal = pass.property ? null : new RegExp(LITERAL_KEY).exec(pass.expression);
    if (literal) keys.push(literal[3] ? `${literal[2]}*` : literal[2]);
  }
  return keys;
}

function auditedSources(): string[] {
  return auditedRoots().flatMap((root) => sourceFiles(root).map((file) => readFileSync(file, "utf8")));
}

function declaredStorageKeys(sources: readonly string[], wrappers: ReadonlyMap<string, KeySlot>): Set<string> {
  const keys = new Set<string>();
  for (const source of sources) {
    for (const key of storageKeysIn(source, wrappers)) keys.add(key);
  }
  return keys;
}

describe("localStorage store coverage", () => {
  const sources = auditedSources();
  const wrappers = storageWrappers(sources);
  const declared = declaredStorageKeys(sources, wrappers);
  const catalog = new Set(TOOL_RECORD_COLLECTIONS.map((collection) => collection.storageKey));

  it("finds the stores to audit", () => {
    expect(declared.size).toBeGreaterThan(50);
  });

  it("sees stores declared under names other than STORAGE_KEY", () => {
    for (const key of ["sound-effect-level", "practiceSetupWizard", "debate-video-clips", "pinnedDebates"]) {
      expect(declared.has(key), key).toBe(true);
    }
  });

  it("audits the web app's source as well as the packages", () => {
    expect(auditedRoots()).toContain(join(WEB_APP_DIR, "app"));
    expect(auditedRoots()).toContain(join(WEB_APP_DIR, "lib"));
  });

  it("sees literal and template-string keys passed straight to localStorage", () => {
    const source = [
      `localStorage.getItem("color-theme")`,
      `window.localStorage.setItem('chatModelKey', key)`,
      "localStorage?.removeItem(`debate-recording-${speechName}`)",
      "localStorage.getItem(`plain-template`)",
      `localStorage.getItem(SOME_KEY)`,
      `sessionStorage.getItem("tab-only")`,
      `storage.setItem("injected-store", value)`,
    ].join("\n");

    expect(storageKeysIn(source)).toEqual([
      "color-theme",
      "chatModelKey",
      "debate-recording-*",
      "plain-template",
      "tab-only",
      "injected-store",
    ]);
    for (const key of ["color-theme", "settings", "debate-recording-*", "chatModelKey"]) {
      expect(declared.has(key), key).toBe(true);
    }
  });

  it("finds storage wrappers, including wrappers of wrappers", () => {
    const sources = [
      [
        "function writeLegacy(key: string, value: string): void {",
        "  storage.setItem(key, value)",
        "}",
        "export function setBulkItem(key: BulkKey, value: string): void {",
        "  cache.set(key, value)",
        "  writeLegacy(key, value)",
        "}",
        "export const readRecords = async <T,>(name: string) => JSON.parse(localStorage.getItem(name) ?? \"[]\")",
        "function render(props: Props) {",
        "  return localStorage.getItem(OTHER_KEY)",
        "}",
        "function handle(event: Event) {",
        "  localStorage.removeItem(\"fixed\")",
        "}",
      ].join("\n"),
    ];

    expect([...storageWrappers(sources).keys()].sort()).toEqual(["readRecords", "setBulkItem", "writeLegacy"]);
  });

  it("sees literal keys passed to a storage wrapper", () => {
    const wrappers = new Map([
      ["setBulkItem", { index: 0 }],
      ["readRecords", { index: 0 }],
    ]);
    const source = [
      `setBulkItem("flows", JSON.stringify(flows))`,
      "readRecords(`speech-${id}`)",
      `obj.setBulkItem("method-not-wrapper", x)`,
      `notsetBulkItem("other-function", x)`,
      `readJson(response, "Couldn't load.")`,
    ].join("\n");

    expect(storageKeysIn(source, wrappers)).toEqual(["flows", "speech-*"]);
  });

  it("finds wrappers that take the key in a later parameter or an options object", () => {
    const sources = [
      [
        "function persist<T>(value: Map<string, T>, key: string, onError?: (e: Error) => void) {",
        "  try {",
        "    localStorage.setItem(key, JSON.stringify([...value]))",
        "  } catch (e) {",
        "    onError?.(e as Error)",
        "  }",
        "}",
        "export function readStore({ key, fallback }: { key: string; fallback: string }) {",
        "  return localStorage.getItem(key) ?? fallback",
        "}",
        "export const writeStore = (value: string, options: { storageKey: string }) => {",
        "  window.localStorage?.setItem(options.storageKey, value)",
        "}",
        "function renamed({ key: name }: Options) {",
        "  sessionStorage.removeItem(name)",
        "}",
        "function forward(opts: Options) {",
        "  return readStore(opts)",
        "}",
        "function notAWrapper(value: string, key: string) {",
        "  cache.set(key, value)",
        "}",
        "export function Panel({ rows }: Props) {",
        "  const startEdit = (row: Row) => {",
        "    setEditingId(row.id)",
        "  }",
        "  rows.forEach((row) => localStorage.removeItem(row.id))",
        "}",
      ].join("\n"),
    ];

    expect(Object.fromEntries(storageWrappers(sources))).toEqual({
      persist: { index: 1 },
      readStore: { index: 0, property: "key" },
      writeStore: { index: 1, property: "storageKey" },
      renamed: { index: 0, property: "key" },
      forward: { index: 0, property: "key" },
    });
  });

  it("sees literal keys in a wrapper's later parameter or options object", () => {
    const wrappers = new Map([
      ["persist", { index: 1 }],
      ["readStore", { index: 0, property: "key" }],
    ]);
    const source = [
      `persist(new Map([["a", 1]]), "later-param", (e) => console.warn(e, "not-a-key"))`,
      "persist(value, `templated-${id}`)",
      `readStore({ key: "options-key", fallback: "not-a-key" })`,
      `readStore({ "key": 'quoted-property' })`,
      `readStore({ fallback: "no-key-property" })`,
      `readStore(options)`,
      `persist("first-param-not-the-key")`,
      "// a team handle (`harvard-university-bm`), not a call",
    ].join("\n");
    wrappers.set("handle", { index: 0 });

    expect(storageKeysIn(source, wrappers)).toEqual(["later-param", "templated-*", "options-key", "quoted-property"]);
  });

  it("finds the codebase's later-parameter and options-object wrappers", () => {
    expect(wrappers.get("useHubSection")).toEqual({ index: 1 });
    expect(wrappers.get("readLocalToolRecords")).toEqual({ index: 0, property: "storageKey" });
    expect(wrappers.get("writeLocalToolRecords")).toEqual({ index: 0, property: "storageKey" });
  });

  it("audits flows and rounds through the bulk-storage wrappers", () => {
    for (const name of ["getBulkItem", "setBulkItem", "removeBulkItem", "readLocalRecords"]) {
      expect(wrappers.has(name), name).toBe(true);
    }
    for (const key of ["flows", "rounds"]) expect(declared.has(key), key).toBe(true);
  });

  it("sees keys built from a *_PREFIX constant, directly or through a key builder", () => {
    const source = [
      `const CLIP_PREFIX = "speech-clip-"`,
      `export const ZOOM_KEY_PREFIX = 'editor-zoom'`,
      "const MANIFEST_PREFIX = `round-manifest-`",
      `const ONLY_COMPARED_PREFIX = "compared:"`,
      `localStorage.getItem(CLIP_PREFIX + speechKey)`,
      "storage.setItem(`${ZOOM_KEY_PREFIX}:${scope}`, value)",
      "export const manifestKey = (id: string) => `${ MANIFEST_PREFIX }${id}`",
      `if (key.startsWith(ONLY_COMPARED_PREFIX)) storage.removeItem(key)`,
    ].join("\n");

    expect(storageKeysIn(source)).toEqual(["speech-clip-*", "editor-zoom*", "round-manifest-*"]);
    expect(storageKeysIn(source.replace(/\.(getItem|setItem|removeItem)\(/g, ".$1Later("))).toEqual([]);
  });

  it("audits the codebase's prefix-built stores", () => {
    for (const key of ["debate-youtube-speech-*", "debate-round-recording-*", "debate-videos:speech-redo:*"]) {
      expect(declared.has(key), key).toBe(true);
    }
  });

  it("skips credential values even under a plain *_KEY name", () => {
    const googleKey = `AIza${"x".repeat(35)}`;
    expect(storageKeysIn(`const INNERTUBE_KEY = "${googleKey}";`)).toEqual([]);
    expect(storageKeysIn(`const DRAFT_KEY = "speech-draft";`)).toEqual(["speech-draft"]);
  });

  it("skips credential constants named *API_KEY", () => {
    expect(CREDENTIAL_NAME_PATTERN.test("PRODUCTION_AMPLITUDE_API_KEY")).toBe(true);
    expect(CREDENTIAL_NAME_PATTERN.test("SOUND_EFFECT_LEVEL_KEY")).toBe(false);
  });

  it("classifies every *_KEY store as synced or device-local", () => {
    const unclassified = [...declared].filter(
      (key) => !catalog.has(key) && !CLASSIFIED.some((list) => list.has(key)),
    );

    expect(
      unclassified,
      "add each to TOOL_RECORD_COLLECTIONS (preferred), or to SYNCED_ELSEWHERE / DEVICE_LOCAL / MIGRATED_LEGACY / NOT_LOCAL_STORAGE / AWAITING_DECISION here with a reason",
    ).toEqual([]);
  });

  it("keeps the classification lists free of stale and overlapping entries", () => {
    const listed = CLASSIFIED.flatMap((list) => [...list]);
    const editorSourcePresent = EDITOR_SOURCE_DIRS.some(isDirectory);
    const stale = listed.filter(
      (key) => !declared.has(key) && (editorSourcePresent || !EDITOR_ONLY.has(key)),
    );
    const overlapping = listed.filter(
      (key) => catalog.has(key) || CLASSIFIED.filter((list) => list.has(key)).length > 1,
    );

    expect(stale).toEqual([]);
    expect(overlapping).toEqual([]);
    expect([...EDITOR_ONLY].filter((key) => !CLASSIFIED.some((list) => list.has(key)))).toEqual([]);
  });
});
