/**
 * @fileoverview "Recut": rebuilds the full quote of an abbreviated cite from
 * the original source text. A wiki cite keeps the visible segments of a card
 * and replaces what was cut out with `AND` (see `caselist-cites`); given the
 * source article's text, this finds each visible segment in it — exactly, or
 * fuzzily when the extraction differs by a few words — and fills the gaps
 * between neighbouring segments with the source's own words.
 *
 * Nothing is invented: every output character comes from the source text,
 * the stored segments are only used to locate positions, and a segment that
 * cannot be found is reported as `missing` instead of being patched over.
 * Text before a leading elision and after a trailing one is never added,
 * because the cite does not say where the card began or ended.
 *
 * Pure and synchronous; never throws.
 *
 * @module extractors/quote-recut
 */

import type { CiteQuotePart } from "./caselist-cites";

/** One run of the rebuilt quote. */
export interface RecutPiece {
  /**
   * `cut`: a segment of the stored cite, located in the source.
   * `fill`: source text that sat between two cut segments.
   * `elision`: a gap that could not be filled (leading, trailing, or beside a missing segment).
   * `missing`: a stored segment that was not found in the source.
   */
  kind: "cut" | "fill" | "elision" | "missing";
  text: string;
}

/** Where one stored segment landed in the source. */
export interface SegmentMatch {
  /** Index into the cite's text segments. */
  index: number;
  found: boolean;
  /** 0–1: share of the segment's words found in order at that spot, less any extra source words inside it. */
  score: number;
  /** `exact` when the segment matched word for word, `fuzzy` otherwise. */
  method?: "exact" | "fuzzy";
  /** Offsets into the plain source text. */
  start?: number;
  end?: number;
}

export interface RecutResult {
  /** `matched`: every segment was located; `partial`: some; `not_found`: none. */
  status: "matched" | "partial" | "not_found";
  /** 0–1: word-weighted match quality across all segments (0 when none located). */
  confidence: number;
  pieces: RecutPiece[];
  /** The continuous quote from the source, with unfillable gaps shown as `[…]`. */
  text: string;
  segments: SegmentMatch[];
  /** Words taken from the source to fill the gaps between segments. */
  filledWords: number;
}

/** A segment is located when at least this share of its words appear in order. */
export const MIN_SEGMENT_SCORE = 0.8;
/** Segments shorter than this many words must match exactly. */
const MIN_FUZZY_WORDS = 6;
const GRAM = 4;

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "\u201C", rdquo: "\u201D",
  lsquo: "\u2018", rsquo: "\u2019", mdash: "\u2014", ndash: "\u2013", hellip: "\u2026",
};

/** Readable text of extracted article HTML: tags dropped, block ends kept as spaces, entities decoded. */
export function htmlToPlainText(html: string): string {
  if (typeof html !== "string") return "";
  return html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr|section|article)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
      if (entity[0] === "#") {
        const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[entity.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}

interface Canon {
  /** Lower-cased letters and digits, words separated by single spaces. */
  text: string;
  /** `origin[i]` is the index in the original string of `text[i]`. */
  origin: number[];
}

function canonicalize(source: string): Canon {
  let text = "";
  const origin: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < source.length; i++) {
    const folded = source[i]!.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (/^[\p{L}\p{N}]+$/u.test(folded)) {
      if (pendingSpace && text) {
        text += " ";
        origin.push(i);
      }
      pendingSpace = false;
      for (const ch of folded) {
        text += ch;
        origin.push(i);
      }
    } else {
      pendingSpace = true;
    }
  }
  return { text, origin };
}

interface Word {
  value: string;
  /** Start and end (exclusive) in canonical text. */
  start: number;
  end: number;
}

function wordsOf(canon: Canon): Word[] {
  const words: Word[] = [];
  let index = 0;
  for (const value of canon.text.split(" ")) {
    if (value) words.push({ value, start: index, end: index + value.length });
    index += value.length + 1;
  }
  return words;
}

interface Found {
  start: number;
  end: number;
  score: number;
  method: "exact" | "fuzzy";
}

/** Longest common subsequence of word values; returns first and last matched positions in `b`. */
function lcsSpan(a: string[], b: string[]): { length: number; first: number; last: number } {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint16Array(rows * cols);
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      table[i * cols + j] =
        a[i - 1] === b[j - 1]
          ? table[(i - 1) * cols + (j - 1)]! + 1
          : Math.max(table[(i - 1) * cols + j]!, table[i * cols + (j - 1)]!);
    }
  }
  let i = a.length;
  let j = b.length;
  let first = -1;
  let last = -1;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      if (last < 0) last = j - 1;
      first = j - 1;
      i--;
      j--;
    } else if (table[(i - 1) * cols + j]! >= table[i * cols + (j - 1)]!) i--;
    else j--;
  }
  return { length: table[rows * cols - 1]!, first, last };
}

class SourceIndex {
  readonly canon: Canon;
  readonly words: Word[];
  private grams?: Map<string, number[]>;
  private readonly padded: string;

  constructor(plain: string) {
    this.canon = canonicalize(plain);
    this.words = wordsOf(this.canon);
    this.padded = ` ${this.canon.text} `;
  }

  private gramIndex(): Map<string, number[]> {
    if (!this.grams) {
      this.grams = new Map();
      for (let i = 0; i + GRAM <= this.words.length; i++) {
        const key = this.words.slice(i, i + GRAM).map((word) => word.value).join(" ");
        const list = this.grams.get(key);
        if (list) list.push(i);
        else this.grams.set(key, [i]);
      }
    }
    return this.grams;
  }

  /** First word index whose start is at or after canonical offset `offset`. */
  private wordAtOrAfter(offset: number): number {
    let lo = 0;
    let hi = this.words.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.words[mid]!.start < offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  find(segment: string, fromOffset: number): Found | null {
    const target = canonicalize(segment).text;
    if (!target) return null;

    const hit = this.padded.indexOf(` ${target} `, Math.max(0, fromOffset));
    if (hit >= 0) return { start: hit, end: hit + target.length, score: 1, method: "exact" };

    const segWords = target.split(" ");
    if (segWords.length < MIN_FUZZY_WORDS) return null;
    const fromWord = this.wordAtOrAfter(fromOffset);
    const grams = this.gramIndex();
    const slack = Math.max(2, Math.ceil(segWords.length * 0.15));

    const votes = new Map<number, number>();
    for (let i = 0; i + GRAM <= segWords.length; i++) {
      const positions = grams.get(segWords.slice(i, i + GRAM).join(" "));
      if (!positions) continue;
      for (const position of positions) {
        if (position < fromWord) continue;
        const diagonal = position - i;
        votes.set(diagonal, (votes.get(diagonal) ?? 0) + 1);
      }
    }
    if (votes.size === 0) return null;

    let bestDiagonal = 0;
    let bestVotes = 0;
    const diagonals = [...votes.keys()].sort((a, b) => a - b);
    for (const diagonal of diagonals) {
      let total = 0;
      for (const other of diagonals) if (Math.abs(other - diagonal) <= slack) total += votes.get(other)!;
      if (total > bestVotes) {
        bestVotes = total;
        bestDiagonal = diagonal;
      }
    }

    const windowStart = Math.max(fromWord, bestDiagonal - slack);
    const windowEnd = Math.min(this.words.length, bestDiagonal + segWords.length + slack);
    if (windowEnd <= windowStart) return null;
    const window = this.words.slice(windowStart, windowEnd);
    const { length, first, last } = lcsSpan(segWords, window.map((word) => word.value));
    const score = length / Math.max(segWords.length, last - first + 1);
    if (first < 0 || score < MIN_SEGMENT_SCORE) return null;
    return {
      start: window[first]!.start,
      end: window[last]!.end,
      score: Math.round(score * 1000) / 1000,
      method: "fuzzy",
    };
  }
}

const collapse = (text: string) => text.replace(/\s+/g, " ");

/** Widens `[start, end)` over punctuation the stored segment also has at its edges. */
function withEdgePunctuation(source: string, start: number, end: number, segment: string): [number, number] {
  const lead = segment.match(/^[^\p{L}\p{N}]+/u)?.[0].replace(/\s/g, "").length ?? 0;
  const trail = segment.match(/[^\p{L}\p{N}]+$/u)?.[0].replace(/\s/g, "").length ?? 0;
  let s = start;
  let e = end;
  for (let n = 0; n < lead && s > 0 && /[^\p{L}\p{N}\s]/u.test(source[s - 1]!); n++) s--;
  for (let n = 0; n < trail && e < source.length && /[^\p{L}\p{N}\s]/u.test(source[e]!); n++) e++;
  return [s, e];
}

/**
 * Locates the cite's text segments in `source` (plain text — see
 * {@link htmlToPlainText}) and fills the elisions between them.
 */
export function recutQuote(source: string, parts: readonly CiteQuotePart[]): RecutResult {
  const empty: RecutResult = { status: "not_found", confidence: 0, pieces: [], text: "", segments: [], filledWords: 0 };
  try {
    const textParts = parts.filter((part): part is Extract<CiteQuotePart, { kind: "text" }> => part.kind === "text");
    if (typeof source !== "string" || !source.trim() || textParts.length === 0) {
      return { ...empty, segments: textParts.map((_, index) => ({ index, found: false, score: 0 })), pieces: pieceStubs(parts) };
    }

    const index = new SourceIndex(source);
    const matches: SegmentMatch[] = [];
    let cursor = 0;
    let segmentIndex = 0;
    for (const part of parts) {
      if (part.kind !== "text") continue;
      const found = index.find(part.text, cursor);
      if (found) {
        const start = index.canon.origin[found.start]!;
        const end = index.canon.origin[found.end - 1]! + 1;
        const [s, e] = withEdgePunctuation(source, start, end, part.text);
        matches.push({ index: segmentIndex, found: true, score: found.score, method: found.method, start: s, end: e });
        cursor = found.end;
      } else {
        matches.push({ index: segmentIndex, found: false, score: 0 });
      }
      segmentIndex++;
    }

    const pieces: RecutPiece[] = [];
    let lastEnd: number | null = null;
    let gap = false;
    let filledWords = 0;
    let cutIndex = 0;
    for (const part of parts) {
      if (part.kind === "elision") {
        gap = true;
        continue;
      }
      const match = matches[cutIndex++]!;
      if (!match.found || match.start === undefined || match.end === undefined) {
        if (gap) pieces.push({ kind: "elision", text: "[…]" });
        pieces.push({ kind: "missing", text: part.text });
        lastEnd = null;
        gap = false;
        continue;
      }
      if (gap) {
        const between = lastEnd !== null && lastEnd <= match.start ? collapse(source.slice(lastEnd, match.start)) : "";
        if (lastEnd !== null && between) {
          pieces.push({ kind: "fill", text: between });
          if (between.trim()) filledWords += between.trim().split(" ").length;
        } else if (lastEnd === null || lastEnd > match.start) {
          pieces.push({ kind: "elision", text: "[…]" });
        }
      }
      pieces.push({ kind: "cut", text: collapse(source.slice(match.start, match.end)) });
      lastEnd = match.end;
      gap = false;
    }
    if (gap) pieces.push({ kind: "elision", text: "[…]" });

    const located = matches.filter((match) => match.found).length;
    const totalWords = textParts.reduce((sum, part) => sum + part.text.split(/\s+/).length, 0);
    const confidence = totalWords
      ? matches.reduce((sum, match) => sum + match.score * textParts[match.index]!.text.split(/\s+/).length, 0) / totalWords
      : 0;

    return {
      status: located === 0 ? "not_found" : located === matches.length ? "matched" : "partial",
      confidence: Math.round(confidence * 1000) / 1000,
      pieces: located === 0 ? pieceStubs(parts) : pieces,
      text: located === 0 ? "" : joinPieces(pieces),
      segments: matches,
      filledWords,
    };
  } catch {
    return empty;
  }
}

function pieceStubs(parts: readonly CiteQuotePart[]): RecutPiece[] {
  return parts.map((part) => (part.kind === "text" ? { kind: "missing", text: part.text } : { kind: "elision", text: "[…]" }));
}

function joinPieces(pieces: readonly RecutPiece[]): string {
  let out = "";
  for (const piece of pieces) {
    const apart = piece.kind === "elision" || piece.kind === "missing";
    out += apart ? ` ${piece.text} ` : piece.text;
  }
  return out.replace(/\s+/g, " ").trim();
}
