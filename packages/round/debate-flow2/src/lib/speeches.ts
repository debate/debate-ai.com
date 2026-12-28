/**
 * @fileoverview The Public Forum round as flow2 walks a judge through it:
 * the speaking order (which flips with the coin toss), the columns of each
 * side's flow sheet, and the plain-words coaching shown for every speech.
 *
 * @module debate-flow2/lib/speeches
 */

/** A team in a Public Forum round. */
export type Side = "pro" | "con"

/** What a speech does in the round; decides its length and its coaching. */
export type SpeechKind = "constructive" | "rebuttal" | "summary" | "final" | "crossfire" | "grand"

/** One speech (or crossfire) in the speaking order. */
export interface Speech {
  /** Stable id, e.g. `pro-constructive`, `crossfire-1`. */
  id: string
  /** Who speaks; crossfires belong to both teams and have none. */
  side: Side | null
  kind: SpeechKind
  /** Label shown on the timer and the sheet header. */
  label: string
  /** NSDA Public Forum time in minutes. */
  minutes: number
}

/** Speech times for NSDA Public Forum, in minutes. */
export const SPEECH_MINUTES: Record<SpeechKind, number> = {
  constructive: 4,
  rebuttal: 4,
  summary: 3,
  final: 2,
  crossfire: 3,
  grand: 3,
}

/** Prep time each team gets for the whole round, in seconds. */
export const PREP_SECONDS = 3 * 60

const KIND_LABEL: Record<SpeechKind, string> = {
  constructive: "Constructive",
  rebuttal: "Rebuttal",
  summary: "Summary",
  final: "Final Focus",
  crossfire: "Crossfire",
  grand: "Grand Crossfire",
}

/** "Pro" / "Con". */
export function sideName(side: Side): string {
  return side === "pro" ? "Pro" : "Con"
}

/** The team that is not `side`. */
export function otherSide(side: Side): Side {
  return side === "pro" ? "con" : "pro"
}

function speech(side: Side, kind: SpeechKind): Speech {
  return {
    id: `${side}-${kind}`,
    side,
    kind,
    label: `${sideName(side)} ${KIND_LABEL[kind]}`,
    minutes: SPEECH_MINUTES[kind],
  }
}

function crossfire(id: string, kind: "crossfire" | "grand"): Speech {
  return { id, side: null, kind, label: KIND_LABEL[kind], minutes: SPEECH_MINUTES[kind] }
}

/**
 * Every speech in order when `first` speaks first: constructives, crossfire,
 * rebuttals, crossfire, summaries, grand crossfire, final focuses.
 */
export function speakingOrder(first: Side): Speech[] {
  const second = otherSide(first)
  return [
    speech(first, "constructive"),
    speech(second, "constructive"),
    crossfire("crossfire-1", "crossfire"),
    speech(first, "rebuttal"),
    speech(second, "rebuttal"),
    crossfire("crossfire-2", "crossfire"),
    speech(first, "summary"),
    speech(second, "summary"),
    crossfire("grand-crossfire", "grand"),
    speech(first, "final"),
    speech(second, "final"),
  ]
}

/**
 * The columns of `sheet`'s flow, left to right: that team's case, the other
 * team's rebuttal against it, then both summaries and both final focuses in
 * the order they are given. One row read across is one argument's story.
 */
export function sheetColumns(sheet: Side, first: Side): Speech[] {
  const order = speakingOrder(first)
  const pick = (side: Side, kind: SpeechKind) => order.find((s) => s.side === side && s.kind === kind)!
  const inOrder = (kind: SpeechKind) => order.filter((s) => s.kind === kind)
  return [pick(sheet, "constructive"), pick(otherSide(sheet), "rebuttal"), ...inOrder("summary"), ...inOrder("final")]
}

/**
 * Which sheet a judge should be writing on during `current`: a constructive
 * goes on its own team's sheet, a rebuttal on the case it attacks, and
 * summaries and final focuses touch both. Crossfires aren't flowed.
 */
export function sheetForSpeech(current: Speech): Side | "both" | null {
  if (!current.side) return null
  if (current.kind === "constructive") return current.side
  if (current.kind === "rebuttal") return otherSide(current.side)
  return "both"
}

/** Coaching for one speech: what to listen for, what to write, a pitfall. */
export interface SpeechCoaching {
  /** One-line encouragement shown under the speech name. */
  intro: string
  listen: string
  write: string
  avoid: string
}

/** Plain-words coaching for `current`, written for someone judging their first round. */
export function coachingFor(current: Speech): SpeechCoaching {
  const team = current.side ? sideName(current.side) : ""
  const rival = current.side ? sideName(otherSide(current.side)) : ""
  switch (current.kind) {
    case "constructive":
      return {
        intro: `${team} reads its case. You only need the main ideas, not every word.`,
        listen: `"Contention one…", "our second point…". Each contention gets its own row on the ${team} sheet.`,
        write: "A few words per contention: what they claim, and what bad or good thing it leads to.",
        avoid: "Writing whole sentences. Abbreviate freely; only you need to read it.",
      }
    case "rebuttal":
      return {
        intro: `${team} attacks the ${rival} case. Write each answer next to the point it answers.`,
        listen: `"On their first contention…". Find the ${rival} row they mean and write in the ${team} Rebuttal box.`,
        write: "Short answers: \"no evidence\", \"turn: it actually hurts\", \"already happening\".",
        avoid: `Leaving a ${rival} row blank here is a clue: nobody answered it yet.`,
      }
    case "summary":
      return {
        intro: `${team} picks what still matters. This speech narrows the round.`,
        listen: "Which of their own arguments they keep, and which answers they bring back.",
        write: `Use the ➜ mark on rows ${team} carries forward. Rows they skip are usually out of the round.`,
        avoid: "New arguments now are unfair to the other team. Note them, but give them little weight.",
      }
    case "final":
      return {
        intro: `${team}'s last word. They'll tell you why they should win.`,
        listen: "Weighing: why their impact is bigger, faster, or more likely than the other side's.",
        write: "Star ⭐ the one or two rows they say decide the round.",
        avoid: "An argument missing from their summary shouldn't come back to life here.",
      }
    case "grand":
      return {
        intro: "All four debaters question each other. You don't need to flow this.",
        listen: "Anything a team admits, e.g. \"yes, that only happens in rare cases\".",
        write: "Put admissions in Notes. They only count if a later speech uses them.",
        avoid: "Judging by who was louder or more confident.",
      }
    default:
      return {
        intro: "Two debaters question each other. You don't need to flow this.",
        listen: "Concessions: moments where one side agrees with the other.",
        write: "Jot admissions in Notes, not on the sheet.",
        avoid: "Treating crossfire as an argument on its own. It counts once a speech uses it.",
      }
  }
}

/** Hint shown under a sheet column's first cell, as placeholder text. */
export function cellPlaceholder(column: Speech, sheet: Side): string {
  const own = column.side === sheet
  switch (column.kind) {
    case "constructive":
      return "Claim + why it matters…"
    case "rebuttal":
      return "Their answer to this…"
    case "summary":
      return own ? "Kept it? Answered back?" : "Still attacking it?"
    case "final":
      return own ? "Why this wins…" : "Why it shouldn't…"
    default:
      return ""
  }
}
