/**
 * @file readability.ts
 * @description Readability score for a docs page's Doc Metrics panel
 * (`components/guides/page-info.tsx`). Implementation lives in
 * `@debate-ai/reading-mode` so the browser extension's article panel can
 * award Debater Level XP from the same Flesch difficulty bands.
 */

export {
  MIN_WORDS,
  countSyllables,
  readabilityBand,
  difficultyOf,
  difficultyBand,
  readability,
  articleReadXpCount,
  type Readability,
  type ReadabilityBand,
} from "@debate-ai/reading-mode/readability";
