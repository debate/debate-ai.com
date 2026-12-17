/**
 * @fileoverview Maps results-UI category labels (format cards, Formats pills,
 * collection links, style dropdown options) onto {@link DebateStyle} so a
 * style hidden in results preferences is omitted from those labels as well as
 * from the video feed.
 */

import type { DebateStyle } from "../types/videos"

/**
 * Round-collection / format-card ids used in the results gallery and the
 * All Videos collection row, keyed to the debate style they represent.
 */
export const RESULTS_LABEL_STYLE_BY_ID: Readonly<Record<string, DebateStyle>> = {
  college: 4,
  policy: 1,
  pf: 2,
  ld: 3,
  wsd: 5,
  acc: 6,
  parli: 8,
  congress: 9,
  mock_trial: 10,
}

/**
 * Lecture-category display labels in the Formats section that correspond to a
 * hideable debate style (Demo Debates / Open Public / Speech stay visible —
 * they are not style filters).
 */
export const RESULTS_LABEL_STYLE_BY_CATEGORY_LABEL: Readonly<Record<string, DebateStyle>> = {
  WSD: 5,
  Congress: 9,
  "Mock Trial": 10,
}

function styleIsHidden(
  style: DebateStyle,
  hiddenStyles: ReadonlySet<DebateStyle> | readonly DebateStyle[],
): boolean {
  return Array.isArray(hiddenStyles)
    ? hiddenStyles.includes(style)
    : (hiddenStyles as ReadonlySet<DebateStyle>).has(style)
}

/**
 * Whether a results-UI label id (format card or collection link) should be
 * omitted because its debate style is hidden.
 */
export function isResultsLabelHidden(
  id: string,
  hiddenStyles: ReadonlySet<DebateStyle> | readonly DebateStyle[],
): boolean {
  const style = RESULTS_LABEL_STYLE_BY_ID[id]
  if (style === undefined) return false
  return styleIsHidden(style, hiddenStyles)
}

/**
 * Whether a Formats-section lecture category label should be omitted.
 */
export function isFormatsCategoryLabelHidden(
  label: string,
  hiddenStyles: ReadonlySet<DebateStyle> | readonly DebateStyle[],
): boolean {
  const style = RESULTS_LABEL_STYLE_BY_CATEGORY_LABEL[label]
  if (style === undefined) return false
  return styleIsHidden(style, hiddenStyles)
}
