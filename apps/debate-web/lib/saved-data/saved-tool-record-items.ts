/**
 * @fileoverview Settings → "Tool data" → **Manage**: the records of one synced
 * tool collection (`saved_tool_records` rows under one `collection`, see
 * `TOOL_RECORD_COLLECTIONS` in `@debate-ai/research-evidence`), listed one by
 * one with a title read from each record's stored JSON, and one record as a
 * download that **Restore from export…** reads back.
 *
 * Read-only on purpose, like "More saved work": every collection is a
 * localStorage store its tool mirrors to the account, so a delete from
 * Settings would come back from any device that still holds the record. They
 * are removed in the tool itself.
 *
 * @module lib/saved-data/saved-tool-record-items
 */

import { and, desc, eq, sql } from "drizzle-orm";
import { buildFlowSummaryOpenHref } from "@debate-ai/practice-rounds/src/state/flowSummaries";
import { buildAiVersusRoundOpenHref } from "@debate-ai/practice-rounds/src/state/aiVersusRoundLinks";
import { buildOutcomeChartOpenHref } from "@debate-ai/practice-rounds/src/state/savedCounselPanelAssessments";
import { buildJudgeDecisionDeepLink } from "@debate-ai/practice-rounds/src/state/judgeParadigmSelections";
import { buildPracticeRoundOpenHref, parsePracticeRoundLinkId } from "@debate-ai/practice-rounds/src/state/practiceRoundLinks";
import { buildArgumentTreeOpenHref, parseArgumentTreeLinkId } from "@debate-ai/practice-rounds/src/state/argumentTreeLinks";
import { buildFlowAnnotationOpenHref, parseFlowAnnotationLinkId } from "@debate-ai/practice-rounds/src/state/flowAnnotationLinks";
import {
  buildSpeechJudgeVerdictOpenHref,
  parseSpeechJudgeVerdictLinkId,
} from "@debate-ai/practice-rounds/src/state/speechJudgeVerdictLinks";
import { buildSavedRoundOpenHref, parseSavedRoundLinkId } from "@debate-ai/flow2/saved-round-links";
import { buildPreRoundBriefingOpenHref } from "@debate-ai/round/src/state/preRoundBriefingLinks";
import { buildFlowEditOpenHref, parseFlowEditLinkId } from "@debate-ai/round/src/state/flowEditLinks";
import {
  buildOpponentRoundOpenHref,
  buildOpponentTeamProfileOpenHref,
  parseOpponentRoundLinkId,
  parseOpponentTeamLinkId,
} from "@debate-ai/round/src/state/opponentTeamProfileLinks";
import { buildOwnRoundOpenHref, parseOwnRoundLinkId } from "@debate-ai/round/src/state/ownRoundHistoryLinks";
import { buildOutcomeResponsesOpenHref, parseOutcomeResponsesScope, parseOutcomeResponsesSpeech } from "@debate-ai/round/src/state/outcomeResponsesLinks";
import {
  buildJudgeProfileOpenHref,
  buildJudgeRoundOpenHref,
  parseJudgeProfileLinkId,
  parseJudgeRoundLinkId,
} from "@debate-ai/speech-writer/src/state/judgeProfileLinks";
import { buildPrepNoteOpenHref, parsePrepNoteLinkId } from "@debate-ai/team-collaboration/src/state/prepNoteLinks";
import { buildTeamCalendarItemOpenHref, parseTeamCalendarItemLinkId } from "@debate-ai/team-collaboration/src/state/teamCalendarLinks";
import { findToolRecordCollection } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { buildJudgeAwardOpenHref, isJudgeAwardKind, JUDGE_AWARD_BY_KIND } from "@debate-ai/community/src/lib/judge-awards";
import { videoPlaylistLibraryPath } from "@debate-ai/videos/src/state/videoPlaylists";
import { buildFavoriteReferenceOpenHref, parseFavoriteReferenceId } from "@debate-ai/reading-mode/favorites";
import { debateStyleMap, debateStyleNames, debateStyles } from "@debate-ai/timer/src/formats/debate-format-times";
import type { getDBFromContext } from "@/lib/database/context";
import { savedToolRecords, videos } from "../database/schema";
import { UNLINKED_TOOL_COLLECTIONS } from "./saved-data";
import { MAX_ITEMS, type SavedItemExport, type SavedItemsPage } from "./saved-data-items";
import { SQL_TOOL_SEARCH_SCAN_MAX, SQL_TOOL_TITLE_MAX } from "./saved-sql-tool-items";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/**
 * Collections Settings never lists one by one. Watch history is history, not
 * work, and is already left out of the Tool data counts (`saved-data.ts`).
 */
export const UNLISTED_TOOL_COLLECTIONS: ReadonlySet<string> = new Set(["debateVideoWatchHistory"]);

/**
 * Fields read, in order, for a record's title. The collections are ~90
 * different tool stores with no shared title field, so the first non-blank
 * string among the names tools use for "what this is" wins.
 */
export const TOOL_RECORD_TITLE_FIELDS = [
  "title",
  "name",
  "label",
  "topic",
  "resolution",
  "question",
  "front",
  "text",
  "summary",
  "teamName",
  "judgeName",
  "opponentName",
  "tournamentName",
] as const;

/** The collection's catalog entry when Settings may list it one by one, else `undefined`. */
export function findListableToolCollection(collection: string) {
  if (UNLISTED_TOOL_COLLECTIONS.has(collection)) return undefined;
  return findToolRecordCollection(collection);
}

const clip = (value: string): string => (value.length > SQL_TOOL_TITLE_MAX ? `${value.slice(0, SQL_TOOL_TITLE_MAX - 1).trimEnd()}…` : value);

/** Collapses whitespace and strips tags, since some tools store editor HTML. */
const plain = (value: unknown): string =>
  typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

/** A nested object field, or `{}` when it is missing or not an object. */
const child = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** The non-blank parts, each made plain, joined with " · " — `""` when none hold text. */
const joinParts = (...parts: unknown[]): string =>
  parts
    .map(plain)
    .filter(Boolean)
    .join(" · ");

/** The first of `values` that holds text, made plain, else `""`. */
const firstText = (...values: unknown[]): string => values.map(plain).find(Boolean) ?? "";

/** `"aff"` / `"neg"` as the side label tools show ("Aff", "Neg"); anything else is left out. */
const sideLabel = (value: unknown): string => (value === "aff" ? "Aff" : value === "neg" ? "Neg" : "");

/** "Win" / "Loss" for a round's boolean `won`, else `""`. */
const resultLabel = (value: unknown): string => (value === true ? "Win" : value === false ? "Loss" : "");

/** `<tournament> · <date>` then `<side> · <result>` of one logged round (`OpponentRoundRecord`), blank parts left out. */
const loggedRound = (data: Record<string, unknown>): string => joinParts(data.tournamentName, data.date, sideLabel(data.side), resultLabel(data.won));

/** Latest Unix ms a `Date` can hold (±8.64e15); `toISOString` throws past it. */
const MAX_DATE_MS = 8.64e15;

/** A Unix ms timestamp's UTC calendar day ("2026-12-15"), or `""` when it isn't a finite in-range number. */
const utcDay = (value: unknown): string =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= MAX_DATE_MS ? new Date(value).toISOString().slice(0, 10) : "";

/**
 * An ISO timestamp's UTC calendar day ("2026-12-15"), or `""` when it isn't a
 * string `Date.parse` reads (or lands outside a `Date`'s range).
 */
const isoUtcDay = (value: unknown): string => (typeof value === "string" ? utcDay(Date.parse(value)) : "");

/** True for a win or loss count a profile can hold: a whole number ≥ 0. */
const roundCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** A Task Inbox contributor's `skillLevel` as its profile badge shows it; an unknown level is left out. */
const SKILL_LEVEL_LABELS: Readonly<Record<string, string>> = { novice: "Novice", intermediate: "Intermediate", advanced: "Advanced" };

/**
 * A Debate Versus AI round's format and the side the user took, as the
 * Online Debate Versus AI panel heads the round ("Public Forum", "as Aff"):
 * the format's display name and its `primary`/`secondary` flow name. An
 * unknown format leaves both out; a side the format has no flow for (Congress
 * has no second side) leaves just the side out.
 */
const aiVersusFormatAndSide = (styleKey: unknown, userSide: unknown): [string, string] => {
  const index = typeof styleKey === "string" ? debateStyleMap.findIndex((key) => key === styleKey) : -1;
  if (index === -1) return ["", ""];
  const style = debateStyles[debateStyleMap[index]];
  const flow = userSide === "primary" ? style.primary : userSide === "secondary" ? style.secondary : undefined;
  const side = plain(flow?.name);
  return [debateStyleNames[index] ?? "", side ? `as ${side.charAt(0).toUpperCase()}${side.slice(1)}` : ""];
};

/**
 * A Practice Round Simulator round's outcome as its past-attempts comparison
 * reads it (`buildPracticeRoundAttemptsComparison` in `debate-round`'s
 * `state/practiceRounds.ts`): "Won" / "Lost" when the AI judge's `winner` is
 * or isn't the side the user's slot in `speechOrder` speaks for, "Pending"
 * before any judge decision. `""` when `speechOrder` has no user slot or the
 * stored winner is neither side, rather than guessing.
 */
const practiceRoundOutcome = (speechOrder: unknown, judgeDecision: unknown): string => {
  const userSlot = (Array.isArray(speechOrder) ? speechOrder.map(child) : []).find((slot) => slot.speaker === "user");
  if (!userSlot) return "";
  if (judgeDecision === undefined || judgeDecision === null) return "Pending";
  const winner = child(judgeDecision).winner;
  if (winner !== "primary" && winner !== "secondary") return "";
  return winner === (userSlot.secondary === true ? "secondary" : "primary") ? "Won" : "Lost";
};

/**
 * A Vulnerability Reports round's counts and most exposed argument, as the
 * Vulnerability Charts panel shows each round (`VulnerabilityChartsPanel` in
 * `debate-practice-drills`: "<n> arguments, <m> unanswered" and the "most
 * exposed arguments" chart): "5 arguments · 2 unanswered · most exposed:
 * Deterrence DA". The count is of object rows, "unanswered" of rows whose
 * `isUnanswered` is `true`, and the most exposed argument is the row with the
 * highest finite `vulnerabilityScore` that has argument text (the first one on
 * a tie). `""` when `report` isn't a list.
 */
const vulnerabilityReportSummary = (report: unknown): string => {
  if (!Array.isArray(report)) return "";
  const rows = report.filter((row) => row && typeof row === "object" && !Array.isArray(row)).map(child);
  const unanswered = rows.filter((row) => row.isUnanswered === true).length;
  let exposed: { argument: string; score: number } | undefined;
  for (const row of rows) {
    const argument = plain(row.argument);
    const score = row.vulnerabilityScore;
    if (!argument || typeof score !== "number" || !Number.isFinite(score)) continue;
    if (!exposed || score > exposed.score) exposed = { argument, score };
  }
  return joinParts(
    `${rows.length} argument${rows.length === 1 ? "" : "s"}`,
    `${unanswered} unanswered`,
    exposed ? `most exposed: ${exposed.argument}` : "",
  );
};

/**
 * A card review's status as the Review Queue badge reads it (`STATUS_LABEL`
 * in `@debate-ai/research-evidence`'s `ReviewQueuePanel`; `ReviewStatus` in
 * its `lib/peer-review.ts`). Copied, not imported: the panel is a client
 * component and its map isn't exported.
 */
const REVIEW_STATUS_LABEL: Readonly<Record<string, string>> = {
  draft: "Draft",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  published: "Published",
  rejected: "Rejected",
};

/** Most outline nodes read for an argument tree's title, so a huge or cyclic stored tree stays cheap. */
export const ARGUMENT_TREE_TITLE_SCAN_MAX = 200;

/**
 * The first outline row with text in a stored argument tree (`tree`, nested
 * `children`), read depth-first in outline order — headings included, since a
 * heading ("Contention 1: Economy") names the argument below it. `""` when the
 * tree is missing, malformed or blank within {@link ARGUMENT_TREE_TITLE_SCAN_MAX} nodes.
 */
const firstTreeText = (tree: unknown): string => {
  const stack: unknown[] = Array.isArray(tree) ? [...tree].reverse() : [];
  for (let seen = 0; stack.length > 0 && seen < ARGUMENT_TREE_TITLE_SCAN_MAX; seen += 1) {
    const node = child(stack.pop());
    const text = plain(node.content);
    if (text) return text;
    if (Array.isArray(node.children)) for (let i = node.children.length - 1; i >= 0; i -= 1) stack.push(node.children[i]);
  }
  return "";
};

/**
 * A saved video flow chart's title, read from its `chart` string (the
 * watch page's `serializeFlowChart` JSON, or an older chart kept as the
 * model's reply, possibly in a ```json fence): its one-line `summary`, else
 * the label of its first top-level bubble, else of its first bubble. `""`
 * when the chart isn't a string or not whole JSON. Deliberately not
 * `parseFlowChartResponse`: its salvage pass for cut-off replies re-parses
 * every brace, which is too slow for a list of rows on the server.
 */
export function videoFlowChartTitle(chart: unknown): string {
  if (typeof chart !== "string") return "";
  let parsed: Record<string, unknown>;
  try {
    parsed = child(JSON.parse(chart.replace(/^\s*```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/, "")));
  } catch {
    return "";
  }
  const nodes = Array.isArray(parsed.nodes) ? parsed.nodes.map(child) : [];
  const label = (node: Record<string, unknown> | undefined) => (node ? firstText(node.label, node.title, node.name) : "");
  const topLevel = nodes.find((node) => !plain(node.parent) && label(node));
  return firstText(parsed.summary, label(topLevel), label(nodes.find((node) => label(node))));
}

/**
 * Titles for collections whose records hold none of
 * {@link TOOL_RECORD_TITLE_FIELDS} — or hold only a `topic` every record of
 * that tool shares — read from the fields that do say what a record is
 * (record shapes from each tool's store; audited 2026-12-06). A builder that
 * returns `""` (a malformed or older record) falls through to the generic
 * fields, then to `<label> · <id>`.
 *
 * - **AI Outcome Responses** `{ speechName, side, judgeLabel }` → "1AC · Aff · Jane Doe (Tabula Rasa)".
 * - **Pre-Round Briefings** `{ briefing: { event } }` → "Glenbrooks · Round 3 · Neg vs Lexington AB".
 * - **Judge Paradigms** `{ paradigm: { name } }`, **Opponent Personas** `{ persona: { name } }`.
 * - **Opponent Team Profiles** `{ teamId, record: { wins, losses } }` → "Westlake AB · 5-3": the team and its
 *   win-loss as the Opponent Team Profiles table shows them (the record is left out unless both counts are
 *   whole numbers ≥ 0).
 * - **Judge Profiles** `{ judgeId, roundsJudged }` → "Jane Doe · 7 rounds": the judge and the rounds judged, as the
 *   Judge Profiles roster lists them ("1 round" for one; the count is left out unless it is a whole number ≥ 0).
 * - **Flow Annotations** `{ note, tag, videoTitle, speechId }` → the note, else its tag or video, with the speech.
 * - **Personal Dictionary** `{ word }`, **Flow Edit Log** `{ content }`, **AI Card Assessments** `{ verdict }`,
 *   **Card Reuse Checks** `{ url }`, **Prep Note Notifications** `{ noteText }`, **Daily Quests** `{ description }`,
 *   **Contributor Award Nominations** `{ note }`.
 * - **Speech Outcome Runs** `{ speechKey, lens }` → "2NR · flow+lay".
 * - **Docs Page Flow Charts** `{ pageKey }` → the docs page's path.
 * - **Video Flow Charts** `{ videoId, chart }` → the chart's one-line `summary` (what the round came down to),
 *   else its first top-level bubble's label (`videoFlowChartTitle`).
 * - Records filed under a shared `topic` read their own text first: the argument (`argBlock`) for the
 *   Argument Library, Evidence Library and Contributions Feed, the note for Sprint Notes, the Sprint Whiteboard
 *   and the Prep Room checklist, and the task's argument for completed and pending research tasks.
 * - **Daily Best Card Announcements** `{ dayKey, contribution }` → "2026-12-06 · <argument or topic>".
 * - **Contributor Award Announcements** `{ dayKey, awards: [{ label, contributorId }] }` →
 *   "2026-12-06 · Best Evidence Finder: alice · +2 more": the day, its first award with a category and a
 *   winner, and how many more such awards were announced that day (just the day when none is well-formed).
 * - **Flow Summaries** `{ roundId, summaries }` → "Round r-12 · Deterrence DA": the round as the Flow Summaries
 *   panel heads it, then the first non-heading row's argument (left out when every row is a heading or blank).
 * - **Judge round records** `{ judgeId, tournamentName, date, winningSide }` → "Jane Doe · Glenbrooks · 2026-11-14 ·
 *   Aff win", and **Opponent round records** `{ teamId, tournamentName, date, side, won }` → "Westlake AB ·
 *   Glenbrooks · 2026-11-14 · Neg · Loss": the columns the Judge Profiles and Opponent Team Profiles round tables
 *   show, so two rounds at one tournament no longer share its name as their title (needs the judge or team).
 * - **Your Round History** (the same record as an opponent round, from this team's side) → "Glenbrooks ·
 *   2026-11-14 · Aff · Win · vs Lexington CD": the tournament, then the round's date, side, result and opponent
 *   (needs the tournament). A side other than aff/neg, or a `won` that isn't a boolean, is left out.
 * - **Pasted-speech verdicts** `{ judgeName, judgedAt, speeches: [{ text }] }` → "Tabula Rasa · 2026-12-15 ·
 *   8 speeches": the judge, the UTC day it judged and how many speeches had text, as the AI Judge Decision page's
 *   Saved verdicts list heads each one, so two verdicts by one judge no longer share its name as their title
 *   (needs a valid `judgedAt`; the count is left out when `speeches` isn't a list).
 * - **Review Queue** `{ cardId, status, authorId, comments }` → "card-12 · Changes requested · by alice ·
 *   2 comments": the card, its status badge and author as the Review Queue heads each review, then how many
 *   comments it has, so a review reads by where it stands instead of "Review Queue · card-12" (needs the card;
 *   an unknown status or blank author is left out, and the count when `comments` isn't a list).
 * - **Judge Awards** `{ kind, debaterId, judgeName, tournament, awardedAt }` → "Best Speaker · alice · by Jane Doe ·
 *   Glenbrooks · 2026-12-15": the award's title, the debater, then the judge, tournament and UTC day the debater's
 *   page shows under it, so two awards to one debater read apart (needs a known `kind`; a blank judge, tournament
 *   or debater and an unreadable `awardedAt` are left out).
 * - **Card Revision History** `{ cardId, contributorId, revisedAt, afterText: { argBlock } }` → "card-12 · by alice ·
 *   2026-12-15 · Deterrence DA": the card, contributor and UTC day the Revision Incentives panel's Recent revisions
 *   table shows, then the revised card's argument, so two revisions of one card read apart and "deterrence" finds
 *   them (needs the card; a blank contributor or argument and an unreadable `revisedAt` are left out). The
 *   argument comes last so a long one is what the title clip cuts.
 * - **Debate Versus AI** rounds `{ roundId, styleKey, userSide, submittedSpeeches }` → "Round r-12 · Public Forum ·
 *   as Aff · 3 speeches": the round, its format and the user's side as the Online Debate Versus AI panel heads it,
 *   then how many speeches were delivered, so rounds read by what they are instead of "Debate Versus AI · r-12"
 *   (needs the round id; an unknown format leaves format and side out, and the count is left out when
 *   `submittedSpeeches` isn't a list).
 * - **Topic Coverage** snapshots `{ topic, createdAt, covered, total, thin, missing }` → "Nuclear deterrence ·
 *   2026-12-15 · 14/20 covered · 3 thin · 3 missing": the topic, the UTC day it was recorded and the counts the
 *   Topic Coverage Dashboard's snapshot rows show, so a topic's snapshots no longer all read as the topic
 *   (needs the topic and a valid `createdAt`; the counts are left out unless all four are whole numbers ≥ 0).
 * - **Practice Round Simulator** rounds `{ roundId, createdAt, setup: { judgeParadigm, opponentPersona, speechOrder },
 *   judgeDecision }` → "Round r-12 · 2026-12-15 · vs Kritikal Kate · Policymaker · Won": the round, the UTC day it was
 *   first saved, the AI opponent persona, the judge paradigm and the outcome, as the simulator's past-attempts
 *   comparison lists each attempt, so rounds read by what they were instead of "Practice Round Simulator · r-12"
 *   (needs the round id; a missing day, persona or paradigm is left out, and the outcome is left out unless
 *   `setup.speechOrder` has the user's slot — "Pending" until an AI judge has decided).
 * - **Vulnerability Reports** `{ roundId, report: [{ argument, isUnanswered, vulnerabilityScore }] }` → "Round r-12 ·
 *   5 arguments · 2 unanswered · most exposed: Deterrence DA": the round as the Vulnerability Charts panel heads it,
 *   its argument and unanswered counts and the argument with the highest vulnerability score, so a round's report
 *   reads by what is exposed instead of "Vulnerability Reports · r-12" (needs the round id; the counts and argument
 *   are left out when `report` isn't a list, and the argument when no row has text and a finite score).
 * - **Contributor Flows** `{ contributorId, roundId, sideKey, flow: { children } }` → "alice · Round r-12 · Side A ·
 *   4 arguments": the coaching-program member, the round they recorded, the side they flowed (the Coaching Programs
 *   panel's free-text "A" / "N") and how many top-level arguments the flow holds, so a member's recorded flow reads
 *   by its round instead of "Contributor Flows · alice" (needs the round id; a blank side is left out, and the count
 *   when `flow.children` isn't a list).
 * - **Coach Workspace History** snapshots `{ roundId, sideKey, prompts, aiFeedback, replacedAt }` → "Round r-12 · AFF ·
 *   Replaced 2026-12-15 · 4 prompts · with AI feedback": the round and side as the AI Coach Mode panel heads the
 *   session, then the UTC day the snapshot was superseded, its prompt count and whether it held AI feedback, as the
 *   panel's History list reads each version, so a session's versions no longer all read as
 *   "Coach Workspace History · <id>" (needs the round id; a blank side or unreadable `replacedAt` is left out, the
 *   count when `prompts` isn't a list, and "with AI feedback" unless `aiFeedback` holds text).
 * - **Contributor Availability** `{ contributorId, skillLevel, activeTaskCount, maxConcurrentTasks }` → "alice ·
 *   Advanced · 2 / 5 tasks": the contributor, skill badge and task load the Task Inbox panel's Contributor
 *   availability rows show, so a profile reads by who it is and how loaded they are instead of
 *   "Contributor Availability · alice" (needs the contributor; an unknown skill level is left out, and the load
 *   unless both counts are whole numbers ≥ 0).
 */
export const RECORD_TITLE_BUILDERS: Readonly<Record<string, (data: Record<string, unknown>) => string>> = {
  aiOutcomeResponses: (data) => (plain(data.speechName) ? joinParts(data.speechName, sideLabel(data.side), data.judgeLabel) : ""),
  preRoundBriefings: (data) => {
    const event = child(child(data.briefing).event);
    const side = sideLabel(event.side);
    const opponent = plain(event.opponentLabel);
    const matchup = opponent ? (side ? `${side} vs ${opponent}` : `vs ${opponent}`) : side;
    return plain(event.tournamentName) || plain(event.roundLabel) ? joinParts(event.tournamentName, event.roundLabel, matchup) : "";
  },
  judgeParadigmSelections: (data) => plain(child(data.paradigm).name),
  opponentPersonaSelections: (data) => plain(child(data.persona).name),
  opponentTeamProfiles: (data) => {
    const team = plain(data.teamId);
    if (!team) return "";
    const { wins, losses } = child(data.record);
    return joinParts(team, roundCount(wins) && roundCount(losses) ? `${wins}-${losses}` : "");
  },
  judgeProfiles: (data) => {
    const judge = plain(data.judgeId);
    if (!judge) return "";
    const rounds = data.roundsJudged;
    return joinParts(judge, roundCount(rounds) ? `${rounds} round${rounds === 1 ? "" : "s"}` : "");
  },
  flowAnnotations: (data) => {
    const what = firstText(data.note, data.tag, data.videoTitle);
    return what ? joinParts(what, data.speechId) : "";
  },
  spellcheckDictionary: (data) => plain(data.word),
  flowEdits: (data) => plain(data.content),
  aiCardAssessments: (data) => plain(data.verdict),
  reuseCheckHistory: (data) => plain(data.url),
  prepNoteNotifications: (data) => plain(data.noteText),
  dailyQuestTemplates: (data) => plain(data.description),
  contributorAwardNominations: (data) => plain(data.note),
  speechOutcomeRuns: (data) => (plain(data.speechKey) ? joinParts(data.speechKey, data.lens) : ""),
  pageFlowCharts: (data) => sameSitePath(data.pageKey) ?? "",
  videoFlowCharts: (data) => videoFlowChartTitle(data.chart),
  trackedArguments: (data) => plain(data.argBlock),
  evidenceLibraryEntries: (data) => plain(data.argBlock),
  contributions: (data) => plain(data.argBlock),
  sprintNotes: (data) => plain(data.text),
  sprintWhiteboardNotes: (data) => plain(data.text),
  prepRoomChecklist: (data) => plain(data.text),
  completedResearchTasks: (data) => plain(child(child(data.assignment).task).argBlock),
  pendingTaskVerifications: (data) => plain(child(child(data.assignment).task).argBlock),
  flowSummaries: (data) => {
    const round = plain(data.roundId);
    if (!round) return "";
    const rows = Array.isArray(data.summaries) ? data.summaries.map(child) : [];
    const first = rows.find((row) => row.isHeading !== true && plain(row.argument));
    return joinParts(`Round ${round}`, first?.argument);
  },
  judgeRoundRecords: (data) => {
    const side = sideLabel(data.winningSide);
    return plain(data.judgeId) ? joinParts(data.judgeId, data.tournamentName, data.date, side ? `${side} win` : "") : "";
  },
  opponentRoundRecords: (data) => (plain(data.teamId) ? joinParts(data.teamId, loggedRound(data)) : ""),
  ownRoundHistory: (data) => {
    const opponent = plain(data.opponentTeamId);
    return plain(data.tournamentName) ? joinParts(loggedRound(data), opponent ? `vs ${opponent}` : "") : "";
  },
  speechJudgeDecisions: (data) => {
    const day = utcDay(data.judgedAt);
    if (!day) return "";
    const speeches = Array.isArray(data.speeches) ? data.speeches.filter((speech) => plain(child(speech).text)).length : null;
    return joinParts(data.judgeName, day, speeches === null ? "" : `${speeches} speech${speeches === 1 ? "" : "es"}`);
  },
  peerReviews: (data) => {
    if (!plain(data.cardId)) return "";
    const status = typeof data.status === "string" && Object.hasOwn(REVIEW_STATUS_LABEL, data.status) ? REVIEW_STATUS_LABEL[data.status] : "";
    const author = plain(data.authorId);
    const comments = Array.isArray(data.comments) ? data.comments.length : null;
    return joinParts(data.cardId, status, author ? `by ${author}` : "", comments === null ? "" : `${comments} comment${comments === 1 ? "" : "s"}`);
  },
  cardScoreHistory: (data) => {
    if (!plain(data.cardId)) return "";
    const score = data.overallScore;
    const shown = typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 100 ? `${score}/100` : "";
    return joinParts(data.contributorId, data.cardId, shown, isoUtcDay(data.scoredAt));
  },
  judgeAwards: (data) => {
    if (!isJudgeAwardKind(data.kind)) return "";
    const judge = plain(data.judgeName);
    return joinParts(JUDGE_AWARD_BY_KIND[data.kind].title, data.debaterId, judge ? `by ${judge}` : "", data.tournament, utcDay(data.awardedAt));
  },
  // `CardRevisionRecord` (`debate-search-evidence`'s `state/revisionHistory.ts`).
  revisionHistory: (data) => {
    if (!plain(data.cardId)) return "";
    const contributor = plain(data.contributorId);
    return joinParts(data.cardId, contributor ? `by ${contributor}` : "", isoUtcDay(data.revisedAt), child(data.afterText).argBlock);
  },
  // `{ id, contributorId, dayKey, isComplete }` (`debate-contributor-progress`'s
  // `state/dailyMissionResults.ts`): one contributor's Daily Quests result for one day.
  dailyMissionResults: (data) => {
    const day = plain(data.dayKey);
    if (!day) return "";
    const result = data.isComplete === true ? "Quests complete" : data.isComplete === false ? "Quests incomplete" : "";
    return joinParts(data.contributorId, day, result);
  },
  // `{ id, contributorId, occurredAt }` (`debate-team-collaboration`'s
  // `state/challengeWinEvents.ts`): one group-challenge win, by who and when.
  challengeWinEvents: (data) => {
    const contributor = plain(data.contributorId);
    return contributor ? joinParts(contributor, "Challenge win", utcDay(data.occurredAt)) : "";
  },
  // `{ contributorId, skillLevel, activeTaskCount, maxConcurrentTasks }`
  // (`debate-team-collaboration`'s `state/contributorAvailability.ts`): one
  // contributor's Task Inbox availability profile, as the panel's profile row reads it.
  contributorAvailability: (data) => {
    const contributor = plain(data.contributorId);
    if (!contributor) return "";
    const skill = typeof data.skillLevel === "string" && Object.hasOwn(SKILL_LEVEL_LABELS, data.skillLevel) ? SKILL_LEVEL_LABELS[data.skillLevel] : "";
    const load =
      roundCount(data.activeTaskCount) && roundCount(data.maxConcurrentTasks) ? `${data.activeTaskCount} / ${data.maxConcurrentTasks} tasks` : "";
    return joinParts(contributor, skill, load);
  },
  // `{ roundId, styleKey, userSide, submittedSpeeches }` (`debate-round`'s
  // `state/aiVersusRounds.ts`): one Online Debate Versus AI round.
  aiVersusRounds: (data) => {
    const round = plain(data.roundId);
    if (!round) return "";
    const [format, side] = aiVersusFormatAndSide(data.styleKey, data.userSide);
    const speeches = Array.isArray(data.submittedSpeeches) ? data.submittedSpeeches.length : null;
    return joinParts(`Round ${round}`, format, side, speeches === null ? "" : `${speeches} speech${speeches === 1 ? "" : "es"}`);
  },
  // `{ roundId, createdAt, setup, judgeDecision }` (`debate-round`'s `state/practiceRounds.ts`).
  practiceRounds: (data) => {
    const round = plain(data.roundId);
    if (!round) return "";
    const setup = child(data.setup);
    const opponent = plain(child(setup.opponentPersona).name);
    return joinParts(`Round ${round}`, utcDay(data.createdAt), opponent ? `vs ${opponent}` : "", child(setup.judgeParadigm).name, practiceRoundOutcome(setup.speechOrder, data.judgeDecision));
  },
  // `{ roundId, report, sideKeys }` (`debate-practice-drills`'s `state/vulnerabilityReports.ts`).
  vulnerabilityReports: (data) => {
    const round = plain(data.roundId);
    return round ? joinParts(`Round ${round}`, vulnerabilityReportSummary(data.report)) : "";
  },
  // `{ contributorId, roundId, sideKey, flow: { children, columns } }` (`debate-team-collaboration`'s
  // `state/roundContributorFlows.ts`): the flowed round a coaching-program member recorded.
  roundContributorFlows: (data) => {
    const round = plain(data.roundId);
    if (!round) return "";
    const side = plain(data.sideKey);
    const args = child(data.flow).children;
    const count = Array.isArray(args) ? args.filter((box) => box && typeof box === "object" && !Array.isArray(box)).length : null;
    return joinParts(data.contributorId, `Round ${round}`, side ? `Side ${side}` : "", count === null ? "" : `${count} argument${count === 1 ? "" : "s"}`);
  },
  // `{ id, roundId, sideKey, prompts, aiFeedback, createdAt, replacedAt }` (`debate-practice-drills`'s
  // `state/coachingSessionHistory.ts`): one superseded version of a round+side's coaching session.
  coachingSessionHistory: (data) => {
    const round = plain(data.roundId);
    if (!round) return "";
    const day = utcDay(data.replacedAt);
    const prompts = Array.isArray(data.prompts) ? data.prompts.length : null;
    return joinParts(
      `Round ${round}`,
      data.sideKey,
      day ? `Replaced ${day}` : "",
      prompts === null ? "" : `${prompts} prompt${prompts === 1 ? "" : "s"}`,
      plain(data.aiFeedback) ? "with AI feedback" : "",
    );
  },
  // `{ id, citation, url?, title?, authors?, year?, publication?, page?, savedAt }` (`@debate-ai/reading-mode`'s
  // `favorites.ts`): a source starred from the docs' References panel. A parsed title reads with its authors and
  // year; without one the bibliography entry itself (`citation`, which already names them) titles the source.
  docsFavoriteReferences: (data) => {
    const heading = plain(data.title);
    return heading ? joinParts(heading, data.authors, data.year) : plain(data.citation);
  },
  topicCoverageSnapshots: (data) => {
    const day = utcDay(data.createdAt);
    if (!plain(data.topic) || !day) return "";
    const { covered, total, thin, missing } = data;
    const counts =
      roundCount(covered) && roundCount(total) && roundCount(thin) && roundCount(missing)
        ? `${covered}/${total} covered · ${thin} thin · ${missing} missing`
        : "";
    return joinParts(data.topic, day, counts);
  },
  dailyBestCardAnnouncements: (data) => {
    const contribution = child(data.contribution);
    const what = firstText(contribution.argBlock, contribution.topic);
    return what ? joinParts(data.dayKey, what) : "";
  },
  contributorAwardAnnouncements: (data) => {
    const day = plain(data.dayKey);
    if (!day) return "";
    const awards = (Array.isArray(data.awards) ? data.awards : [])
      .map(child)
      .map((award) => ({ label: plain(award.label), winner: plain(award.contributorId) }))
      .filter((award) => award.label && award.winner);
    const [first] = awards;
    if (!first) return day;
    return joinParts(day, `${first.label}: ${first.winner}`, awards.length > 1 ? `+${awards.length - 1} more` : "");
  },
};

/**
 * Title for one synced record, clipped to {@link SQL_TOOL_TITLE_MAX}: the
 * collection's own builder ({@link RECORD_TITLE_BUILDERS}) when it has one and
 * it finds text, else the first of {@link TOOL_RECORD_TITLE_FIELDS} that holds
 * text. A record with none of them (or malformed JSON) falls back to the
 * tool's label and the record's own id ("Pinned Debates · d-12"), so every row
 * gets a title and two rows never look alike for lack of one.
 */
export function toolRecordItemTitle(label: string, rawData: string, clientId: string, collection = ""): string {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    data = {};
  }
  const build = Object.hasOwn(RECORD_TITLE_BUILDERS, collection) ? RECORD_TITLE_BUILDERS[collection] : undefined;
  const built = build ? plain(build(data)) : "";
  if (built) return clip(built);
  for (const field of TOOL_RECORD_TITLE_FIELDS) {
    const value = plain(data[field]);
    if (value) return clip(value);
  }
  const id = clientId.trim();
  return clip(id ? `${label} · ${id}` : label);
}

/**
 * The version of the title builders ({@link toolRecordItemTitle} and the
 * per-collection titles it calls) that `saved_tool_records.title_version`
 * records next to each stored title. Bump it whenever a change would give an
 * existing record a different title: Tool data search's backfill
 * (`backfillToolRecordTitles`) then rewrites titles stored by an older
 * version, a batch per search, so search narrows on the new wording without
 * waiting for each tool to sync its records again. A titled row with no
 * version was written by version 1. Version 2 titles judge, opponent and own
 * round records by the round, not only its tournament; version 3 titles
 * pasted-speech verdicts by their judge, day and speech count, not only the judge;
 * version 4 titles Review Queue records by their card, status, author and comment count;
 * version 5 titles Card Score History records by their contributor, card, score and day;
 * version 6 titles Judge Awards by the award, debater, judge, tournament and day;
 * version 7 titles Topic Coverage snapshots by their topic, day and coverage counts;
 * version 8 titles Quest Streak History by contributor, day and result, and Group
 * Challenge Win Events by contributor and day (their builders were first added
 * as a second "version 7" and lost in a merge, so rows stored at 7 still hold
 * the old `<label> · <id>` titles); version 9 titles Debate Versus AI rounds by
 * their round, format, side and speech count; version 10 titles Practice Round
 * Simulator rounds by their round, day, opponent persona, judge paradigm and outcome;
 * version 11 titles Vulnerability Reports by their round, argument and unanswered
 * counts and most exposed argument; version 12 titles Contributor Flows by their
 * contributor, round, side and argument count; version 13 titles Coach Workspace
 * History snapshots by their round, side, replaced day, prompt count and AI feedback;
 * version 14 titles Favorite References by their title, authors and year, else
 * their citation; version 15 titles Card Revision History records by their card,
 * contributor, day and argument again (version 7 added that builder, but a later
 * merge dropped it, so rows stored at 7–14 may hold `<label> · <id>` titles);
 * version 16 titles Contributor Availability profiles by their contributor, skill
 * level and task load.
 */
export const TOOL_RECORD_TITLE_VERSION = 16;

/**
 * The title a sync or restore stores in `saved_tool_records.title`: the
 * record's {@link toolRecordItemTitle} when Settings lists the collection,
 * else `null` (unlisted and unknown collections are never searched by title).
 * Search rebuilds the title from the record when it shows a row, so this
 * column only narrows the SQL read and never decides what a row is called.
 */
export function toolRecordStoredTitle(collection: string, rawData: string, clientId: string): string | null {
  const meta = findListableToolCollection(collection);
  return meta ? toolRecordItemTitle(meta.label, rawData, clientId, collection) : null;
}

/**
 * The `title` and `title_version` columns a sync or restore writes for a
 * record: its {@link toolRecordStoredTitle} stamped with
 * {@link TOOL_RECORD_TITLE_VERSION}, or both `null` when the collection is
 * never titled.
 */
export function toolRecordStoredTitleColumns(
  collection: string,
  rawData: string,
  clientId: string,
): { title: string | null; titleVersion: number | null } {
  const title = toolRecordStoredTitle(collection, rawData, clientId);
  return { title, titleVersion: title === null ? null : TOOL_RECORD_TITLE_VERSION };
}

/** A YouTube video id: what every video collection stores and `/videos/watch/<id>` resolves. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Collections whose records each name one library video (`videoId`). */
export const VIDEO_RECORD_COLLECTIONS: ReadonlySet<string> = new Set([
  "debateVideosFavorites",
  "debateVideosHidden",
  "debateVideoReports",
  "speechOutcomeRuns",
  "videoFlowCharts",
]);

/**
 * Collections whose records store nothing but a `videoId` (and a timestamp):
 * a favourite `{ videoId, savedAt }` and a hidden video `{ videoId, hiddenAt }`
 * (`@debate-ai/videos` `state/videoLibrary.ts`). Their Manage rows are titled
 * by the video's title from the `videos` table ({@link VideoTitleLookup}).
 */
export const VIDEO_TITLED_COLLECTIONS: ReadonlySet<string> = new Set(["debateVideosFavorites", "debateVideosHidden"]);

/** Video titles by YouTube id; ids the library doesn't hold are simply absent. */
export type VideoTitleLookup = (videoIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;

/**
 * The video a {@link VIDEO_TITLED_COLLECTIONS} record names — its `videoId`,
 * else the row's client id (both collections are keyed by it) — or `null`
 * when neither is a well-formed YouTube id.
 */
function recordVideoId(rawData: string, clientId: string): string | null {
  const data = parseObject(rawData);
  const fromData = typeof data.videoId === "string" ? data.videoId.trim() : "";
  const videoId = fromData || clientId.trim();
  return VIDEO_ID.test(videoId) ? videoId : null;
}

/**
 * A {@link VideoTitleLookup} over the `videos` table of `db` (the corpus
 * database, `getCorpusDBFromContext`). One statement per call: the ids go in
 * as a single JSON parameter (`json_each`), so a 2,000-record search scan
 * never hits D1's 100-parameter limit. Ids are de-duplicated and only
 * well-formed YouTube ids are asked for. Any failure (no `videos` table, a
 * read error) answers an empty map, so Manage falls back to `<label> · <id>`
 * rather than failing the whole list.
 */
export function createVideoTitleLookup(db: AccountDB): VideoTitleLookup {
  return async (videoIds) => {
    const ids = [...new Set(videoIds.filter((id) => VIDEO_ID.test(id)))];
    const titles = new Map<string, string>();
    if (ids.length === 0) return titles;
    try {
      const rows: Array<{ videoId: string; title: string }> = await db
        .select({ videoId: videos.videoId, title: videos.title })
        .from(videos)
        .where(sql`${videos.videoId} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`);
      for (const row of rows) {
        const title = plain(row.title);
        if (title) titles.set(String(row.videoId), title);
      }
    } catch {
      titles.clear();
    }
    return titles;
  };
}

const parseObject = (raw: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/**
 * A same-site path, or `null`: one leading `/`, never `//` or `/\` (which a
 * browser reads as another host), no control characters or whitespace.
 */
function sameSitePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(path)) return null;
  return path;
}

/**
 * A record's positive integer id (a `Date.now()`-based round, flow or doc id),
 * or `null`. Takes a number or an all-digit string, so a malformed record can
 * never put anything but digits into the link.
 */
function positiveId(value: unknown): number | null {
  const raw = typeof value === "string" ? value.trim() : value;
  if (typeof raw === "string" && !/^\d+$/.test(raw)) return null;
  const id = typeof raw === "string" ? Number(raw) : raw;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Longest Practice Rounds round id linked; a longer one is treated as malformed. */
export const SUMMARY_ROUND_ID_MAX = 200;

/**
 * A Practice Rounds round id (the free-text `roundId` flow summaries and
 * round-wide prep notes are keyed by), trimmed, or `null` when blank, too long
 * or holding control characters. The link encodes it, so any other text is safe.
 */
/**
 * Longest playlist id linked from Manage. Ids made on My Playlists are
 * `pl_` plus 16 characters; anything far longer is not one.
 */
export const PLAYLIST_ID_MAX = 100;

/** A record's playlist id, trimmed, or `null` when blank, too long or holding control characters. */
function playlistId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > PLAYLIST_ID_MAX || /[\u0000-\u001f\u007f]/.test(id)) return null;
  return id;
}

/**
 * A followed channel's record id (`ch_<slug>`, from `channelFollowId` in
 * `@debate-ai/videos`), trimmed, or `null` when it isn't one: My Playlists'
 * `?playlist=` link selects a followed channel only by that id.
 */
function followedChannelId(value: unknown): string | null {
  const id = playlistId(value);
  return id !== null && id.startsWith("ch_") && id.length > 3 ? id : null;
}

function summaryRoundId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > SUMMARY_ROUND_ID_MAX || /[\u0000-\u001f\u007f]/.test(id)) return null;
  return id;
}

/**
 * Collections whose records each name one round, flow, doc or round summary
 * that already has a URL of its own, mapped to that URL. The paths mirror
 * `buildRoundOpenHref` and `buildFlowOpenHref` in `@debate-ai/round`
 * (`flow/strategy-sync-notes.ts`), `buildFlowSummaryOpenHref` in
 * `@debate-ai/practice-rounds` and the documents link in `saved-data-items.ts`.
 *
 * - A pinned debate (`pinnedDebates`, `{ roundId, pinnedAt }`) opens its round:
 *   the round id is the round's `saved_rounds.client_id`, so it resolves on
 *   any device the round is saved from.
 * - A prep note attached to a flow argument (`prepNotes` with a `flowId`) opens
 *   that flow. A note attached to a whole round (a `roundId`, no `flowId`)
 *   opens that round's flow summary, `/summaries?round=<roundId>`
 *   (`buildFlowSummaryOpenHref`): its `roundId` comes from Practice Rounds'
 *   flow summaries, not from `/debate`. A note whose flow or round id is
 *   missing or malformed opens itself on the Coach Workspace's Prep stage,
 *   outlined in the Prep Notes panel,
 *   `/research?section=workspace&stage=prep&prepNote=<id>#panel-prep-notes`
 *   (`buildPrepNoteOpenHref` in `@debate-ai/team-collaboration`; the record's
 *   `id`, else the row's client id, blank, over 200 characters or with
 *   control characters → the tool page).
 * - A Flow Edit Log entry (`flowEdits`, `{ id, flowId, boxPath, authorId,
 *   content, timestampMs }`) opens the flow it proposes an edit to, the same
 *   `/debate?flowId=<flowId>` link. Its `boxPath` is not added: the flow page
 *   selects the flow tab only (`useJumpToPrepNoteBox`), so a box would add
 *   nothing. An entry whose `flowId` is missing or malformed opens itself on
 *   the Coach Workspace's Flow stage, outlined in the Flow Edit Log panel,
 *   `/research?section=workspace&stage=flow&flowEdit=<id>#panel-flow-edit-log`
 *   (`buildFlowEditOpenHref` in `@debate-ai/round`; the record's `id`, else
 *   the row's client id, blank, over 200 characters or with control
 *   characters → the tool page).
 * - A flow summary (`flowSummaries`, `{ roundId, summaries }`) opens its own
 *   card on `/summaries` the same way.
 * - A speech document link (`speechDocLinks`, `{ docId, title, linkedAt }`)
 *   opens the linked REASON document.
 * - A pre-round briefing (`preRoundBriefings`, `{ roundId, briefing }`) opens
 *   its own card in the Pre-Round Briefings tab,
 *   `/research?section=briefings&briefing=<roundId>`
 *   (`buildPreRoundBriefingOpenHref`). Its round id is free text, so it gets
 *   the same checks as a flow summary's.
 * - A judge award (`judgeAwards`, `{ debaterId, judgeName, kind, … }`) opens
 *   the debater's leaderboard page at that award,
 *   `/coaching/leaderboard/<debaterId>?award=<id>`
 *   (`buildJudgeAwardOpenHref`), where `JudgeAwardsSection` outlines and
 *   scrolls to it. The debater id is a typed-in name, so it gets the
 *   playlist id checks (blank, over {@link PLAYLIST_ID_MAX} or with control
 *   characters → the tool page) and is encoded into the path. The award id
 *   is the record's `id`, else the row's client id (the store keys rows by
 *   award id); when neither passes the same checks the link opens the
 *   debater's page alone.
 * - A Debate Versus AI round (`aiVersusRounds`, `{ roundId, styleKey, … }`)
 *   opens on the Practice sidebar's Practice section, where
 *   `AiVersusRoundPanel` makes it the active round
 *   (`/practice/debates?section=practice&versusRound=<roundId>#panel-practice-vs-ai`,
 *   `buildAiVersusRoundOpenHref`). Its round id is free text, so it gets the
 *   same checks as a flow summary's.
 * - A Practice Round Simulator round (`practiceRounds`, `{ roundId, setup,
 *   … }`) opens on the practice page's Round simulator section with that
 *   round's card outlined,
 *   `/practice/versus-ai?simRound=<roundId>#round-simulator`
 *   (`buildPracticeRoundOpenHref` in `@debate-ai/practice-rounds`). The round
 *   id is the record's `roundId`, else the row's client id, with the same
 *   checks as a flow summary's (`parsePracticeRoundLinkId`).
 * - An Argument Tree Outline (`argumentTrees`, `{ roundId, tree }`) opens on
 *   the outline page with that round's card outlined,
 *   `/outline?outlineRound=<roundId>` (`buildArgumentTreeOpenHref` in
 *   `@debate-ai/practice-rounds`). The round id is the record's `roundId`,
 *   else the row's client id, with the same checks
 *   (`parseArgumentTreeLinkId`).
 * - A Flow-in-Speech annotation (`flowAnnotations`, `{ id, flowId, speechId,
 *   timestampMs, … }`) opens on the annotations page with that annotation
 *   outlined, `/annotations?annotation=<id>` (`buildFlowAnnotationOpenHref` in
 *   `@debate-ai/practice-rounds`). The id is the record's `id`, else the row's
 *   client id; blank, over 200 characters or with control characters → the
 *   tool page (`parseFlowAnnotationLinkId`).
 * - A Favorite Reference (`docsFavoriteReferences`, `{ id: "ref-<hash>",
 *   citation, … }`) opens on the Research Workspace's References tab with
 *   that favorite outlined,
 *   `/research?section=references&reference=<id>#panel-favorite-references`
 *   (`buildFavoriteReferenceOpenHref` in `@debate-ai/reading-mode/favorites`).
 *   The id is the record's `id`, else the row's client id, and must look like
 *   one `favoriteReferenceId` makes; otherwise the tool page (the References
 *   tab itself) opens.
 * - An opponent team profile (`opponentTeamProfiles`, `{ teamId, record, … }`)
 *   opens on the Opponent Team Profiles tab with that team's roster row
 *   outlined, `/research?section=opponents&opponent=<teamId>`
 *   (`buildOpponentTeamProfileOpenHref` in `@debate-ai/round`). The team id is
 *   the record's `teamId`, else the row's client id (the store keys rows by
 *   it); blank, over 200 characters or with control characters → the tool
 *   page (the tab itself).
 * - A scouted opponent round (`opponentRoundRecords`, `{ id, teamId, … }`)
 *   opens on the same tab with that round outlined in its "Logged rounds"
 *   list, `/research?section=opponents&opponentRound=<id>`
 *   (`buildOpponentRoundOpenHref`). The round id is the record's `id`, else
 *   the row's client id, with the same checks as a team id.
 * - A judge profile (`judgeProfiles`, `{ judgeId, roundsJudged, … }`) opens on
 *   the Judge Profiles tab with that judge's roster row outlined,
 *   `/research?section=judges&judge=<judgeId>` (`buildJudgeProfileOpenHref` in
 *   `@debate-ai/speech-writer`). The judge id is the record's `judgeId`, else
 *   the row's client id, with the same checks as a team id.
 * - A logged judged round (`judgeRoundRecords`, `{ id, judgeId, … }`) opens on
 *   the same tab with that round outlined in its "Logged rounds" list,
 *   `/research?section=judges&judgeRound=<id>` (`buildJudgeRoundOpenHref`).
 *   The round id is the record's `id`, else the row's client id, with the same
 *   checks.
 * - A vulnerability report (`vulnerabilityReports`, `{ roundId, vulnerabilities,
 *   … }`) opens AI Response-Outcome Charts with that round's chart outlined,
 *   `/coaching/outcomes?outcomeRound=<roundId>` (`buildOutcomeChartOpenHref`,
 *   the same link an Outcome charts row uses). Its round id is free text, so
 *   it gets the same checks as a flow summary's; the row's client id (the
 *   store keys reports by round) is the fallback.
 * - A saved judge paradigm (`judgeParadigmSelections`, `{ roundId, paradigm }`)
 *   opens AI Judge Decision with its round filled in,
 *   `/practice/judge-decision?roundId=<roundId>` (`buildJudgeDecisionDeepLink`,
 *   the link the paradigm's own "Get AI judge decision →" uses), where the
 *   panel shows that round's paradigm ready to change or judge under. Same
 *   round-id checks and client-id fallback as a vulnerability report.
 * - A Pasted-speech verdict (`speechJudgeDecisions`, `{ id, speeches,
 *   decision, … }`) opens AI Judge Decision with that verdict outlined and
 *   shown in full under the "Judge pasted speeches" section's Saved verdicts,
 *   `/practice/judge-decision?verdict=<id>`
 *   (`buildSpeechJudgeVerdictOpenHref`). The id is the record's `id`, else the
 *   row's client id; blank, over 200 characters or with control characters →
 *   the tool page.
 * - A Team Calendar entry (`teamCalendarItems`) opens Teamwork's Coaching →
 *   Calendar tab on that entry's group, day and kind tab, outlined:
 *   `/research?section=calendar&calendarItem=<id>`
 *   (`buildTeamCalendarItemOpenHref` in `@debate-ai/team-collaboration`). The
 *   id is the record's `id`, else the row's client id; blank, over 200
 *   characters or with control characters → the tool page.
 * - A saved flow2 round (`flow2SavedRounds`, `{ id, title, round, … }`) opens
 *   flow2 with that round outlined under Saved rounds, `/flow2?saved=<id>`
 *   (`buildSavedRoundOpenHref` in `@debate-ai/flow2`). It doesn't replace the
 *   round on screen. Same id checks and client-id fallback.
 */
export const LINKED_RECORD_COLLECTIONS: Readonly<Record<string, (data: Record<string, unknown>, clientId: string) => string | null>> = {
  pinnedDebates: (data, clientId) => {
    const roundId = positiveId(data.roundId) ?? positiveId(clientId);
    return roundId === null ? null : `/debate?roundId=${roundId}`;
  },
  prepNotes: (data, clientId) => {
    const flowId = positiveId(data.flowId);
    if (flowId !== null) return `/debate?flowId=${flowId}`;
    const roundId = data.flowId === undefined ? summaryRoundId(data.roundId) : null;
    if (roundId !== null) return buildFlowSummaryOpenHref(roundId);
    const noteId = parsePrepNoteLinkId(data.id) ?? parsePrepNoteLinkId(clientId);
    return noteId === null ? null : buildPrepNoteOpenHref(noteId);
  },
  flowEdits: (data, clientId) => {
    const flowId = positiveId(data.flowId);
    if (flowId !== null) return `/debate?flowId=${flowId}`;
    const editId = parseFlowEditLinkId(data.id) ?? parseFlowEditLinkId(clientId);
    return editId === null ? null : buildFlowEditOpenHref(editId);
  },
  flow2SavedRounds: (data, clientId) => {
    const id = parseSavedRoundLinkId(data.id) ?? parseSavedRoundLinkId(clientId);
    return id === null ? null : buildSavedRoundOpenHref(id);
  },
  flowSummaries: (data, clientId) => {
    const roundId = summaryRoundId(data.roundId) ?? summaryRoundId(clientId);
    return roundId === null ? null : buildFlowSummaryOpenHref(roundId);
  },
  preRoundBriefings: (data, clientId) => {
    const roundId = summaryRoundId(data.roundId) ?? summaryRoundId(clientId);
    return roundId === null ? null : buildPreRoundBriefingOpenHref(roundId);
  },
  aiVersusRounds: (data, clientId) => {
    const roundId = summaryRoundId(data.roundId) ?? summaryRoundId(clientId);
    return roundId === null ? null : buildAiVersusRoundOpenHref(roundId);
  },
  vulnerabilityReports: (data, clientId) => {
    const roundId = summaryRoundId(data.roundId) ?? summaryRoundId(clientId);
    return roundId === null ? null : buildOutcomeChartOpenHref(roundId);
  },
  judgeParadigmSelections: (data, clientId) => {
    const roundId = summaryRoundId(data.roundId) ?? summaryRoundId(clientId);
    return roundId === null ? null : buildJudgeDecisionDeepLink(roundId);
  },
  speechJudgeDecisions: (data, clientId) => {
    const id = parseSpeechJudgeVerdictLinkId(data.id) ?? parseSpeechJudgeVerdictLinkId(clientId);
    return id === null ? null : buildSpeechJudgeVerdictOpenHref(id);
  },
  practiceRounds: (data, clientId) => {
    const roundId = parsePracticeRoundLinkId(data.roundId) ?? parsePracticeRoundLinkId(clientId);
    return roundId === null ? null : buildPracticeRoundOpenHref(roundId);
  },
  argumentTrees: (data, clientId) => {
    const roundId = parseArgumentTreeLinkId(data.roundId) ?? parseArgumentTreeLinkId(clientId);
    return roundId === null ? null : buildArgumentTreeOpenHref(roundId);
  },
  flowAnnotations: (data, clientId) => {
    const id = parseFlowAnnotationLinkId(data.id) ?? parseFlowAnnotationLinkId(clientId);
    return id === null ? null : buildFlowAnnotationOpenHref(id);
  },
  aiOutcomeResponses: (data, clientId) => {
    const scope = parseOutcomeResponsesScope(data.scope) ?? parseOutcomeResponsesScope(data.id) ?? parseOutcomeResponsesScope(clientId);
    const speech = parseOutcomeResponsesSpeech(data.speechName) ?? parseOutcomeResponsesSpeech(data.id) ?? parseOutcomeResponsesSpeech(clientId);
    return scope === null ? null : buildOutcomeResponsesOpenHref(scope, speech);
  },
  speechDocLinks: (data) => {
    const docId = positiveId(data.docId);
    return docId === null ? null : `/reason-editor?doc=${docId}`;
  },
  docsFavoriteReferences: (data, clientId) => {
    const id = parseFavoriteReferenceId(data.id) ?? parseFavoriteReferenceId(clientId);
    return id === null ? null : buildFavoriteReferenceOpenHref(id);
  },
  opponentTeamProfiles: (data, clientId) => {
    const teamId = parseOpponentTeamLinkId(data.teamId) ?? parseOpponentTeamLinkId(clientId);
    return teamId === null ? null : buildOpponentTeamProfileOpenHref(teamId);
  },
  opponentRoundRecords: (data, clientId) => {
    const roundId = parseOpponentRoundLinkId(data.id) ?? parseOpponentRoundLinkId(clientId);
    return roundId === null ? null : buildOpponentRoundOpenHref(roundId);
  },
  judgeProfiles: (data, clientId) => {
    const judgeId = parseJudgeProfileLinkId(data.judgeId) ?? parseJudgeProfileLinkId(clientId);
    return judgeId === null ? null : buildJudgeProfileOpenHref(judgeId);
  },
  judgeRoundRecords: (data, clientId) => {
    const roundId = parseJudgeRoundLinkId(data.id) ?? parseJudgeRoundLinkId(clientId);
    return roundId === null ? null : buildJudgeRoundOpenHref(roundId);
  },
  ownRoundHistory: (data, clientId) => {
    const roundId = parseOwnRoundLinkId(data.id) ?? parseOwnRoundLinkId(clientId);
    return roundId === null ? null : buildOwnRoundOpenHref(roundId);
  },
  teamCalendarItems: (data, clientId) => {
    const id = parseTeamCalendarItemLinkId(data.id) ?? parseTeamCalendarItemLinkId(clientId);
    return id === null ? null : buildTeamCalendarItemOpenHref(id);
  },
  judgeAwards: (data, clientId) => {
    const debaterId = playlistId(data.debaterId);
    if (debaterId === null) return null;
    return buildJudgeAwardOpenHref(debaterId, playlistId(data.id) ?? playlistId(clientId));
  },
};

/**
 * Where a saved coaching style (`coachPersonaPreferences`, one record per AI
 * coach picker) opens: Settings → Debate Account's Coaching styles block,
 * which lists every picker's style with a picker to change it. The record has
 * no page of its own, and its tool page (`/research`) mounts only some of the
 * pickers.
 */
export const COACHING_STYLES_SETTINGS_HREF = "/settings?category=coaching-styles";

/**
 * Where one synced record opens from its Manage row: the record itself when
 * its collection has a page for one, else the tool's page (`toolHref`).
 *
 * - A video record ({@link VIDEO_RECORD_COLLECTIONS}: a favorite, a hidden
 *   video, a report, a speech outcome run, a flow chart) opens that video at
 *   `/videos/watch/<videoId>`, which redirects to its canonical address.
 * - A playlist (`debateVideoPlaylists`) opens `/videos/playlists/<id>` once it
 *   is public: that page reads the share snapshot, which only exists after
 *   the playlist was made public. A private one opens on My Playlists at
 *   `/videos/favorites?playlist=<id>` (`videoPlaylistLibraryPath`), which
 *   selects the user's own copy, waiting for the sign-in merge when the
 *   playlist isn't on this device yet. An id that is blank, longer than
 *   {@link PLAYLIST_ID_MAX} or holds control characters opens the tool page.
 * - A followed channel (`debateVideoFollowedChannels`, `{ id: "ch_<slug>",
 *   name, followedAt }`) opens that channel on My Playlists the same way,
 *   `/videos/favorites?playlist=ch_<slug>`, which lists its videos. The id is
 *   the record's `id`, else the row's client id, and must start with `ch_`;
 *   anything else opens the tool page.
 * - A docs-page flow chart (`pageFlowCharts`) opens the docs page it charts;
 *   its `pageKey` is that page's path, used only when it is a same-site path.
 * - A pinned debate, a prep note, a Flow Edit Log entry, a flow summary, a
 *   pre-round briefing, a Debate Versus AI round, an AI Outcome Responses run
 *   (its round or flow, from the `round-<id>` / `flow-<id>` scope), a speech
 *   document link, a
 *   Favorite Reference, an opponent team profile, a scouted opponent round, a
 *   judge profile, a logged judged round, a vulnerability report, a saved
 *   judge paradigm, a Pasted-speech verdict or a Team Calendar entry opens
 *   its round, flow, round
 *   summary, briefing card, Versus AI round, document, outlined favorite,
 *   outlined roster row, outlined logged round, outlined outcome chart, AI
 *   Judge Decision with the round filled in, the outlined saved verdict, or
 *   the outlined calendar entry ({@link LINKED_RECORD_COLLECTIONS}).
 *
 * Anything else — every other collection, or a record missing the id the
 * link needs — opens `toolHref`. Ids are read from the stored JSON (the
 * record's own `videoId`, falling back to the row's client id), and only a
 * well-formed YouTube id is linked, so a malformed record can't make a link
 * to somewhere else.
 *
 * A saved coaching style (`coachPersonaPreferences`) always opens Settings'
 * Coaching styles block ({@link COACHING_STYLES_SETTINGS_HREF}).
 */
export function toolRecordItemHref(collection: string, toolHref: string, rawData: string, clientId: string): string {
  const data = parseObject(rawData);
  if (VIDEO_RECORD_COLLECTIONS.has(collection)) {
    const fromData = typeof data.videoId === "string" ? data.videoId.trim() : "";
    const videoId = fromData || (collection === "debateVideosFavorites" || collection === "debateVideosHidden" || collection === "videoFlowCharts" ? clientId.trim() : "");
    return VIDEO_ID.test(videoId) ? `/videos/watch/${videoId}` : toolHref;
  }
  if (collection === "debateVideoPlaylists") {
    const id = playlistId(data.id) ?? playlistId(clientId);
    if (id === null) return toolHref;
    return data.isPublic === true ? `/videos/playlists/${encodeURIComponent(id)}` : videoPlaylistLibraryPath(id);
  }
  if (collection === "debateVideoFollowedChannels") {
    const id = followedChannelId(data.id) ?? followedChannelId(clientId);
    return id === null ? toolHref : videoPlaylistLibraryPath(id);
  }
  if (collection === "pageFlowCharts") {
    return sameSitePath(data.pageKey) ?? sameSitePath(clientId) ?? toolHref;
  }
  if (collection === "coachPersonaPreferences") return COACHING_STYLES_SETTINGS_HREF;
  const linked = Object.hasOwn(LINKED_RECORD_COLLECTIONS, collection) ? LINKED_RECORD_COLLECTIONS[collection] : undefined;
  return linked?.(data, clientId) ?? toolHref;
}

/**
 * One newest-first page of the caller's records in the synced tool collection
 * `collection` (titles only, never content), in the same shape as the other
 * Manage lists: `{ items, hasMore, deletable: false }`. Each item opens the
 * record itself where it has a page of its own, else the tool's page
 * ({@link toolRecordItemHref}), or has no link when that page is gone —
 * {@link UNLINKED_TOOL_COLLECTIONS}. A non-blank `query` keeps only
 * records whose title contains it; titles are read from JSON, so a search
 * scans the newest {@link SQL_TOOL_SEARCH_SCAN_MAX} records. A favourite or
 * hidden video ({@link VIDEO_TITLED_COLLECTIONS}) is titled by its video's
 * title when `lookupVideoTitles` knows it (one lookup per page or scan, so a
 * search matches the video title too), else as any other record. Returns `null`
 * for a collection not in the catalog, or one in
 * {@link UNLISTED_TOOL_COLLECTIONS}. Another user's records are never read.
 */
export async function listOwnToolRecordItemsPage(
  db: AccountDB,
  userId: string,
  collection: string,
  limit = MAX_ITEMS,
  offset = 0,
  query = "",
  lookupVideoTitles?: VideoTitleLookup,
): Promise<SavedItemsPage | null> {
  const meta = findListableToolCollection(collection);
  if (!meta) return null;
  const q = query.trim().toLowerCase();
  const base = db
    .select({ id: savedToolRecords.id, clientId: savedToolRecords.clientId, data: savedToolRecords.data, updatedAt: savedToolRecords.updatedAt })
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), eq(savedToolRecords.collection, collection)))
    .orderBy(desc(savedToolRecords.updatedAt), desc(savedToolRecords.id));
  const rows: Array<{ id: number; clientId: string; data: string; updatedAt: Date | null }> = q
    ? await base.limit(SQL_TOOL_SEARCH_SCAN_MAX)
    : await base.limit(limit + 1).offset(offset);
  const unlinked = UNLINKED_TOOL_COLLECTIONS.has(collection);
  const videoIdOf = (row: { data: string; clientId: string }) => recordVideoId(String(row.data ?? ""), String(row.clientId ?? ""));
  const videoTitles =
    lookupVideoTitles && VIDEO_TITLED_COLLECTIONS.has(collection)
      ? await lookupVideoTitles(rows.map(videoIdOf).filter((id): id is string => id !== null))
      : new Map<string, string>();
  const items = rows
    .map((row) => ({
      id: Number(row.id),
      title: titleFromVideo(videoTitles, videoIdOf(row)) ?? toolRecordItemTitle(meta.label, String(row.data ?? ""), String(row.clientId ?? ""), collection),
      updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(0)).toISOString(),
      href: unlinked ? null : toolRecordItemHref(collection, meta.href, String(row.data ?? ""), String(row.clientId ?? "")),
    }))
    .filter((item) => !q || item.title.toLowerCase().includes(q));
  const window = q ? items.slice(offset, offset + limit + 1) : items;
  return { items: window.slice(0, limit), hasMore: window.length > limit, deletable: false };
}

/** The looked-up title of `videoId`, clipped, or `null` when there is none. */
const titleFromVideo = (titles: ReadonlyMap<string, string>, videoId: string | null): string | null => {
  const title = videoId === null ? "" : (titles.get(videoId) ?? "");
  return title ? clip(title) : null;
};

const parseRecord = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

/**
 * One of the caller's synced records as a download, in the shape of
 * **Export all**'s tool data (`{ exportedAt, toolRecords: { <collection>: [record] }, toolRecordsTruncated: false }`),
 * so **Restore from export…** reads it back unchanged. `null` when the
 * collection isn't listable, or the row doesn't exist, isn't theirs or
 * belongs to another collection.
 */
export async function exportOwnToolRecordItem(db: AccountDB, userId: string, collection: string, id: number, now = new Date()): Promise<SavedItemExport | null> {
  if (!findListableToolCollection(collection)) return null;
  const [row] = await db
    .select({ data: savedToolRecords.data })
    .from(savedToolRecords)
    .where(and(eq(savedToolRecords.userId, userId), eq(savedToolRecords.collection, collection), eq(savedToolRecords.id, id)))
    .limit(1);
  if (!row) return null;
  const file = { exportedAt: now.toISOString(), toolRecords: { [collection]: [parseRecord(row.data)] }, toolRecordsTruncated: false };
  return { filename: `toolRecords-${collection.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id}.json`, body: JSON.stringify(file, null, 2) };
}
