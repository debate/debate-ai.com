/**
 * @fileoverview The free preview of a file for sale: its table of contents.
 *
 * Debate Editor renders the Verbatim outline as headings — pocket `h1`, hat
 * `h2`, block `h3`, tag `h4` — and everything a buyer pays for (cites, card
 * text, highlighting, analytics) sits outside them. So the preview is the
 * heading text and nothing else. Impact files often tag a card with the full
 * cite; those preview lines keep only the short cite (`Ratner 84`).
 *
 * Regex rather than a DOM parser so the same code runs in the Worker, in the
 * browser and in tests.
 *
 * @module debate-file-market/outline
 */

import type { OutlineEntry, OutlineLevel } from "./types";

/** The most headings a preview keeps. */
export const MAX_OUTLINE_ENTRIES = 1000;
/** The longest heading a preview keeps, in characters. */
export const MAX_HEADING_LENGTH = 200;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[name.toLowerCase()] ?? match;
  });
}

function cleanHeading(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_HEADING_LENGTH);
}

/** Impact files are named with the word impact or impacts, as in `impact Util Good preseason.docx`. */
const IMPACT_FILE_RE = /\bimpacts?\b/i;

/**
 * Parenthetical citation on a debate cite line, e.g.
 * `(Leonard, 12 Hofstra L. Rev. 723, AG)`.
 */
const CITE_PAREN_RE = /\s*\([^)]*\)/g;

/** A name word: capitalised, letters plus apostrophes / hyphens. */
const CITE_NAME = String.raw`\p{Lu}[\p{L}'’.-]+`;
/**
 * Short cite at the start of a line: `Ratner 84`, `Smith & Jones 19`,
 * `Smith et al. 2021`, `Smith '21`, `Smith ND`.
 */
const SHORT_CITE_RE = new RegExp(
  String.raw`^(${CITE_NAME}(?:\s+et\s+al\.?|\s*(?:&|\band\b)\s+${CITE_NAME})?)\s+['’]?(\d{4}|\d{2}|ND)\b`,
  "u",
);

/** True when `title` names an impact file, so its preview cites should shrink. */
export function isImpactFileTitle(title: string): boolean {
  return IMPACT_FILE_RE.test(title.replace(/\.(docx?|cmir|html?)$/i, ""));
}

/**
 * A cite line reduced to author and year. Parentheses come off with the cite
 * regex; qualifications between the short cite and that parenthesis are
 * dropped. Lines that are not cites stay as they are.
 *
 * `Ratner 84 – Professor of Law, USC (Leonard, 12 Hofstra L. Rev. 723, AG)`
 * becomes `Ratner 84`.
 */
export function shortenImpactPreviewCite(text: string): string {
  const withoutParen = text.replace(CITE_PAREN_RE, " ").replace(/\s+/g, " ").trim();
  const match = SHORT_CITE_RE.exec(withoutParen);
  if (!match) return text;
  return withoutParen.slice(0, match[0].length).trim();
}

/**
 * The preview of `outline` for a file named `title`. Impact files keep only
 * the short cite on cite-looking lines; every other file is unchanged.
 */
export function previewOutlineForFile(outline: OutlineEntry[], title: string): OutlineEntry[] {
  if (!isImpactFileTitle(title)) return outline;
  return outline.map((entry) => {
    const text = shortenImpactPreviewCite(entry.text);
    return text === entry.text ? entry : { ...entry, text };
  });
}

/** The `h1`–`h4` headings of `html`, in document order, as plain text. */
export function outlineFromHtml(html: string): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  const heading = /<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = heading.exec(html)) && entries.length < MAX_OUTLINE_ENTRIES) {
    const text = cleanHeading(decodeEntities(match[2].replace(/<[^>]*>/g, " ")));
    if (text) entries.push({ level: Number(match[1]) as OutlineLevel, text });
  }
  return entries;
}

/**
 * Validates an outline the browser sent. Returns `null` when it is not an
 * array; drops entries that are not `{ level: 1–4, text }`, and trims and
 * caps what remains.
 */
export function sanitizeOutline(input: unknown): OutlineEntry[] | null {
  if (!Array.isArray(input)) return null;
  const entries: OutlineEntry[] = [];
  for (const item of input) {
    if (entries.length >= MAX_OUTLINE_ENTRIES) break;
    if (!item || typeof item !== "object") continue;
    const { level, text } = item as { level?: unknown; text?: unknown };
    if (level !== 1 && level !== 2 && level !== 3 && level !== 4) continue;
    if (typeof text !== "string") continue;
    const clean = cleanHeading(text);
    if (clean) entries.push({ level, text: clean });
  }
  return entries;
}
