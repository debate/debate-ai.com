/**
 * @fileoverview Regex parser for the cite text of an openCaselist "Cited
 * argument" — the markdown a debater typed into the wiki's cite editor: a
 * heading, the argument (tag) text, numbered points and, under them, cites in
 * the Verbatim short-cite form
 *
 *     Farquhar 17 [Sebastian Farquhar, Research scientist at DeepMind's safety
 *     team, 2017, Global Priorities Project, https://um.fi/...\_risk //Lunde
 *     There are several reasons why ... AND ... which are less severe...
 *
 * Wiki cites are abbreviated: the middle of the quote is replaced by the
 * literal word `AND` (or `...`), so the text is not the full card. The parser
 * keeps the visible text as ordered {@link CiteQuotePart}s with the elisions
 * between them, which is what `recutQuote` needs to fill the gaps from the
 * original source.
 *
 * Pure and forgiving: it never throws, returns what it could read, and leaves
 * every field it could not find `undefined` / empty.
 *
 * @module extractors/caselist-cites
 */

/** One piece of a cite's quote, in reading order. */
export type CiteQuotePart =
  | { kind: "text"; text: string }
  | { kind: "elision"; marker: string };

/** The quote under a cite, split at its elision markers. */
export interface CiteQuote {
  /** The quote exactly as stored (de-escaped, paragraphs joined by a space). */
  raw: string
  /** Visible text and elision markers, in order. */
  parts: CiteQuotePart[]
  /** Just the visible text pieces, in order. */
  segments: string[]
  /** The quote opens with an elision: text before its first segment is not shown. */
  leadingElision: boolean
  /** The quote ends with an elision: text after its last segment is not shown. */
  trailingElision: boolean
  /** Number of elision markers, including leading and trailing ones. */
  elisionCount: number
}

/** One parsed cite: who said it, where, and the (abbreviated) quote. */
export interface ParsedCite {
  /** The argument or point line this cite supports, when one precedes it. */
  tag: string
  /** The short cite as written, e.g. `Farquhar 17`. */
  shortCite: string
  /** Surnames from the short cite, e.g. `Farquhar`, `Ord and Hillebrand`, `Smith et al.`. */
  authors: string
  /** Two-digit year from the short cite, e.g. `17`. */
  shortYear: string
  /** Four-digit year from the bracket, or expanded from the short year. */
  year?: string
  /** Full author name(s) from the bracket, e.g. `Sebastian Farquhar`. */
  authorFull?: string
  /** Credentials / qualifications from the bracket. */
  qualifications?: string
  /** Publication, site or institution named after the year. */
  source?: string
  /** First http(s) URL in the bracket, de-escaped. */
  url?: string
  /** Initials or name after `//`, the debater who cut the card. */
  cutter?: string
  /** The bracket text exactly as stored (de-escaped), without the brackets. */
  bracket: string
  quote: CiteQuote
}

/** A numbered point (`1\.`, `2.`) of the argument. */
export interface CitePoint {
  number: number
  text: string
}

/** What {@link parseCaselistCites} read from one cited-argument blob. */
export interface ParsedCitedArgument {
  /** First markdown heading, without the `#`s. */
  heading?: string
  /** Argument / tag lines that are not headings, points or cites, joined by a newline. */
  tag: string
  points: CitePoint[]
  cites: ParsedCite[]
}

const NAME = String.raw`\p{Lu}[\p{L}'’-]*`
const CONNECTOR = String.raw`(?:,?\s+(?:and|&)\s+|,\s+)`
const AUTHORS = String.raw`${NAME}(?:${CONNECTOR}${NAME}){0,3}(?:\s+et\s+al\.?)?`
const YEAR = String.raw`['’]?\d{2}|\d{4}`

/** `Farquhar 17 [`, `Munevar 14 {`, `Ord and Hillebrand 2021 [`, `Smith et al. '21 [`. */
const HEADER = new RegExp(String.raw`(?<![\p{L}\p{N}'’-])(${AUTHORS})\s+(${YEAR})\s*([\[{])`, "gu")
const SUFFIX_AUTHORS = new RegExp(String.raw`(?:${NAME}${CONNECTOR})*${NAME}(?:\s+et\s+al\.?)?$`, "u")
const LEAD_WORDS = /^(?:The|A|An|In|On|At|And|But|See|Also|Or|For|Because|This|That|Yet|So|If|As|By|To|Of|Even|Thus|Then|Prefer|First|Second|Third)\s+/u

const NUMBERED_POINT = /^\s*(\d{1,2})[.)]\s+(.*)$/u
const MARKDOWN_ESCAPE = /\\([\\`*_{}[\]()#+\-.!|~<>&"'])/g
/** `//Lunde`, `//JS`, ` // J.S.` — not the `//` of `https://`. */
const CUTTER = /(?:^|[\s,;])\/\/\s*(\p{L}[\p{L}.'’-]*)/u
const URL_IN_TEXT = /https?:\/\/[^\s<>"\]}]+/i
const ELISION = /(?<![\p{L}\p{N}])AND(?![\p{L}\p{N}])|\[\s*(?:\.{3}|…)\s*\]|\.{3,}|…/gu
/** `- ("Title")`, `— "Title"`, or `- (Title)` after a curly-brace cite. */
const TRAILING_TITLE = /^\s*[-–—]\s*(?:\("((?:\\.|[^"\\])*)"\)|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|\(([^)]+)\))/u
/** A lone cutter name left after the title (`rory`), not a full quote sentence. */
const BARE_CUTTER = /^\s*(\p{L}[\p{L}.'’-]{0,24})\s*$/u
const MAX_BRACKET = 1200

/** Removes the markdown escapes (`\_`, `\[`, `1\.`) and bold markers from cite text. */
export function unescapeCaselistMarkdown(text: string): string {
  return text.replace(MARKDOWN_ESCAPE, "$1").replace(/\*\*/g, "")
}

/** A cite URL with markdown escapes removed and trailing sentence punctuation trimmed. */
export function cleanCiteUrl(url: string): string {
  return unescapeCaselistMarkdown(url).replace(/[.,;:)\]}>'"’”]+$/, "")
}

/** Expands a short year (`17`, `'21`) to four digits, pivoting at the next two years. */
export function expandShortYear(shortYear: string): string | undefined {
  const digits = shortYear.replace(/\D/g, "")
  if (digits.length === 4) return digits
  if (digits.length !== 2) return undefined
  const pivot = (new Date().getFullYear() + 2) % 100
  return `${Number(digits) <= pivot ? 20 : 19}${digits}`
}

/** Splits a quote at its elision markers (`AND`, `...`, `[...]`, `…`). */
export function splitQuote(raw: string): CiteQuote {
  const text = raw.replace(/\s+/g, " ").trim()
  const parts: CiteQuotePart[] = []
  let last = 0
  for (const match of text.matchAll(ELISION)) {
    const index = match.index ?? 0
    const before = text.slice(last, index).trim()
    if (before) parts.push({ kind: "text", text: before })
    parts.push({ kind: "elision", marker: match[0].replace(/\s+/g, "") })
    last = index + match[0].length
  }
  const rest = text.slice(last).trim()
  if (rest) parts.push({ kind: "text", text: rest })

  // Back-to-back markers (`AND ...`) are one gap.
  const merged = parts.filter((part, i) => !(part.kind === "elision" && parts[i - 1]?.kind === "elision"))
  return {
    raw: text,
    parts: merged,
    segments: merged.flatMap((part) => (part.kind === "text" ? [part.text] : [])),
    leadingElision: merged[0]?.kind === "elision",
    trailingElision: merged[merged.length - 1]?.kind === "elision",
    elisionCount: merged.filter((part) => part.kind === "elision").length,
  }
}

interface Header {
  start: number
  /** Index just after the opening `[` or `{`. */
  open: number
  /** Bracket that opened this cite (`[` or `{`). */
  opener: "[" | "{"
  authors: string
  shortYear: string
  shortCite: string
}

function findHeaders(text: string): Header[] {
  const headers: Header[] = []
  for (const match of text.matchAll(HEADER)) {
    let authors = match[1]!
    let start = match.index ?? 0
    const lineStart = text.lastIndexOf("\n", start - 1) + 1
    const before = text.slice(lineStart, start)
    const atLineStart = /^\s*(?:\d{1,2}[.)]\s+)?$/.test(before)
    if (!atLineStart) {
      const suffix = authors.match(SUFFIX_AUTHORS)
      if (suffix) {
        start += authors.length - suffix[0].length
        authors = suffix[0]
      }
    }
    for (let lead = authors.match(LEAD_WORDS); lead && authors.length > lead[0].length; lead = authors.match(LEAD_WORDS)) {
      authors = authors.slice(lead[0].length)
      start += lead[0].length
    }
    const shortYear = match[2]!.replace(/^['’]/, "")
    const opener = (match[3] === "{" ? "{" : "[") as "[" | "{"
    const open = (match.index ?? 0) + match[0].length
    headers.push({
      start,
      open,
      opener,
      authors: authors.replace(/\s*,\s*/g, ", ").replace(/\s*&\s*/g, " and ").replace(/\s+/g, " ").trim(),
      shortYear,
      shortCite: `${authors.replace(/\s+/g, " ").trim()} ${match[2]!}`,
    })
  }
  return headers
}

/** Matching closer for a cite bracket opener. */
function closerFor(opener: "[" | "{"): "]" | "}" {
  return opener === "{" ? "}" : "]"
}

/** Where a cite's bracket ends and its quote begins. */
function bracketEnd(
  text: string,
  open: number,
  limit: number,
  opener: "[" | "{" = "[",
): { content: string; quoteStart: number } {
  const closer = closerFor(opener)
  const windowEnd = Math.min(limit, open + MAX_BRACKET)
  let depth = 1
  let close = -1
  for (let i = open; i < windowEnd; i++) {
    const ch = text[i]
    if (ch === opener) depth++
    else if (ch === closer && --depth === 0) {
      close = i
      break
    }
  }
  const region = text.slice(open, close >= 0 ? close : windowEnd)
  const cutter = region.match(CUTTER)
  if (cutter) {
    const cutterEnd = open + (cutter.index ?? 0) + cutter[0].length
    const afterCutter = close >= 0 ? text.slice(cutterEnd, close) : ""
    if (close >= 0 && afterCutter.trim() === "") return { content: text.slice(open, close), quoteStart: close + 1 }
    return { content: text.slice(open, cutterEnd), quoteStart: cutterEnd }
  }
  if (close >= 0) return { content: text.slice(open, close), quoteStart: close + 1 }
  const url = text.slice(open, windowEnd).match(URL_IN_TEXT)
  if (url) {
    const end = open + (url.index ?? 0) + url[0].length
    return { content: text.slice(open, end), quoteStart: end }
  }
  const lineEnd = text.indexOf("\n", open)
  const end = lineEnd >= 0 && lineEnd < limit ? lineEnd : limit
  return { content: text.slice(open, end), quoteStart: end }
}

/**
 * Peels a trailing `- ("Title") cutter` (or `//cutter`) off the text that
 * follows a closed bracket, so curly-brace dumps do not swallow title/cutter
 * into the quote.
 */
function peelTitleAndCutter(quoteText: string): { title?: string; cutter?: string; quote: string } {
  let rest = quoteText
  let title: string | undefined
  let cutter: string | undefined

  const titled = rest.match(TRAILING_TITLE)
  if (titled) {
    title = (titled[1] ?? titled[2] ?? titled[3] ?? titled[4] ?? "").replace(/\s+/g, " ").trim() || undefined
    rest = rest.slice(titled[0].length)
  }

  const trailingCutter = rest.match(/(?:^|[\s,;])\/\/\s*(\p{L}[\p{L}.'’-]*)\s*$/u)
  if (trailingCutter) {
    cutter = trailingCutter[1]!.replace(/[.,;]+$/, "")
    rest = rest.slice(0, trailingCutter.index ?? 0)
  } else {
    const bare = rest.match(BARE_CUTTER)
    if (bare) {
      cutter = bare[1]!.replace(/[.,;]+$/, "")
      rest = ""
    }
  }

  return { title, cutter, quote: rest }
}

const MONTH = String.raw`(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?`
const TRAILING_DATE = new RegExp(String.raw`[,;\s]*(?:${MONTH}\s+)?(?:\d{1,2}(?:st|nd|rd|th)?,?\s*)?$`, "i")

interface BracketFields {
  authorFull?: string
  qualifications?: string
  year?: string
  source?: string
  url?: string
  cutter?: string
}

function readBracket(content: string, shortYear: string): BracketFields {
  const fields: BracketFields = {}
  let rest = content

  const cutter = rest.match(CUTTER)
  if (cutter) {
    fields.cutter = cutter[1]!.replace(/[.,;]+$/, "")
    rest = rest.slice(0, cutter.index ?? 0) + rest.slice((cutter.index ?? 0) + cutter[0].length)
  }
  const url = rest.match(URL_IN_TEXT)
  if (url) {
    fields.url = cleanCiteUrl(url[0])
    rest = rest.replace(url[0], " ")
  }

  rest = rest.replace(/\s+/g, " ").replace(/^[,;\s]+|[,;\s]+$/g, "")
  const years = [...rest.matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/g)]
  const expected = expandShortYear(shortYear)
  const chosen = years.find((match) => match[1] === expected) ?? years[years.length - 1]
  if (chosen) {
    fields.year = chosen[1]
    const before = rest.slice(0, chosen.index ?? 0).replace(TRAILING_DATE, "")
    const after = rest.slice((chosen.index ?? 0) + chosen[0].length).replace(/^[,;\s)-]+|[,;\s]+$/g, "")
    const [name, ...credentials] = splitTopLevel(before)
    if (name) fields.authorFull = name
    if (credentials.length) fields.qualifications = credentials.join(", ")
    if (after) fields.source = after
  } else {
    const [name, ...credentials] = splitTopLevel(rest)
    if (name) fields.authorFull = name
    if (credentials.length) fields.qualifications = credentials.join(", ")
    fields.year = expected
  }
  return fields
}

/** Comma-splits cite text, but keeps `A and B` and `Jr.`-style tails with their name. */
function splitTopLevel(text: string): string[] {
  const pieces = text
    .split(/\s*,\s*/)
    .map((piece) => piece.trim())
    .filter(Boolean)
  const merged: string[] = []
  for (const piece of pieces) {
    if (merged.length === 1 && /^(?:Jr|Sr|II|III|IV|PhD|Ph\.D|MD)\.?$/i.test(piece)) merged[0] += `, ${piece}`
    else merged.push(piece)
  }
  return merged
}

function sectionLines(chunk: string, into: { heading?: string; tagLines: string[]; points: CitePoint[] }) {
  for (const raw of chunk.split("\n")) {
    const line = raw.trim()
    if (!line) continue
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (heading) {
      into.heading ??= heading[1]!.trim()
      continue
    }
    const point = line.match(NUMBERED_POINT)
    if (point) {
      into.points.push({ number: Number(point[1]), text: point[2]!.trim() })
      continue
    }
    into.tagLines.push(line)
  }
}

/** The last argument line in `chunk`: the point or tag the following cite supports. */
function lastArgumentLine(chunk: string): string {
  const lines = chunk
    .split("\n")
    .map((line) => line.trim().replace(/^#{1,6}\s+/, "").replace(NUMBERED_POINT, "$2").trim())
    .filter(Boolean)
  return lines[lines.length - 1] ?? ""
}

/**
 * Parses one cited-argument blob into its heading, tag text, numbered points
 * and cites. Never throws; non-string input parses as empty.
 */
export function parseCaselistCites(blob: string): ParsedCitedArgument {
  const result: ParsedCitedArgument = { tag: "", points: [], cites: [] }
  if (typeof blob !== "string" || !blob.trim()) return result

  try {
    const text = unescapeCaselistMarkdown(blob.replace(/\r\n?/g, "\n"))
    const headers = findHeaders(text)
    const into = { heading: undefined as string | undefined, tagLines: [] as string[], points: result.points }

    let cursor = 0
    let lastTag = ""
    headers.forEach((header, index) => {
      const chunk = text.slice(cursor, header.start)
      sectionLines(chunk, into)
      lastTag = lastArgumentLine(chunk) || lastTag

      const nextStart = headers[index + 1]?.start ?? text.length
      const { content, quoteStart } = bracketEnd(text, header.open, nextStart, header.opener)
      let quoteText = text.slice(quoteStart, nextStart)
      const trailingCutter = quoteText.match(/^\s*\/\/\s*(\p{L}[\p{L}.'’-]*)/u)
      let cutter: string | undefined
      if (trailingCutter) {
        cutter = trailingCutter[1]!.replace(/[.,;]+$/, "")
        quoteText = quoteText.slice(trailingCutter[0].length)
      }

      // The quote ends where the next numbered point, heading or tag block starts.
      const stop = quoteText.search(/\n\s*(?:\d{1,2}[.)]\s+|#{1,6}\s)/)
      let quoteOwn = stop >= 0 ? quoteText.slice(0, stop) : quoteText
      // Curly-brace dumps often put `- ("Title") cutter` after the braces.
      const peeled = peelTitleAndCutter(quoteOwn)
      quoteOwn = peeled.quote
      if (peeled.cutter) cutter ??= peeled.cutter
      cursor = quoteStart + (trailingCutter?.[0].length ?? 0) + (stop >= 0 ? stop : quoteText.length)

      const fields = readBracket(content, header.shortYear)
      const source =
        fields.source && peeled.title && peeled.title !== fields.source
          ? `${peeled.title}. ${fields.source}`
          : (fields.source ?? peeled.title)
      result.cites.push({
        tag: lastTag,
        shortCite: header.shortCite,
        authors: header.authors,
        shortYear: header.shortYear,
        year: fields.year,
        authorFull: fields.authorFull,
        qualifications: fields.qualifications,
        source,
        url: fields.url,
        cutter: fields.cutter ?? cutter,
        bracket: content.replace(/\s+/g, " ").trim(),
        quote: splitQuote(quoteOwn),
      })
    })
    sectionLines(text.slice(cursor), into)
    result.heading = into.heading
    result.tag = into.tagLines.join("\n")
  } catch {
    // Odd input yields whatever was parsed before the failure.
  }
  return result
}

/** The cite as a plain citation line: `Farquhar 17 [Sebastian Farquhar, …, 2017, Global Priorities Project, https://…]`. */
export function formatParsedCite(cite: ParsedCite): string {
  const bits = [cite.authorFull, cite.qualifications, cite.year, cite.source, cite.url].filter(Boolean)
  return bits.length ? `${cite.shortCite} [${bits.join(", ")}]` : cite.shortCite
}

/**
 * The short cite alone (`Farquhar 17`, `Munevar 14`) from a cite blob, or
 * `undefined` when the regex parser finds none.
 */
export function shortCiteFromBlob(blob: string | null | undefined): string | undefined {
  if (typeof blob !== "string" || !blob.trim()) return undefined
  return parseCaselistCites(blob).cites[0]?.shortCite
}
