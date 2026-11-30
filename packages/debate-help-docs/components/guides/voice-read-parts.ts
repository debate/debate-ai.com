/**
 * @file voice-read-parts.ts
 * @description Splits a passage the Voice button reads (`voice-read-button.tsx`)
 * into the three read-aloud parts, so each is said in its own voice and speed
 * (Settings → Sound & speech, the Voice menu's pickers, `voice-read-settings.tsx`):
 *
 * - **Author & year** (`author`): author cites, found by `CITE_PATTERN`, such as
 *   `Smith 19`, `Smith '19`, `Smith, 2019`, `(Smith and Jones, 2019a)` or
 *   `Smith et al. 2019, p. 4`.
 * - **Highlighted text** (`text`): anything inside double quotes (`"…"` or
 *   `“…”`), the quoted evidence.
 * - **Tag** (`tag`): everything else, the page's own words. When the reader is
 *   reading only the highlighted words, "everything else" is highlighted text,
 *   so the caller passes `rest: "text"`.
 *
 * Pieces that hold no letter or digit (a stray `.` or `)` between parts) are
 * dropped, since there is nothing in them to say.
 */
import type { ReadVoicePart } from "@debate-ai/editor/read-voice"

export type VoicePart = ReadVoicePart

/** One run of a passage and the part that reads it. */
export interface VoicePartRun {
  text: string
  part: VoicePart
  /** Index in the passage where the run starts. */
  start: number
}

/** A surname: capitalised, then lowercase (`McDonald`, `O'Neil`, `Smith-Jones` too); never all caps. */
const NAME = String.raw`\p{Lu}[\p{Ll}'’]+(?:[-\p{Lu}][\p{Ll}'’]+)*`
/** One author, two (`and` / `&`), or `et al.` */
const AUTHORS = String.raw`${NAME}(?:\s+(?:and|&)\s+${NAME}|\s+et\s+al\.?)?`
/** `2019`, `2019a`, `19`, `'19`. */
const YEAR = String.raw`(?:(?:1[89]|20)\d{2}[a-z]?|['’]?\d{2})`
/** An optional page after the year: `, p. 4`, `pp. 4-6`. */
const PAGE = String.raw`(?:,?\s+pp?\.\s*\d+(?:[-–]\d+)?)?`

/** An author cite, with its parentheses when it has them. */
export const CITE_PATTERN = new RegExp(String.raw`\(?(?<![\p{L}\p{N}])${AUTHORS},?\s+${YEAR}(?![\p{L}\p{N}])${PAGE}\)?`, "gu")

/** Text inside double quotes, quotes included. */
export const QUOTE_PATTERN = /“[^”]*”|"[^"]*"/g

/** Capitalised words that come before a year without being an author (`In 2019`, `March 2020`). */
const NOT_AUTHORS = new Set(
  (
    "In On At By For From Since Until Till Before After During Through Throughout Between About Around Circa Over Under " +
    "Of To The A An And Or But As Than Then Early Late Mid Fiscal Class Vol Volume No Number Page Pages Section Chapter " +
    "Article Title Figure Fig Table Part Item Rule Amendment Top Bottom Spring Summer Fall Autumn Winter " +
    "January February March April May June July August September October November December " +
    "Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec"
  ).split(" "),
)

/** Something worth saying: a letter or a digit. */
const SAYABLE = /[\p{L}\p{N}]/u

/** Author cites in `text` (outside quotes is up to the caller), as [start, end) ranges. */
export function citeRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (const match of text.matchAll(CITE_PATTERN)) {
    const first = /\p{Lu}[\p{Ll}'’]*/u.exec(match[0])?.[0]
    if (!first || NOT_AUTHORS.has(first)) continue
    ranges.push([match.index!, match.index! + match[0].length])
  }
  return ranges
}

/**
 * `text` cut into runs, in order: quotes read as highlighted text, author
 * cites as author & year, and the rest as `rest` (the tag, by default).
 * Neighbouring runs of the same part are joined.
 */
export function voiceParts(text: string, { rest = "tag" }: { rest?: VoicePart } = {}): VoicePartRun[] {
  const marks: Array<[number, number, VoicePart]> = []
  let from = 0
  const outside = (end: number) => {
    const slice = text.slice(from, end)
    for (const [s, e] of citeRanges(slice)) marks.push([from + s, from + e, "author"])
  }
  for (const quote of text.matchAll(QUOTE_PATTERN)) {
    outside(quote.index!)
    marks.push([quote.index!, quote.index! + quote[0].length, "text"])
    from = quote.index! + quote[0].length
  }
  outside(text.length)

  const runs: VoicePartRun[] = []
  const push = (start: number, end: number, part: VoicePart) => {
    const raw = text.slice(start, end)
    const lead = raw.length - raw.trimStart().length
    const piece = raw.trim()
    if (!SAYABLE.test(piece)) return
    const last = runs.at(-1)
    if (last && last.part === part) {
      last.text = text.slice(last.start, start + lead + piece.length).trim()
      return
    }
    runs.push({ text: piece, part, start: start + lead })
  }
  let at = 0
  for (const [start, end, part] of marks) {
    if (start > at) push(at, start, rest)
    push(start, end, part)
    at = end
  }
  if (at < text.length) push(at, text.length, rest)
  return runs
}
