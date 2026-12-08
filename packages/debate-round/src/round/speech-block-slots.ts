/**
 * @fileoverview Map caselist speech-doc HTML into FIAT `speechDocs` slots by
 * matching Verbatim-style block/pocket headings (`1AC`, `1NC`, `AC`, …) with a
 * regexp. Caselist Aff and Neg files are whole-side dumps; this splits them so
 * each flow column gets the right chunk.
 *
 * @module round/speech-block-slots
 */

/** Escape a speech name for use inside a RegExp. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Strip tags and collapse whitespace so a heading can be matched as plain text. */
export function plainHeadingText(htmlFragment: string): string {
  return htmlFragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * The speech slot a block/pocket title names, if any.
 *
 * Longer names win first (`1AC` before `AC`, `2NR` before `NR`) so short
 * aliases do not steal longer speech labels. The name must appear as its own
 * token (word boundary), so "Warming Advantage" does not match `AC`.
 */
export function speechSlotFromBlockTitle(
  title: string,
  slots: readonly string[],
): string | null {
  const plain = plainHeadingText(title)
  if (!plain || slots.length === 0) return null
  const ordered = [...slots].sort((a, b) => b.length - a.length || a.localeCompare(b))
  for (const slot of ordered) {
    const re = new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(slot)}(?:$|[^A-Za-z0-9])`, "i")
    if (re.test(plain)) return slot
  }
  return null
}

/** One heading that names a speech slot, with its absolute index in the HTML. */
export interface SpeechBlockHeading {
  slot: string
  /** Index of the opening `<hN` in `html`. */
  index: number
  /** Index just after the closing `</hN>`. */
  contentStart: number
}

/**
 * Finds every `h1`–`h6` whose text names a speech slot, in document order.
 * Used so block/pocket titles (Verbatim Heading 1–3) drive FIAT columns.
 */
export function findSpeechBlockHeadings(
  html: string,
  slots: readonly string[],
): SpeechBlockHeading[] {
  if (!html || slots.length === 0) return []
  const headings: SpeechBlockHeading[] = []
  const re = /<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(html)) !== null) {
    const slot = speechSlotFromBlockTitle(match[2] ?? "", slots)
    if (!slot) continue
    headings.push({
      slot,
      index: match.index,
      contentStart: match.index + match[0].length,
    })
  }
  return headings
}

/**
 * Splits an Aff or Neg caselist HTML doc into FIAT `speechDocs` by headings
 * that name speech slots.
 *
 * Content from each matching heading through the next matching heading
 * (exclusive) is assigned to that slot. Repeated headings for the same slot
 * append. When no heading matches, the whole document goes under
 * `fallbackSlot` when provided.
 *
 * @param html - Caselist stored HTML (docx conversion).
 * @param slots - Flow column names for the round's format.
 * @param fallbackSlot - Slot to receive the entire doc when nothing matched.
 */
export function mapHtmlBlocksToSpeechSlots(
  html: string,
  slots: readonly string[],
  fallbackSlot?: string | null,
): Record<string, string> {
  const docs: Record<string, string> = {}
  const trimmed = html?.trim() ?? ""
  if (!trimmed) return docs

  const headings = findSpeechBlockHeadings(trimmed, slots)
  if (headings.length === 0) {
    if (fallbackSlot) docs[fallbackSlot] = trimmed
    return docs
  }

  for (let i = 0; i < headings.length; i++) {
    const current = headings[i]!
    const end = i + 1 < headings.length ? headings[i + 1]!.index : trimmed.length
    const chunk = trimmed.slice(current.index, end).trim()
    if (!chunk) continue
    docs[current.slot] = docs[current.slot] ? `${docs[current.slot]}\n${chunk}` : chunk
  }
  return docs
}

/** First Aff constructive column in `slots` (`1AC` or `AC`), else the first slot. */
export function defaultAffSpeechSlot(slots: readonly string[]): string | null {
  for (const name of ["1AC", "AC"]) {
    if (slots.includes(name)) return name
  }
  return slots[0] ?? null
}

/** First Neg constructive column in `slots` (`1NC` or `NC`), else none. */
export function defaultNegSpeechSlot(slots: readonly string[]): string | null {
  for (const name of ["1NC", "NC"]) {
    if (slots.includes(name)) return name
  }
  return null
}

/**
 * Merges Aff and Neg side HTML into one `speechDocs` map for a FIAT round.
 * Aff chunks win on key collision (rare); Neg fills the rest.
 */
export function mergeSideSpeechDocs(
  affHtml: string,
  negHtml: string,
  slots: readonly string[],
): Record<string, string> {
  const aff = mapHtmlBlocksToSpeechSlots(affHtml, slots, defaultAffSpeechSlot(slots))
  const neg = mapHtmlBlocksToSpeechSlots(negHtml, slots, defaultNegSpeechSlot(slots))
  return { ...neg, ...aff }
}
