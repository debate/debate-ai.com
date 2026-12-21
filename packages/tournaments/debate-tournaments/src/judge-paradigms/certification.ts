/**
 * @fileoverview The judge certification quiz: the questions a judge answers
 * at `/practice/paradigm` to be listed as a certified judge, how answers are
 * graded, and the wire format of `/api/judge-paradigms/me/certification`.
 *
 * The server grades every attempt with {@link gradeCertification}; the
 * browser only sends the chosen option per question. A passed certification
 * shows in the judge dialog's Qualifications once the account is verified as
 * that Tabroom judge (the same rule as an own paradigm), so nobody can be
 * listed as certified under someone else's name.
 *
 * Bump {@link CERTIFICATION_VERSION} when the questions change meaningfully;
 * a pass on an older version still shows, labelled with its version.
 *
 * @module debate-tournaments/judge-paradigms/certification
 */

/** The current question set's version. */
export const CERTIFICATION_VERSION = 1;

/** Share of questions a judge must get right to be certified. */
export const CERTIFICATION_PASS_PERCENT = 80;

/** The label the judge dialog shows for a passed certification. */
export const CERTIFICATION_LABEL = "Debate AI certified judge";

export interface CertificationQuestion {
  id: string;
  /** What the question is about, shown as a small heading. */
  topic: string;
  prompt: string;
  options: string[];
  /** Index into `options`. */
  answer: number;
  /** Shown after grading, for a question answered wrong. */
  explanation: string;
}

export const CERTIFICATION_QUESTIONS: readonly CertificationQuestion[] = [
  {
    id: "flow",
    topic: "Flowing",
    prompt: "A debater drops an argument their opponent made in the constructive. How should you treat it?",
    options: [
      "Ignore it, since the debater probably forgot",
      "Treat it as conceded, but still weigh how much it matters to the round",
      "Automatically vote against the debater who dropped it",
      "Ask the debater about it after the round before deciding",
    ],
    answer: 1,
    explanation: "A dropped argument is conceded as true, but you still decide how much it matters based on the weighing in the round.",
  },
  {
    id: "new-in-rebuttals",
    topic: "Rebuttals",
    prompt: "In the last rebuttal, a debater makes a brand-new argument that was never in the round. What should you do?",
    options: [
      "Give it full weight, since it was said before the round ended",
      "Disregard it, because the other side never had a chance to answer it",
      "Give it extra weight because it was the last thing you heard",
      "Stop the round and warn the debater",
    ],
    answer: 1,
    explanation: "New arguments in the final rebuttals are not considered, because the opponent cannot respond to them.",
  },
  {
    id: "intervention",
    topic: "Intervention",
    prompt: "You personally disagree with a claim, but the other team never answered it. What is the right call?",
    options: [
      "Vote on your own view of the claim",
      "Evaluate the round as the debaters argued it, not on your own beliefs",
      "Give lower speaker points to the team that made the claim",
      "Split the difference and give both teams a loss",
    ],
    answer: 1,
    explanation: "Judges decide on what the debaters argued, and keep their own views out of the decision.",
  },
  {
    id: "evidence-ethics",
    topic: "Evidence ethics",
    prompt: "A team formally accuses the other of clipping cards (claiming to read text they skipped), and the claim is backed by a recording. What should you do?",
    options: [
      "Ignore it and keep judging the arguments",
      "Stop the round and follow the tournament's evidence-ethics procedure, involving the tab room if needed",
      "Just lower the accused team's speaker points",
      "Ask the audience who they believe",
    ],
    answer: 1,
    explanation: "An evidence-ethics challenge ends the round under the tournament's rules; follow them and bring in the tab room.",
  },
  {
    id: "speaker-points",
    topic: "Speaker points",
    prompt: "What should speaker points reflect?",
    options: [
      "How much you liked each debater personally",
      "The quality of each debater's speaking and argument, on the tournament's scale",
      "Whether the debater's team won the round",
      "The debater's school's reputation",
    ],
    answer: 1,
    explanation: "Points rate each debater's performance on the tournament's published scale, separate from who won.",
  },
  {
    id: "low-point-win",
    topic: "Speaker points",
    prompt: "Is a low-point win (the winner gets fewer points than the loser) allowed?",
    options: [
      "Never, the ballot will be rejected",
      "Only in elimination rounds",
      "Usually yes, if the tournament allows it, when the better speakers still lost the argument",
      "Only if both coaches agree",
    ],
    answer: 2,
    explanation: "Most tournaments allow a low-point win when it reflects the round; check the tournament's rules.",
  },
  {
    id: "timing",
    topic: "Time",
    prompt: "A speaker keeps talking well past their time. What should you do with arguments made after time?",
    options: [
      "Flow and evaluate them like any other argument",
      "Stop flowing and not consider them",
      "Count them, but only if they are good",
      "End the round immediately as a loss",
    ],
    answer: 1,
    explanation: "Arguments after time are not evaluated; you may let the speaker finish a sentence.",
  },
  {
    id: "decision-timing",
    topic: "The decision",
    prompt: "When should you submit your ballot?",
    options: [
      "Within a reasonable time after the round, before giving a long oral critique",
      "Whenever you get to it later in the day",
      "Only after discussing it with other judges in the pool",
      "After the debaters agree with your decision",
    ],
    answer: 0,
    explanation: "Submit promptly so the tournament stays on schedule; long feedback can come after the ballot is in.",
  },
  {
    id: "conflicts",
    topic: "Conflicts",
    prompt: "You are assigned to judge a debater you coached privately last summer. What should you do?",
    options: [
      "Judge the round and try to be fair",
      "Tell the tab room you have a conflict before the round starts",
      "Ask the other team if they mind",
      "Judge it, but give the decision to the other team to be safe",
    ],
    answer: 1,
    explanation: "Tell the tab room about any conflict so they can reassign you.",
  },
  {
    id: "safety",
    topic: "Safety and equity",
    prompt: "A debater uses a slur toward their opponent during a speech. What is the right response?",
    options: [
      "Ignore it, since only arguments matter",
      "Address it under the tournament's equity policy and report it to the tab room",
      "Only mention it in your written comments",
      "Lower that debater's speaker points by one",
    ],
    answer: 1,
    explanation: "Follow the tournament's equity policy and involve the tab room; debaters' safety comes first.",
  },
  {
    id: "disclosure",
    topic: "Disclosure",
    prompt: "The tournament allows oral decisions. What makes a good reason for decision (RFD)?",
    options: [
      "A short verdict with no explanation",
      "An explanation of which arguments decided the round and why, with feedback both teams can use",
      "A list of everything each team said",
      "Your general opinion of each school's program",
    ],
    answer: 1,
    explanation: "A good RFD names the arguments that decided the round and why, so both teams learn from it.",
  },
  {
    id: "paradigm",
    topic: "Your paradigm",
    prompt: "What belongs in a judge paradigm?",
    options: [
      "Your judging experience and how you evaluate arguments, speed, theory and evidence",
      "Which teams you like and dislike",
      "Your contact information only",
      "Nothing; paradigms are optional and unhelpful",
    ],
    answer: 0,
    explanation: "A paradigm tells debaters how you evaluate rounds so they can adapt to you.",
  },
];

/** A judge's standing on the quiz, as `GET /api/judge-paradigms/me/certification` answers it. */
export interface CertificationStatus {
  /** Whether the judge has passed any version. */
  passed: boolean;
  /** Best score on the last attempt, out of `total`. */
  score: number | null;
  total: number | null;
  /** Version of the question set the last attempt was graded on. */
  version: number | null;
  attempts: number;
  /** ISO time of the first pass, or `null`. */
  certifiedAt: string | null;
  /** The account is verified as a Tabroom judge, so the certification shows in pairings. */
  shownInPairings: boolean;
}

/** One question's result on a graded attempt. */
export interface CertificationQuestionResult {
  id: string;
  correct: boolean;
  /** The right option index, sent back so the judge can learn from a miss. */
  answer: number;
  explanation: string;
}

/** `POST /api/judge-paradigms/me/certification`'s answer. */
export interface CertificationAttemptResult {
  status: CertificationStatus;
  score: number;
  total: number;
  passed: boolean;
  results: CertificationQuestionResult[];
}

/** A certified judge's qualification, as it rides along on a judge profile. */
export interface SiteCertification {
  label: string;
  score: number;
  total: number;
  version: number;
  certifiedAt: string;
}

/** Questions needed to pass out of `total`. */
export function passMark(total: number = CERTIFICATION_QUESTIONS.length): number {
  return Math.ceil((total * CERTIFICATION_PASS_PERCENT) / 100);
}

/** Grades `answers` (option index per question id) against the current question set. */
export function gradeCertification(answers: Record<string, number>): { score: number; total: number; passed: boolean; results: CertificationQuestionResult[] } {
  const results = CERTIFICATION_QUESTIONS.map((q) => ({ id: q.id, correct: answers[q.id] === q.answer, answer: q.answer, explanation: q.explanation }));
  const score = results.filter((r) => r.correct).length;
  const total = CERTIFICATION_QUESTIONS.length;
  return { score, total, passed: score >= passMark(total), results };
}

/** Checks a `POST /api/judge-paradigms/me/certification` body: `{ answers: { [questionId]: optionIndex } }`, every question answered. */
export function parseCertificationAnswers(body: unknown): { ok: true; value: Record<string, number> } | { ok: false; error: string } {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>).answers : undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Send { answers: { questionId: optionIndex } }." };
  const answers: Record<string, number> = {};
  for (const q of CERTIFICATION_QUESTIONS) {
    const value = (raw as Record<string, unknown>)[q.id];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= q.options.length) {
      return { ok: false, error: "Answer every question before submitting." };
    }
    answers[q.id] = value;
  }
  return { ok: true, value: answers };
}
