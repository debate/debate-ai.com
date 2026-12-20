/**
 * Live standings: team seed order and top speakers for each event, worked
 * out from the prelim ballots a tournament has posted so far, so the Results
 * tab can show who is on top while rounds are still running — before the
 * tournament publishes its own seed and speaker-award sheets.
 *
 * Pure and framework-free. The input is each prelim round's `/results` page
 * (`RoundSchematic` with `Ballots`), which both this site's API and live
 * Tabroom serve; {@link computeLiveStandings} folds them into per-event
 * standings, and the UI polls and recomputes as new ballots come in.
 *
 * Tiebreaks, in order (the common Tabroom prelim seeding defaults):
 * - teams: wins, ballots won, high-low points, total points, code;
 * - speakers: high-low points, total points, rounds spoken, name.
 * A round's points are averaged across its panel, so a 3-judge panel does
 * not count three times. High-low drops the best and worst round once a
 * team or speaker has at least {@link HIGH_LOW_MIN_ROUNDS} scored rounds.
 */

import type { RoundSchematic } from "./client";

/** Scored rounds needed before high-low drops the best and worst round. */
export const HIGH_LOW_MIN_ROUNDS = 4;

/** Elimination rounds never count towards seeds or speaker awards. */
export const isPrelimRound = (round: { type?: string | null }): boolean => !/^(elim|final|runoff)$/i.test(String(round.type ?? "").trim());

export interface TeamStanding {
  /** 1-based seed in the current order. */
  seed: number;
  /** Seed after the previous round, or null when the team was not seeded yet. */
  previousSeed: number | null;
  entryId: number;
  code: string;
  name: string | null;
  school: string | null;
  wins: number;
  losses: number;
  ballotsWon: number;
  ballotsLost: number;
  /** Sum of every scored round's panel-averaged team points. */
  totalPoints: number;
  /** {@link totalPoints} with the best and worst round dropped (once enough rounds are in). */
  highLowPoints: number;
  /** Rounds with a decision (byes included). */
  roundsDecided: number;
}

export interface SpeakerStanding {
  place: number;
  previousPlace: number | null;
  /** Student id, or the entry id for a one-person entry. */
  key: string;
  name: string;
  entryCode: string;
  school: string | null;
  totalPoints: number;
  highLowPoints: number;
  /** Points averaged over the rounds that were scored. */
  average: number;
  roundsScored: number;
}

export interface EventStandings {
  eventId: number;
  eventAbbr: string;
  eventName: string;
  teams: TeamStanding[];
  speakers: SpeakerStanding[];
  /** Prelim rounds with at least one ballot in. */
  roundsCounted: number;
  /** The newest round with ballots in, and how complete it is. */
  latestRound: { name: number; label: string; ballotsIn: number; ballotsExpected: number } | null;
}

type Section = RoundSchematic["Sections"][string];
type SectionEntry = NonNullable<Section["Entries"]>[string] & {
  Speakers?: Record<string, { id?: number; first?: string | null; last?: string | null }>;
};
type JudgeBallot = NonNullable<SectionEntry["Ballots"]>[string] & {
  Speakers?: Record<string, { point?: number | null }>;
};

/** A round's `/results` page, as the standings read it. */
export type RoundResults = Pick<RoundSchematic, "id" | "name" | "label" | "type" | "Event" | "Sections">;

interface TeamTally {
  entryId: number;
  code: string;
  name: string | null;
  school: string | null;
  wins: number;
  losses: number;
  ballotsWon: number;
  ballotsLost: number;
  roundPoints: number[];
  roundsDecided: number;
}

interface SpeakerTally {
  key: string;
  name: string;
  entryCode: string;
  school: string | null;
  roundPoints: number[];
}

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const won = (ballot: JudgeBallot | undefined) => /^(w|bye)/i.test(String(ballot?.winloss ?? ""));
const decided = (ballot: JudgeBallot | undefined) => /^(w|l|bye|fft)/i.test(String(ballot?.winloss ?? ""));
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round2 = (n: number) => Math.round(n * 100) / 100;

function highLow(points: number[]): { total: number; highLow: number } {
  const total = points.reduce((a, b) => a + b, 0);
  if (points.length < HIGH_LOW_MIN_ROUNDS) return { total: round2(total), highLow: round2(total) };
  return { total: round2(total), highLow: round2(total - Math.max(...points) - Math.min(...points)) };
}

const studentName = (s: { first?: string | null; last?: string | null }) => [s.first, s.last].filter(Boolean).join(" ").trim();

/** Adds one round's ballots to the running tallies; returns how many sections have a decision. */
function addRound(round: RoundResults, teams: Map<number, TeamTally>, speakers: Map<string, SpeakerTally>): { ballotsIn: number; ballotsExpected: number } {
  let ballotsIn = 0;
  let ballotsExpected = 0;
  for (const section of Object.values(round.Sections ?? {})) {
    const entries = Object.values(section.Entries ?? {}) as SectionEntry[];
    if (entries.length === 0) continue;
    const judgeIds = Object.keys(section.Judges ?? {});
    const ballotJudges = new Set<string>(judgeIds);
    for (const entry of entries) for (const id of Object.keys(entry.Ballots ?? {})) ballotJudges.add(id);
    const isBye = Boolean(section.bye) || entries.length === 1;

    const tallyOf = (entry: SectionEntry): TeamTally => {
      let tally = teams.get(entry.id);
      if (!tally) {
        tally = {
          entryId: entry.id,
          code: entry.code,
          name: entry.name?.trim() || null,
          school: entry.schoolName?.trim() || null,
          wins: 0,
          losses: 0,
          ballotsWon: 0,
          ballotsLost: 0,
          roundPoints: [],
          roundsDecided: 0,
        };
        teams.set(entry.id, tally);
      }
      return tally;
    };

    if (isBye) {
      ballotsExpected += 1;
      ballotsIn += 1;
      for (const entry of entries) {
        const tally = tallyOf(entry);
        tally.wins += 1;
        tally.roundsDecided += 1;
      }
      continue;
    }

    ballotsExpected += 1;
    const decisions = [...ballotJudges].filter((id) => entries.some((entry) => decided(entry.Ballots?.[id] as JudgeBallot | undefined)));
    if (decisions.length === 0) {
      for (const entry of entries) tallyOf(entry);
      continue;
    }
    ballotsIn += 1;

    const ballotWins = new Map<number, number>();
    for (const entry of entries) {
      const tally = tallyOf(entry);
      const w = decisions.filter((id) => won(entry.Ballots?.[id] as JudgeBallot | undefined)).length;
      ballotWins.set(entry.id, w);
      tally.ballotsWon += w;
      tally.ballotsLost += decisions.length - w;

      // Team points: each judge's entry total, averaged across the panel.
      const teamPoints = decisions.map((id) => num((entry.Ballots?.[id] as JudgeBallot | undefined)?.point)).filter((p): p is number => p !== null);
      if (teamPoints.length > 0) tally.roundPoints.push(mean(teamPoints));

      // Speaker points: per student when the event has partners, else the entry is the speaker.
      const perSpeaker = new Map<string, { name: string; points: number[] }>();
      for (const id of decisions) {
        const ballot = entry.Ballots?.[id] as JudgeBallot | undefined;
        if (!ballot) continue;
        if (ballot.Speakers && Object.keys(ballot.Speakers).length > 0) {
          for (const [studentId, scores] of Object.entries(ballot.Speakers)) {
            const p = num(scores?.point);
            if (p === null) continue;
            const student = entry.Speakers?.[studentId];
            const name = (student && studentName(student)) || `Speaker ${studentId}`;
            const slot = perSpeaker.get(studentId) ?? { name, points: [] };
            slot.points.push(p);
            perSpeaker.set(studentId, slot);
          }
        } else if (!entry.Speakers || Object.keys(entry.Speakers).length <= 1) {
          const p = num(ballot.point);
          if (p === null) continue;
          const only = entry.Speakers ? Object.entries(entry.Speakers)[0] : undefined;
          const key = only ? only[0] : `entry-${entry.id}`;
          const name = (only && studentName(only[1])) || entry.name?.trim() || entry.code;
          const slot = perSpeaker.get(key) ?? { name, points: [] };
          slot.points.push(p);
          perSpeaker.set(key, slot);
        }
      }
      for (const [key, { name, points }] of perSpeaker) {
        let speaker = speakers.get(key);
        if (!speaker) {
          speaker = { key, name, entryCode: entry.code, school: entry.schoolName?.trim() || null, roundPoints: [] };
          speakers.set(key, speaker);
        }
        speaker.roundPoints.push(mean(points));
      }
    }

    // The round goes to the entry with the most ballots; a split with no majority stays undecided.
    const ranked = [...ballotWins.entries()].sort((a, b) => b[1] - a[1]);
    const [top, second] = ranked;
    if (top && top[1] > (second?.[1] ?? -1)) {
      for (const [entryId] of ranked) {
        const tally = teams.get(entryId)!;
        if (entryId === top[0]) tally.wins += 1;
        else tally.losses += 1;
        tally.roundsDecided += 1;
      }
    }
  }
  return { ballotsIn, ballotsExpected };
}

function rankTeams(teams: Map<number, TeamTally>): Omit<TeamStanding, "previousSeed">[] {
  return [...teams.values()]
    .map((t) => {
      const { total, highLow: hl } = highLow(t.roundPoints);
      return {
        seed: 0,
        entryId: t.entryId,
        code: t.code,
        name: t.name,
        school: t.school,
        wins: t.wins,
        losses: t.losses,
        ballotsWon: t.ballotsWon,
        ballotsLost: t.ballotsLost,
        totalPoints: total,
        highLowPoints: hl,
        roundsDecided: t.roundsDecided,
      };
    })
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.ballotsWon - a.ballotsWon ||
        b.highLowPoints - a.highLowPoints ||
        b.totalPoints - a.totalPoints ||
        a.code.localeCompare(b.code),
    )
    .map((t, i) => ({ ...t, seed: i + 1 }));
}

function rankSpeakers(speakers: Map<string, SpeakerTally>): Omit<SpeakerStanding, "previousPlace">[] {
  return [...speakers.values()]
    .filter((s) => s.roundPoints.length > 0)
    .map((s) => {
      const { total, highLow: hl } = highLow(s.roundPoints);
      return {
        place: 0,
        key: s.key,
        name: s.name,
        entryCode: s.entryCode,
        school: s.school,
        totalPoints: total,
        highLowPoints: hl,
        average: round2(total / s.roundPoints.length),
        roundsScored: s.roundPoints.length,
      };
    })
    .sort(
      (a, b) =>
        b.highLowPoints - a.highLowPoints ||
        b.totalPoints - a.totalPoints ||
        b.roundsScored - a.roundsScored ||
        a.name.localeCompare(b.name),
    )
    .map((s, i) => ({ ...s, place: i + 1 }));
}

/**
 * Seeds and top speakers per event from the prelim rounds' results posted so
 * far. Elim rounds are ignored. Each standing carries its place after the
 * previous round (`previousSeed` / `previousPlace`) so the UI can show who moved.
 * Events come back sorted by name; events with no ballots in are left out.
 */
export function computeLiveStandings(rounds: readonly RoundResults[]): EventStandings[] {
  const byEvent = new Map<number, RoundResults[]>();
  for (const round of rounds) {
    if (!round?.Event || !isPrelimRound(round)) continue;
    const list = byEvent.get(round.Event.id) ?? [];
    list.push(round);
    byEvent.set(round.Event.id, list);
  }
  const out: EventStandings[] = [];
  for (const list of byEvent.values()) {
    list.sort((a, b) => a.name - b.name);
    const teams = new Map<number, TeamTally>();
    const speakers = new Map<string, SpeakerTally>();
    let previousTeams: ReturnType<typeof rankTeams> | null = null;
    let previousSpeakers: ReturnType<typeof rankSpeakers> | null = null;
    let roundsCounted = 0;
    let latestRound: EventStandings["latestRound"] = null;
    for (const round of list) {
      const before = { teams: rankTeams(teams), speakers: rankSpeakers(speakers) };
      const { ballotsIn, ballotsExpected } = addRound(round, teams, speakers);
      if (ballotsIn === 0) continue;
      roundsCounted += 1;
      previousTeams = before.teams;
      previousSpeakers = before.speakers;
      latestRound = { name: round.name, label: round.label || `Round ${round.name}`, ballotsIn, ballotsExpected };
    }
    if (roundsCounted === 0) continue;
    const prevSeed = new Map((previousTeams ?? []).filter((t) => t.roundsDecided > 0).map((t) => [t.entryId, t.seed]));
    const prevPlace = new Map((previousSpeakers ?? []).map((s) => [s.key, s.place]));
    const event = list[0].Event;
    out.push({
      eventId: event.id,
      eventAbbr: event.abbr,
      eventName: event.name,
      teams: rankTeams(teams).map((t) => ({ ...t, previousSeed: prevSeed.get(t.entryId) ?? null })),
      speakers: rankSpeakers(speakers).map((s) => ({ ...s, previousPlace: prevPlace.get(s.key) ?? null })),
      roundsCounted,
      latestRound,
    });
  }
  return out.sort((a, b) => a.eventName.localeCompare(b.eventName));
}

/** "▲2", "▼1", "new" or "" for a move from `previous` to `current` (lower is better). */
export function movement(current: number, previous: number | null): string {
  if (previous === null) return "";
  if (previous > current) return `▲${previous - current}`;
  if (previous < current) return `▼${current - previous}`;
  return "";
}
