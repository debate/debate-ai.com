/**
 * @file page-metric-averages.ts
 * @description Site-wide averages for Doc Metrics bars
 * (`components/guides/page-info.tsx`). Each bar is full when the page matches
 * the average; fill length is the only cue (neutral grey, no color scale).
 *
 * Measured across `content/docs` Markdown/MDX (rounded means). Averages that
 * round to zero are stored as 1 so a single hit still fills the bar.
 */

/** Per-metric means used as the full length of each Doc Metrics bar. */
export type PageMetricAverages = {
  words: number
  characters: number
  readingMinutes: number
  difficulty: number
  sections: number
  headings: number
  paragraphs: number
  sentences: number
  links: number
  images: number
  tables: number
  codeBlocks: number
  citations: number
  highlightedWords: number
}

/**
 * Averages over the docs corpus. Update when the typical page shape drifts
 * enough that bars look wrong on ordinary pages.
 */
export const DOC_METRIC_AVERAGES: PageMetricAverages = {
  words: 3826,
  characters: 24703,
  readingMinutes: 16,
  difficulty: 54,
  sections: 5,
  headings: 21,
  paragraphs: 73,
  sentences: 208,
  links: 8,
  images: 1,
  tables: 1,
  codeBlocks: 1,
  citations: 5,
  highlightedWords: 501,
}

/** How full the bar is: `value / average`, capped at 1 (average = full). */
export function metricBarRatio(value: number, average: number): number {
  if (!(value > 0) || !(average > 0)) return 0
  return Math.min(1, value / average)
}
