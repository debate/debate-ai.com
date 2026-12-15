/**
 * Classifier for categorizing lecture videos into educational topics
 */

/**
 * Every category {@link classifyLecture} can return, in the order a picker
 * should offer them — broadest first, then by side, then by skill.
 *
 * Exported so that anything letting a person *choose* a category (the
 * "miscategorized" video report, the admin metadata form) offers exactly the
 * set the classifier produces. A free-typed category silently creates a new
 * bucket in the library's category facets, which is how a single mistyped
 * label ends up as its own lecture shelf.
 */
export const LECTURE_CATEGORIES = [
  "Novice & Introductory",
  "Topic Lectures",
  "Affirmative Strategy",
  "Negative Strategy",
  "Critique / Critical Theory",
  "Counterplans & Theory",
  "Theory",
  "Topicality & Framework",
  "Disadvantages",
  "Impact Calculus & Evidence",
  "Speaking & Delivery",
  "Research & Flowing",
  "Public Forum",
  "LD Lectures",
  "Demo Debates",
  "Judge & Tournament Skills",
  "Philosophy & IR Theory",
  "Camp & Coaching Advice",
  "Documentaries & Culture",
  "WSD",
  "ACC",
  "Parli",
  "Congress",
  "Speech",
  "NSDA Speech",
  "Mock Trial",
  "Open Super Debates",
  "Miscellaneous",
] as const;

export type LectureCategory = (typeof LECTURE_CATEGORIES)[number];

/**
 * The shelf for lectures that fit no other category: the classifier's
 * fallback, the model's answer when nothing fits, and where a published
 * lecture with no category (or one this app doesn't know) is counted.
 */
export const MISCELLANEOUS_CATEGORY = "Miscellaneous" satisfies LectureCategory;

/**
 * Category labels still found on stored lectures that the classifier no longer
 * produces and a picker no longer offers: earlier names of today's categories
 * ("Critical Theory", "Topic Analysis"), the two topic series, round analyses
 * and awards. They are known shelves, so a lecture filed under one is not
 * "unsorted".
 */
export const LEGACY_LECTURE_CATEGORIES = [
  "Critical Theory",
  "Judge Skills",
  "Camp & Coaching",
  "Topic Analysis",
  "PF & LD Topic Analysis",
  "Policy Topic Lectures",
  "Round Analysis",
  "Awards",
  "Lincoln-Douglas",
] as const;

/**
 * How the model should file a lecture, shared by the queue's auto-detect and
 * the library autofill prompts so the two never drift apart.
 */
export const LECTURE_CATEGORY_GUIDANCE = `Category notes: "Congress" is for lectures about Congressional Debate (student congress): legislation and bill writing, presiding officer, precedence and recency, chamber speeches — not for a lecture about the US Congress as a policy topic. "Speech" is for individual events (original oratory, extemp, interp, OA/expos) — not debate rounds. "Open Super Debates" is for anything from the Super Debate channel or titled "Super Debate". "LD Lectures" is for Lincoln-Douglas event structure, values and criteria, and LD-specific strategy (not a shared topic analysis — those are Topic Lectures). "Theory" is for procedural theory (disclosure, conditionality, specs, international fiat) when the lecture is not mainly about a counterplan. "Counterplans & Theory" is for counterplans, permutations and CP competition. "Novice & Introductory" is only for true beginner debate overviews (what is debate, ABCs of debate, structure of a round) — not "intro to [disads/theory/K]". "Miscellaneous" is the fallback: use it when no other category clearly fits, rather than guessing.`;

/** Whether a label is one of the classifier's own categories. */
export function isLectureCategory(value: unknown): value is LectureCategory {
  return typeof value === "string" && (LECTURE_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Whether a title names parliamentary debate: "parli"/"parliamentary", or one
 * of its leagues and tournaments (NPDA, NPTE, APDA, NPDL, NPDI). Matched as
 * whole words so "parlay" or "parliament" (a British Parliament debate) stay
 * out.
 */
export const PARLI_TITLE = /\b(?:parli|parliamentary|NPDA|NPTE|APDA|NPDL|NPDI|WUDC)\b/i;

/**
 * The collection a debate *round* is filed under on top of its style, or
 * `null` for none. Rounds otherwise carry no category, but the ACC (Atlantic
 * Coast Conference) tournament's rounds belong on the `/videos/acc` shelf
 * beside the ACC lectures, so a title naming "ACC Debate Tournament" files
 * the round there while it keeps its style. Parliamentary rounds (see
 * {@link PARLI_TITLE}) file under the Parli shelf, `/videos/parli`, the same
 * way; congressional-debate rounds file under the Congress shelf,
 * `/videos/congress`. Competitive mock-trial rounds use style 10 on
 * `/videos/mock_trial` and do **not** take a lecture category — practice
 * lectures alone own `/lectures/mock_trial`.
 *
 * Open Super Debates ({@link isSuperDebateVideo}) win over every other
 * collection, rounds included.
 *
 * @param title - The video's title.
 * @param channel - The video's YouTube channel, when known.
 * @returns `"Open Super Debates"`, `"ACC"`, `"Congress"`, `"Parli"`, or `null` when the round belongs to no collection.
 */
export function classifyRoundCollection(title: string, channel?: string | null): LectureCategory | null {
  if (isSuperDebateVideo(title, channel)) return OPEN_SUPER_DEBATES_CATEGORY;
  if (/\bACC\s+Debate\s+Tournament\b/i.test(title)) return "ACC";
  if (/\bcongress\b/i.test(title)) return "Congress";
  if (PARLI_TITLE.test(title)) return "Parli";
  return null;
}

/**
 * The lecture category every video from the National Speech & Debate
 * Association's own YouTube channel is filed under, whatever its title says,
 * so the NSDA's lectures sit together as one shelf (`/lectures/nsda_speech`).
 */
export const NSDA_LECTURE_CATEGORY = "NSDA Speech" satisfies LectureCategory;

/**
 * Whether a YouTube channel is the NSDA's: its display name ("National Speech
 * & Debate Association") or its handle (`nsdaspeechanddebate`).
 */
export function isNsdaChannel(channel: string | null | undefined): boolean {
  if (!channel) return false;
  return /national\s+speech\s*(?:&|and)\s*debate\s+association|^@?nsda/i.test(channel.trim());
}

/**
 * The lecture category for mock-trial *practice* lectures (coaching, rules,
 * step-by-step), the "Mock Trial" shelf at `/lectures/mock_trial`. Competitive
 * courtroom rounds use style 10 on `/videos/mock_trial` instead — separate
 * shelves, not a dual shelf.
 */
export const MOCK_TRIAL_LECTURE_CATEGORY = "Mock Trial" satisfies LectureCategory;

/** Numeric debate style for competitive mock-trial rounds (AMTA courtroom footage). */
export const MOCK_TRIAL_STYLE = 10;

/**
 * Whether a YouTube channel is Mock Trial Masterclass: its display name or
 * its handle (`mocktrialmasterclass` / channel id `UCK0SDouUHlod9CIk43RfUhQ`).
 */
export function isMockTrialChannel(channel: string | null | undefined): boolean {
  if (!channel) return false;
  const trimmed = channel.trim();
  return (
    /mock\s*trial\s*masterclass/i.test(trimmed) ||
    /^@?mocktrialmasterclass$/i.test(trimmed) ||
    trimmed === "UCK0SDouUHlod9CIk43RfUhQ"
  );
}

/**
 * Whether a YouTube channel is the American Mock Trial Association (AMTA),
 * which publishes tournament courtroom recordings rather than coaching lectures.
 */
export function isAmtaChannel(channel: string | null | undefined): boolean {
  if (!channel) return false;
  return /american\s+mock\s+trial\s+association|\bAMTA\b/i.test(channel.trim());
}

/** Whether a title names mock trial as a whole-word phrase. */
export function isMockTrialTitle(title: string | null | undefined): boolean {
  return !!title && /\bmock\s+trial\b/i.test(title);
}

/**
 * Whether a video is a competitive mock-trial *round* (courtroom recording),
 * not a practice lecture. Matches AMTA One Last Time courtroom titles
 * (`OLT - R1 - Courtroom A`), "Final Round" from that series, and similar
 * tournament courtroom patterns. Ceremonies and coaching tips stay out.
 */
export function isMockTrialRound(
  title: string | null | undefined,
  channel?: string | null,
): boolean {
  if (!title) return false;
  if (/\bceremon/i.test(title)) return false;
  // AMTA One Last Time courtroom rounds: "OLT - R1 - Courtroom A"
  if (/\bOLT\s*-\s*R\d+\b/i.test(title) && /\bcourtroom\b/i.test(title)) return true;
  // "One Last Time - Final Round"
  if (/\bone\s+last\s+time\b/i.test(title) && /\bfinal\s+rounds?\b/i.test(title)) return true;
  // Generic mock-trial courtroom round recordings
  if (
    isMockTrialTitle(title) &&
    /\bcourtroom\b/i.test(title) &&
    /\b(?:R(?:ound\s*)?\d+|finals?|semifinals?|quarters?)\b/i.test(title)
  ) {
    return true;
  }
  // AMTA channel: elimination / prelim round titles that are not ceremonies
  if (
    isAmtaChannel(channel) &&
    /\b(?:finals?|semifinals?|quarterfinals?|quarters?|round\s*\d+|R\d+)\b/i.test(title)
  ) {
    return true;
  }
  return false;
}

/**
 * The lecture category for Congressional Debate lectures, the "Congress" shelf
 * at `/videos/congress`. Debate *rounds* of style 9 (Congress) sit on the same
 * shelf by style; this category is what a *lecture* (style null) is filed under.
 */
export const CONGRESS_LECTURE_CATEGORY = "Congress" satisfies LectureCategory;

/**
 * The lecture category every Super Debate video is filed under: the "Open
 * Super Debates" shelf (`/lectures/open_super_debates`).
 */
export const OPEN_SUPER_DEBATES_CATEGORY = "Open Super Debates" satisfies LectureCategory;

/**
 * Matches "Super Debate", "Super Debater(s)", "SuperDebate", "Super-Debate"
 * and "super_debate" in any case, in a title or a channel name or handle
 * (`@SuperDebate`).
 */
export const SUPER_DEBATE_PATTERN = /super[\s_-]*debate/i;

/** Whether a YouTube channel is the Super Debate(r) channel. */
export function isSuperDebateChannel(channel: string | null | undefined): boolean {
  return !!channel && SUPER_DEBATE_PATTERN.test(channel);
}

/** Whether a title names Super Debate, e.g. "Chicago Super Debate Night 1 Recap". */
export function isSuperDebateTitle(title: string | null | undefined): boolean {
  return !!title && SUPER_DEBATE_PATTERN.test(title);
}

/**
 * Whether a video belongs on the Open Super Debates shelf: it comes from the
 * Super Debate channel, or its title says "Super Debate".
 */
export function isSuperDebateVideo(title: string | null | undefined, channel?: string | null): boolean {
  return isSuperDebateChannel(channel) || isSuperDebateTitle(title);
}

/**
 * The lecture category a channel forces on its lectures, or `null` when the
 * title decides: the NSDA channel ({@link isNsdaChannel}), Mock Trial
 * Masterclass ({@link isMockTrialChannel}), and the Super Debate channel
 * ({@link isSuperDebateChannel}).
 */
export function lectureCategoryForChannel(channel: string | null | undefined): LectureCategory | null {
  if (isSuperDebateChannel(channel)) return OPEN_SUPER_DEBATES_CATEGORY;
  if (isNsdaChannel(channel)) return NSDA_LECTURE_CATEGORY;
  return isMockTrialChannel(channel) ? MOCK_TRIAL_LECTURE_CATEGORY : null;
}

/**
 * The lecture category a video's channel or title forces on it, or `null`
 * when the keyword classifier decides. Super Debate videos (see
 * {@link isSuperDebateVideo}), NSDA channel lectures, Mock Trial Masterclass
 * lectures, and titles that name mock trial are filed on their own shelves
 * whatever else the title or description says. Competitive mock-trial rounds
 * ({@link isMockTrialRound}) are never forced into lectures.
 */
export function forcedLectureCategory(title: string | null | undefined, channel?: string | null): LectureCategory | null {
  if (isSuperDebateTitle(title)) return OPEN_SUPER_DEBATES_CATEGORY;
  if (isMockTrialRound(title, channel)) return null;
  const fromChannel = lectureCategoryForChannel(channel);
  if (fromChannel) return fromChannel;
  return isMockTrialTitle(title) ? MOCK_TRIAL_LECTURE_CATEGORY : null;
}

/**
 * Phrases that name Congressional Debate (student congress) on their own, in a
 * title, description or channel name. Deliberately narrow: a lecture about the
 * US Congress as a policy topic ("Congress should reform the filibuster")
 * matches none of them.
 */
const CONGRESS_DEBATE_PHRASES: RegExp[] = [
  /\bcongressional\s+debate\b/i,
  /\bstudent\s+congress\b/i,
  /\b(?:hs|high\s+school|nsda|ncfl|tfa)\s+congress\b/i,
  /\bcongress\s+(?:debate|speech(?:es)?|rounds?|sessions?|chambers?|legislation|bills?|docket|tips|prelims?|finals?|semis?|rules|basics|101|po|presiding|coaching|event|workshop|camp)\b/i,
  /\b(?:presiding\s+officer|precedence\s+and\s+recency|points?\s+of\s+(?:order|personal\s+privilege)|authorship\s+speech|sponsorship\s+speech)\b/i,
];

/** The channel names that only film Congressional Debate, e.g. "Student Congress Coach". */
const CONGRESS_DEBATE_CHANNEL = /\bstudent\s+congress\b|\bcongressional\s+debate\b/i;

/**
 * Words that mark a lecture as Congressional Debate once "congress" is also
 * said: the specific ones (a docket, precedence and recency, a presiding
 * officer...) and the general ones (a bill, legislation) that a civics lecture
 * uses too, which therefore count only alongside a specific one.
 */
const CONGRESS_SPECIFIC_TERMS: RegExp[] = [
  /\bdockets?\b/i,
  /\bpresiding\s+officer\b/i,
  /\bprecedence\b/i,
  /\brecency\b/i,
  /\b(?:sponsorship|authorship)\b/i,
  /\bpoints?\s+of\s+order\b/i,
  /\bprevious\s+question\b/i,
  /\bchamber\b/i,
  /\bparliamentarian\b/i,
];
const CONGRESS_GENERAL_TERMS: RegExp[] = [/\bbills?\b/i, /\blegislation\b/i, /\bamendments?\b/i];

/**
 * Whether a lecture is about Congressional Debate (student congress), read
 * conservatively from its title, description and channel:
 *
 * - a phrase that names the event outright ("Congressional Debate",
 *   "Student Congress", "Congress speech", "presiding officer", "precedence
 *   and recency"...) in the title or description, or a channel named for it;
 * - or "congress" together with two of its specific terms, or one specific
 *   term and a general one (a bill, legislation), e.g. a description reading
 *   "how to write a bill, sponsor it and win the docket in Congress".
 *
 * A US Congress policy-topic lecture ("Congress and the filibuster", "How a
 * bill becomes law") does not match. "American Congressional" (ACC) lectures
 * are filed by the ACC rule ahead of this one.
 */
export function isCongressDebateLecture(
  title: string | null | undefined,
  description?: string | null,
  channel?: string | null,
): boolean {
  if (channel && CONGRESS_DEBATE_CHANNEL.test(channel)) return true;
  const text = `${title ?? ""}\n${description ?? ""}`;
  if (CONGRESS_DEBATE_PHRASES.some((phrase) => phrase.test(text))) return true;
  if (!/\bcongress(?:ional)?\b/i.test(text)) return false;
  const specific = CONGRESS_SPECIFIC_TERMS.filter((term) => term.test(text)).length;
  const general = CONGRESS_GENERAL_TERMS.filter((term) => term.test(text)).length;
  return specific >= 2 || (specific >= 1 && general >= 1);
}

/**
 * The shelf a lecture's title, description and channel decide by rule alone:
 * {@link forcedLectureCategory} (Super Debate, NSDA, Mock Trial), else
 * "Congress" for a Congressional Debate lecture
 * ({@link isCongressDebateLecture}), else `null` when the keyword classifier
 * or the model decides.
 */
export function ruleLectureCategory(
  title: string | null | undefined,
  description?: string | null,
  channel?: string | null,
): LectureCategory | null {
  const forced = forcedLectureCategory(title, channel);
  if (forced) return forced;
  return isCongressDebateLecture(title, description, channel) ? CONGRESS_LECTURE_CATEGORY : null;
}

/**
 * Policy / camp topic-literature titles that rarely say "topic analysis" but
 * are still topic lectures (space militarization series, hegemony, federalism
 * overviews, and similar). Matched on the title alone so a random mention in a
 * long description does not steal a strategy lecture.
 */
const TOPIC_LITERATURE_TITLE =
  /\b(?:space(?:\s+and)?\s+(?:militarization|politics|energy)|moon\s+and\s+mars|international\s+law(?:\s+and\s+space)?|federalism(?:\s+and\s+transportation)?|transportation\s+infrastructure|global\s+warming(?:\s+and\s+transportation)?|hegemony|economic\s+engagement|arms\s+sales|water\s+resources|immigration|inequality|nato\s+topic|healthcare\s+topic|single\s+payer|de[\s-]?extinction|cuba\s+lecture|venezuela|mexico\s+lecture|aliens\s+pt|topic\s+criticisms|topic\s+meeting|fracking|oil\s+mini|marijuana\s+debate|wiretapping|college\s+education\s+debate|settler\s+colonial)\b/i;

/**
 * Individual-event / speech titles (oratory, extemp, interp, OA), filed on the
 * Speech shelf rather than Novice when a title says "intro to OO".
 */
const SPEECH_EVENT_TITLE =
  /\b(?:original\s+oratory|\boratory\b|extemp(?:oraneous)?|humorous\s+interp|dramatic\s+interp|duo\s+interp|program\s+oral|informative\s+speaking|impromptu|declamation|poetry\s+interp|prose\s+interp|individual\s+events?|original\s+advocacy|\bexpos\b|\bwhat is oo\b|\bwhat is oa\b|\bwhat is expos\b)\b/i;

/**
 * True beginner debate overviews only. Deliberately narrower than a bare
 * "intro" / "what is" match so "Intro to DAs" or "Introduction to Theory"
 * land on Disadvantages / Theory instead of flooding Novice & Introductory.
 */
const NOVICE_INTRO_TITLE =
  /\b(?:intro(?:duction)? to (?:policy |ld |lincoln[\s-]?douglas |public forum |pf )?debate|beginner(?:s)?(?:'s)?(?: guide)?|novice(?:s)?(?:\s+(?:lab|debate|policy|ld|pf|info))?|basics of debate|abc.?s of(?:\s+debate)?|getting started(?: with debate)?|what is (?:a |policy |ld |pf )?debate|how to debate(?!\s+process)|debating in college|structure of a (?:policy )?debate|debate\s*101|why debate\??)\b/i;

/**
 * Stage / elim words that mark a tournament round title. Includes both
 * "octafinals" and the common "octofinals" spelling, plus runoffs and double
 * octos — Lily Severson / Victory Briefs titles use all of these.
 */
const ROUND_STAGE =
  /\b(?:round|rr|finals?|semis?|octos?|quarters?|doubles?|triples?|prelims?|r\d+|octa?finals?|quarterfinals?|semifinals?|runoffs?|double\s*octos?|double\s*octa?finals?|doubleocta?finals?)\b/i;

/** Two teams facing each other in a title (`vs`, `v`, `v.`). */
const ROUND_VS = /\b(?:vs\.?|v\.?)\b/i;

/**
 * Commentary / lesson titles that name a round without *being* the round.
 * Matched before the round heuristics so "Round Analysis … Finals A vs B"
 * stays on a lecture shelf.
 */
const NOT_THE_ROUND =
  /\b(?:round analysis|analysis fridays|analysis request|infographic|lesson\b|presentation\b)\b/i;

/**
 * Tournament round recordings that were filed as lectures: two teams with a
 * round/elim stage, Ivy Street / Round Robin series, CEDA/NDT elims, and
 * `YYYY Tournament: School XX vs School YY` college titles. Used by the
 * reclassify paths to promote them into Rounds (set `style`) rather than
 * another lecture shelf.
 */
export function looksLikeTournamentRoundTitle(title: string): boolean {
  const t = title.trim();
  if (!t) return false;
  if (NOT_THE_ROUND.test(t)) return false;
  if (/\b(ivy street|street rr|round robin)\b/i.test(t)) return true;
  const vs = ROUND_VS.test(t);
  if (vs && ROUND_STAGE.test(t)) return true;
  if (/\b(ceda|ndt|wudc)\b/i.test(t) && ROUND_STAGE.test(t)) return true;
  // `2026 Harvard: Iowa EW vs Northwestern CY` — year + tournament + team codes.
  if (/^\d{4}\b/.test(t) && vs && /\b[A-Z]{1,4}\b.*\b(?:vs\.?|v\.?)\b.*\b[A-Z]{1,4}\b/.test(t)) {
    return true;
  }
  // `Greenhill RR: Sacred Heart AT v Clements RG` / `Valley: Evanston EW v Bronx ID`.
  if (vs && /^[A-Za-z][^:]{0,48}:\s+\S/.test(t) && /\b[A-Z]{1,4}\s+v(?:s\.?)?\s+/.test(t)) {
    return true;
  }
  return false;
}

/**
 * Critical / continental authors and lit that camp K lectures name without
 * saying "kritik".
 */
const CRITICAL_LIT =
  /\b(?:wilderson|afropessim(?:ism)?|baudrillard|foucault|deleuze|spanos|said(?:'s)?\s+orientalism|orientalism|settler\s+colonial|queer\s+theory|disidentification|fem(?:inist)?\s*ir|d\s*&\s*g|critical\s+debate|anti-?blackness|cap\s*k|security\s*k)\b/i;

/**
 * Files a lecture on a shelf from its title and description. When the title
 * or channel forces a shelf ({@link forcedLectureCategory}), that wins over
 * the keywords.
 */
export function classifyLecture(title: string, description: string, channel?: string | null): string {
  const forced = forcedLectureCategory(title, channel);
  if (forced) return forced;
  const t = title.toLowerCase();
  const d = (description || "").toLowerCase();
  const both = t + " " + d;

  // Format collections, decided by the title alone and ahead of every skill
  // shelf: a "WSD Rebuttals" lecture belongs with the World Schools videos,
  // not under Speaking & Delivery. Matched as whole words so "accent" or
  // "access" never lands in ACC.
  if (/\bWSD\b|\bworld\s*schools?\b/i.test(title)) return "WSD";
  if (/\bACC\b|\bamerican\s+congressional\b/i.test(title)) return "ACC";
  if (isCongressDebateLecture(title, description, channel)) return "Congress";
  if (PARLI_TITLE.test(title)) return "Parli";
  if (isMockTrialTitle(title)) return MOCK_TRIAL_LECTURE_CATEGORY;
  if (SPEECH_EVENT_TITLE.test(title) || SPEECH_EVENT_TITLE.test(both)) return "Speech";

  // Topic Lectures — explicit topic analysis, plus camp topic-literature series.
  if (
    /topic\s*(analysis|analyses|lecture|breakdown|overview|discussion|webinar|criticisms?|meeting)/i.test(
      title,
    )
  )
    return "Topic Lectures";
  if (/\btopic\b/i.test(title) && /\b(prep|strategy|file|guide)\b/i.test(title))
    return "Topic Lectures";
  if (/\bresolved:\b/i.test(title) || TOPIC_LITERATURE_TITLE.test(title))
    return "Topic Lectures";

  // Affirmative Strategy
  if (
    /\b(1ac|2ac|1ar|aff strategy|aff case|affirmative|case writing|writing\s+(?:debate\s+)?cases?|contention|constructing a contention|conceptualizing aff|being 2a|1nr offense)\b/i.test(
      both,
    )
  )
    return "Affirmative Strategy";

  // Negative Strategy
  if (
    /\b(neg strategy|negative|2nr|1nr|2nc|1nc|neg prep|block writing|case neg|on offensive args|offense q\s*&\s*a|offense[/-]?defense)\b/i.test(
      both,
    )
  )
    return "Negative Strategy";

  // Critique / Critical Theory
  if (
    /\b(kritik|critique|\bk\b|critical theory|perms?\s+on\s+the\s+k|against the k)\b/i.test(both) ||
    CRITICAL_LIT.test(both)
  )
    return "Critique / Critical Theory";

  // Theory (procedurals) — ahead of Counterplans so bare "theory" is not a CP.
  if (
    /\b(theory group|disclosure|conditionality|condo\b|specs?\b|international fiat|procedural(?:s)?|theory lecture|theory debate|intro(?:duction)? to theory)\b/i.test(
      both,
    )
  )
    return "Theory";

  // Counterplans & Theory — CP-focused (and perms / competition around CPs).
  if (
    /\b(counterplan|cp\b|competition|solvency advocate|perm(?:utation)?s?|process cp|advantage counterplan|pic\b|funding mechanisms|intro(?:duction)? to (?:plans? and )?cps?)\b/i.test(
      both,
    )
  )
    return "Counterplans & Theory";

  // Topicality & Framework
  if (
    /\b(topicality|framework|ethics framework|t vs|fairness|fiat|plan text|reasonability|answering\s+fw)\b/i.test(
      both,
    )
  )
    return "Topicality & Framework";

  // Disadvantages
  if (
    /\b(disadvantage|disad|politics da|\bda\b|\bdas\b|risk analysis|elections da|economy da|link comparison|intro(?:duction)? to das?|extending a da)\b/i.test(
      both,
    )
  )
    return "Disadvantages";

  // Impact Calculus & Evidence
  if (
    /\b(impact|magnitude|probability|timeframe|evidence comparison|risk assessment|weighing|meta.?weighing|extinction scenarios)\b/i.test(
      both,
    )
  )
    return "Impact Calculus & Evidence";

  // Speaking & Delivery (includes CX / rebuttal technique)
  if (
    /\b(speaking|delivery|speaker|vocal|roadmap|cx technique|persuasi|presentation|crossfire|cross[-\s]?exam(?:ination)?s?|refutation|proposition (?:opening|closing)|opposition (?:opening|closing|rebuttal)|superior debate skills|signposting|partner communication)\b/i.test(
      both,
    )
  )
    return "Speaking & Delivery";

  // Research & Flowing
  if (
    /\b(research|flowing|flow|card cutting|verbatim|paperless|evidence|flash drive|opencaselist|debate wiki)\b/i.test(
      both,
    )
  )
    return "Research & Flowing";

  // Public Forum
  if (
    /\b(public forum|pf\b|summary speech|final focus|rebuttal strategy)\b/i.test(
      both,
    )
  )
    return "Public Forum";

  // LD Lectures — event-specific, after topic analysis and PF so shared
  // "LD topic analysis" stays under Topic Lectures / Public Forum rules above.
  if (/\b(lincoln[-\s]?douglas|\bld\b|values?\s+as\s+support|value premise|criterion|metaethics|phil(?:osophy)? in ld)\b/i.test(both))
    return "LD Lectures";

  // Demo Debates
  if (/\b(demo|demonstration|sample|example|model|public debate|this house)\b/i.test(title))
    return "Demo Debates";

  // Judge & Tournament Skills
  if (
    /\b(judge|tournament|prefs|post.?round|mental|preparing for tournament|adapting to your judge|registration|awards ceremony|coaches?\s+conference)\b/i.test(
      both,
    )
  )
    return "Judge & Tournament Skills";

  // Philosophy & IR Theory
  if (
    /\b(philosophy|kant|ir theory|political economy|critical ir|environmental theory|meta-?ethics|ontology|hegel|rawls|deontology|consequentialism|values?\s+as\s+support|mindfulness)\b/i.test(
      both,
    )
  )
    return "Philosophy & IR Theory";

  // Camp & Coaching Advice
  if (
    /\b(camp|institute|lab|workshop|seminar|coaching|team leadership|mgw\d*|mean green|elective|debate-?a-?palooza|afterlab|sdi\s+\d{4}|ddi\s+\d{4}|gddi|gds\s+\d{4}|ndf\s+|opening packet|insights in instruction)\b/i.test(
      both,
    )
  )
    return "Camp & Coaching Advice";

  // Documentaries & Culture
  if (
    /\b(documentary|anti.?blackness|panel|community|humor|culture|interview|podcast|commentary|recap|reaction|highlight video|montage|promo|comedy lecture|champion v\.?\s*chumpion|devotional|trailer|watchmen|spotlight on)\b/i.test(
      both,
    )
  )
    return "Documentaries & Culture";

  // Novice & Introductory — after skill shelves so "Intro to DAs" / "Intro to
  // Theory" file on Disadvantages / Theory instead of this catch-all.
  if (NOVICE_INTRO_TITLE.test(title) || /\babc.?s of\b/i.test(title))
    return "Novice & Introductory";

  // Fallback: check for "DebateDrills Academy" pattern
  if (/DebateDrills Academy/i.test(title)) return "Affirmative Strategy";

  // Strategy catch-all
  if (
    /\b(strategy|strat|tactic|technique|approach|conceptualiz|turning the round|q\s*&\s*a)\b/i.test(
      title,
    )
  )
    return "Affirmative Strategy";

  return MISCELLANEOUS_CATEGORY;
}
