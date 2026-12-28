import type { Side, SpeakingOrder, SpeechDef, StepGuide } from "./types";

/**
 * The 8 scored speeches of a Public Forum round, stored at fixed indices
 * (0..7) on every row so flipping speaking order never loses text or moves
 * data between cells.
 */
export const SPEECHES: readonly SpeechDef[] = [
  { index: 0, name: "Pro Constructive", shortName: "Pro C", side: "Pro", minutes: 4, seconds: 240 },
  { index: 1, name: "Con Constructive", shortName: "Con C", side: "Con", minutes: 4, seconds: 240 },
  { index: 2, name: "Pro Rebuttal", shortName: "Pro Reb", side: "Pro", minutes: 4, seconds: 240 },
  { index: 3, name: "Con Rebuttal", shortName: "Con Reb", side: "Con", minutes: 4, seconds: 240 },
  { index: 4, name: "Pro Summary", shortName: "Pro Sum", side: "Pro", minutes: 3, seconds: 180 },
  { index: 5, name: "Con Summary", shortName: "Con Sum", side: "Con", minutes: 3, seconds: 180 },
  { index: 6, name: "Pro Final Focus", shortName: "Pro FF", side: "Pro", minutes: 2, seconds: 120 },
  { index: 7, name: "Con Final Focus", shortName: "Con FF", side: "Con", minutes: 2, seconds: 120 },
];

export const SPEECH_COUNT = SPEECHES.length;
export const PREP_SECONDS = 180;

const PRO_FIRST_STEPS: readonly StepGuide[] = [
  {
    step: 0,
    title: "Pro Constructive",
    minutes: 4,
    seconds: 240,
    speechIndex: 0,
    defaultSheet: "Pro",
    main: "First speech! Catch the big ideas — nobody flows every word. ♡",
    listenFor: "“Our first contention is…” — each contention is a new row on the Pro sheet.",
    write: "Start one row per contention. Write 3–6 words: the claim + why it matters (the “impact”).",
    watchOut: "Don't write full sentences. Signposting tells you what matters most.",
  },
  {
    step: 1,
    title: "Con Constructive",
    minutes: 4,
    seconds: 240,
    speechIndex: 1,
    defaultSheet: "Con",
    main: "Flip to the Con sheet — their case gets its own page.",
    listenFor: "Con's own contentions. They may also start answering Pro — but their case comes first.",
    write: "One row per Con contention on the Con sheet, same as before. Claim + impact, short and sweet.",
    watchOut: "Keep the sheets separate in your head: blue rows = Pro's case, green rows = Con's case.",
  },
  {
    step: 2,
    title: "Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Crossfire is questions — you don't have to flow it.",
    listenFor: "A clear concession (“yes, that's true”) or a debater unable to answer.",
    write: "Only jot a note in the Notes box below if something big is admitted.",
    watchOut: "Don't decide anything yet — crossfire alone doesn't win rounds, the flow does.",
  },
  {
    step: 3,
    title: "Pro Rebuttal",
    minutes: 4,
    seconds: 240,
    speechIndex: 2,
    defaultSheet: "Con",
    main: "Now they answer each other! Write answers in the box directly RIGHT of the argument. ➜",
    listenFor: "“They say…, but…” — Pro is now answering the Con case.",
    write: "On the Con sheet, write Pro's answer in the Pro Reb column, on the same row as the Con argument it answers.",
    watchOut: "A Con row with a blank Pro Reb box = that argument went unanswered. Leave it blank on purpose!",
  },
  {
    step: 4,
    title: "Con Rebuttal",
    minutes: 4,
    seconds: 240,
    speechIndex: 3,
    defaultSheet: "Pro",
    main: "Same thing, other direction — Con answers Pro on the Pro sheet.",
    listenFor: "Con answering each Pro contention, and defending their own case.",
    write: "On the Pro sheet, fill the Con Reb column row-by-row. Blank box = dropped argument — tap 💤 on the original.",
    watchOut: "New evidence names/dates? Just write the author's last name, e.g. “Smith '24”.",
  },
  {
    step: 5,
    title: "Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Second crossfire — breathe, stretch, sip water.",
    listenFor: "Either side clarifying what their strongest argument is.",
    write: "Star ⭐ anything on your flow that keeps coming up — it's probably deciding the round.",
    watchOut: "Speakers may sound confident about arguments that aren't on the flow. Trust your paper.",
  },
  {
    step: 6,
    title: "Pro Summary",
    minutes: 3,
    seconds: 180,
    speechIndex: 4,
    defaultSheet: "Pro",
    main: "Summaries = “extend” time. If they carry an argument forward, draw your arrow ➜!",
    listenFor: "“Extend our…” and picking their best 1–2 arguments to focus on.",
    write: "Write the extension in the Pro Sum column on the same row, and tap ➜ extended on it.",
    watchOut: "Arguments NOT mentioned here are usually gone for good — Pro can't revive them later.",
  },
  {
    step: 7,
    title: "Con Summary",
    minutes: 3,
    seconds: 180,
    speechIndex: 5,
    defaultSheet: "Con",
    main: "Con does the same — which of their arguments survive?",
    listenFor: "“Extend…” plus answers to Pro's summary choices.",
    write: "Fill the Con Sum column on both sheets where Con speaks to that row. Mark ➜ extended.",
    watchOut: "Compare: which side still has live, answered-for arguments? That picture is the ballot forming.",
  },
  {
    step: 8,
    title: "Grand Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Everyone's in! Last questions — almost there, you're doing great.",
    listenFor: "“Why should the judge vote for you?” — they'll name their voting issues.",
    write: "Write those 1–2 named reasons in Notes. Compare them with your ⭐ rows.",
    watchOut: "Grand crossfire claims still need to exist on the flow to count.",
  },
  {
    step: 9,
    title: "Pro Final Focus",
    minutes: 2,
    seconds: 120,
    speechIndex: 6,
    defaultSheet: "Pro",
    main: "Final Focus = “judge, vote for us because…”. Listen for weighing!",
    listenFor: "Weighing words: bigger, sooner, more likely, “even if they win…”.",
    write: "Write their #1 reason in the Pro FF column on that argument's row. Star ⭐ it.",
    watchOut: "No brand-new arguments should appear here — if it's not on the flow already, be skeptical.",
  },
  {
    step: 10,
    title: "Con Final Focus",
    minutes: 2,
    seconds: 120,
    speechIndex: 7,
    defaultSheet: "Con",
    main: "Last speech! After this, the ballot below walks you through deciding.",
    listenFor: "Con's #1 reason + their weighing against Pro's #1 reason.",
    write: "Fill the Con FF column, star ⭐ their key argument, then scroll to “Your Decision”.",
    watchOut: "You don't need a perfect flow — decide from the rows with answers, extensions and weighing.",
  },
];

const CON_FIRST_STEPS: readonly StepGuide[] = [
  {
    step: 0,
    title: "Con Constructive",
    minutes: 4,
    seconds: 240,
    speechIndex: 1,
    defaultSheet: "Con",
    main: "First speech! Just catch the big ideas — nobody flows every word. ♡",
    listenFor: "“Our first contention is…” — each contention is a new row on the Con sheet.",
    write: "Start one row per contention. Write 3–6 words: the claim + why it matters (the “impact”).",
    watchOut: "Keep the sheets separate in your head: blue rows = Pro's case, green rows = Con's case.",
  },
  {
    step: 1,
    title: "Pro Constructive",
    minutes: 4,
    seconds: 240,
    speechIndex: 0,
    defaultSheet: "Pro",
    main: "Flip to the Pro sheet — their case gets its own page, just like paper!",
    listenFor: "“Our first contention is…” — each contention is a new row on the Pro sheet.",
    write: "Start one row per contention. Write 3–6 words: the claim + why it matters (the “impact”).",
    watchOut: "Don't write full sentences. Signposting tells you what matters most.",
  },
  {
    step: 2,
    title: "Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Crossfire is questions — you don't have to flow it.",
    listenFor: "A clear concession (“yes, that's true”) or a debater unable to answer.",
    write: "Only jot a note in the Notes box below if something big is admitted.",
    watchOut: "Don't decide anything yet — crossfire alone doesn't win rounds, the flow does.",
  },
  {
    step: 3,
    title: "Con Rebuttal",
    minutes: 4,
    seconds: 240,
    speechIndex: 3,
    defaultSheet: "Pro",
    main: "Now they answer each other! Write answers in the box directly RIGHT of the argument. ➜",
    listenFor: "Con answering each Pro contention, and defending their own case.",
    write: "On the Pro sheet, fill the Con Reb column row-by-row. Blank box = dropped argument — tap 💤 on the original.",
    watchOut: "New evidence names/dates? Just write the author's last name, e.g. “Smith '24”.",
  },
  {
    step: 4,
    title: "Pro Rebuttal",
    minutes: 4,
    seconds: 240,
    speechIndex: 2,
    defaultSheet: "Con",
    main: "Same thing, other direction — Pro answers Con on the Con sheet. You’ve got this!",
    listenFor: "“They say…, but…” — Pro is now answering the Con case.",
    write: "On the Con sheet, write Pro's answer in the Pro Reb column, on the same row as the Con argument it answers.",
    watchOut: "A Con row with a blank Pro Reb box = that argument went unanswered. Leave it blank on purpose!",
  },
  {
    step: 5,
    title: "Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Second crossfire — breathe, stretch, sip water.",
    listenFor: "Either side clarifying what their strongest argument is.",
    write: "Star ⭐ anything on your flow that keeps coming up — it's probably deciding the round.",
    watchOut: "Speakers may sound confident about arguments that aren't on the flow. Trust your paper.",
  },
  {
    step: 6,
    title: "Con Summary",
    minutes: 3,
    seconds: 180,
    speechIndex: 5,
    defaultSheet: "Con",
    main: "Summaries = “extend” time. If they carry an argument forward, draw your arrow ➜!",
    listenFor: "“Extend…” plus answers to Pro's summary choices.",
    write: "Fill the Con Sum column on both sheets where Con speaks to that row. Mark ➜ extended.",
    watchOut: "Compare: which side still has live, answered-for arguments? That picture is the ballot forming.",
  },
  {
    step: 7,
    title: "Pro Summary",
    minutes: 3,
    seconds: 180,
    speechIndex: 4,
    defaultSheet: "Pro",
    main: "Pro does the same — which of their arguments survive?",
    listenFor: "“Extend our…” and picking their best 1–2 arguments to focus on.",
    write: "Write the extension in the Pro Sum column on the same row, and tap ➜ extended on it.",
    watchOut: "Arguments NOT mentioned here are usually gone for good — Pro can't revive them later.",
  },
  {
    step: 8,
    title: "Grand Crossfire",
    minutes: 3,
    seconds: 180,
    speechIndex: null,
    defaultSheet: null,
    main: "Everyone's in! Last questions — almost there, you're doing great.",
    listenFor: "“Why should the judge vote for you?” — they'll name their voting issues.",
    write: "Write those 1–2 named reasons in Notes. Compare them with your ⭐ rows.",
    watchOut: "Grand crossfire claims still need to exist on the flow to count.",
  },
  {
    step: 9,
    title: "Con Final Focus",
    minutes: 2,
    seconds: 120,
    speechIndex: 7,
    defaultSheet: "Con",
    main: "Final Focus = “judge, vote for us because…”. Listen for weighing! ⚖️",
    listenFor: "Con's #1 reason + weighing words: bigger, sooner, more likely, “even if they win…”",
    write: "Fill the Con FF column, star ⭐ their key argument, then scroll to “Your Decision”.",
    watchOut: "You don't need a perfect flow — decide from the rows with answers, extensions and weighing.",
  },
  {
    step: 10,
    title: "Pro Final Focus",
    minutes: 2,
    seconds: 120,
    speechIndex: 6,
    defaultSheet: "Pro",
    main: "Last speech! After this, the ballot below walks you through deciding.",
    listenFor: "Weighing words: bigger, sooner, more likely, “even if they win…”.",
    write: "Write their #1 reason in the Pro FF column on that argument's row. Star ⭐ it.",
    watchOut: "No brand-new arguments should appear here — if it's not on the flow already, be skeptical.",
  },
];

export function getStepsForOrder(order: SpeakingOrder): readonly StepGuide[] {
  return order === "ProFirst" ? PRO_FIRST_STEPS : CON_FIRST_STEPS;
}

export function getStepGuide(order: SpeakingOrder, step: number): StepGuide {
  const steps = getStepsForOrder(order);
  const clamped = Math.max(0, Math.min(steps.length - 1, step));
  return steps[clamped];
}

export function stepIndexForSpeech(order: SpeakingOrder, speechIndex: number): number {
  const steps = getStepsForOrder(order);
  const found = steps.find((s) => s.speechIndex === speechIndex);
  return found ? found.step : 0;
}

/**
 * Visible speech indices (in left-to-right chronological order) for a sheet
 * given who speaks first.
 *
 * The first-speaking side's rebuttal only attacks the second speaker's case
 * (no defense yet), so it is hidden on the first speaker's own sheet:
 * - ProFirst: Pro sheet = [0, 3, 4, 5, 6, 7] (6 cols), Con sheet = [1, 2, 3, 4, 5, 6, 7] (7 cols)
 * - ConFirst: Pro sheet = [0, 3, 2, 5, 4, 7, 6] (7 cols), Con sheet = [1, 2, 5, 4, 7, 6] (6 cols)
 */
export function visibleSpeechIndices(sheet: Side, order: SpeakingOrder): readonly number[] {
  if (order === "ProFirst") {
    return sheet === "Pro" ? [0, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6, 7];
  }
  return sheet === "Pro" ? [0, 3, 2, 5, 4, 7, 6] : [1, 2, 5, 4, 7, 6];
}

/**
 * Contextual placeholder for sub-point #1 in a cell, matching PF roles:
 * Constructive, first Rebuttal attack, Frontline rebuttal, Summary, Final Focus.
 */
export function cellPlaceholder(sheet: Side, speechIndex: number, order: SpeakingOrder): string {
  const speech = SPEECHES[speechIndex];
  if (!speech) return "";
  const isOwnSpeech = speech.side === sheet;

  if (speechIndex === 0 || speechIndex === 1) {
    return "Contention claim, warrant & impact...";
  }
  if (speechIndex === 2 || speechIndex === 3) {
    if (isOwnSpeech) {
      return "Frontline: answer their rebuttal attacks...";
    }
    const isSecondSpeakerAttackingFirst =
      (order === "ProFirst" && sheet === "Pro" && speechIndex === 3) ||
      (order === "ConFirst" && sheet === "Con" && speechIndex === 2);
    return isSecondSpeakerAttackingFirst
      ? "Attack their constructive case..."
      : "Turns, non-uniques, or defense against their contention...";
  }
  if (speechIndex === 4 || speechIndex === 5) {
    return isOwnSpeech
      ? "Extend contention + answer their rebuttal/summary..."
      : "Extend turns/defense + weigh against their case...";
  }
  return isOwnSpeech
    ? "Voters: why our impact outweighs..."
    : "Why their argument fails / doesn't outweigh...";
}

export function constructiveSpeechIndex(sheet: Side): number {
  return sheet === "Pro" ? 0 : 1;
}

export function oppositeSide(side: Side): Side {
  return side === "Pro" ? "Con" : "Pro";
}
