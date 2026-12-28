/**
 * @fileoverview The catalog of localStorage-backed tool stores that sync to a
 * signed-in user's account, and the pure helpers both sides of that sync
 * agree on.
 *
 * Most of the sidebar's Coaching/Practice tools kept everything they produce
 * in one browser's `localStorage` — the "per-browser localStorage, not
 * account-synced" Known gap recorded in `packages/platform/debate-help-docs/content/docs/internals/judge-profiles.mdx`,
 * `opponent-team-profiles.md`, `flow-annotations.md`, `prep-notes.md`,
 * `coaching-programs.md`, `coach-materials.md` and friends. Signing in on a
 * second device showed an empty tool.
 *
 * The stores that still had that gap all have the same shape — a JSON array
 * of records under one key, each record identified by one string field — so
 * rather than a bespoke table, route, client and hook per tool (the shape
 * `saved_flows`/`saved_drill_sets`/`saved_tournament_results` took, one file
 * set each), they share one `saved_tool_records` table keyed by
 * `(user_id, collection, client_id)` and one `/api/tool-records/[collection]`
 * route pair. This module is the list of collections that sync and the
 * validation both the route and the client apply, kept framework- and
 * fetch-free so the server, the client and the tests can all import it.
 *
 * A collection is described by data rather than by code — its localStorage
 * key and id field — so hydration can read and write a tool's store without
 * importing that tool's package (`debate-search-evidence` is a low-level package: the
 * tool packages depend on it, not the other way round), and without depending
 * on whether the tool's panel happens to be mounted yet.
 *
 * Adding a tool to the sync is **one entry in this list**, and nothing else.
 * `account-sync/tool-record-auto-sync.ts` watches every collection named here and
 * flushes whatever its store gains, changes or loses, so a tool syncs without
 * its own package being edited at all. A store that additionally calls
 * `mirrorToolRecord*` from its `save*`/`delete*` functions (see
 * `account-sync/tool-record-mirror.ts`) gets the same change out immediately rather
 * than at the watcher's next tick; that is an optimization on top of the
 * watcher, not a requirement of joining it.
 *
 * What *is* required is the shape: a JSON array under one `localStorage` key,
 * each element an object carrying a stable string `idField`. Single-object
 * settings stores synced as `user_settings` columns (`myTeamProfile`,
 * `fontFamily`), presence heartbeats and per-device playback state (the
 * persistent player, video timestamps) are deliberately absent — the first
 * sync through `/api/settings`, and the last two describe this browser rather
 * than this user. A playback *preference*, like the recorder's speed, is the
 * user's and does sync.
 *
 * @module account-sync/toolRecordCollections
 */

import {
  decodeFlowEditorSettings,
  encodeFlowEditorSettings,
  redactFlowDisplaySettings,
} from "./flow-editor-settings-codec";
import { redactFileSource } from "./redact-file-source";
import { decodeFlowKeymap, encodeFlowKeymap } from "./flow-keymap-codec";
import { decodeDebaterLevel, encodeDebaterLevel, mergeDebaterLevel } from "./debater-level-codec";
import { decodeSoundEffectLevel, encodeSoundEffectLevel } from "./sound-effect-level-codec";
import { decodePlaybackSpeed, encodePlaybackSpeed, preferPlaybackSpeed } from "./playback-speed-codec";
import { decodeRecorderCaptions, encodeRecorderCaptions, preferRecorderCaptions } from "./recorder-captions-codec";
import { preferNewerRecord } from "./prefer-newer-record";
import { decodeWatchPreferences, encodeWatchPreferences, mergeWatchPreferences } from "./watch-preferences-codec";
import {
  decodeVideoResultsPreferences,
  encodeVideoResultsPreferences,
  mergeVideoResultsPreferences,
} from "./video-results-preferences-codec";

/**
 * The groupings `/settings` → Account → **Tool data** renders as section
 * headers, matching how `content/docs/internals/tool-data-sync.mdx` already
 * describes the catalog to a reader. Deliberately its own list rather than
 * `app/tools/tool-groups.ts`'s sidebar headings ("Workspaces", "Prep &
 * Practice", …) — see "Audited, stays separate" in that doc for why this
 * catalog does not derive from the sidebar's tool groups.
 */
export const TOOL_RECORD_SECTIONS = [
  "Videos",
  "Practice",
  "Scouting and judging",
  "Flowing and writing",
  "Coaching",
  "Research",
  "Team",
] as const;

/** One of {@link TOOL_RECORD_SECTIONS}. */
export type ToolRecordSection = (typeof TOOL_RECORD_SECTIONS)[number];

/** One localStorage-backed tool store that syncs to the account. */
export interface ToolRecordCollection {
  /**
   * Stable key for this collection: the `collection` path segment of
   * `/api/tool-records/[collection]` and the value of the table's
   * `collection` column. Equal to `storageKey` for every collection today,
   * but kept as its own field so renaming a browser storage key can't
   * silently orphan every row already synced under the old name.
   */
  key: string;
  /** The `localStorage` key this tool's records array lives under. */
  storageKey: string;
  /**
   * The field on each record that identifies it within the collection —
   * what the sync upserts and deletes by. Records whose value for it isn't a
   * non-empty string are not synced (see {@link isSyncableToolRecord}).
   */
  idField: string;
  /** The tool this store belongs to, as the sidebar names it. */
  label: string;
  /**
   * Where that tool is reached, for the sync-status UI and as the fallback
   * link for a saved record with no page of its own (Settings → Saved data →
   * Manage, Ctrl/Cmd-K **Tool data**). A tool mounted as a Teamwork tab names
   * that tab (`/research?section=judges`), not the bare hub; readers that
   * match a route compare the path only.
   */
  href: string;
  /** Which {@link TOOL_RECORD_SECTIONS} group the sync-status UI lists this under. */
  section: ToolRecordSection;
  /**
   * Strips fields from a record that must never leave this browser — a saved
   * password, private key or OAuth token — before it is sent to the account.
   * Applied at every push site (the immediate mirror, the auto-sync watcher,
   * and the first-sign-in push of local-only records) and never to what a
   * tool reads back out of its own `localStorage`, so the field stays usable
   * locally on the device that saved it.
   *
   * Absent for every collection except `fileSources`: the catalog is data,
   * not code, specifically so a tool can join it without this package
   * importing that tool's package — this is the one narrow exception, for
   * the one collection whose records can carry plaintext storage credentials
   * (see `redact-file-source.ts`). A collection without this problem has no
   * reason to define one.
   */
  redact?: (record: unknown) => unknown;
  /**
   * Adapts a store that is not itself "a JSON array of records" — a map keyed
   * by string, say — to the array the sync diffs and merges. `decode` turns
   * the parsed `localStorage` value into records (each carrying `idField`);
   * `encode` turns the merged records back into the value to store. Absent
   * for every collection whose store already is an array.
   */
  codec?: {
    decode: (stored: unknown) => unknown[];
    encode: (records: readonly unknown[]) => unknown;
  };
  /**
   * Which copy of a record both sides hold wins the merge. Absent for most
   * collections, where the account's copy replaces this browser's; set where
   * the record says which copy is newer (the recorder playback speed's
   * `chosenAt`), so a device that changed it more recently is neither
   * overwritten nor left unpushed.
   */
  prefer?: (local: unknown, remote: unknown) => "local" | "remote";
  /**
   * Combines both copies of a record into a new one (debater XP), for state
   * where neither side should win outright. Takes precedence over `prefer`.
   * The result is written locally and, when it differs from the account's
   * copy, pushed up.
   */
  merge?: (local: unknown, remote: unknown) => unknown;
  /**
   * Whether a record deleted on another device is also dropped here, rather
   * than pushed back up by the union merge. Opt-in: the merge compares
   * against the ids the account held at this browser's last merge
   * (`account-sync/synced-id-baseline.ts`), so a record this browser saved
   * and never synced is still pushed. Set for stores where a stale copy
   * coming back is the bigger harm (pins).
   */
  propagateRemoteDeletes?: boolean;
  /**
   * The most records one account may hold in this collection. Enforced by the
   * `/api/tool-records` routes (a 409 for a write that would exceed it), so a
   * limit the tool's own UI states — a playlist cap — can't be got around by
   * calling the API. Absent for every collection without a stated limit.
   */
  maxRecords?: number;
  /**
   * Server-side check of one record's shape for a collection whose records
   * the route can say more about than "has an id". Returns a message for an
   * invalid record, or `null`. Absent for most collections, whose stores are
   * free-form.
   */
  validate?: (record: Record<string, unknown>) => string | null;
}

/**
 * Hard cap on one record's serialized JSON — generous for a long flow
 * annotation or a full judge profile, well short of D1's row-size limit.
 * Matches `MAX_SAVED_TOURNAMENT_RESULT_BYTES`'s role for its own table.
 */
export const MAX_TOOL_RECORD_BYTES = 200_000;

/** Cap on how many records one collection syncs in a single bulk push. */
export const MAX_TOOL_RECORDS_PER_PUSH = 500;

/** Mirrors `MAX_USER_PLAYLISTS` in `@debate-ai/videos`'s `videoPlaylists.ts`. */
export const VIDEO_PLAYLIST_MAX_RECORDS = 50;
const VIDEO_PLAYLIST_MAX_NAME_LENGTH = 60;
const VIDEO_PLAYLIST_MAX_VIDEOS = 2000;

/** Mirrors `MAX_FOLLOWED_CHANNELS` in `@debate-ai/videos`'s `videoFollowedChannels.ts`. */
export const VIDEO_FOLLOWED_CHANNEL_MAX_RECORDS = 50;
const VIDEO_FOLLOWED_CHANNEL_MAX_NAME_LENGTH = 120;

/** Shape check for a synced video playlist: a short name and a bounded id list. */
function validateVideoPlaylistRecord(record: Record<string, unknown>): string | null {
  const { name, videoIds, isPublic } = record;
  if (typeof name !== "string" || name.trim().length === 0 || name.length > VIDEO_PLAYLIST_MAX_NAME_LENGTH) {
    return `A playlist name must be 1 to ${VIDEO_PLAYLIST_MAX_NAME_LENGTH} characters.`;
  }
  if (!Array.isArray(videoIds) || videoIds.length > VIDEO_PLAYLIST_MAX_VIDEOS || videoIds.some((id) => typeof id !== "string")) {
    return `A playlist's "videoIds" must be a list of at most ${VIDEO_PLAYLIST_MAX_VIDEOS} video ids.`;
  }
  if (isPublic !== undefined && typeof isPublic !== "boolean") {
    return `A playlist's "isPublic" must be true or false when set.`;
  }
  return null;
}

/** Shape check for a synced followed channel: id + display name. */
function validateFollowedChannelRecord(record: Record<string, unknown>): string | null {
  const { id, name } = record;
  if (typeof id !== "string" || !id.startsWith("ch_") || id.length > 100) {
    return `A followed channel's "id" must be a short ch_… string.`;
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > VIDEO_FOLLOWED_CHANNEL_MAX_NAME_LENGTH
  ) {
    return `A followed channel's "name" must be 1 to ${VIDEO_FOLLOWED_CHANNEL_MAX_NAME_LENGTH} characters.`;
  }
  return null;
}

/**
 * Every synced collection, grouped by the sidebar section its tool sits in.
 *
 * This list is an allowlist, not a suggestion: `/api/tool-records/[collection]`
 * rejects any key not named here, so the table can't be used as a free-form
 * per-user blob store by a caller inventing collection names.
 */
export const TOOL_RECORD_COLLECTIONS: readonly ToolRecordCollection[] = [
  // — Flowing and writing —
  {
    key: "flowKeymap",
    storageKey: "ebb-keymap-settings",
    idField: "id",
    // The flow editor's rebound shortcuts (`@debate-ai/flow`'s `useFlowStore`),
    // stored as `{ keymapOverrides }`; one record per rebound action id. An
    // open flow editor follows the merge's synthetic `storage` event
    // (`useFlowSettingsLiveUpdate`), so a rebinding from another device
    // applies without a reload.
    label: "Flow Editor Shortcuts",
    href: "/debate",
    section: "Flowing and writing",
    codec: { decode: decodeFlowKeymap, encode: encodeFlowKeymap },
  },
  {
    key: "speechDocLinks",
    storageKey: "speechDocLinks",
    idField: "id",
    // Which editor document each speech of a round/flow reads its word counts
    // from (`@debate-ai/round/src/state/speechDocLinks.ts`). `id` is
    // `scope:SPEECH`, and `docId` is a server `documents.id`, so a link
    // resolves on any device once the round and document themselves sync.
    label: "Speech Document Links",
    href: "/debate",
    section: "Flowing and writing",
  },
  {
    key: "aiOutcomeResponses",
    storageKey: "aiOutcomeResponses",
    idField: "id",
    // The last AI Outcome Responses run for each speech of a round
    // (`@debate-ai/round/src/state/outcomeResponsesHistory.ts`). `id` is
    // `scope:SPEECH` with the same round / flow scope as `speechDocLinks`, so
    // a run reopens on any device once its round has synced.
    label: "AI Outcome Responses",
    href: "/debate",
    section: "Flowing and writing",
  },
  {
    key: "responseAiPreferences",
    storageKey: "responseAiPreferences",
    idField: "id",
    // The prompt and settings chosen in a speech's Response AI modal
    // (`@debate-ai/round/src/state/responseAiPreferences.ts`): a `prompt` and a
    // `settings` record, each present only when it differs from the default.
    label: "Response AI Preferences",
    href: "/debate",
    section: "Flowing and writing",
    prefer: preferNewerRecord,
    // Resetting to the defaults removes the record; it shouldn't come back.
    propagateRemoteDeletes: true,
  },
  {
    key: "flowEditorDisplaySettings",
    storageKey: "ebb-display-settings",
    idField: "id",
    // The Ebb flow editor's display preferences — one object, wrapped as a
    // single record by the codec. `redact` allowlists the fields that follow
    // the user (font, zoom, editing toggles, theme, side colours) and keeps
    // device-specific ones (flows folder, panel state, collab) on-device.
    label: "Flow Editor Display Settings",
    href: "/debate",
    section: "Flowing and writing",
    redact: redactFlowDisplaySettings,
    codec: { decode: decodeFlowEditorSettings, encode: encodeFlowEditorSettings },
  },
  {
    key: "flow2SavedRounds",
    storageKey: "flow2SavedRounds",
    idField: "id",
    // The rounds a judge pressed Save round on (`@debate-ai/flow2`'s
    // `lib/saved-rounds.ts`). The round being written has its own key
    // (`debate-ai:flow2:round-v1`), which the page promises stays on the device.
    label: "Flow2 Saved Rounds",
    href: "/flow2",
    section: "Flowing and writing",
    prefer: preferNewerRecord,
    // A round the judge deleted shouldn't come back from another device.
    propagateRemoteDeletes: true,
  },
  // — Practice —
  {
    key: "soundEffectLevel",
    storageKey: "sound-effect-level",
    idField: "id",
    // Settings → Interfaces' UI sound-effect level (`@debate-ai/timer`'s
    // `audio/sound-effect-preferences.ts`): one JSON string, synced as a single
    // `level` record, so the timers and sidebar sound the same on every device.
    label: "Sound Effects",
    href: "/settings",
    section: "Practice",
    codec: { decode: decodeSoundEffectLevel, encode: encodeSoundEffectLevel },
  },
  {
    key: "customThemes",
    storageKey: "custom-themes",
    // Not `id`: a theme saved before themes synced took its id from its name,
    // so two devices can hold different themes under one id. `syncId` is only
    // set once the id is unique, and a record without it stays local.
    idField: "syncId",
    // The colour themes a user made in Appearance (`@debate-ai/round`'s
    // `state/customThemes.ts`). The open theme menus follow the merge's
    // synthetic `storage` event. Which theme is selected is not part of this.
    label: "Custom Themes",
    href: "/settings?category=interfaces",
    section: "Practice",
    // A theme deleted on one device should not come back from another.
    propagateRemoteDeletes: true,
  },
  {
    key: "recorderPlaybackSpeed",
    storageKey: "debate-playback-speed",
    idField: "id",
    // The speech recorder's playback speed (`@debate-ai/timer`'s
    // `recorder/audio-player.tsx`): one number, synced as a single `speed`
    // record, so recordings play back at the chosen speed on every device.
    // The record carries when it was chosen, and the newer pick wins a merge.
    label: "Speech Recorder",
    href: "/debate",
    section: "Practice",
    codec: { decode: decodePlaybackSpeed, encode: encodePlaybackSpeed },
    prefer: preferPlaybackSpeed,
  },
  {
    key: "recorderCaptions",
    storageKey: "debate-recording-captions",
    idField: "id",
    // Whether the speech recorder shows its captions ticker (`@debate-ai/timer`'s
    // `recorder/captions-preference.ts`): `{ on, chosenAt }` (or a legacy
    // `"1"` / `"0"`), synced as a single `captions` record, so captions stay on
    // (or off) on every device. The record carries when it was chosen, and the
    // newer choice wins a merge. An open player follows the merge's synthetic
    // `storage` event without a reload.
    label: "Speech Recorder Captions",
    href: "/debate",
    section: "Practice",
    codec: { decode: decodeRecorderCaptions, encode: encodeRecorderCaptions },
    prefer: preferRecorderCaptions,
  },
  {
    key: "debaterLevel",
    storageKey: "debaterLevel",
    idField: "id",
    // The XP/level progression (`@debate-ai/community`'s `debaterLevel` store):
    // one object, synced as a single `progress` record. A conflict merges the
    // two copies field by field, so XP earned on either device survives.
    label: "Debater Level & XP",
    href: "/research?section=level",
    section: "Practice",
    codec: { decode: decodeDebaterLevel, encode: encodeDebaterLevel },
    merge: mergeDebaterLevel,
  },
  {
    key: "practiceRounds",
    storageKey: "practiceRounds",
    idField: "roundId",
    // Manage opens each round on this page's Round simulator section with its
    // card outlined (`?simRound=<roundId>#round-simulator`,
    // `LINKED_RECORD_COLLECTIONS` in the web app's `saved-tool-record-items.ts`).
    label: "Practice Round Simulator",
    href: "/practice/versus-ai",
    section: "Practice",
  },
  {
    key: "preRoundBriefings",
    storageKey: "preRoundBriefings",
    idField: "roundId",
    label: "Pre-Round Briefings",
    href: "/research?section=briefings",
    section: "Practice",
  },
  {
    key: "opponentTeamProfiles",
    storageKey: "opponentTeamProfiles",
    idField: "teamId",
    label: "Opponent Team Profiles",
    href: "/research?section=opponents",
    section: "Scouting and judging",
  },
  {
    key: "opponentRoundRecords",
    storageKey: "opponentRoundRecords",
    idField: "id",
    label: "Opponent round records",
    href: "/research?section=opponents",
    section: "Scouting and judging",
  },
  {
    key: "judgeProfiles",
    storageKey: "judgeProfiles",
    idField: "judgeId",
    label: "Judge Profiles",
    href: "/research?section=judges",
    section: "Scouting and judging",
  },
  {
    key: "judgeRoundRecords",
    storageKey: "judgeRoundRecords",
    idField: "id",
    label: "Judge round records",
    href: "/research?section=judges",
    section: "Scouting and judging",
  },
  {
    key: "judgeParadigmSelections",
    storageKey: "judgeParadigmSelections",
    idField: "roundId",
    label: "Judge Paradigms",
    href: "/practice/judge-decision",
    section: "Scouting and judging",
  },
  {
    // Verdicts from "Judge pasted speeches", each with the speeches it judged (`state/speechJudgeDecisions.ts`).
    key: "speechJudgeDecisions",
    storageKey: "speechJudgeDecisions",
    idField: "id",
    label: "Pasted-speech verdicts",
    href: "/practice/judge-decision",
    section: "Scouting and judging",
  },
  {
    key: "flowSummaries",
    storageKey: "flowSummaries",
    idField: "roundId",
    label: "Speech Summaries",
    href: "/summaries",
    section: "Flowing and writing",
  },
  {
    key: "argumentTrees",
    storageKey: "argumentTrees",
    idField: "roundId",
    // Manage opens each outline on this page with its round's card outlined
    // (`?outlineRound=<roundId>`, `LINKED_RECORD_COLLECTIONS` in the web app's
    // `saved-tool-record-items.ts`).
    label: "Argument Tree Outline",
    href: "/outline",
    section: "Flowing and writing",
  },
  {
    key: "argumentTreeFilters",
    storageKey: "argumentTreeFilters",
    idField: "roundId",
    label: "Argument Tree Filters",
    href: "/outline",
    section: "Flowing and writing",
  },
  {
    key: "prepNotes",
    storageKey: "prepNotes",
    idField: "id",
    label: "Prep Notes",
    // The Coach Workspace's Prep stage, which mounts the Prep Notes panel.
    href: "/research?section=workspace&stage=prep",
    section: "Flowing and writing",
  },
  {
    key: "flowAnnotations",
    storageKey: "flowAnnotations",
    idField: "id",
    // Manage opens each annotation on this page with it outlined
    // (`?annotation=<id>`, `LINKED_RECORD_COLLECTIONS` in the web app's
    // `saved-tool-record-items.ts`).
    label: "Flow Annotations",
    href: "/annotations",
    section: "Flowing and writing",
  },
  {
    key: "spellcheckDictionary",
    storageKey: "pmd-user-dictionary",
    idField: "id",
    label: "Personal Dictionary",
    href: "/reason-editor",
    section: "Flowing and writing",
  },
  {
    key: "pinnedDebates",
    storageKey: "pinnedDebates",
    idField: "roundId",
    // The rounds starred into the debate page's "Featured" section
    // (`@debate-ai/round/src/state/pinnedDebates.ts`): `{ roundId, pinnedAt }`. The round id is
    // also the round's `saved_rounds.client_id`, so a pin resolves to the same
    // round on another device.
    label: "Pinned Debates",
    href: "/debate",
    // An unpin made on another device sticks instead of coming back from a
    // browser that still held the pin.
    propagateRemoteDeletes: true,
    section: "Flowing and writing",
  },
  {
    key: "ebbSyncedSettings",
    storageKey: "ebbSyncedSettings",
    idField: "id",
    // The flow editor's display and keymap preferences
    // (`@debate-ai/flow-ebb/src/lib/store/syncedSettings.ts`): two records,
    // `display` and `keymap`. Device-only values (flows folder, panel layout,
    // live-collab toggles) are deliberately not in them.
    label: "Flow Editor Settings",
    href: "/debate",
    section: "Flowing and writing",
  },
  {
    key: "flowHistory",
    storageKey: "flow-history",
    idField: "id",
    // Distinct from `saved_flows` (the explicit, user-triggered cloud save on
    // each flow chip): this is the auto-saved undo/version log the same
    // dialog's "History" tab reads, kept in its own `flow-history` key by
    // `@debate-ai/round/src/state/store.ts`'s `saveToHistory`/`getFlowHistory`.
    label: "Flow History",
    href: "/debate",
    section: "Flowing and writing",
  },
  {
    key: "savedListSortPreferences",
    storageKey: "savedListSortPreferences",
    idField: "id",
    // The order the same dialog's "Saved to account" tab lists the account's
    // saved flows and rounds in (`@debate-ai/round/src/state/savedListSortPreferences.ts`),
    // one record per list surface, so the list opens in that order on every
    // device.
    label: "Flow History",
    href: "/debate",
    section: "Flowing and writing",
  },
  {
    key: "docsChatTabs",
    storageKey: "qwksearch-open-chat-tabs",
    idField: "id",
    // Which REASON Docs chat conversations are open as tabs, kept by
    // `apps/debate-ai.com/components/qwksearch/useChatTabs.ts`. The
    // conversations themselves are owned by the third-party `research-agent-ui`
    // package's own backend and fetched by id, so this record is the tab
    // layout — which chats to reopen and their titles — not the chat content.
    label: "Debate Docs Chat Tabs",
    href: "/research/docs",
    section: "Flowing and writing",
  },
  {
    key: "fileSources",
    storageKey: "REASON-file-sources",
    idField: "id",
    // Which storage backends (SSH, S3, R2, B2, Google Docs, Turso) the `/doc`
    // file browser is configured to reach — `file-sources.ts`'s `AnyFileSource`
    // list. `redact` holds back every field that would let another device
    // connect as this user; see `redact-file-source.ts`.
    label: "File Sources",
    href: "/research/docs",
    section: "Flowing and writing",
    redact: redactFileSource,
  },
  // — Coaching —
  {
    key: "coachConversation",
    storageKey: "coachConversation",
    idField: "id",
    // The "Ask the coach" conversation, which only the Coach Materials tab
    // (`@debate-ai/speech-writer`'s `CoachMaterialsPanel`) reads and writes.
    label: "AI Coach Mode",
    href: "/research?section=materials",
    section: "Coaching",
  },
  {
    key: "coachingPrograms",
    storageKey: "coachingPrograms",
    idField: "id",
    label: "Coaching Programs",
    href: "/research?section=programs",
    section: "Coaching",
  },
  {
    key: "teamCalendarItems",
    storageKey: "teamCalendarItems",
    idField: "id",
    label: "Team Calendar",
    href: "/research?section=calendar",
    section: "Coaching",
  },
  {
    key: "coachingSessionHistory",
    storageKey: "coachingSessionHistory",
    idField: "id",
    label: "Coach Workspace History",
    href: "/research?section=ai-coach",
    section: "Coaching",
  },
  {
    key: "coachingSessions",
    storageKey: "coachingSessions",
    idField: "id",
    label: "AI Coach Mode",
    href: "/research?section=ai-coach",
    section: "Coaching",
  },
  {
    key: "coachPersonaPreferences",
    storageKey: "coachPersonaPreferences",
    idField: "id",
    // The coaching style each AI coach picker last used
    // (`@debate-ai/speech-writer`'s `state/coachPersonaPreferences.ts`), one
    // record per picker surface (AI Coach Mode, "Ask the coach", Practice vs
    // AI's judge feedback style), so the picker starts there on every device.
    // Manage and Ctrl/Cmd-K open each record on Settings' Coaching styles
    // block (`COACHING_STYLES_SETTINGS_HREF` in the web app's
    // `saved-tool-record-items.ts`); this href stays the tool's storage home.
    label: "AI Coach Mode",
    href: "/research",
    section: "Coaching",
  },
  {
    key: "flowEdits",
    storageKey: "flowEdits",
    idField: "id",
    label: "Flow Edit Log",
    // The Coach Workspace's Flow stage, which mounts the Flow Edit Log panel.
    href: "/research?section=workspace&stage=flow",
    section: "Coaching",
  },
  // — Practice —
  {
    key: "aiVersusRounds",
    storageKey: "aiVersusRounds",
    idField: "roundId",
    label: "Debate Versus AI",
    href: "/practice/versus-ai",
    section: "Practice",
  },
  {
    key: "vulnerabilityReports",
    storageKey: "vulnerabilityReports",
    idField: "roundId",
    label: "Vulnerability Reports",
    href: "/coaching/outcomes",
    section: "Scouting and judging",
  },
  {
    key: "opponentPersonaSelections",
    storageKey: "opponentPersonaSelections",
    idField: "sessionId",
    label: "Opponent Personas",
    href: "/practice/versus-ai",
    section: "Scouting and judging",
  },
  {
    key: "ownRoundHistory",
    storageKey: "ownRoundHistory",
    idField: "id",
    label: "Your Round History",
    // The Coach Workspace's Prep stage, which mounts Debater Stats and its
    // "Logged rounds" list (`DEBATER_STATS_PAGE_HREF` in `@debate-ai/round`).
    href: "/research?section=workspace&stage=prep",
    section: "Practice",
  },
  // — Research —
  {
    key: "evidenceLibraryEntries",
    storageKey: "evidenceLibraryEntries",
    idField: "id",
    label: "Evidence Library",
    href: "/research/cards",
    section: "Research",
  },
  {
    key: "cardScores",
    storageKey: "cardScores",
    idField: "id",
    label: "Card Scores",
    href: "/research?section=scoring",
    section: "Research",
  },
  {
    key: "cardScoreHistory",
    storageKey: "cardScoreHistory",
    idField: "id",
    label: "Card Score History",
    href: "/research?section=scoring",
    section: "Research",
  },
  {
    key: "aiCardAssessments",
    storageKey: "aiCardAssessments",
    idField: "cardId",
    label: "AI Card Assessments",
    href: "/research?section=scoring",
    section: "Research",
  },
  {
    key: "peerReviews",
    storageKey: "peerReviews",
    idField: "cardId",
    label: "Review Queue",
    href: "/research?section=review",
    section: "Research",
  },
  {
    key: "contributions",
    storageKey: "contributions",
    idField: "id",
    label: "Contributions Feed",
    href: "/research?section=rewards",
    section: "Research",
  },
  {
    key: "trackedArguments",
    storageKey: "trackedArguments",
    idField: "id",
    label: "Argument Library",
    href: "/research/cards",
    section: "Research",
  },
  {
    key: "docsFavoriteReferences",
    storageKey: "docsFavoriteReferences",
    idField: "id",
    // Sources starred from the docs' References panel
    // (`@debate-ai/reading-mode/favorites`, the star beside each card's Reading
    // mode button), one record per source. The Research Workspace's References
    // tab lists them (`FavoriteReferencesPanel` in `debate-webview`), and
    // Manage opens one there outlined (`buildFavoriteReferenceOpenHref`).
    label: "Favorite References",
    href: "/research?section=references",
    section: "Research",
  },
  {
    key: "revisionHistory",
    storageKey: "revisionHistory",
    idField: "id",
    label: "Card Revision History",
    href: "/research/cards",
    section: "Research",
  },
  {
    key: "reuseCheckHistory",
    storageKey: "reuseCheckHistory",
    idField: "id",
    label: "Card Reuse Checks",
    href: "/research/cards",
    section: "Research",
  },
  {
    key: "topicCoverageSnapshots",
    storageKey: "topicCoverageSnapshots",
    idField: "id",
    label: "Topic Coverage",
    href: "/research?section=coverage",
    section: "Research",
  },
  // — Team —
  {
    key: "brainstormIdeas",
    storageKey: "brainstormIdeas",
    idField: "id",
    label: "Team Brainstorm Assist",
    href: "/research?section=sprint",
    section: "Team",
  },
  {
    key: "prepNoteReplies",
    storageKey: "prepNoteReplies",
    idField: "id",
    label: "Prep Note Replies",
    href: "/research",
    section: "Flowing and writing",
  },
  {
    key: "prepNoteNotifications",
    storageKey: "prepNoteNotifications",
    idField: "id",
    label: "Prep Note Notifications",
    href: "/research",
    section: "Flowing and writing",
  },
  {
    key: "prepRoomChecklist",
    storageKey: "prepRoomChecklist",
    idField: "id",
    label: "Collaboration Prep Room",
    href: "/research?section=sprint",
    section: "Team",
  },
  {
    key: "sprintNotes",
    storageKey: "sprintNotes",
    idField: "id",
    label: "Sprint Notes",
    href: "/research?section=sprint",
    section: "Team",
  },
  {
    key: "sprintWhiteboardNotes",
    storageKey: "sprintWhiteboardNotes",
    idField: "id",
    label: "Sprint Whiteboard",
    href: "/research?section=sprint",
    section: "Team",
  },
  {
    key: "routedTaskQueues",
    storageKey: "routedTaskQueues",
    idField: "topicId",
    label: "Task Inbox",
    href: "/research?section=routing",
    section: "Team",
  },
  {
    key: "pendingTaskVerifications",
    storageKey: "pendingTaskVerifications",
    idField: "id",
    label: "Task Verification Queue",
    href: "/research?section=routing",
    section: "Team",
  },
  {
    key: "roundContributorFlows",
    storageKey: "roundContributorFlows",
    idField: "contributorId",
    label: "Contributor Flows",
    href: "/coaching/progress",
    section: "Team",
  },
  {
    key: "contributorAvailability",
    storageKey: "contributorAvailability",
    idField: "contributorId",
    label: "Contributor Availability",
    href: "/coaching/progress",
    section: "Team",
  },
  {
    key: "completedResearchTasks",
    storageKey: "completedResearchTasks",
    idField: "id",
    label: "Completed Research Tasks",
    href: "/coaching/progress",
    section: "Team",
  },
  {
    key: "groupChallenges",
    storageKey: "groupChallenges",
    idField: "id",
    label: "Group Challenges",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "challengeWinEvents",
    storageKey: "challengeWinEvents",
    idField: "id",
    label: "Group Challenge Win Events",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "dailyQuestTemplates",
    storageKey: "dailyQuestTemplates",
    idField: "id",
    label: "Daily Quests",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "dailyMissionResults",
    storageKey: "dailyMissionResults",
    idField: "id",
    // The day-by-day mission-result history `/research/cards/streaks`' quest-streak
    // roster is computed from — `state/dailyMissionResults.ts`'s
    // `saveDailyMissionResult` now stamps a deterministic
    // `${contributorId}::${dayKey}` id onto every record. `/research/cards/streaks`
    // isn't itself a registered sidebar destination (see
    // `tool-record-sync-catalog.test.ts`), so this points at `/coaching/leaderboard`
    // like its `dailyQuestTemplates`/`groupChallenges` siblings.
    label: "Quest Streak History",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "questTeams",
    storageKey: "questTeams",
    idField: "id",
    label: "Quest Teams",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "contributorAwardNominations",
    storageKey: "contributorAwardNominations",
    idField: "id",
    label: "Contributor Award Nominations",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "judgeAwards",
    storageKey: "judgeAwards",
    idField: "id",
    // Judge-given awards (Most Improved, Best Speaker, …) —
    // `debate-contributor-progress/src/state/judgeAwards.ts`. They show on the
    // debater's `/coaching/leaderboard/{id}` page; Manage opens each record
    // there (`LINKED_RECORD_COLLECTIONS` in the web app's
    // `saved-tool-record-items.ts`), and this bare leaderboard is the fallback.
    label: "Judge Awards",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "unlockCelebrations",
    storageKey: "unlockCelebrationSeenBadges",
    idField: "id",
    // Each contributor's "last-seen badges" celebration baseline —
    // `debate-contributor-progress/src/state/unlockCelebrations.ts`'s
    // `UnlockCelebrationSeenBadgesRecord`, keyed by the contributor's id.
    // Without this, a contributor who has already been shown a badge's
    // celebration toast on one device sees it celebrated again as "new" on a
    // second device, since the baseline it's diffed against never followed
    // them. `/research/cards/progress` (Progress Unlocks) isn't itself a registered
    // sidebar destination (see `tool-record-sync-catalog.test.ts`), so this
    // points at `/coaching/leaderboard` like its `dailyQuestTemplates`/
    // `dailyMissionResults` siblings.
    label: "Progress Unlocks",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "dailyBestCardAnnouncements",
    storageKey: "dailyBestCardAnnouncements",
    idField: "dayKey",
    label: "Daily Best Card Announcements",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  {
    key: "contributorAwardAnnouncements",
    storageKey: "contributorAwardAnnouncements",
    idField: "dayKey",
    label: "Contributor Award Announcements",
    href: "/coaching/leaderboard",
    section: "Team",
  },
  // — Videos —
  {
    key: "debateVideoPlaylists",
    storageKey: "debateVideoPlaylists",
    idField: "id",
    // The user's own playlists on My Playlists
    // (`@debate-ai/videos/src/state/videoPlaylists.ts`): `{ id, name, videoIds,
    // createdAt, updatedAt, isPublic? }`. Favorites keeps its own collection
    // above and the pre-made "Greatest …" playlists are not stored at all.
    // Public sharing also upserts `video_playlists` after an LLM name check;
    // `isPublic` here is a local mirror. The limits below mirror
    // `MAX_USER_PLAYLISTS`, `MAX_PLAYLIST_NAME_LENGTH` and
    // `MAX_VIDEOS_PER_PLAYLIST` in that module, which this low-level package
    // can't import.
    label: "Video Playlists",
    href: "/videos",
    section: "Videos",
    maxRecords: VIDEO_PLAYLIST_MAX_RECORDS,
    validate: validateVideoPlaylistRecord,
  },
  {
    key: "debateVideoFollowedChannels",
    storageKey: "debateVideoFollowedChannels",
    idField: "id",
    // Channels followed from video cards / watch / My Playlists
    // (`@debate-ai/videos/src/state/videoFollowedChannels.ts`):
    // `{ id: ch_<slug>, name, followedAt }`. Selecting one on My Playlists
    // filters the feed to that channel's videos.
    label: "Followed Video Channels",
    href: "/videos",
    section: "Videos",
    maxRecords: VIDEO_FOLLOWED_CHANNEL_MAX_RECORDS,
    validate: validateFollowedChannelRecord,
  },
  {
    key: "debateVideosFavorites",
    storageKey: "debateVideosFavorites",
    idField: "videoId",
    label: "Video Favorites",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "debateVideosHidden",
    storageKey: "debateVideosHidden",
    idField: "videoId",
    label: "Hidden Videos",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "debateVideosClearedNew",
    storageKey: "debateVideosClearedNew",
    idField: "videoId",
    // Result "New" badges the user dismissed by clicking the badge or Clear all
    // new (`@debate-ai/videos/src/state/videoNewBadgeDismissals.ts`).
    label: "Cleared New Video Badges",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "debateVideoReports",
    storageKey: "debateVideoReports",
    idField: "id",
    label: "Video Reports",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "debateVideoWatchHistory",
    storageKey: "debateVideoWatchHistory",
    idField: "videoId",
    label: "Video Watch History",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "speechOutcomeRuns",
    storageKey: "debate-videos:speech-outcomes",
    idField: "id",
    // The watch page's cached AI outcome-simulation runs
    // (`@debate-ai/videos/src/state/speechOutcomeCache.ts`), keyed by a derived
    // `${videoId}::${speechKey}::${lens}` id — see that module's own header
    // comment for why it needed one before it could join this catalog.
    label: "Speech Outcome Runs",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "videoFlowCharts",
    storageKey: "debate-videos:flow-charts",
    idField: "videoId",
    // The watch page's Flow chart modal's last chart per video
    // (`@debate-ai/videos/src/state/flowChartStore.ts`): `{ videoId, chart, savedAt }`,
    // the 30 most recently saved. A chart made with edited instructions is
    // never offered to the shared store, so this is the only copy of it.
    label: "Video Flow Charts",
    href: "/videos",
    section: "Videos",
  },
  {
    key: "videoWatchPreferences",
    storageKey: "debate-videos:watch-preferences",
    idField: "id",
    // The watch page's remembered choices (`@debate-ai/videos/src/lib/watch-preferences.ts`):
    // copy format, auto-scroll, skip breaks and the live caption line — one
    // object, synced as a single `preferences` record. A conflict merges the
    // two copies field by field, so a choice made on only one device is kept.
    label: "Video Watch Preferences",
    href: "/videos",
    section: "Videos",
    codec: { decode: decodeWatchPreferences, encode: encodeWatchPreferences },
    merge: mergeWatchPreferences,
  },
  {
    key: "videoResultsPreferences",
    storageKey: "debate-videos:results-preferences",
    idField: "id",
    // Library results controls (`@debate-ai/videos/src/state/videoResultsPreferences.ts`):
    // which debate styles to hide from All Videos, plus Clear-all-new's
    // `newBadgesSeenThroughMs` watermark — one object, synced as a single
    // `preferences` record.
    label: "Video Results Preferences",
    href: "/videos",
    section: "Videos",
    codec: { decode: decodeVideoResultsPreferences, encode: encodeVideoResultsPreferences },
    merge: mergeVideoResultsPreferences,
  },
  {
    key: "pageFlowCharts",
    storageKey: "debate-videos:page-flow-charts",
    idField: "pageKey",
    // The docs toolbar's Flow chart modal's last chart per docs page
    // (`@debate-ai/videos/src/state/pageFlowChartStore.ts`):
    // `{ pageKey, chart, sections, savedAt }`, the 30 most recently saved.
    // Each chart used to sit under its own `debate-ai:page-flow-chart:<url>`
    // key and never left the browser that paid for it.
    label: "Docs Page Flow Charts",
    href: "/docs",
    section: "Research",
  },
];

const BY_KEY = new Map(TOOL_RECORD_COLLECTIONS.map((collection) => [collection.key, collection]));

/**
 * Looks up a collection by key.
 *
 * @param key - An untrusted collection key, e.g. a route path segment.
 * @returns The collection, or `undefined` when nothing syncs under that key.
 */
export function findToolRecordCollection(key: string): ToolRecordCollection | undefined {
  return BY_KEY.get(key);
}

/**
 * Whether a key names a collection that syncs — the allowlist check
 * `/api/tool-records/[collection]` applies before touching the database.
 *
 * @param key - An untrusted collection key.
 */
export function isSyncedToolCollection(key: string): boolean {
  return BY_KEY.has(key);
}

/**
 * Reads a record's id for its collection.
 *
 * @param collection - The collection the record belongs to.
 * @param record - An untrusted record.
 * @returns The id, or `null` when the record carries no usable one.
 */
export function toolRecordId(
  collection: ToolRecordCollection,
  record: unknown,
): string | null {
  if (typeof record !== "object" || record === null || Array.isArray(record)) return null;
  const id = (record as Record<string, unknown>)[collection.idField];
  return typeof id === "string" && id.trim().length > 0 ? id : null;
}

/**
 * Structural validator for an untrusted value claiming to be a record of this
 * collection. Deliberately shallow: the tools own records of a dozen
 * different shapes and their fields are the tool's business, so the sync
 * checks only what it itself relies on — a JSON object carrying a usable id.
 * Everything past that is stored and handed back verbatim.
 *
 * @param collection - The collection the record is being synced under.
 * @param value - The untrusted value, e.g. parsed request-body JSON.
 */
export function isSyncableToolRecord(
  collection: ToolRecordCollection,
  value: unknown,
): value is Record<string, unknown> {
  return toolRecordId(collection, value) !== null;
}

/**
 * Fills back into `remote` whatever field `local` has that `remote` doesn't,
 * recursing into any nested plain object both sides carry.
 *
 * The account only ever holds what a collection's `redact` let through, so
 * for a `redact`-carrying collection the account's copy of a record is
 * missing, by construction, exactly the fields this browser must not have
 * uploaded — the local `password` a redacted `credentials` object dropped,
 * say. Adopting the account's copy wholesale, as a collection without
 * `redact` does, would then read as the *account* revoking a credential this
 * browser never sent it in the first place, erasing it from the device that
 * is the only place it still exists. Restoring by "present locally, absent
 * remotely" needs no knowledge of which fields a given `redact` strips: it
 * holds for any function that only ever omits keys, never renames or nulls
 * them.
 *
 * A field both sides carry still takes the account's value — a rename made
 * on another device reaches this one, same as any other field the merge
 * treats as shared truth. Only what the account was never told about is
 * preserved.
 *
 * @param local - This browser's copy of the record (or nested object).
 * @param remote - The account's copy.
 */
function restoreRedactedFields(local: unknown, remote: unknown): unknown {
  if (
    typeof local !== "object" ||
    local === null ||
    Array.isArray(local) ||
    typeof remote !== "object" ||
    remote === null ||
    Array.isArray(remote)
  ) {
    return remote;
  }
  const merged: Record<string, unknown> = { ...(remote as Record<string, unknown>) };
  for (const [field, value] of Object.entries(local as Record<string, unknown>)) {
    merged[field] = field in merged ? restoreRedactedFields(value, merged[field]) : value;
  }
  return merged;
}

/**
 * Merges the account's records into this browser's, by id.
 *
 * Records are create/replace/delete — never edited field-by-field from two
 * devices at once — so, as in `useStandingsAccountSync`'s tournament-result
 * merge, this is a union rather than a conflict resolution: a remote record
 * replaces the local one under the same id (the account is the shared truth
 * across devices), and a local-only record is kept so anything saved before
 * this browser signed in, or saved offline, isn't dropped on the floor. The
 * caller pushes those local-only records up; {@link toolRecordsMissingRemotely}
 * is which ones they are.
 *
 * For a collection with `redact` (see `ToolRecordCollection.redact`), "the
 * account is the shared truth" only holds for the fields the account was
 * ever shown — {@link restoreRedactedFields} fills back whatever this
 * browser's copy has that the account's doesn't, rather than letting an
 * always-redacted remote field read as the account clearing it.
 *
 * Local order is preserved for records that stay, and adopted remote records
 * are appended in the order the account returned them.
 *
 * @param local - The records currently in this browser's store.
 * @param remote - The records the account holds.
 * @param collection - The collection both belong to.
 * @returns The merged list to write back to local storage.
 */
export function mergeToolRecords(
  collection: ToolRecordCollection,
  local: readonly unknown[],
  remote: readonly unknown[],
): unknown[] {
  const remoteById = new Map<string, unknown>();
  for (const record of remote) {
    const id = toolRecordId(collection, record);
    if (id !== null) remoteById.set(id, record);
  }

  const merged: unknown[] = [];
  const seen = new Set<string>();
  for (const record of local) {
    const id = toolRecordId(collection, record);
    // A local record with no usable id can't be matched, synced or deleted by
    // id — it stays local, untouched, rather than being silently dropped.
    if (id === null) {
      merged.push(record);
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (!remoteById.has(id)) {
      merged.push(record);
    } else if (collection.merge) {
      merged.push(collection.merge(record, remoteById.get(id)));
    } else if (collection.prefer?.(record, remoteById.get(id)) === "local") {
      merged.push(record);
    } else if (collection.redact) {
      merged.push(restoreRedactedFields(record, remoteById.get(id)));
    } else {
      merged.push(remoteById.get(id));
    }
  }
  for (const [id, record] of remoteById) {
    if (!seen.has(id)) merged.push(record);
  }
  return merged;
}

/** JSON with object keys sorted, so equal records compare equal whatever their key order. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/**
 * Which of this browser's records the account doesn't have yet — the ones a
 * first sign-in pushes up so they aren't lost when another device's copy of
 * the store becomes the shared one.
 *
 * @param collection - The collection both belong to.
 * @param local - The records currently in this browser's store.
 * @param remote - The records the account holds.
 */
export function toolRecordsMissingRemotely(
  collection: ToolRecordCollection,
  local: readonly unknown[],
  remote: readonly unknown[],
): unknown[] {
  const remoteById = new Map<string, unknown>();
  for (const record of remote) {
    const id = toolRecordId(collection, record);
    if (id !== null) remoteById.set(id, record);
  }
  const remoteIds = new Set(remoteById.keys());

  const missing: unknown[] = [];
  const seen = new Set<string>();
  for (const record of local) {
    const id = toolRecordId(collection, record);
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    if (remoteIds.has(id)) {
      const remoteRecord = remoteById.get(id);
      if (collection.merge) {
        // Push the combined record when it adds something the account lacks.
        const combined = collection.merge(record, remoteRecord);
        if (stableJson(combined) !== stableJson(remoteRecord)) missing.push(combined);
        continue;
      }
      // Both sides hold it: only a record the collection says this browser
      // wins needs pushing, so the account catches up.
      if (collection.prefer?.(record, remoteRecord) !== "local") continue;
    }
    missing.push(record);
  }
  return missing;
}

/**
 * Why `record` can't be stored in `collection`, or `null` when it can: the
 * collection's own {@link ToolRecordCollection.validate} check, for the routes
 * to answer 400 with.
 *
 * @param collection - The collection the record is being synced under.
 * @param record - A record that already passed {@link isSyncableToolRecord}.
 */
export function toolRecordProblem(
  collection: ToolRecordCollection,
  record: Record<string, unknown>,
): string | null {
  return collection.validate ? collection.validate(record) : null;
}
