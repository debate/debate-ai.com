/**
 * @fileoverview Pure XP-and-level logic for "Debater Levels" — a video-game
 * style progression where a debater earns experience points (XP) for real
 * practice work (cutting cards, watching a library video past 20%, redoing a
 * rebuttal, delivering a speech, finishing a drill or a practice round) and
 * levels up as that XP adds up.
 *
 * Two XP sources stack:
 *
 * - **Activity XP** — every logged activity earns a small, flat amount
 *   (`ACTIVITY_XP`; `article_read` scales via `count` from reading difficulty),
 *   so any practice moves the bar.
 * - **Challenge XP** — `DEBATER_CHALLENGES` are goals like "Cut 5 cards" or
 *   "Redo a rebuttal". Reaching a challenge's target pays its bonus once per
 *   UTC day (daily challenges) or once ever (milestones).
 *
 * The level curve is the classic RPG shape: each level costs a bit more
 * than the last (`xpToAdvance`), capped at `MAX_DEBATER_LEVEL`. Every
 * function here is pure — `state/debaterLevel.ts` persists the
 * `DebaterLevelState` and turns activity events into calls to
 * `applyDebaterActivity`.
 *
 * @module lib/debater-levels
 */

/** A kind of practice work that earns XP. */
export type DebaterActivityKind =
  | "card_cut"
  | "rebuttal_redo"
  | "speech_delivered"
  | "drill_practiced"
  | "practice_round"
  | "practice_win"
  | "challenge_played"
  | "challenge_won"
  | "challenge_boost"
  | "video_watched"
  | "wiki_card_synced"
  | "article_read"
  | "teammate_signup";

/** Every activity kind, in display order. */
export const DEBATER_ACTIVITY_KINDS: DebaterActivityKind[] = [
  "card_cut",
  "rebuttal_redo",
  "speech_delivered",
  "drill_practiced",
  "practice_round",
  "practice_win",
  "challenge_played",
  "challenge_won",
  "challenge_boost",
  "video_watched",
  "wiki_card_synced",
  "article_read",
  "teammate_signup",
];

/** Human-readable labels, singular, for logs and buttons. */
export const DEBATER_ACTIVITY_LABELS: Record<DebaterActivityKind, string> = {
  card_cut: "Cut a card",
  rebuttal_redo: "Redid a rebuttal",
  speech_delivered: "Delivered a speech",
  drill_practiced: "Practiced a drill",
  practice_round: "Finished a practice round",
  practice_win: "Won a practice round",
  challenge_played: "Finished an online challenge",
  challenge_won: "Won an online challenge",
  challenge_boost: "Win-streak boost",
  video_watched: "Watched a video",
  wiki_card_synced: "Wiki cards synced for your team",
  article_read: "Read an article",
  teammate_signup: "Teammate signed up",
};

/** Flat XP each single activity earns, before any challenge bonus. */
export const ACTIVITY_XP: Record<DebaterActivityKind, number> = {
  card_cut: 5,
  rebuttal_redo: 15,
  speech_delivered: 10,
  drill_practiced: 10,
  practice_round: 25,
  practice_win: 15,
  // Online Challenges (debate-practice-rounds' debate-challenges/rewards.ts):
  // a finished challenge, a win, and the win-streak boost on top of a win, paid
  // in 10 XP units so one kind covers every multiplier.
  challenge_played: 20,
  challenge_won: 40,
  challenge_boost: 10,
  // Watching past 20% of a library video, once per video.
  video_watched: 1,
  // Wiki / openCaselist cards synced for a debate team — one XP per partner grant.
  wiki_card_synced: 1,
  // Extension reading mode: scroll past 20% of an article, once per URL.
  // `count` scales with Flesch reading difficulty (1–5) via articleReadXpCount.
  article_read: 1,
  // Signup onboarding: invited teammate created an account (server grant, max 10).
  teammate_signup: 100,
};

/** Whether a challenge resets every UTC day or pays out once ever. */
export type DebaterChallengeRepeat = "daily" | "once";

/** A goal that pays a bonus when a debater's activity count reaches its target. */
export interface DebaterChallenge {
  id: string;
  title: string;
  description: string;
  activity: DebaterActivityKind;
  /** How many of `activity` complete the challenge (per day for `daily`, lifetime for `once`). */
  target: number;
  /** Bonus XP paid on completion. */
  xpReward: number;
  repeat: DebaterChallengeRepeat;
}

/** The built-in challenge board: daily quests first, then lifetime milestones. */
export const DEBATER_CHALLENGES: DebaterChallenge[] = [
  {
    id: "daily-cut-5-cards",
    title: "Cut 5 cards",
    description: "Cut and save five cards today — five more warrants ready to read in round.",
    activity: "card_cut",
    target: 5,
    xpReward: 100,
    repeat: "daily",
  },
  {
    id: "daily-redo-rebuttal",
    title: "Redo a rebuttal",
    description: "Give a rebuttal you've already delivered one more time — fewer words, cleaner extensions, better weighing.",
    activity: "rebuttal_redo",
    target: 1,
    xpReward: 75,
    repeat: "daily",
  },
  {
    id: "daily-drills-3",
    title: "Practice 3 drills",
    description: "Run three drills today. Reps now are speed and polish when the round counts.",
    activity: "drill_practiced",
    target: 3,
    xpReward: 75,
    repeat: "daily",
  },
  {
    id: "daily-practice-round",
    title: "Finish a practice round",
    description: "Debate a full round against the AI today, from the first constructive to the last rebuttal.",
    activity: "practice_round",
    target: 1,
    xpReward: 100,
    repeat: "daily",
  },
  {
    id: "milestone-first-card",
    title: "First card",
    description: "Cut your very first card.",
    activity: "card_cut",
    target: 1,
    xpReward: 25,
    repeat: "once",
  },
  {
    id: "milestone-cards-50",
    title: "Card cutter",
    description: "Cut 50 cards.",
    activity: "card_cut",
    target: 50,
    xpReward: 300,
    repeat: "once",
  },
  {
    id: "milestone-cards-250",
    title: "Evidence machine",
    description: "Cut 250 cards.",
    activity: "card_cut",
    target: 250,
    xpReward: 1000,
    repeat: "once",
  },
  {
    id: "milestone-rebuttals-10",
    title: "Second chances",
    description: "Redo 10 rebuttals.",
    activity: "rebuttal_redo",
    target: 10,
    xpReward: 300,
    repeat: "once",
  },
  {
    id: "milestone-speeches-25",
    title: "Podium regular",
    description: "Deliver 25 speeches.",
    activity: "speech_delivered",
    target: 25,
    xpReward: 300,
    repeat: "once",
  },
  {
    id: "milestone-first-win",
    title: "First win",
    description: "Win a practice round against the AI.",
    activity: "practice_win",
    target: 1,
    xpReward: 150,
    repeat: "once",
  },
  {
    id: "milestone-wins-10",
    title: "Winning record",
    description: "Win 10 practice rounds.",
    activity: "practice_win",
    target: 10,
    xpReward: 500,
    repeat: "once",
  },
];

/** The highest reachable level. */
export const MAX_DEBATER_LEVEL = 50;

/** XP needed to go from `level` to `level + 1`: 100 at level 1, then 50 more per level. */
export function xpToAdvance(level: number): number {
  return 100 + 50 * (Math.max(1, Math.floor(level)) - 1);
}

/** Total XP needed to *reach* `level` from zero (level 1 needs 0). */
export function totalXpForLevel(level: number): number {
  const target = Math.min(MAX_DEBATER_LEVEL, Math.max(1, Math.floor(level)));
  let total = 0;
  for (let l = 1; l < target; l += 1) total += xpToAdvance(l);
  return total;
}

/** A rank title a debater holds from `minLevel` upward. */
export interface DebaterRank {
  minLevel: number;
  title: string;
}

/** Rank titles, lowest to highest. */
export const DEBATER_RANKS: DebaterRank[] = [
  { minLevel: 1, title: "Novice" },
  { minLevel: 5, title: "JV Debater" },
  { minLevel: 10, title: "Varsity Debater" },
  { minLevel: 15, title: "Octofinalist" },
  { minLevel: 20, title: "Quarterfinalist" },
  { minLevel: 25, title: "Semifinalist" },
  { minLevel: 30, title: "Finalist" },
  { minLevel: 40, title: "Tournament Champion" },
  { minLevel: MAX_DEBATER_LEVEL, title: "TOC Legend" },
];

/** The rank title for a level. */
export function rankTitleForLevel(level: number): string {
  let title = DEBATER_RANKS[0].title;
  for (const rank of DEBATER_RANKS) if (level >= rank.minLevel) title = rank.title;
  return title;
}

/** Where a total XP amount lands on the level curve. */
export interface DebaterLevelProgress {
  level: number;
  title: string;
  totalXp: number;
  /** XP earned since reaching the current level. */
  xpIntoLevel: number;
  /** XP the current level takes to clear (0 at max level). */
  xpForNextLevel: number;
  /** 0–1 progress toward the next level (1 at max level). */
  fraction: number;
  isMaxLevel: boolean;
}

/** Resolve a total XP amount to a level, rank and progress bar. */
export function computeLevelProgress(totalXp: number): DebaterLevelProgress {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let floor = 0;
  while (level < MAX_DEBATER_LEVEL && xp >= floor + xpToAdvance(level)) {
    floor += xpToAdvance(level);
    level += 1;
  }
  const isMaxLevel = level >= MAX_DEBATER_LEVEL;
  const xpForNextLevel = isMaxLevel ? 0 : xpToAdvance(level);
  const xpIntoLevel = xp - floor;
  return {
    level,
    title: rankTitleForLevel(level),
    totalXp: xp,
    xpIntoLevel,
    xpForNextLevel,
    fraction: isMaxLevel ? 1 : xpIntoLevel / xpForNextLevel,
    isMaxLevel,
  };
}

/** One entry in a debater's recent XP log. */
export interface DebaterXpEvent {
  /**
   * Unique per event, so a cross-device merge can tell activity done on two
   * devices from the same event seen twice. Absent on events logged before the
   * ledger existed; those merge by the larger count instead.
   */
  id?: string;
  atMs: number;
  /** An activity kind, or a challenge id for a challenge bonus. */
  source: string;
  label: string;
  xp: number;
  /** Activities this event recorded; absent on challenge bonuses. */
  count?: number;
}

/** A fresh random event id (`atMs` keeps ids roughly sortable when debugging). */
export function newXpEventId(nowMs: number): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 12);
  return `${nowMs.toString(36)}-${random}`;
}

/** Maximum log entries kept in `DebaterLevelState.recentXp`. */
export const MAX_RECENT_XP_EVENTS = 30;

/** XP and activity counts a single device has earned. */
export interface DebaterDeviceTally {
  xp: number;
  counts: Partial<Record<DebaterActivityKind, number>>;
  /**
   * What this device (or, for `base`, the pre-ledger state) counted on UTC day
   * `dayKey`, so a merge can add today's counts across devices. Absent on
   * entries written before per-day tallies existed; those fall back to the
   * larger side.
   */
  daily?: { dayKey: string; counts: Partial<Record<DebaterActivityKind, number>> };
}

/**
 * Per-device earnings. Each device only ever grows its own entry, so copies
 * synced from different devices merge entry by entry (max) and the account
 * total is `base` plus every device's entry — activity done on two devices in
 * the same window adds instead of one overwriting the other. `base` holds the
 * totals from before the ledger existed.
 */
export interface DebaterXpLedger {
  base: DebaterDeviceTally;
  devices: Record<string, DebaterDeviceTally>;
}

/** A debater's persisted progression. */
export interface DebaterLevelState {
  totalXp: number;
  /** Lifetime count per activity. */
  lifetimeCounts: Partial<Record<DebaterActivityKind, number>>;
  /** Today's counts; reset when `dayKey` is no longer today. */
  daily: { dayKey: string; counts: Partial<Record<DebaterActivityKind, number>>; completedChallengeIds: string[] };
  /** Ids of `once` challenges already paid out. */
  completedMilestoneIds: string[];
  /** Newest first. */
  recentXp: DebaterXpEvent[];
  /** Per-device earnings; absent until a device records activity with a `deviceId`. */
  ledger?: DebaterXpLedger;
}

/** The UTC calendar day, "YYYY-MM-DD", an epoch-ms timestamp falls on. */
export function utcDayKeyFor(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

/** A fresh, zero-XP state. */
export function createDebaterLevelState(dayKey = ""): DebaterLevelState {
  return {
    totalXp: 0,
    lifetimeCounts: {},
    daily: { dayKey, counts: {}, completedChallengeIds: [] },
    completedMilestoneIds: [],
    recentXp: [],
  };
}

/** Roll `daily` over to `dayKey` if it's from an earlier day. Returns the same object when nothing changes. */
export function rollDebaterDay(state: DebaterLevelState, dayKey: string): DebaterLevelState {
  if (state.daily.dayKey === dayKey) return state;
  return { ...state, daily: { dayKey, counts: {}, completedChallengeIds: [] } };
}

/** What one `applyDebaterActivity` call earned. */
export interface DebaterActivityResult {
  state: DebaterLevelState;
  xpGained: number;
  completedChallenges: DebaterChallenge[];
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
}

/**
 * Record `count` of an activity at `nowMs`: add flat activity XP, pay any
 * challenge whose target this pushes it to, and report whether the debater
 * leveled up. `eventId` names the ledger entry (callers pass a unique id;
 * the fallback is only unique within one device). Never mutates `state`.
 */
export function applyDebaterActivity(
  state: DebaterLevelState,
  kind: DebaterActivityKind,
  nowMs: number,
  count = 1,
  challenges: DebaterChallenge[] = DEBATER_CHALLENGES,
  deviceId?: string,
  eventId: string = newXpEventId(nowMs),
): DebaterActivityResult {
  const previousLevel = computeLevelProgress(state.totalXp).level;
  const n = Math.max(0, Math.floor(count));
  const rolled = rollDebaterDay(state, utcDayKeyFor(nowMs));
  if (n === 0) {
    return { state: rolled, xpGained: 0, completedChallenges: [], previousLevel, newLevel: previousLevel, leveledUp: false };
  }

  const lifetime = (rolled.lifetimeCounts[kind] ?? 0) + n;
  const today = (rolled.daily.counts[kind] ?? 0) + n;
  const events: DebaterXpEvent[] = [];
  const activityXp = ACTIVITY_XP[kind] * n;
  events.push({ id: eventId, atMs: nowMs, source: kind, count: n, label: n > 1 ? `${DEBATER_ACTIVITY_LABELS[kind]} ×${n}` : DEBATER_ACTIVITY_LABELS[kind], xp: activityXp });

  const dailyDone = new Set(rolled.daily.completedChallengeIds);
  const milestonesDone = new Set(rolled.completedMilestoneIds);
  const completedChallenges: DebaterChallenge[] = [];
  for (const challenge of challenges) {
    if (challenge.activity !== kind) continue;
    if (challenge.repeat === "daily") {
      if (dailyDone.has(challenge.id) || today < challenge.target) continue;
      dailyDone.add(challenge.id);
    } else {
      if (milestonesDone.has(challenge.id) || lifetime < challenge.target) continue;
      milestonesDone.add(challenge.id);
    }
    completedChallenges.push(challenge);
    events.push({ id: `${eventId}:${challenge.id}`, atMs: nowMs, source: challenge.id, label: `Challenge: ${challenge.title}`, xp: challenge.xpReward });
  }

  const xpGained = events.reduce((sum, event) => sum + event.xp, 0);
  const totalXp = rolled.totalXp + xpGained;
  const newLevel = computeLevelProgress(totalXp).level;
  const next: DebaterLevelState = {
    totalXp,
    lifetimeCounts: { ...rolled.lifetimeCounts, [kind]: lifetime },
    daily: {
      dayKey: rolled.daily.dayKey,
      counts: { ...rolled.daily.counts, [kind]: today },
      completedChallengeIds: Array.from(dailyDone),
    },
    completedMilestoneIds: Array.from(milestonesDone),
    recentXp: [...events.reverse(), ...rolled.recentXp].slice(0, MAX_RECENT_XP_EVENTS),
  };
  if (deviceId) next.ledger = addToLedger(state, deviceId, kind, n, xpGained, rolled.daily.dayKey);
  else if (state.ledger) next.ledger = state.ledger;
  return { state: next, xpGained, completedChallenges, previousLevel, newLevel, leveledUp: newLevel > previousLevel };
}

/** What {@link settleDailyChallenges} paid. */
export type DebaterSettleResult = DebaterActivityResult;

/**
 * Pay every daily challenge whose target today's counts already meet but that
 * is not yet marked done — which happens when a cross-device merge, not a
 * local activity, pushed the combined count past the target. The bonus event
 * id is deterministic (`settle:<day>:<challenge>`) so two devices settling the
 * same merged state log the same event, and the XP goes to the ledger's
 * `base` entry (merged by max) rather than a device entry (merged by sum) so
 * the bonus is not paid twice. Returns the rolled `state` when nothing is owed.
 */
export function settleDailyChallenges(
  state: DebaterLevelState,
  nowMs: number,
  challenges: DebaterChallenge[] = DEBATER_CHALLENGES,
): DebaterSettleResult {
  const previousLevel = computeLevelProgress(state.totalXp).level;
  const rolled = rollDebaterDay(state, utcDayKeyFor(nowMs));
  const done = new Set(rolled.daily.completedChallengeIds);
  const owed = challenges.filter(
    (c) => c.repeat === "daily" && !done.has(c.id) && (rolled.daily.counts[c.activity] ?? 0) >= c.target,
  );
  if (owed.length === 0) {
    return { state: rolled, xpGained: 0, completedChallenges: [], previousLevel, newLevel: previousLevel, leveledUp: false };
  }
  const dayKey = rolled.daily.dayKey;
  const events: DebaterXpEvent[] = owed.map((c) => ({
    id: `settle:${dayKey}:${c.id}`,
    atMs: nowMs,
    source: c.id,
    label: `Challenge: ${c.title}`,
    xp: c.xpReward,
  }));
  const xpGained = events.reduce((sum, e) => sum + e.xp, 0);
  const totalXp = rolled.totalXp + xpGained;
  const next: DebaterLevelState = {
    ...rolled,
    totalXp,
    daily: { ...rolled.daily, completedChallengeIds: [...rolled.daily.completedChallengeIds, ...owed.map((c) => c.id)] },
    recentXp: [...events.reverse(), ...rolled.recentXp].slice(0, MAX_RECENT_XP_EVENTS),
  };
  if (rolled.ledger) {
    next.ledger = { base: { ...rolled.ledger.base, xp: rolled.ledger.base.xp + xpGained }, devices: rolled.ledger.devices };
  }
  const newLevel = computeLevelProgress(totalXp).level;
  return { state: next, xpGained, completedChallenges: owed, previousLevel, newLevel, leveledUp: newLevel > previousLevel };
}

/** The ledger after `deviceId` earns `xp` and `n` of `kind`; a first entry snapshots the existing totals as `base`. */
function addToLedger(
  state: DebaterLevelState,
  deviceId: string,
  kind: DebaterActivityKind,
  n: number,
  xp: number,
  dayKey: string,
): DebaterXpLedger {
  const hasDaily = Object.keys(state.daily.counts).length > 0;
  const ledger: DebaterXpLedger = state.ledger ?? {
    base: {
      xp: state.totalXp,
      counts: { ...state.lifetimeCounts },
      ...(hasDaily ? { daily: { dayKey: state.daily.dayKey, counts: { ...state.daily.counts } } } : {}),
    },
    devices: {},
  };
  const mine = ledger.devices[deviceId] ?? { xp: 0, counts: {} };
  const todayBefore = mine.daily?.dayKey === dayKey ? mine.daily.counts : {};
  return {
    base: ledger.base,
    devices: {
      ...ledger.devices,
      [deviceId]: {
        xp: mine.xp + xp,
        counts: { ...mine.counts, [kind]: (mine.counts[kind] ?? 0) + n },
        daily: { dayKey, counts: { ...todayBefore, [kind]: (todayBefore[kind] ?? 0) + n } },
      },
    },
  };
}

/** A challenge with the debater's current progress toward it. */
export interface DebaterChallengeProgress {
  challenge: DebaterChallenge;
  current: number;
  isComplete: boolean;
}

/** Progress on every challenge as of `dayKey` (daily counts from an earlier day read as zero). */
export function getChallengeProgress(
  state: DebaterLevelState,
  dayKey: string,
  challenges: DebaterChallenge[] = DEBATER_CHALLENGES,
): DebaterChallengeProgress[] {
  const rolled = rollDebaterDay(state, dayKey);
  return challenges.map((challenge) => {
    if (challenge.repeat === "daily") {
      const isComplete = rolled.daily.completedChallengeIds.includes(challenge.id);
      const count = rolled.daily.counts[challenge.activity] ?? 0;
      return { challenge, current: Math.min(challenge.target, count), isComplete };
    }
    const isComplete = rolled.completedMilestoneIds.includes(challenge.id);
    const count = rolled.lifetimeCounts[challenge.activity] ?? 0;
    return { challenge, current: Math.min(challenge.target, count), isComplete };
  });
}

/**
 * Whether `value` is a count-per-activity record. Keys this build doesn't know
 * are skipped rather than rejected — a newer build on another device may sync
 * up a kind this one has never heard of, and rejecting the record would throw
 * away the whole state. {@link knownCounts} drops those keys.
 */
function isCountRecord(value: unknown): value is Partial<Record<DebaterActivityKind, number>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, count]) => !(DEBATER_ACTIVITY_KINDS as string[]).includes(key) || (typeof count === "number" && count >= 0),
  );
}

/** A count record with only the activity kinds this build knows. */
function knownCounts(value: Partial<Record<DebaterActivityKind, number>>): Partial<Record<DebaterActivityKind, number>> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => (DEBATER_ACTIVITY_KINDS as string[]).includes(key)),
  ) as Partial<Record<DebaterActivityKind, number>>;
}

function parseTally(raw: unknown): DebaterDeviceTally | null {
  if (!raw || typeof raw !== "object") return null;
  const { xp, counts } = raw as { xp?: unknown; counts?: unknown };
  if (typeof xp !== "number" || !Number.isFinite(xp) || xp < 0 || !isCountRecord(counts)) return null;
  const daily = (raw as { daily?: unknown }).daily as { dayKey?: unknown; counts?: unknown } | undefined;
  if (daily && typeof daily.dayKey === "string" && isCountRecord(daily.counts)) {
    return { xp, counts: knownCounts(counts), daily: { dayKey: daily.dayKey, counts: knownCounts(daily.counts) } };
  }
  return { xp, counts: knownCounts(counts) };
}

function parseLedger(raw: unknown): DebaterXpLedger | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { base: rawBase, devices: rawDevices } = raw as { base?: unknown; devices?: unknown };
  const base = parseTally(rawBase);
  if (!base || !rawDevices || typeof rawDevices !== "object" || Array.isArray(rawDevices)) return undefined;
  const devices: Record<string, DebaterDeviceTally> = {};
  for (const [id, tally] of Object.entries(rawDevices)) {
    const parsed = parseTally(tally);
    if (parsed) devices[id] = parsed;
  }
  return { base, devices };
}

/** Parse persisted JSON back into a state, or `null` if it's malformed. */
export function parseDebaterLevelState(raw: unknown): DebaterLevelState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const daily = value.daily as Record<string, unknown> | undefined;
  if (
    typeof value.totalXp !== "number" ||
    value.totalXp < 0 ||
    !isCountRecord(value.lifetimeCounts) ||
    !daily ||
    typeof daily.dayKey !== "string" ||
    !isCountRecord(daily.counts) ||
    !Array.isArray(daily.completedChallengeIds) ||
    !Array.isArray(value.completedMilestoneIds) ||
    !Array.isArray(value.recentXp)
  ) {
    return null;
  }
  const ledger = parseLedger(value.ledger);
  return {
    ...(ledger ? { ledger } : {}),
    totalXp: value.totalXp,
    lifetimeCounts: knownCounts(value.lifetimeCounts),
    daily: {
      dayKey: daily.dayKey,
      counts: knownCounts(daily.counts),
      completedChallengeIds: daily.completedChallengeIds.filter((id): id is string => typeof id === "string"),
    },
    completedMilestoneIds: value.completedMilestoneIds.filter((id): id is string => typeof id === "string"),
    recentXp: value.recentXp
      .filter(
        (event): event is DebaterXpEvent =>
          !!event &&
          typeof event === "object" &&
          typeof (event as DebaterXpEvent).atMs === "number" &&
          typeof (event as DebaterXpEvent).source === "string" &&
          typeof (event as DebaterXpEvent).label === "string" &&
          typeof (event as DebaterXpEvent).xp === "number",
      )
      .slice(0, MAX_RECENT_XP_EVENTS),
  };
}

/** Whether a value names a known activity kind. */
export function isDebaterActivityKind(value: unknown): value is DebaterActivityKind {
  return typeof value === "string" && (DEBATER_ACTIVITY_KINDS as string[]).includes(value);
}
