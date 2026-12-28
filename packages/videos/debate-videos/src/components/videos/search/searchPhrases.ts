/**
 * @fileoverview Suggested search phrases for the video search dropdown.
 *
 * Each library category gets its own hand-picked set of phrases, so opening
 * the search box on the Critique lectures offers different starting points than
 * opening it on PF rounds. No phrase appears in more than one set.
 * @module components/video-search/searchPhrases
 */

import { normalizeCategoryKey } from "../../../data/video-rows"
import type { CategoryType, DebateStyle, VideoSuggestions } from "../../../types/videos"

/** Phrases per debate style, used whenever a style filter is active. */
const STYLE_PHRASES: Record<DebateStyle, string[]> = {
  1: ["NDT finals", "TOC policy elims", "1AC plan text", "politics DA", "states counterplan", "2NR on the K"],
  2: ["PF grand crossfire", "summary extension", "final focus weighing", "PF TOC finals", "turns in rebuttal", "PF evidence ethics"],
  3: ["LD value criterion", "Kant framework", "LD philosophy", "tricks debate", "1AR strategy", "LD TOC finals"],
  4: ["CEDA elims", "college K aff", "NDT octafinals", "college topic lecture", "performance debate", "college policy finals"],
  5: ["World Schools finals", "WSD prop case", "reply speech", "points of information", "WSDC motion"],
  6: ["ACC Debate Tournament", "ACC finals", "Wake Forest vs Notre Dame", "ACC elims", "college policy rounds"],
  8: ["NPDA finals", "NPTE elims", "parli round", "parliamentary debate", "APDA final round"],
  9: ["Congress final session", "Congress legislation", "Congress speech", "Congress prelims", "Congress chambers"],
  10: ["AMTA finals", "mock trial courtroom", "One Last Time round", "opening statement round", "mock trial nationals"],
  11: ["extemp finals", "USX semis", "IX finals", "extemp round robin", "NSDA extemp finals"],
  7: ["exhibition debate", "showcase round", "town hall debate", "public debate", "debate final"],
}

/**
 * Phrases per lecture category, keyed by the category's slug (see
 * `normalizeCategoryKey`), so both the label and the URL slug resolve.
 */
const LECTURE_PHRASES: Record<string, string[]> = {
  [normalizeCategoryKey("Novice & Introductory")]: ["how debate works", "novice lecture", "what is a flow", "first tournament tips", "speech times explained"],
  [normalizeCategoryKey("Topic Lectures")]: ["topic analysis", "resolution breakdown", "aff ground on the topic", "topic literature", "camp topic lecture"],
  [normalizeCategoryKey("PF Topic Lectures")]: ["PF topic analysis", "PF resolution breakdown", "monthly PF topic", "Public Forum topic lecture", "PF topic prep"],
  [normalizeCategoryKey("LD Topic Lectures")]: ["LD topic analysis", "Lincoln-Douglas topic", "LD resolution breakdown", "LD topic lecture", "value topic analysis"],
  [normalizeCategoryKey("Policy Topic Lectures")]: ["policy topic lecture", "Arctic topic", "healthcare topic", "NATO topic overview", "IP rights topic"],
  [normalizeCategoryKey("Big Questions")]: ["Big Questions debate", "BQ finals", "Big Questions overview", "BQ topic", "Big Questions tips"],
  [normalizeCategoryKey("Original Oratory")]: ["original oratory", "OO finals", "oratory topic", "OO crash course", "what is OO"],
  [normalizeCategoryKey("Extemporaneous")]: ["extemp tips", "US Extemp", "international extemp", "extemp outline", "extemp speech breakdown"],
  [normalizeCategoryKey("Interpretation")]: ["humorous interp", "dramatic interp", "duo interp", "program oral interp", "storytelling finals"],
  [normalizeCategoryKey("Informative Speaking")]: ["informative speaking", "informative finals", "original advocacy", "expository speaking", "info topic"],
  [normalizeCategoryKey("NSDA Speech")]: ["NSDA tips", "NSDA judge training", "speech and debate tips", "NSDA webinar", "NSDA nationals promo"],
  [normalizeCategoryKey("Affirmative Strategy")]: ["writing a 1AC", "2AC blocks", "aff case construction", "answering counterplans", "solvency advocate"],
  [normalizeCategoryKey("Negative Strategy")]: ["neg block strategy", "2NR collapse", "case turns", "neg strategy lecture", "picking a 2NR"],
  [normalizeCategoryKey("Critique / Critical Theory")]: ["capitalism critique", "afropessimism", "security K", "alternative explained", "K framework"],
  [normalizeCategoryKey("Counterplans & Theory")]: ["PIC theory", "process counterplans", "perm do both", "advantage counterplan", "CP competition"],
  [normalizeCategoryKey("Theory")]: ["conditionality bad", "disclosure norms", "international fiat", "specs theory", "procedural theory"],
  [normalizeCategoryKey("Topicality & Framework")]: ["topicality violation", "competing interpretations", "limits and ground", "fairness vs education", "reasonability"],
  [normalizeCategoryKey("Disadvantages")]: ["uniqueness and link", "link turns", "elections DA", "internal link chain", "DA vs case"],
  [normalizeCategoryKey("Impact Calculus & Evidence")]: ["magnitude probability timeframe", "impact comparison", "card cutting", "evidence quality", "reading evidence"],
  [normalizeCategoryKey("Speaking & Delivery")]: ["speed drills", "clarity drills", "persuasive speaking", "cross-examination tips", "speaker points"],
  [normalizeCategoryKey("Research & Flowing")]: ["flowing tutorial", "research techniques", "Verbatim setup", "cutting cards fast", "organizing files"],
  [normalizeCategoryKey("Public Forum")]: ["PF case writing", "PF crossfire tips", "PF weighing mechanisms", "second speaker duties", "PF lay judges"],
  [normalizeCategoryKey("LD Lectures")]: ["LD criterion weighing", "Lincoln-Douglas structure", "LD rebuttal strategy", "LD framework", "LD case writing"],
  [normalizeCategoryKey("Demo Debates")]: ["demo round", "practice debate", "demo with commentary", "camp demo", "redo speeches"],
  [normalizeCategoryKey("Judge & Tournament Skills")]: ["judge adaptation", "writing a ballot", "judge philosophy", "tournament prep", "post-round questions"],
  [normalizeCategoryKey("Philosophy & IR Theory")]: ["realism vs liberalism", "Foucault biopower", "deontology vs consequentialism", "hegemony theory", "Rawls veil of ignorance"],
  [normalizeCategoryKey("Camp & Coaching Advice")]: ["coaching advice", "building a squad", "camp choices", "debate career advice", "drills for coaches"],
  [normalizeCategoryKey("Documentaries & Culture")]: ["debate documentary", "Resolved documentary", "history of debate", "debate interviews", "urban debate league"],
  [normalizeCategoryKey("Mock Trial")]: ["mock trial objections", "hearsay rule", "direct examination", "cross examination tips", "rules of evidence"],
}

/** Phrases per top-level view, used when no style or lecture category narrows it. */
const VIEW_PHRASES: Partial<Record<CategoryType, string[]>> = {
  lectures: ["intro to debate", "advanced strategy lecture", "rebuttal redos", "theory lecture", "debate camp lab"],
  rounds: ["finals round", "semifinals", "quarterfinals", "bid round", "elimination debate"],
  topPicks: ["best final rounds", "classic rounds", "championship debate", "must-watch lecture", "top speaker"],
  history: ["watched rounds", "rewatch lecture", "continue watching", "past finals", "recent views"],
}

/** Inputs that decide which phrase set applies. */
export interface SearchPhraseScope {
  /** Top-level view of the video library. */
  currentCategory?: CategoryType
  /** Active debate-style filter, if any. */
  selectedStyle?: DebateStyle | ""
  /** Active lecture category label or slug, or `"all"`. */
  selectedCategory?: string
}

/**
 * Returns the suggested phrases for the most specific active category: a
 * debate style wins over a lecture category, which wins over the view.
 *
 * @param scope - The page's current category/filter state.
 * @returns The phrase set for that category (empty when none is defined).
 */
export function getSearchPhrases({
  currentCategory,
  selectedStyle,
  selectedCategory,
}: SearchPhraseScope): string[] {
  if (selectedStyle) return STYLE_PHRASES[selectedStyle] ?? []
  if (currentCategory === "lectures" && selectedCategory && selectedCategory !== "all") {
    const phrases = LECTURE_PHRASES[normalizeCategoryKey(selectedCategory)]
    if (phrases) return phrases
  }
  return (currentCategory && VIEW_PHRASES[currentCategory]) || VIEW_PHRASES.lectures!
}

/**
 * Builds the autocomplete phrase list: popular keyword and tournament labels
 * from the library first, then category-specific curated phrases that are not
 * already present (case-insensitive).
 *
 * @param suggestions - Keyword/tournament suggestions from `/api/videos/meta`.
 * @param scope - The page's current category/filter state.
 * @returns Deduped phrases for the search dropdown.
 */
export function buildAutocompletePhrases(
  suggestions: VideoSuggestions | null | undefined,
  scope: SearchPhraseScope,
): string[] {
  const fromLibrary = [
    ...(suggestions?.keywords ?? []).map((item) => item.label),
    ...(suggestions?.tournaments ?? []).map((item) => item.label),
  ]
  const seen = new Set(fromLibrary.map((phrase) => phrase.toLowerCase()))
  const curated = getSearchPhrases(scope).filter((phrase) => !seen.has(phrase.toLowerCase()))
  return [...fromLibrary, ...curated]
}

/** Every phrase set, exposed so tests can check the sets stay distinct. */
export const ALL_PHRASE_SETS: string[][] = [
  ...Object.values(STYLE_PHRASES),
  ...Object.values(LECTURE_PHRASES),
  ...Object.values(VIEW_PHRASES),
]
