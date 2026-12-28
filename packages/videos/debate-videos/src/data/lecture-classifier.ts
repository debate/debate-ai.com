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
  "PF Topic Lectures",
  "LD Topic Lectures",
  "Policy Topic Lectures",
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
  "Big Questions",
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
  "Original Oratory",
  "Extemporaneous",
  "Interpretation",
  "Informative Speaking",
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
  "Round Analysis",
  "Awards",
  "Lincoln-Douglas",
] as const;

/**
 * How the model should file a lecture, shared by the queue's auto-detect and
 * the library autofill prompts so the two never drift apart.
 */
export const LECTURE_CATEGORY_GUIDANCE = `Category notes: "Congress" is for lectures about Congressional Debate (student congress): legislation and bill writing, presiding officer, precedence and recency, chamber speeches — not for a lecture about the US Congress as a policy topic. "Parli" is for Parliamentary Debate lectures (prep, lay debate, speech structure, NPDA/APDA/NPDL coaching) — recorded parliamentary rounds use style "parli" instead. "Original Oratory", "Extemporaneous" (Extemp lectures, drills, tips, outlines, breakdowns and speech analyses — not competition rounds), "Interpretation" and "Informative Speaking" are the speech-event shelves; "Speech" is the residual for individual events that name no specific event. "NSDA Speech" is residual National Speech & Debate Association org content (tips, judge training, promo) — not every NSDA upload. "PF Topic Lectures", "LD Topic Lectures" and "Policy Topic Lectures" are format-specific topic analyses; "Topic Lectures" is shared/camp topic literature with no format tag. "Big Questions" is Big Questions debate. "Open Super Debates" is for anything from the Super Debate channel or titled "Super Debate". "LD Lectures" is for Lincoln-Douglas event structure, values and criteria, and LD-specific strategy (not a topic analysis). "Theory" is for procedural theory (disclosure, conditionality, specs, international fiat) when the lecture is not mainly about a counterplan. "Counterplans & Theory" is for counterplans, permutations and CP competition. "Novice & Introductory" is only for true beginner debate overviews (what is debate, ABCs of debate, structure of a round) — not "intro to [disads/theory/K]". "Miscellaneous" is the fallback: use it when no other category clearly fits, rather than guessing.`;

/** Whether a label is one of the classifier's own categories. */
export function isLectureCategory(value: unknown): value is LectureCategory {
  return typeof value === "string" && (LECTURE_CATEGORIES as readonly string[]).includes(value);
}

/**
 * The lecture category for Parliamentary Debate *lectures* (prep, lay debate,
 * speech structure, strategy, NPDA/APDA/NPDL coaching), the "Parli" shelf at
 * `/lectures/parli`. Recorded parliamentary rounds use style 8 on
 * `/videos/parli` instead — separate shelves, not a dual shelf.
 */
export const PARLI_LECTURE_CATEGORY = "Parli" satisfies LectureCategory;

/** Numeric debate style for recorded Parliamentary Debate rounds. */
export const PARLI_STYLE = 8;

/**
 * Whether a title names parliamentary debate: "parli"/"parliamentary", or one
 * of its leagues and tournaments (NPDA, NPTE, APDA, NPDL, NPDI). Matched as
 * whole words so "parlay" or "parliament" (a British Parliament debate) stay
 * out.
 */
export const PARLI_TITLE = /\b(?:parli|parliamentary|NPDA|NPTE|APDA|NPDL|NPDI|WUDC)\b/i;

/**
 * Whether a YouTube channel is Outreach Debate (whose Parliamentary camp
 * playlists include lectures titled without "Parliamentary", e.g.
 * "Lay Debate Lecture | Aarav Motivala").
 */
export function isOutreachDebateChannel(channel: string | null | undefined): boolean {
  if (!channel) return false;
  return /^@?outreach\s*debate$/i.test(channel.trim());
}

/**
 * Instructional / lecture phrasing in a title that marks a video as a lecture
 * rather than a recorded debate round — even when it mentions a debate format
 * or round word (e.g. "Prepping in Parliamentary Debate | Siona Belawat",
 * "Introduction to Speeches in Parliamentary Debate | Siona Belawat",
 * "Structure of Parliamentary Debate | Siona Belawat",
 * "Lay Debate Lecture | Aarav Motivala", "Lay Debate Lecture | Sudeep Vattikuti").
 */
export const INSTRUCTIONAL_LECTURE_TITLE =
  /\b(?:lectures?|webinars?|tutorials?|how\s+to|guides?|tips?|advice|discusses|discussing|instructional|lessons?|workshops?|seminars?|crash\s+course|explainer|explained|coaching|drills?|prepping\s+(?:in|for)|prep\s+(?:in|for)\s+(?:parli|parliamentary)|intro(?:duction)?\s+to\b|structure\s+of\b|overview\s+of\b|basics\s+of\b|fundamentals\s+of\b|lay\s+debate\b)\b|^(?:giving|teaching|learning|understanding|mastering|explaining|how|weighing|prepping|preparing|introducing|introduction|intro|structure|overview|basics|fundamentals|what\s+is|speeches\s+in|speaking\s+in|flowing\s+in|refutation\s+in|rebuttals?\s+in)\b/i;

/**
 * Outreach Debate Parliamentary lecture titles that omit "Parliamentary" /
 * "Parli" (e.g. "Lay Debate Lecture | Aarav Motivala",
 * "Lay Debate Lecture | Sudeep Vattikuti").
 */
const PARLI_LAY_DEBATE_LECTURE_TITLE =
  /\blay\s+debate\s+lecture\b[^|｜-]*[|｜-]\s*(?:aarav\s+motivala|sudeep\s+vattikuti)\b/i;

/** Non-Parli debate or speech formats explicitly named in a title. */
const NON_PARLI_FORMAT_TITLE =
  /\b(?:public\s+forum|\bpf\b|lincoln[-\s]?douglas|\bld\b|policy\s+debate|\bcx\b|\bndt\b|\bceda\b|\bwsd\b|world\s*schools?|congressional\s+debate|student\s+congress|\bacc\b|mock\s+trial|big\s+questions|original\s+oratory|extemp(?:oraneous)?|informative\s+speaking|humorous\s+interp|dramatic\s+interp|duo\s+interp)\b/i;

/** Description phrases that unambiguously identify a Parliamentary Debate lecture. */
const PARLI_LECTURE_DESCRIPTION =
  /\b(?:parliamentary\s+debate|parli\s+(?:debate|lecture|camp|curriculum|workshop|prep|round\s+structure)|npda|npte|apda|npdl|npdi)\b/i;

/**
 * The collection a debate *round* is filed under on top of its style, or
 * `null` for none. Rounds otherwise carry no category, but the ACC (Atlantic
 * Coast Conference) tournament's rounds belong on the `/videos/acc` shelf
 * beside the ACC lectures, so a title naming "ACC Debate Tournament" files
 * the round there while it keeps its style. Congressional-debate rounds file
 * under the Congress shelf, `/videos/congress`. Parliamentary debate rounds
 * use style 8 on `/videos/parli` and do **not** take a lecture category —
 * Parli lectures alone own `/lectures/parli`. Competitive mock-trial rounds
 * use style 10 on `/videos/mock_trial` and do **not** take a lecture category
 * — practice lectures alone own `/lectures/mock_trial`.
 *
 * Open Super Debates ({@link isSuperDebateVideo}) win over every other
 * collection, rounds included.
 *
 * @param title - The video's title.
 * @param channel - The video's YouTube channel, when known.
 * @returns `"Open Super Debates"`, `"ACC"`, `"Congress"`, or `null` when the round belongs to no collection.
 */
export function classifyRoundCollection(title: string, channel?: string | null): LectureCategory | null {
  if (isSuperDebateVideo(title, channel)) return OPEN_SUPER_DEBATES_CATEGORY;
  if (/\bACC\s+Debate\s+Tournament\b/i.test(title)) return "ACC";
  if (/\bcongress\b/i.test(title)) return "Congress";
  return null;
}

/**
 * Residual shelf for National Speech & Debate Association org content that
 * does not match a more specific speech-event, format or skill shelf
 * (`/lectures/nsda_speech`). NSDA uploads are classified by title first;
 * only unmatched ones land here.
 */
export const NSDA_LECTURE_CATEGORY = "NSDA Speech" satisfies LectureCategory;

/** Format-specific topic-analysis shelves under Topics & ideas. */
export const PF_TOPIC_LECTURE_CATEGORY = "PF Topic Lectures" satisfies LectureCategory;
export const LD_TOPIC_LECTURE_CATEGORY = "LD Topic Lectures" satisfies LectureCategory;
export const POLICY_TOPIC_LECTURE_CATEGORY = "Policy Topic Lectures" satisfies LectureCategory;
export const TOPIC_LECTURE_CATEGORY = "Topic Lectures" satisfies LectureCategory;

/** Speech-event shelves under Speech events. */
export const ORIGINAL_ORATORY_CATEGORY = "Original Oratory" satisfies LectureCategory;
export const EXTEMPORANEOUS_CATEGORY = "Extemporaneous" satisfies LectureCategory;
export const INTERPRETATION_CATEGORY = "Interpretation" satisfies LectureCategory;
export const INFORMATIVE_SPEAKING_CATEGORY = "Informative Speaking" satisfies LectureCategory;
export const BIG_QUESTIONS_CATEGORY = "Big Questions" satisfies LectureCategory;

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

/** Numeric debate style for competitive Extemporaneous Speaking rounds. */
export const EXTEMP_STYLE = 11;

/**
 * Matches Extemporaneous Speaking in a title: "Extemp", "Extemporaneous", or
 * "USX". Deliberately excludes "Extemping" (word boundary) and bare "IX"
 * (Roman numeral nine, e.g. "Title IX").
 */
const EXTEMP_EVENT_TITLE = /\b(?:extemp(?:oraneous)?|usx)\b/i;

/**
 * Tournament room titles that abbreviate International / Foreign / Domestic
 * Extemp as a code directly before a round stage: `"IX Semi 1 - Room 7501"`,
 * `"2024 NSDA IX Finals"`, `"FX Finals"`, `"DX Quarterfinals"`.
 */
const EXTEMP_ABBREV_ROUND_TITLE =
  /(?:^|\b(?:nsda|toc|niets?|nationals?|state|(?:19|20)\d{2})\s+)(?:IX|FX|DX)\s+(?:semi(?:final)?s?|semi\s*\d+|quarter(?:final)?s?|quarters?|octa?finals?|octos?|octas?|finals?|round\s*robin|round\s*\d+|r\d+)\b/i;

/**
 * Title cues that mark an Extemp video as a lecture, drill, tutorial,
 * breakdown, analysis, interview, or ceremony rather than a competition
 * round — even when the title also mentions "Finals", "Final Round", or
 * "Nationals".
 */
const EXTEMP_NOT_ROUND_TITLE =
  /\b(?:analysis|analyses|breakdown|breaks?\s+down|review|recap|commentary|interview|ceremon(?:y|ies)|awards?\s+ceremon|lecture|webinar|tutorial|how\s+to|guide|tips?|advice|primer|crash\s+course|drills?|practice|demo|demonstration|sample|example|model|lesson|workshop|seminar|class|academy|camp|lab|coaching|curriculum|intro(?:duction)?|basics|101|102|201|mastering|developing|structuring|researching|crafting|adapting|handling|soft\s+skills|substructure|outline|what\s+is|think\s+fast|strateg(?:y|ies)|prep(?:ping|aration)?|q\s*&\s*a|walkthrough|highlights?|promo|trailer|panel|podcast|spotlight|message\s+from|coaches?\s+conference|explained|explainer)\b/i;

/** Description phrases that mark an upload as instructional or an analysis. */
const EXTEMP_NOT_ROUND_DESCRIPTION =
  /\b(?:instructional|tutorial|this\s+is\s+an\s+analysis|this\s+video\s+(?:is\s+an\s+analysis|teaches|explains|demonstrates|shows\s+how|discusses))\b/i;

/**
 * Competition-round indicators in an Extemp title: elim/prelim round stages,
 * finalist/placement recordings, President's Bowl, or NSDA Nationals year
 * recordings (`Nationals 2017 - Olivia Shoemaker - International Extemp`).
 * Requires `Nationals <YYYY>` rather than bare "National" so `"Adapting from
 * Local to National Circuit Extemp"` stays a lecture.
 */
const EXTEMP_ROUND_INDICATOR =
  /\b(?:finals?|final\s+rounds?|semifinals?|semis?|semi\s*\d+|quarterfinals?|quarters?|octa?finals?|octos?|octas?|doubles?|triples?|round\s*robin|round\s*\d+|r\d+|finalists?|(?:1st|2nd|3rd|4th|5th|6th)\s+place|president'?s\s+bowl|nationals\s+(?:19|20)\d{2})\b/i;

/**
 * Whether a title names Extemporaneous Speaking as its event (title only,
 * never channel description boilerplate).
 */
export function isExtempTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  return EXTEMP_EVENT_TITLE.test(trimmed) || EXTEMP_ABBREV_ROUND_TITLE.test(trimmed);
}

/**
 * Whether a video is a competitive Extemporaneous Speaking *round* recording,
 * not an Extemp lecture, drill, tutorial, breakdown, analysis, or interview.
 * Matches only on the title (never channel description boilerplate), and
 * rejects instructional / commentary cues first.
 */
export function isExtempRound(
  title: string | null | undefined,
  description?: string | null,
  _channel?: string | null,
): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  if (!trimmed) return false;
  if (EXTEMP_NOT_ROUND_TITLE.test(trimmed)) return false;
  if (description && EXTEMP_NOT_ROUND_DESCRIPTION.test(description)) return false;
  if (EXTEMP_ABBREV_ROUND_TITLE.test(trimmed)) return true;
  return EXTEMP_EVENT_TITLE.test(trimmed) && EXTEMP_ROUND_INDICATOR.test(trimmed);
}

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
 * title decides: Mock Trial Masterclass ({@link isMockTrialChannel}) and the
 * Super Debate channel ({@link isSuperDebateChannel}). The NSDA channel no
 * longer forces a shelf — its uploads are classified by title, with
 * {@link NSDA_LECTURE_CATEGORY} as the residual when nothing else fits.
 */
export function lectureCategoryForChannel(channel: string | null | undefined): LectureCategory | null {
  if (isSuperDebateChannel(channel)) return OPEN_SUPER_DEBATES_CATEGORY;
  return isMockTrialChannel(channel) ? MOCK_TRIAL_LECTURE_CATEGORY : null;
}

/**
 * The lecture category a video's channel or title forces on it, or `null`
 * when the keyword classifier decides. Super Debate videos (see
 * {@link isSuperDebateVideo}), Mock Trial Masterclass lectures, and titles
 * that name mock trial are filed on their own shelves whatever else the
 * title or description says. Competitive mock-trial rounds
 * ({@link isMockTrialRound}) are never forced into lectures. NSDA channel
 * videos are not forced — see {@link classifyLecture}.
 */
export function forcedLectureCategory(title: string | null | undefined, channel?: string | null): LectureCategory | null {
  if (isSuperDebateTitle(title)) return OPEN_SUPER_DEBATES_CATEGORY;
  if (isMockTrialRound(title, channel)) return null;
  if (isExtempRound(title, undefined, channel)) return null;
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
 * {@link forcedLectureCategory} (Super Debate, Mock Trial), else "Congress"
 * for a Congressional Debate lecture ({@link isCongressDebateLecture}), else
 * for the NSDA channel a full {@link classifyLecture} pass (speech-event /
 * format / residual NSDA Speech), else `null` when the model or a queued
 * category decides.
 */
export function ruleLectureCategory(
  title: string | null | undefined,
  description?: string | null,
  channel?: string | null,
): LectureCategory | null {
  if (isExtempRound(title, description, channel)) return null;
  const forced = forcedLectureCategory(title, channel);
  if (forced) return forced;
  if (isExtempTitle(title)) return EXTEMPORANEOUS_CATEGORY;
  if (isCongressDebateLecture(title, description, channel)) return CONGRESS_LECTURE_CATEGORY;
  if (isNsdaChannel(channel)) {
    const classified = classifyLecture(title ?? "", description ?? "", channel);
    return isLectureCategory(classified) ? classified : NSDA_LECTURE_CATEGORY;
  }
  return null;
}

/**
 * Policy / camp topic-literature titles that rarely say "topic analysis" but
 * are still Policy Topic Lectures (space militarization series, hegemony,
 * federalism overviews, Arctic / IP / health insurance series, and similar).
 * Matched on the title alone so a random mention in a long description does
 * not steal a strategy lecture.
 */
const TOPIC_LITERATURE_TITLE =
  /\b(?:space(?:\s+and)?\s+(?:militarization|politics|energy)|moon\s+and\s+mars|international\s+law(?:\s+and\s+space)?|federalism(?:\s+and\s+transportation)?|transportation\s+infrastructure|global\s+warming(?:\s+and\s+transportation)?|hegemony|economic\s+engagement|arms\s+sales|water\s+resources|immigration|inequality|nato\s+topic|healthcare\s+topic|single\s+payer|de[\s-]?extinction|cuba\s+lecture|venezuela|mexico\s+lecture|aliens\s+pt|topic\s+criticisms|topic\s+meeting|fracking|oil\s+mini|marijuana\s+debate|wiretapping|college\s+education\s+debate|settler\s+colonial|arctic\s+topic|intellectual\s+property|national\s+health\s+insurance|economic\s+inequality|protection\s+of\s+water|china\s+topic|introduction to nato)\b/i;

/** Explicit topic-analysis phrasing in a title. */
const TOPIC_ANALYSIS_TITLE =
  /topic\s*(analysis|analyses|lecture|breakdown|overview|discussion|webinar|criticisms?|meeting)|\bresolved:\b|\btopic\b.*\b(prep|strategy|file|guide)\b|\b(prep|strategy|file|guide)\b.*\btopic\b/i;

/** Format tags that split a topic analysis onto a format-specific shelf. */
const PF_FORMAT_TITLE = /\b(?:public\s+forum|\bpf\b)\b/i;
const LD_FORMAT_TITLE = /\b(?:lincoln[-\s]?douglas|\bld\b)\b/i;
const POLICY_FORMAT_TITLE = /\b(?:policy\s+debate|\bpolicy\b|\bcx\b)\b/i;

/**
 * Speech-event title patterns. Matched before the residual "Speech" shelf so
 * "Intro to OO" lands on Original Oratory rather than Novice.
 */
const ORIGINAL_ORATORY_TITLE =
  /\b(?:original\s+oratory|\boratory\b|\bwhat is oo\b)\b/i;
const INFORMATIVE_SPEAKING_TITLE =
  /\b(?:informative(?:\s+speaking)?|original\s+advocacy|\bexpos\b|expository(?:\s+speaking)?|\bwhat is oa\b|\bwhat is expos\b)\b/i;
const INTERPRETATION_TITLE =
  /\b(?:humorous\s+interp|dramatic\s+interp|duo\s+interp|program\s+oral|\bpoi\b|poetry(?:\s+interp)?|prose(?:\s+(?:interp|reading))?|storytelling|spoken[-\s]?word|interpretation|\binterp\b)\b/i;
const SPEECH_EVENT_TITLE =
  /\b(?:impromptu|declamation|individual\s+events?)\b/i;
const BIG_QUESTIONS_TITLE = /\bbig\s+questions\b/i;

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
 * Matched before the round heuristics so "Round Analysis … Finals A vs B" or
 * instructional lectures naming a round stay on a lecture shelf.
 */
const NOT_THE_ROUND =
  /\b(?:round analysis|analysis fridays|analysis request|infographic|lessons?\b|presentation\b)\b/i;

/**
 * Whether a title looks like a recorded Parliamentary Debate *round* (team
 * matchup or tournament elimination/prelim round without instructional/lecture
 * markers), rather than a Parli lecture.
 */
export function isParliRoundTitle(title: string | null | undefined, description = ""): boolean {
  if (!title) return false;
  const t = title.trim();
  if (!t || !PARLI_TITLE.test(t)) return false;
  if (INSTRUCTIONAL_LECTURE_TITLE.test(t) || NOT_THE_ROUND.test(t)) return false;
  if (/\b(?:practice|demo|demonstration|analysis|review|breakdown|recap)\b/i.test(t)) return false;
  const hasVs = ROUND_VS.test(t);
  const hasStage = ROUND_STAGE.test(t);
  if (hasVs && hasStage) return true;
  if (hasStage && /\b(?:npda|npte|apda|npdl|npdi|wudc)\b/i.test(t)) return true;
  if (
    hasVs &&
    /\b(?:pmc|loc|mg|mo|lor|pmr|(?:aff(?:irmative)?|neg(?:ative)?)\s+win|\d+-\d+\s+for\s+the\s+(?:affirmative|negative))\b/i.test(
      description,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Whether a video is a Parliamentary Debate *lecture* rather than a recorded
 * debate round:
 * - explicit Outreach Debate Parli Lay Debate lectures (even when their title
 *   omits "Parliamentary", e.g. "Lay Debate Lecture | Aarav Motivala" and
 *   "Lay Debate Lecture | Sudeep Vattikuti");
 * - any non-round video whose title names Parliamentary Debate / Parli /
 *   NPDA / NPTE / APDA / NPDL / NPDI / WUDC;
 * - an Outreach Debate "Lay Debate" lecture when no other format is named;
 * - an instructional/lecture title naming no other format whose description
 *   explicitly names Parliamentary Debate.
 */
export function isParliLecture(
  title: string | null | undefined,
  description = "",
  channel?: string | null,
): boolean {
  if (!title) return false;
  const t = title.trim();
  if (!t) return false;
  if (isParliRoundTitle(t, description)) return false;
  if (PARLI_LAY_DEBATE_LECTURE_TITLE.test(t)) return true;
  if (
    isOutreachDebateChannel(channel) &&
    /\blay\s+debate\b/i.test(t) &&
    !NON_PARLI_FORMAT_TITLE.test(t)
  ) {
    return true;
  }
  if (PARLI_TITLE.test(t)) return true;
  if (
    INSTRUCTIONAL_LECTURE_TITLE.test(t) &&
    !NON_PARLI_FORMAT_TITLE.test(t) &&
    PARLI_LECTURE_DESCRIPTION.test(description || "")
  ) {
    return true;
  }
  return false;
}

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
  if (isExtempRound(t)) return true;
  if (isExtempTitle(t)) return false;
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
 * Which Topics & ideas shelf a topic-analysis title belongs on, or `null`
 * when the title is not a topic lecture.
 *
 * PF / LD / Policy format tags win; known Policy camp literature series
 * ({@link TOPIC_LITERATURE_TITLE}) file as Policy Topic Lectures; other
 * explicit topic analyses stay on Topic Lectures.
 */
export function classifyTopicLectureShelf(title: string): LectureCategory | null {
  const isLit = TOPIC_LITERATURE_TITLE.test(title);
  const isExplicit = TOPIC_ANALYSIS_TITLE.test(title);
  const isTopicLecture =
    isExplicit ||
    isLit ||
    /\btopic\s+lecture\b/i.test(title) ||
    /\bintroduction to the\b.*\btopic\b/i.test(title) ||
    (/\btopic\b/i.test(title) && /\b(prep|strategy|file|guide|lecture|analysis|introduction|intro)\b/i.test(title));
  if (!isTopicLecture) return null;
  if (PF_FORMAT_TITLE.test(title)) return PF_TOPIC_LECTURE_CATEGORY;
  if (LD_FORMAT_TITLE.test(title)) return LD_TOPIC_LECTURE_CATEGORY;
  if (POLICY_FORMAT_TITLE.test(title) || isLit) return POLICY_TOPIC_LECTURE_CATEGORY;
  return TOPIC_LECTURE_CATEGORY;
}

/**
 * Which speech-event shelf a title belongs on, or `null` when it is not an
 * individual-event lecture. Specific events beat the residual "Speech" shelf.
 */
export function classifySpeechEventShelf(title: string, description = ""): LectureCategory | null {
  const both = `${title}\n${description}`;
  if (ORIGINAL_ORATORY_TITLE.test(title) || ORIGINAL_ORATORY_TITLE.test(both)) {
    return ORIGINAL_ORATORY_CATEGORY;
  }
  // Extemp is matched on the title alone so channel boilerplate descriptions
  // mentioning "Congress and Extemp" never steal unrelated debate lectures.
  if (isExtempTitle(title)) {
    return EXTEMPORANEOUS_CATEGORY;
  }
  if (INFORMATIVE_SPEAKING_TITLE.test(title) || INFORMATIVE_SPEAKING_TITLE.test(both)) {
    return INFORMATIVE_SPEAKING_CATEGORY;
  }
  if (INTERPRETATION_TITLE.test(title) || INTERPRETATION_TITLE.test(both)) {
    return INTERPRETATION_CATEGORY;
  }
  if (SPEECH_EVENT_TITLE.test(title) || SPEECH_EVENT_TITLE.test(both)) return "Speech";
  return null;
}

/**
 * Files a lecture on a shelf from its title and description. When the title
 * or channel forces a shelf ({@link forcedLectureCategory}), that wins over
 * the keywords. NSDA-channel uploads are classified by title like any other
 * lecture; only unmatched ones fall through to {@link NSDA_LECTURE_CATEGORY}.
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
  // Check Extemp titles before `isCongressDebateLecture` so an Extemp lecture
  // whose channel description mentions Congressional Debate stays on Extemp lectures.
  if (isExtempTitle(title)) return EXTEMPORANEOUS_CATEGORY;
  if (isCongressDebateLecture(title, description, channel)) return "Congress";
  if (PARLI_TITLE.test(title) || isParliLecture(title, description, channel)) return PARLI_LECTURE_CATEGORY;
  if (isMockTrialTitle(title)) return MOCK_TRIAL_LECTURE_CATEGORY;
  if (BIG_QUESTIONS_TITLE.test(title) || BIG_QUESTIONS_TITLE.test(both)) return BIG_QUESTIONS_CATEGORY;

  const speechEvent = classifySpeechEventShelf(title, description);
  if (speechEvent) return speechEvent;

  // Topic lectures — format-specific shelves, then shared Topic Lectures.
  const topicShelf = classifyTopicLectureShelf(title);
  if (topicShelf) return topicShelf;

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
  // "LD topic analysis" stays under LD Topic Lectures / Public Forum rules above.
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

  // NSDA channel residual: org tips, promo, awards and other unmatched uploads.
  if (isNsdaChannel(channel)) return NSDA_LECTURE_CATEGORY;

  return MISCELLANEOUS_CATEGORY;
}
