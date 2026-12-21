/**
 * @fileoverview Which library videos are redo videos: a debater giving a
 * speech again from a named tournament round (the DebateDrills "Practice
 * Speech … | 2016 Tournament of Champions …" series). They are filed as
 * lectures today, so the watch page has to recognise them from the title
 * rather than from a numeric `style`.
 *
 * A skill drill whose title starts with "Practice Speech" but names no
 * tournament or round ("Practice Speech 2NR | Answering Frivolous 1AR Theory")
 * is a lecture, not a redo of a round.
 *
 * @module lib/redo-video
 */

/** Titles of the Practice Speech series. */
const PRACTICE_SPEECH_TITLE = /^practice speech\b/i

/**
 * A tournament or elim stage in the title after the speech name. "Round 4",
 * "TOC", "Quarters" and the like mark a redo of a recorded round.
 */
const REDO_ROUND_CUE =
  /\b(?:tournament of champions|\btoc\b|victory briefs|round\s*\d+|finals?|semi(?:final)?s?|quarters?|quarterfinals?|octo(?:final)?s?|octas?)\b/i

/**
 * True when this upload is a redo of a speech from a named round.
 *
 * @param title - The video's upload title.
 */
export function isRedoVideo(title: string | null | undefined): boolean {
  const text = (title ?? "").trim()
  if (!text || !PRACTICE_SPEECH_TITLE.test(text)) return false
  return REDO_ROUND_CUE.test(text)
}
