/**
 * @file format-chamber-data.ts
 * @description Speech-order configs for the Formats & Rules chamber diagrams.
 * Times follow the NSDA High School Unified Manual unless a format notes
 * otherwise. World Schools uses WSDC speech times; British Parliamentary
 * uses the WUDC 7-minute speeches so the two stay distinct.
 */

export const FORMAT_CHAMBER_IDS = [
  "policy",
  "lincoln-douglas",
  "public-forum",
  "congress",
  "big-questions",
  "world-schools",
  "british-parliamentary",
] as const

export type FormatChamberId = (typeof FORMAT_CHAMBER_IDS)[number]

export type ChamberLayout = "two-bench" | "one-v-one" | "congress" | "bp"

export type ChamberStepKind = "speech" | "questioning" | "procedure"

export type ChamberTone = "aff" | "neg" | "gov" | "opp" | "close-gov" | "close-opp" | "neutral"

export interface ChamberSide {
  id: string
  title: string
  subtitle: string
  tone: ChamberTone
}

export interface ChamberStep {
  id: string
  sideId: string
  /** Bench card this step belongs to. Questioning steps highlight these seats. */
  seatId: string
  partnerSeatId?: string
  name: string
  chipLabel: string
  summary: string
  duties: string[]
  minutes: number
  timeLabel: string
  kind: ChamberStepKind
  rules: string[]
}

export interface ChamberConfig {
  id: FormatChamberId
  title: string
  caption: string
  layout: ChamberLayout
  panelLabel: string
  podiumLabel: string
  sides: ChamberSide[]
  steps: ChamberStep[]
  reverseNote?: string
}

export function isFormatChamberId(value: string): value is FormatChamberId {
  return (FORMAT_CHAMBER_IDS as readonly string[]).includes(value)
}

export function speakingMinutes(config: ChamberConfig): number {
  return config.steps.reduce((sum, step) => sum + step.minutes, 0)
}

export function clampStepIndex(index: number, length: number): number {
  if (length <= 0) return 0
  if (index < 0) return 0
  if (index >= length) return length - 1
  return index
}

function speech(
  partial: Omit<ChamberStep, "kind" | "timeLabel"> & { timeLabel?: string },
): ChamberStep {
  return {
    kind: "speech",
    timeLabel: partial.timeLabel ?? `${partial.minutes} min`,
    ...partial,
  }
}

function questioning(
  partial: Omit<ChamberStep, "kind" | "timeLabel"> & { timeLabel?: string },
): ChamberStep {
  return {
    kind: "questioning",
    timeLabel: partial.timeLabel ?? `${partial.minutes} min`,
    ...partial,
  }
}

const WS_POI = [
  "POIs may be offered between minutes 1 and 7. The first and last minutes are protected.",
  "A POI should last about 15 seconds. The speaker may accept, decline, or ask the offerer to wait.",
  "Usual guidance: accept at least two if offered reasonably; offer two to four per opposing speech, spaced out.",
]

export const FORMAT_CHAMBERS: Record<FormatChamberId, ChamberConfig> = {
  policy: {
    id: "policy",
    title: "Policy Debate (CX)",
    caption: "Eight speeches and four cross-examinations · 8 min prep per team",
    layout: "two-bench",
    panelLabel: "Judge",
    podiumLabel: "Podium",
    sides: [
      { id: "aff", title: "Affirmative", subtitle: "Advocates the plan", tone: "aff" },
      { id: "neg", title: "Negative", subtitle: "Opposes the plan", tone: "neg" },
    ],
    steps: [
      speech({
        id: "1ac",
        sideId: "aff",
        seatId: "1a",
        name: "1AC",
        chipLabel: "1AC",
        summary: "Plan, advantages, and evidence",
        duties: [
          "Present the affirmative plan and show why it should be adopted.",
          "Read the advantages and the evidence that supports them.",
          "Set the terms the negative must answer.",
        ],
        minutes: 8,
        rules: ["The 1AC is a constructive: new offense and new evidence are expected."],
      }),
      questioning({
        id: "cx-1ac",
        sideId: "neg",
        seatId: "1n",
        partnerSeatId: "1a",
        name: "Cross-examination of the 1AC",
        chipLabel: "CX 1AC",
        summary: "Negative questions the 1AC",
        duties: [
          "Clarify the plan, the evidence, and any ambiguous claim.",
          "Commit the affirmative to positions the later speeches can use.",
        ],
        minutes: 3,
        rules: ["Cross-examination is questioning, not a second speech."],
      }),
      speech({
        id: "1nc",
        sideId: "neg",
        seatId: "1n",
        name: "1NC",
        chipLabel: "1NC",
        summary: "Off-case and opening case answers",
        duties: [
          "Answer the plan with disadvantages, a counterplan, topicality, a critique, and/or case debate.",
          "Preview the negative strategy so the 2NC and rebuttals can finish it.",
        ],
        minutes: 8,
        rules: ["New negative offense belongs in the constructive speeches."],
      }),
      questioning({
        id: "cx-1nc",
        sideId: "aff",
        seatId: "2a",
        partnerSeatId: "1n",
        name: "Cross-examination of the 1NC",
        chipLabel: "CX 1NC",
        summary: "Affirmative questions the 1NC",
        duties: [
          "Test the negative’s evidence and the links that make the off-case dangerous.",
          "Pin down what the 2AC must answer.",
        ],
        minutes: 3,
        rules: ["Use CX to clarify, not to deliver unused constructive arguments."],
      }),
      speech({
        id: "2ac",
        sideId: "aff",
        seatId: "2a",
        name: "2AC",
        chipLabel: "2AC",
        summary: "Answer the 1NC and rebuild the case",
        duties: [
          "Answer every live 1NC argument.",
          "Rebuild the plan and advantages the negative attacked.",
          "Extend the affirmative evidence the 1NC did not take out.",
        ],
        minutes: 8,
        rules: ["Dropped 1NC arguments are typically treated as conceded."],
      }),
      questioning({
        id: "cx-2ac",
        sideId: "neg",
        seatId: "2n",
        partnerSeatId: "2a",
        name: "Cross-examination of the 2AC",
        chipLabel: "CX 2AC",
        summary: "Negative questions the 2AC",
        duties: [
          "Test the 2AC answers before the negative block.",
          "Force concessions the 2NC and 1NR can extend.",
        ],
        minutes: 3,
        rules: ["The negative block follows this CX: 2NC then 1NR, with no affirmative speech between them."],
      }),
      speech({
        id: "2nc",
        sideId: "neg",
        seatId: "2n",
        name: "2NC",
        chipLabel: "2NC",
        summary: "Extend chosen negative positions",
        duties: [
          "Extend the negative arguments that still matter.",
          "Answer the 2AC on those positions.",
          "Leave a clean record for the 1NR and 2NR.",
        ],
        minutes: 8,
        rules: ["The 2NC starts the negative block. Choose which positions to go for."],
      }),
      questioning({
        id: "cx-2nc",
        sideId: "aff",
        seatId: "1a",
        partnerSeatId: "2n",
        name: "Cross-examination of the 2NC",
        chipLabel: "CX 2NC",
        summary: "Affirmative questions the 2NC",
        duties: [
          "Clarify the negative block before the 1NR.",
          "Set up the 1AR, which must cover both the 2NC and the 1NR.",
        ],
        minutes: 3,
        rules: ["The 1AR comes after the 1NR and has only five minutes."],
      }),
      speech({
        id: "1nr",
        sideId: "neg",
        seatId: "1n",
        name: "1NR",
        chipLabel: "1NR",
        summary: "Finish the negative block",
        duties: [
          "Extend the negative positions the 2NC did not finish.",
          "Answer remaining 2AC responses.",
        ],
        minutes: 5,
        rules: ["Rebuttals should prioritize the arguments that decide the ballot. New offense is generally too late."],
      }),
      speech({
        id: "1ar",
        sideId: "aff",
        seatId: "1a",
        name: "1AR",
        chipLabel: "1AR",
        summary: "Answer the entire negative block",
        duties: [
          "Cover the 2NC and the 1NR in one speech.",
          "Rebuild the affirmative voting issues.",
        ],
        minutes: 5,
        rules: ["The 1AR is the shortest constructive-length burden in the round: do not drop a live block argument."],
      }),
      speech({
        id: "2nr",
        sideId: "neg",
        seatId: "2n",
        name: "2NR",
        chipLabel: "2NR",
        summary: "Collapse to the negative ballot story",
        duties: [
          "Collapse to the positions that win the round.",
          "Weigh why those issues beat the affirmative.",
        ],
        minutes: 5,
        rules: ["The 2NR is the last negative speech. New arguments are out of bounds."],
      }),
      speech({
        id: "2ar",
        sideId: "aff",
        seatId: "2a",
        name: "2AR",
        chipLabel: "2AR",
        summary: "Last affirmative word",
        duties: [
          "Answer the 2NR collapse.",
          "Explain why the plan should still be adopted.",
        ],
        minutes: 5,
        rules: ["The 2AR closes the debate. No negative speech follows."],
      }),
    ],
  },

  "lincoln-douglas": {
    id: "lincoln-douglas",
    title: "Lincoln-Douglas",
    caption: "Six speeches and two cross-examinations · 4 min prep per debater",
    layout: "one-v-one",
    panelLabel: "Judge",
    podiumLabel: "Podium",
    sides: [
      { id: "aff", title: "Affirmative", subtitle: "Affirms the resolution", tone: "aff" },
      { id: "neg", title: "Negative", subtitle: "Negates the resolution", tone: "neg" },
    ],
    steps: [
      speech({
        id: "ac",
        sideId: "aff",
        seatId: "aff",
        name: "Affirmative Constructive",
        chipLabel: "AC",
        summary: "Framework and contentions",
        duties: [
          "Define the value and the standard for evaluating the resolution.",
          "Present the contentions that affirm the resolution.",
        ],
        minutes: 6,
        rules: ["LD is a value-judgment debate. The framework is part of the case, not a preface."],
      }),
      questioning({
        id: "ncx",
        sideId: "neg",
        seatId: "neg",
        partnerSeatId: "aff",
        name: "Negative Cross-Examination",
        chipLabel: "NCX",
        summary: "Negative questions the affirmative",
        duties: [
          "Clarify definitions, the standard, and the contentions.",
          "Expose contradictions the NC can use.",
        ],
        minutes: 3,
        rules: ["Cross-examination follows the AC and is not a speech."],
      }),
      speech({
        id: "nc",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Constructive",
        chipLabel: "NC",
        summary: "Counter-framework and offense",
        duties: [
          "Offer a counter-framework or accept the affirmative standard and still negate.",
          "Answer the AC and present negative contentions.",
        ],
        minutes: 7,
        rules: ["The NC is both a constructive and the first negative clash with the AC."],
      }),
      questioning({
        id: "acx",
        sideId: "aff",
        seatId: "aff",
        partnerSeatId: "neg",
        name: "Affirmative Cross-Examination",
        chipLabel: "ACX",
        summary: "Affirmative questions the negative",
        duties: [
          "Test the negative framework and offense.",
          "Set up the 1AR.",
        ],
        minutes: 3,
        rules: ["The 1AR must answer the NC in four minutes."],
      }),
      speech({
        id: "1ar",
        sideId: "aff",
        seatId: "aff",
        name: "First Affirmative Rebuttal",
        chipLabel: "1AR",
        summary: "Answer the NC and rebuild",
        duties: [
          "Answer the negative constructive.",
          "Rebuild the affirmative framework and contentions.",
        ],
        minutes: 4,
        rules: ["Dropped NC arguments are typically treated as conceded."],
      }),
      speech({
        id: "nr",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Rebuttal",
        chipLabel: "NR",
        summary: "Weigh and crystallize the negative ballot",
        duties: [
          "Extend the remaining negative offense.",
          "Weigh why the negative wins under the framework the judge should use.",
        ],
        minutes: 6,
        rules: ["The NR is the last negative speech. Collapse to what decides the round."],
      }),
      speech({
        id: "2ar",
        sideId: "aff",
        seatId: "aff",
        name: "Second Affirmative Rebuttal",
        chipLabel: "2AR",
        summary: "Last affirmative word",
        duties: [
          "Answer the NR.",
          "Explain the decisive framework and why the resolution is affirmed.",
        ],
        minutes: 3,
        rules: ["The 2AR closes the debate."],
      }),
    ],
  },

  "public-forum": {
    id: "public-forum",
    title: "Public Forum",
    caption: "Eight speeches and three crossfires · 3 min prep per team",
    layout: "two-bench",
    panelLabel: "Judge",
    podiumLabel: "Podium",
    sides: [
      { id: "pro", title: "Pro", subtitle: "First speaking team after the flip, unless sides were assigned", tone: "aff" },
      { id: "con", title: "Con", subtitle: "Second speaking team", tone: "neg" },
    ],
    steps: [
      speech({
        id: "pro-constructive",
        sideId: "pro",
        seatId: "pro-1",
        name: "Pro constructive",
        chipLabel: "Pro C",
        summary: "Pro contentions and evidence",
        duties: [
          "Present the pro case in language a citizen judge can follow.",
          "Read the evidence that supports each contention.",
        ],
        minutes: 4,
        rules: ["Formal plans and counterplans are not permitted. Generalized practical solutions are allowed."],
      }),
      speech({
        id: "con-constructive",
        sideId: "con",
        seatId: "con-1",
        name: "Con constructive",
        chipLabel: "Con C",
        summary: "Con contentions and evidence",
        duties: [
          "Present the con case.",
          "Begin answering the pro constructives where the speech allows.",
        ],
        minutes: 4,
        rules: ["The first two constructives set the clash for the rest of the round."],
      }),
      questioning({
        id: "crossfire-1",
        sideId: "pro",
        seatId: "pro-1",
        partnerSeatId: "con-1",
        name: "First crossfire",
        chipLabel: "XF 1",
        summary: "Direct questioning after constructives",
        duties: [
          "Ask and answer questions about the two constructives.",
          "Clarify evidence and commitments.",
        ],
        minutes: 3,
        rules: ["Crossfire is shared questioning. Partners may consult when they do not have the floor."],
      }),
      speech({
        id: "pro-rebuttal",
        sideId: "pro",
        seatId: "pro-2",
        name: "Pro rebuttal",
        chipLabel: "Pro R",
        summary: "Answer the con case",
        duties: [
          "Answer the con constructives.",
          "Rebuild the pro contentions.",
        ],
        minutes: 4,
        rules: ["Rebuttal is for clash, not a second unused constructive."],
      }),
      speech({
        id: "con-rebuttal",
        sideId: "con",
        seatId: "con-2",
        name: "Con rebuttal",
        chipLabel: "Con R",
        summary: "Answer the pro rebuttal and rebuild",
        duties: [
          "Answer the pro rebuttal.",
          "Rebuild the con case.",
        ],
        minutes: 4,
        rules: ["Keep the comparison accessible: claims, warrants, and impacts."],
      }),
      questioning({
        id: "crossfire-2",
        sideId: "con",
        seatId: "con-2",
        partnerSeatId: "pro-2",
        name: "Second crossfire",
        chipLabel: "XF 2",
        summary: "Questioning after rebuttals",
        duties: [
          "Test the rebuttal answers.",
          "Identify the issues summaries must resolve.",
        ],
        minutes: 3,
        rules: ["Use this crossfire to narrow the debate before summaries."],
      }),
      speech({
        id: "pro-summary",
        sideId: "pro",
        seatId: "pro-1",
        name: "Pro summary",
        chipLabel: "Pro S",
        summary: "Narrow and begin weighing",
        duties: [
          "Identify the contested issues that still matter.",
          "Begin weighing those issues for the judge.",
        ],
        minutes: 3,
        rules: ["New arguments this late are a poor use of summary."],
      }),
      speech({
        id: "con-summary",
        sideId: "con",
        seatId: "con-1",
        name: "Con summary",
        chipLabel: "Con S",
        summary: "Narrow the con path to the ballot",
        duties: [
          "Answer the pro summary.",
          "Name the issues the con team is going for.",
        ],
        minutes: 3,
        rules: ["Summaries should leave a short list for final focus."],
      }),
      questioning({
        id: "grand-crossfire",
        sideId: "pro",
        seatId: "pro-1",
        partnerSeatId: "con-1",
        name: "Grand crossfire",
        chipLabel: "GXF",
        summary: "All four debaters may question",
        duties: [
          "Question across both teams on the remaining issues.",
          "Partners may consult during grand crossfire.",
        ],
        minutes: 3,
        rules: ["Grand crossfire is the last questioning period before final focus."],
      }),
      speech({
        id: "pro-ff",
        sideId: "pro",
        seatId: "pro-2",
        name: "Pro final focus",
        chipLabel: "Pro FF",
        summary: "Pro ballot story",
        duties: [
          "Give the concise reason a citizen judge should vote pro.",
          "Weigh the issues that survived summary.",
        ],
        minutes: 2,
        rules: ["Final focus is comparison, not a new case."],
      }),
      speech({
        id: "con-ff",
        sideId: "con",
        seatId: "con-2",
        name: "Con final focus",
        chipLabel: "Con FF",
        summary: "Con ballot story",
        duties: [
          "Answer the pro final focus.",
          "Give the concise reason the judge should vote con.",
        ],
        minutes: 2,
        rules: ["Con final focus is the last speech of the round."],
      }),
    ],
  },

  congress: {
    id: "congress",
    title: "Congressional Debate",
    caption: "A sample legislation cycle · later speeches follow precedence and recency",
    layout: "congress",
    panelLabel: "Scorers",
    podiumLabel: "Well",
    sides: [
      { id: "chamber", title: "Chamber", subtitle: "Presiding officer and the floor", tone: "neutral" },
      { id: "aff", title: "Affirmation", subtitle: "Speeches for the legislation", tone: "aff" },
      { id: "neg", title: "Negation", subtitle: "Speeches against the legislation", tone: "neg" },
    ],
    steps: [
      {
        id: "po",
        sideId: "chamber",
        seatId: "po",
        name: "Presiding officer",
        chipLabel: "PO",
        summary: "Recognize speakers and run procedure",
        duties: [
          "Call the chamber to order and recognize speakers by precedence and recency.",
          "Keep questioning, motions, and votes in order.",
        ],
        minutes: 0,
        timeLabel: "Session",
        kind: "procedure",
        rules: [
          "Recognition: students who have not yet spoken, then those with fewer speeches, then the least recently spoken.",
        ],
      },
      speech({
        id: "sponsorship",
        sideId: "aff",
        seatId: "sponsor",
        name: "Authorship or sponsorship",
        chipLabel: "Sponsor",
        summary: "Open and explain the legislation",
        duties: [
          "Explain what the bill or resolution does and why the chamber should pass it.",
          "Stand for the authorship questioning period.",
        ],
        minutes: 3,
        rules: ["Authorship and sponsorship receive up to 3 minutes, then 2 minutes of questions."],
      }),
      questioning({
        id: "sponsor-q",
        sideId: "neg",
        seatId: "first-neg",
        partnerSeatId: "sponsor",
        name: "Questions to the sponsor",
        chipLabel: "Q Sponsor",
        summary: "Chamber questions the opener",
        duties: [
          "Recognized questioners have up to 30 seconds at national and district competition.",
          "Use the questions to test the legislation, not to give a second speech.",
        ],
        minutes: 2,
        rules: ["Direct questioning is used at NSDA national and district competition."],
      }),
      speech({
        id: "first-neg",
        sideId: "neg",
        seatId: "first-neg",
        name: "First negative",
        chipLabel: "1st Neg",
        summary: "First speech against the legislation",
        duties: [
          "Give the first organized opposition to the bill or resolution.",
          "Stand for the first-negative questioning period.",
        ],
        minutes: 3,
        rules: ["The first negative also receives up to 3 minutes plus 2 minutes of questions."],
      }),
      questioning({
        id: "first-neg-q",
        sideId: "aff",
        seatId: "floor-aff",
        partnerSeatId: "first-neg",
        name: "Questions to the first negative",
        chipLabel: "Q 1st Neg",
        summary: "Chamber questions the first negative",
        duties: [
          "Test the first negative’s objections.",
          "Keep questions within the recognized 30-second turn.",
        ],
        minutes: 2,
        rules: ["Later speeches drop to 1 minute of questioning."],
      }),
      speech({
        id: "floor-aff",
        sideId: "aff",
        seatId: "floor-aff",
        name: "Later affirmative speech",
        chipLabel: "Aff",
        summary: "A later speech for the legislation",
        duties: [
          "Advance a new argument or answer the speeches already given.",
          "Stay germane to the legislation on the floor.",
        ],
        minutes: 3,
        rules: ["Later speeches are up to 3 minutes with 1 minute of questioning."],
      }),
      questioning({
        id: "floor-aff-q",
        sideId: "neg",
        seatId: "floor-neg",
        partnerSeatId: "floor-aff",
        name: "Questions after a later affirmative",
        chipLabel: "Q Aff",
        summary: "One minute of questioning",
        duties: ["Question the speech that just finished."],
        minutes: 1,
        rules: ["The presiding officer recognizes questioners."],
      }),
      speech({
        id: "floor-neg",
        sideId: "neg",
        seatId: "floor-neg",
        name: "Later negative speech",
        chipLabel: "Neg",
        summary: "A later speech against the legislation",
        duties: [
          "Answer earlier affirmative speeches or raise a new objection.",
          "Keep the speech within 3 minutes.",
        ],
        minutes: 3,
        rules: [
          "Amendments must be written, identify the relevant lines, and be germane.",
          "When evidence is challenged, provide the source within two speeches.",
        ],
      }),
      questioning({
        id: "floor-neg-q",
        sideId: "aff",
        seatId: "floor-aff",
        partnerSeatId: "floor-neg",
        name: "Questions after a later negative",
        chipLabel: "Q Neg",
        summary: "One minute of questioning",
        duties: ["Question the later negative speech."],
        minutes: 1,
        rules: ["The cycle continues until the chamber moves the previous question or recesses."],
      }),
    ],
  },

  "big-questions": {
    id: "big-questions",
    title: "Big Questions",
    caption: "Eight speeches and two question segments · 3 min prep per side",
    layout: "one-v-one",
    panelLabel: "Judge",
    podiumLabel: "Podium",
    sides: [
      { id: "aff", title: "Affirmative", subtitle: "Affirms the resolution", tone: "aff" },
      { id: "neg", title: "Negative", subtitle: "Negates the resolution", tone: "neg" },
    ],
    steps: [
      speech({
        id: "bq-ac",
        sideId: "aff",
        seatId: "aff",
        name: "Affirmative Constructive",
        chipLabel: "AC",
        summary: "Define terms and present the case",
        duties: [
          "Define essential terms and frame the central question.",
          "Present empirical, ethical, and/or philosophical contentions.",
        ],
        minutes: 5,
        rules: ["The affirmative always speaks first in each pair of speeches."],
      }),
      speech({
        id: "bq-nc",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Constructive",
        chipLabel: "NC",
        summary: "Present the negative case",
        duties: [
          "Answer the affirmative framing where needed.",
          "Present the negative contentions.",
        ],
        minutes: 5,
        rules: ["Keep scientific findings distinct from moral conclusions."],
      }),
      questioning({
        id: "bq-q1",
        sideId: "aff",
        seatId: "aff",
        partnerSeatId: "neg",
        name: "First question segment",
        chipLabel: "Q1",
        summary: "Affirmative asks first, then free questioning",
        duties: [
          "Test methodology, causation, definitions, and implications.",
          "The affirmative asks the first question; after that both sides may ask.",
        ],
        minutes: 3,
        rules: ["Question segments are shared. They are not extra constructive time."],
      }),
      speech({
        id: "bq-ar",
        sideId: "aff",
        seatId: "aff",
        name: "Affirmative Rebuttal",
        chipLabel: "AR",
        summary: "Clash with the negative case",
        duties: [
          "Answer the negative contentions.",
          "Rebuild the affirmative case and identify the main areas of clash.",
        ],
        minutes: 4,
        rules: ["Rebuttal may still include additional evidence on existing points."],
      }),
      speech({
        id: "bq-nr",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Rebuttal",
        chipLabel: "NR",
        summary: "Clash with the affirmative case",
        duties: [
          "Answer the affirmative rebuttal and constructives.",
          "Rebuild the negative case.",
        ],
        minutes: 4,
        rules: ["Explain technical claims in language the judge can evaluate."],
      }),
      questioning({
        id: "bq-q2",
        sideId: "neg",
        seatId: "neg",
        partnerSeatId: "aff",
        name: "Second question segment",
        chipLabel: "Q2",
        summary: "Second shared questioning period",
        duties: [
          "Press the remaining points of clash before consolidation.",
        ],
        minutes: 3,
        rules: ["Same form as the first question segment."],
      }),
      speech({
        id: "bq-a-con",
        sideId: "aff",
        seatId: "aff",
        name: "Affirmative Consolidation",
        chipLabel: "A Con",
        summary: "Reduce the debate to its core",
        duties: [
          "Focus on the affirmative’s strongest remaining ground.",
          "New arguments are discouraged.",
        ],
        minutes: 3,
        rules: ["Consolidation is not a line-by-line second rebuttal."],
      }),
      speech({
        id: "bq-n-con",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Consolidation",
        chipLabel: "N Con",
        summary: "Reduce the negative path to the ballot",
        duties: [
          "Strengthen the negative’s best remaining issues.",
          "Answer the affirmative consolidation.",
        ],
        minutes: 3,
        rules: ["Keep the comparison clear for a judge who may be new to the topic."],
      }),
      speech({
        id: "bq-a-rat",
        sideId: "aff",
        seatId: "aff",
        name: "Affirmative Rationale",
        chipLabel: "A Rat",
        summary: "Why the affirmative wins",
        duties: [
          "Explain the central reasons the resolution is affirmed.",
          "Offer no new arguments.",
        ],
        minutes: 3,
        rules: ["Rationale sums up the debate that happened."],
      }),
      speech({
        id: "bq-n-rat",
        sideId: "neg",
        seatId: "neg",
        name: "Negative Rationale",
        chipLabel: "N Rat",
        summary: "Why the negative wins",
        duties: [
          "Explain the central reasons the resolution is negated.",
          "Offer no new arguments.",
        ],
        minutes: 3,
        rules: ["Negative rationale is the last speech."],
      }),
    ],
  },

  "world-schools": {
    id: "world-schools",
    title: "World Schools",
    caption: "8 speeches · 56 min of speaking · two teams of three",
    layout: "two-bench",
    panelLabel: "Adjudication panel (odd number)",
    podiumLabel: "Podium",
    reverseNote: "Reply order reverses",
    sides: [
      { id: "prop", title: "Proposition", subtitle: "Supports the motion", tone: "gov" },
      { id: "opp", title: "Opposition", subtitle: "Challenges the motion", tone: "opp" },
    ],
    steps: [
      speech({
        id: "p1",
        sideId: "prop",
        seatId: "p1",
        name: "First Proposition",
        chipLabel: "1st Prop",
        summary: "Defines the motion and opens the case",
        duties: [
          "Define the motion using the ordinary-intelligent-person standard.",
          "State the team’s position and how the case is split.",
          "Open the proposition case.",
        ],
        minutes: 8,
        rules: WS_POI,
      }),
      speech({
        id: "o1",
        sideId: "opp",
        seatId: "o1",
        name: "First Opposition",
        chipLabel: "1st Opp",
        summary: "Challenges setup and opens Opp",
        duties: [
          "Accept or challenge the definition.",
          "Answer the proposition case.",
          "Set out the opposition position and case split.",
        ],
        minutes: 8,
        rules: [
          ...WS_POI,
          "If first opposition does not challenge, the definition is settled unless proposition later changes it.",
        ],
      }),
      speech({
        id: "p2",
        sideId: "prop",
        seatId: "p2",
        name: "Second Proposition",
        chipLabel: "2nd Prop",
        summary: "Rebuilds and completes the case",
        duties: [
          "Rebuild the proposition case.",
          "Answer first opposition.",
          "Deliver the remaining assigned arguments.",
        ],
        minutes: 8,
        rules: WS_POI,
      }),
      speech({
        id: "o2",
        sideId: "opp",
        seatId: "o2",
        name: "Second Opposition",
        chipLabel: "2nd Opp",
        summary: "Rebuilds and finishes the Opp case",
        duties: [
          "Rebuild the opposition case.",
          "Answer second proposition.",
          "Finish the opposition case.",
        ],
        minutes: 8,
        rules: WS_POI,
      }),
      speech({
        id: "p3",
        sideId: "prop",
        seatId: "p3",
        name: "Third Proposition",
        chipLabel: "3rd Prop",
        summary: "Synthesizes the core clashes",
        duties: [
          "Introduce no new case material, unless the first speaker announced a small leftover.",
          "Identify the clashes, explain both sides fairly, resolve them, and weigh.",
        ],
        minutes: 8,
        rules: [...WS_POI, "Third speakers may not give the reply speech."],
      }),
      speech({
        id: "o3",
        sideId: "opp",
        seatId: "o3",
        name: "Third Opposition",
        chipLabel: "3rd Opp",
        summary: "Final clash and rebuttal",
        duties: [
          "Introduce no new case material, unless the first speaker announced a small leftover.",
          "Organize the remaining debate into clashes and weigh them for opposition.",
        ],
        minutes: 8,
        rules: [...WS_POI, "Third speakers may not give the reply speech."],
      }),
      speech({
        id: "o-reply",
        sideId: "opp",
        seatId: "o-reply",
        name: "Opposition Reply",
        chipLabel: "Opp Reply",
        summary: "Big-picture case for Opp",
        duties: [
          "Give a biased adjudication of the debate from the opposition view.",
          "Explain which issues decided the round.",
          "Add no new arguments. New examples of existing arguments, and new comparison or framing, are allowed.",
        ],
        minutes: 4,
        rules: [
          "Reply speeches have no POIs.",
          "Only the first or second speaker may reply.",
          "Opposition replies first.",
        ],
      }),
      speech({
        id: "p-reply",
        sideId: "prop",
        seatId: "p-reply",
        name: "Proposition Reply",
        chipLabel: "Prop Reply",
        summary: "Closes the round and weighs clash",
        duties: [
          "Give a biased adjudication from the proposition view.",
          "Answer the opposition reply and weigh the decisive issues.",
          "Add no new arguments.",
        ],
        minutes: 4,
        rules: [
          "Reply speeches have no POIs.",
          "Only the first or second speaker may reply.",
          "Proposition replies last, so the side that opened the debate also closes it.",
        ],
      }),
    ],
  },

  "british-parliamentary": {
    id: "british-parliamentary",
    title: "British Parliamentary",
    caption: "8 speeches · four teams of two · 7 min each · no reply speeches",
    layout: "bp",
    panelLabel: "Adjudication panel",
    podiumLabel: "Chair",
    sides: [
      { id: "og", title: "Opening Government", subtitle: "Defines and opens", tone: "gov" },
      { id: "oo", title: "Opening Opposition", subtitle: "Opposes the opening case", tone: "opp" },
      { id: "cg", title: "Closing Government", subtitle: "Must extend the government bench", tone: "close-gov" },
      { id: "co", title: "Closing Opposition", subtitle: "Must extend the opposition bench", tone: "close-opp" },
    ],
    steps: [
      speech({
        id: "pm",
        sideId: "og",
        seatId: "pm",
        name: "Prime Minister",
        chipLabel: "PM",
        summary: "Defines the motion and opens government",
        duties: [
          "Define the motion and set out the opening government case.",
          "Leave room for closing government to extend.",
        ],
        minutes: 7,
        rules: ["POIs may be offered between minutes 1 and 6. The first and last minutes are protected."],
      }),
      speech({
        id: "lo",
        sideId: "oo",
        seatId: "lo",
        name: "Leader of the Opposition",
        chipLabel: "LO",
        summary: "Answers the PM and opens opposition",
        duties: [
          "Respond to the prime minister.",
          "Set out the opening opposition case.",
        ],
        minutes: 7,
        rules: ["POIs from the government bench may be offered in unprotected time."],
      }),
      speech({
        id: "dpm",
        sideId: "og",
        seatId: "dpm",
        name: "Deputy Prime Minister",
        chipLabel: "DPM",
        summary: "Rebuilds opening government",
        duties: [
          "Answer opening opposition.",
          "Finish the opening government case.",
        ],
        minutes: 7,
        rules: ["Opening teams set the debate the closing half must engage."],
      }),
      speech({
        id: "dlo",
        sideId: "oo",
        seatId: "dlo",
        name: "Deputy Leader of the Opposition",
        chipLabel: "DLO",
        summary: "Rebuilds opening opposition",
        duties: [
          "Answer opening government.",
          "Finish the opening opposition case.",
        ],
        minutes: 7,
        rules: ["The deputy leader of the opposition is the last opening speech."],
      }),
      speech({
        id: "mg",
        sideId: "cg",
        seatId: "mg",
        name: "Member of Government",
        chipLabel: "MG",
        summary: "Closing government extension",
        duties: [
          "Add a distinct, relevant extension to the government bench.",
          "Engage the opening half rather than repeating it.",
        ],
        minutes: 7,
        rules: ["A closing team that only repeats the opening case has not done its job."],
      }),
      speech({
        id: "mo",
        sideId: "co",
        seatId: "mo",
        name: "Member of Opposition",
        chipLabel: "MO",
        summary: "Closing opposition extension",
        duties: [
          "Add a distinct, relevant extension to the opposition bench.",
          "Answer the member of government.",
        ],
        minutes: 7,
        rules: ["Closing opposition is ranked against three other teams, not only opening government."],
      }),
      speech({
        id: "gw",
        sideId: "cg",
        seatId: "gw",
        name: "Government Whip",
        chipLabel: "GW",
        summary: "Summarizes for the government bench",
        duties: [
          "Weigh the debate from the government bench.",
          "Introduce no new substantive material.",
        ],
        minutes: 7,
        rules: ["Whips summarize. New arguments belong in the member speeches."],
      }),
      speech({
        id: "ow",
        sideId: "co",
        seatId: "ow",
        name: "Opposition Whip",
        chipLabel: "OW",
        summary: "Summarizes for the opposition bench",
        duties: [
          "Weigh the debate from the opposition bench.",
          "Introduce no new substantive material.",
        ],
        minutes: 7,
        rules: [
          "The opposition whip speaks last. BP has no World Schools-style reply speeches.",
          "Judges rank the four teams first through fourth.",
        ],
      }),
    ],
  },
}

export function getChamberConfig(id: FormatChamberId): ChamberConfig {
  return FORMAT_CHAMBERS[id]
}

/**
 * Bench cards for the chamber. Every speech and procedure step gets a card,
 * including later speeches by the same debater (Policy rebuttals, LD replies).
 * Cross-examination and crossfire stay in the chip row and zoom card.
 */
export function chamberSeats(config: ChamberConfig): ChamberStep[] {
  return config.steps.filter((step) => step.kind !== "questioning")
}
