/**
 * Elision recovery for the References pages' evidence cards.
 *
 * A card on a References page (`<details><summary>cite</summary><div
 * className="debate-card">description, qualification, stats, <hr />, quote
 * </div></details>`) often quotes a source with `[...]` / `[…]` where text was
 * cut. This module finds those cards, locates the quoted pieces in the source's
 * full text, and rewrites the card so it shows the whole original paragraph(s):
 *
 *  - the quoted pieces keep their own `<u>` / `<mark>` markup;
 *  - the text each `[...]` stood for is wrapped in
 *    `<mark className="debate-elided" title="…">` (styled in
 *    `packages/platform/debate-help-docs/styles/docs.css`), outside any `<u>`, so quoted
 *    and recovered text stay distinguishable;
 *  - the rest of the source paragraph around the quote is added as plain text.
 *
 * Nothing is invented: a card is only rewritten when every quoted piece is
 * found, in order, in the source text. Everything here is pure (no network, no
 * file system); `recover-reference-elisions.mjs` is the CLI that fetches
 * sources and writes the MDX.
 */

/** `[...]`, `[ ... ]`, `[…]`, `[. . .]` — the gap markers cards use. */
export const ELISION_RE = /\[\s*(?:\.\s*\.\s*\.|…)\s*\]/g;
export const ELIDED_CLASS = "debate-elided";
export const ELIDED_TITLE =
  "Omitted from the quoted excerpt (marked [...] in the original card); recovered from the source";

/** Pieces shorter than this (letters and digits) are too weak to locate on their own. */
const MIN_SEGMENT_CHARS = 8;
/** A recovered gap longer than this many source characters is not trusted. */
export const MAX_GAP_CHARS = 6000;
/** Longest stretch added around the quote when the source has no usable paragraph breaks. */
export const MAX_PARAGRAPH_SIDE = 1500;
const INLINE_TAGS = new Set(["u", "mark", "em", "strong", "i", "b", "span", "a", "sup", "sub"]);
/** Length of the head and tail anchors used by the fuzzy match. */
const ANCHOR = 28;
const FAR = Symbol("far");

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", shy: "", thinsp: " ",
  ensp: " ", emsp: " ", eacute: "é", egrave: "è", agrave: "à", ouml: "ö", uuml: "ü",
  auml: "ä", ccedil: "ç", ntilde: "ñ", copy: "©", deg: "°", times: "×", middot: "·",
};

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, name) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return Object.hasOwn(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : whole;
  });
}

/** Text safe inside an MDX JSX element: no entities, JSX braces, tags or markdown emphasis. */
export function escapeMdxText(text) {
  return text.replace(/[&<>{}*_`\\]/g, (c) => `&#${c.charCodeAt(0)};`);
}

const attr = (text) => text.replace(/[&"<>{}]/g, (c) => `&#${c.charCodeAt(0)};`);

/* ------------------------------------------------------------------ cards */

/**
 * The References entries of an MDX page, as `{ index, line, number, summary,
 * url, card, quote }`. `quote` is the card's HTML after its `<hr />` (the
 * `<p>…</p>` of quoted text) with its `start`/`end` offsets inside `line`.
 */
export function parseCards(mdx) {
  const lines = mdx.split("\n");
  const cards = [];
  lines.forEach((line, index) => {
    const head = /^(\d+)\. <details><summary>([\s\S]*?)<\/summary><div className="debate-card">([\s\S]*)<\/div><\/details>\s*$/.exec(line);
    if (!head) return;
    const [, number, summary, card] = head;
    const rule = card.indexOf("<hr />");
    if (rule < 0) return;
    const url = /href="([^"]+)"/.exec(summary)?.[1];
    const start = line.indexOf(card) + rule + "<hr />".length;
    cards.push({
      index,
      line,
      number: Number(number),
      summary: decodeEntities(summary.replace(/<[^>]+>/g, "")),
      url: url ? decodeEntities(url) : undefined,
      card,
      quote: { html: card.slice(rule + "<hr />".length), start, end: start + card.length - rule - "<hr />".length },
    });
  });
  return cards;
}

export const hasElision = (html) => new RegExp(ELISION_RE.source).test(htmlToPlain(html));
export const isRecovered = (html) => html.includes(`className="${ELIDED_CLASS}"`);

export function htmlToPlain(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, ""));
}

/** The quoted text between elision markers: `["a ", " b ", " c"]` for `a [...] b [...] c`. */
export function quoteSegments(quoteHtml) {
  return htmlToPlain(quoteHtml).split(new RegExp(ELISION_RE.source, "g"));
}

/* ---------------------------------------------------------- source text */

const DROP_BLOCKS = /<(script|style|noscript|svg|template|iframe|form|nav|footer|header|aside|button|select|figcaption)\b[\s\S]*?<\/\1\s*>/gi;
const BLOCK_TAGS = /<\/?(?:p|div|li|ul|ol|h[1-6]|blockquote|tr|table|section|article|main|hr|dd|dt|pre)\b[^>]*>/gi;

/** Readable text of an HTML page, paragraphs separated by a blank line. */
export function htmlToSourceText(html, { region = "auto" } = {}) {
  let body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(DROP_BLOCKS, " ");
  if (region === "auto") {
    const articles = [...body.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/gi)].map((m) => m[1]);
    const largest = articles.sort((a, b) => b.length - a.length)[0];
    const main = /<main\b[^>]*>([\s\S]*?)<\/main\s*>/i.exec(body)?.[1];
    body = largest ?? main ?? body;
  }
  const text = body
    .replace(/\s+/g, " ")
    .replace(BLOCK_TAGS, "\n\n")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return tidySourceText(decodeEntities(text));
}

/** Plain text (a PDF's, say): single line breaks are line wraps, blank lines are paragraphs. */
export function plainToSourceText(text) {
  return tidySourceText(
    text
      .replace(/\r/g, "")
      .replace(/-\n(?=[a-z])/g, "")
      .replace(/\f/g, "\n\n")
      .replace(/\n(?!\n)/g, " "),
  );
}

/** Markdown (a reader proxy's output): link and emphasis marks dropped, blank lines kept as paragraphs. */
export function markdownToSourceText(markdown) {
  return tidySourceText(
    markdown
      .replace(/^[\s\S]*?\nMarkdown Content:\n/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^[ \t>#*-]+(?=\S)/gm, "")
      .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
      .replace(/\*(?=\S)([^*\n]*?\S)\*/g, "$1")
      .replace(/(?<!\n)\n(?!\n)/g, " "),
  );
}

/** Publisher boilerplate that PDF and web extraction leave in the middle of a paragraph. */
const SOURCE_NOISE = [
  /\d{6,}, \d{4}, \d+, Downloaded from \S+ by [^[]*\[[^\]]*\]\. See the Terms and Conditions \([^)]*\) on Wiley Online Library for rules of use; OA articles are governed by the applicable Creative Commons License/g,
  /This is an open access article under the terms of the Creative Commons[\s\S]{0,900}?OPEN ACCESS/g,
  /(?:\b\d+ of \d+ )?Philosophy Compass, \d{4}(?:;? ?\d+(?::e\d+)?)?(?: \d+ of \d+)?/g,
  /\n\s*Advertise with us\s*\n/g,
];

function tidySourceText(text) {
  for (const noise of SOURCE_NOISE) text = text.replace(noise, " ");
  return text
    .replace(/[ \t\u00a0\u2009\u202f]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/([,;:])\n{2,}(?=\S)/g, "$1 ")
    .replace(/(\p{Ll})\n{2,}(?=\p{Ll})/gu, "$1 ")
    .replace(/\n{2,}/g, "\n\n")
    .trim();
}

/* ------------------------------------------------------------- matching */

const FOLD = new Map([["’", "'"], ["‘", "'"], ["“", '"'], ["”", '"'], ["–", "-"], ["—", "-"], ["ﬁ", "fi"], ["ﬂ", "fl"], ["ﬀ", "ff"]]);

/**
 * Letters and digits only, lower case, with `map[i]` the offset in `text` of
 * the i-th kept character, so a match can be carried back to the source.
 */
export function normalizeForMatch(text) {
  let norm = "";
  const map = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    const folded = (FOLD.get(ch) ?? ch).normalize("NFKD").replace(/\p{M}/gu, "");
    for (const c of folded.toLowerCase()) {
      if (/[\p{L}\p{N}]/u.test(c)) {
        norm += c;
        map.push(i);
      }
    }
    i += ch.length;
  }
  return { norm, map };
}

const normOnly = (text) => normalizeForMatch(text).norm;

/** `establish[es]` → `establish`: drops a quoter's bracketed insertions, which are not in the source. */
const dropEditorial = (text) => text.replace(/\[[^\]]{1,12}\]/g, "");

/**
 * Finds each quoted piece in the source, in order. Returns `{ ok: true, spans }`
 * with each span's `[start, end)` offsets in `source` (from the first to just
 * past the last letter or digit of the piece), or `{ ok: false, reason }`.
 */
export function locateSegments(source, segments) {
  const { norm, map } = normalizeForMatch(source);
  const wanted = segments.map((text, index) => ({ index, text, norm: normOnly(text), alt: normOnly(dropEditorial(text)) })).filter((s) => s.norm.length > 0);
  if (wanted.length === 0) return { ok: false, reason: "the card has no text outside its [...] markers" };
  const weak = wanted.find((s) => s.norm.length < MIN_SEGMENT_CHARS);
  if (weak) return { ok: false, reason: `quoted piece too short to locate reliably: "${weak.text.trim()}"` };

  const spans = [];
  const notes = [];
  let cursor = 0;
  for (const piece of wanted) {
    let at = norm.indexOf(piece.norm, cursor);
    let fuzzy = false;
    if (at < 0 && piece.alt !== piece.norm && piece.alt.length >= MIN_SEGMENT_CHARS) {
      at = norm.indexOf(piece.alt, cursor);
      if (at >= 0) piece.norm = piece.alt;
    }
    if (at < 0) {
      const head = piece.norm.slice(0, ANCHOR);
      const tail = piece.norm.slice(-ANCHOR);
      const h = norm.indexOf(head, cursor);
      const t = h < 0 ? -1 : norm.indexOf(tail, h + Math.max(0, piece.norm.length - ANCHOR - 24));
      const span = t - h + tail.length;
      if (h < 0 || t < 0 || span > piece.norm.length * 1.25 + 40) {
        return { ok: false, reason: `quoted piece not found in the source: "${piece.text.trim().slice(0, 80)}…"` };
      }
      at = h;
      fuzzy = true;
      piece.norm = norm.slice(h, t + tail.length);
      notes.push(`piece ${piece.index + 1} matched approximately`);
    }
    if (spans.length === 0 && norm.indexOf(piece.norm, at + 1) >= 0) notes.push("first piece occurs more than once; first occurrence used");
    const end = at + piece.norm.length;
    spans.push({ index: piece.index, start: map[at], end: map[end - 1] + 1, fuzzy });
    cursor = end;
  }
  return { ok: true, spans, notes };
}

/** Offsets of the paragraph of `source` that holds `pos`. */
export function paragraphAt(source, pos) {
  const startBreak = source.lastIndexOf("\n\n", pos - 1);
  const endBreak = source.indexOf("\n\n", pos);
  let start = startBreak < 0 ? sentenceStartNear(source, pos, pos, 0) : startBreak + 2;
  let end = endBreak < 0 ? source.length : endBreak;
  if (end - pos > MAX_PARAGRAPH_SIDE) end = sentenceEndNear(source, pos, pos + MAX_PARAGRAPH_SIDE, end);
  if (pos - start > MAX_PARAGRAPH_SIDE) start = sentenceStartNear(source, pos, pos - MAX_PARAGRAPH_SIDE, start);
  return { start, end };
}

const SENTENCE_END = /[.!?]["”’')\]]*\s+(?=[A-Z“"‘(\d])/g;

/** Last sentence end at or before `limit` (else the first one after `pos`), so the extension stays sentence-aligned. */
function sentenceEndNear(source, pos, limit, hardEnd) {
  const window = source.slice(pos, hardEnd);
  let best = -1;
  for (const m of window.matchAll(SENTENCE_END)) {
    if (m.index + 1 > limit - pos && best >= 0) break;
    best = m.index + m[0].trimEnd().length;
  }
  return best < 0 ? Math.min(hardEnd, limit) : pos + best;
}

/** First sentence start at or after `limit` (else the last one before `pos`). */
function sentenceStartNear(source, pos, limit, hardStart) {
  const window = source.slice(hardStart, pos);
  let best = -1;
  for (const m of window.matchAll(SENTENCE_END)) {
    const at = hardStart + m.index + m[0].length;
    if (at >= limit) {
      best = at;
      break;
    }
    best = at;
  }
  return best < 0 ? Math.max(hardStart, limit) : best;
}

/* ----------------------------------------------------- punctuation trim */

const foldPunct = (c) => FOLD.get(c) ?? c;
const isWord = (c) => /[\p{L}\p{N}]/u.test(c);

/** Drops from the start of `gap` the punctuation the quoted piece already ended with. */
function eatLeading(gap, quotedTail) {
  const tail = [...quotedTail.trimEnd()].reverse().join("").match(/^[^\p{L}\p{N}]*/u)[0];
  const punct = [...tail].reverse().filter((c) => !/\s/.test(c));
  let i = 0;
  for (const c of punct) {
    while (/\s/.test(gap[i] ?? "")) i++;
    if (foldPunct(gap[i]) !== foldPunct(c)) break;
    i++;
  }
  return gap.slice(i);
}

/** Drops from the end of `gap` the punctuation the next quoted piece already began with. */
function eatTrailing(gap, quotedHead) {
  const lead = quotedHead.trimStart().match(/^[^\p{L}\p{N}]*/u)[0];
  const punct = [...lead].filter((c) => !/\s/.test(c)).reverse();
  let j = gap.length;
  for (const c of punct) {
    while (/\s/.test(gap[j - 1] ?? "")) j--;
    if (foldPunct(gap[j - 1]) !== foldPunct(c)) break;
    j--;
  }
  return gap.slice(0, j);
}

/* ------------------------------------------------------------- recovery */

function sourceToMdx(text) {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => escapeMdxText(paragraph.replace(/\s+/g, " ").trim()))
    .filter(Boolean)
    .join("<br /><br />");
}

function elidedMark(text) {
  return `<mark className="${ELIDED_CLASS}" title="${attr(ELIDED_TITLE)}">${sourceToMdx(text)}</mark>`;
}

/**
 * Rebuilds a quote's HTML with each `[...]` replaced by the source text it
 * stood for (`gaps`, one string per marker), closing and reopening any
 * `<u>` / `<mark>` around the recovered mark, and adding `before` / `after`
 * (the rest of the source paragraph) as plain text at the ends.
 */
export function rebuildQuote(quoteHtml, gaps, before = "", after = "") {
  const out = [];
  const stack = [];
  let marker = 0;
  const inline = () => stack.filter((t) => INLINE_TAGS.has(t.name));
  const reopen = () => inline().map((t) => t.open).join("");
  const close = () => inline().reverse().map((t) => `</${t.name}>`).join("");
  for (const token of quoteHtml.match(/<[^>]+>|[^<]+/g) ?? []) {
    if (token[0] === "<") {
      const tag = /^<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>$/i.exec(token);
      if (tag && !tag[3]) {
        if (tag[1]) stack.pop();
        else stack.push({ name: tag[2], open: token });
      }
      out.push(token);
      continue;
    }
    const pieces = token.split(new RegExp(ELISION_RE.source, "g"));
    pieces.forEach((piece, i) => {
      let text = piece;
      if (i < pieces.length - 1) {
        const gap = gaps[marker++];
        if (gap === undefined) {
          out.push(text, "[…]");
          return;
        }
        if (typeof gap === "object") {
          const tail = gap.tail ? ` ${sourceToMdx(gap.tail)}` : "";
          const head = gap.head ? `${sourceToMdx(gap.head)} ` : "";
          out.push(text.trimEnd(), close(), tail, " […] ", head, reopen());
          return;
        }
        if (/^[,.;:?!)”’'"]/.test(gap)) text = text.trimEnd();
        out.push(text, close(), elidedMark(gap), reopen());
      } else {
        out.push(text);
      }
    });
  }
  const html = out.join("");
  const lead = before.trim() ? `${sourceToMdx(before)}${/[(“‘"'\[]$/.test(before.trimEnd()) ? "" : " "}` : "";
  const trail = after.trim() ? `${/^[\p{L}\p{N}(“"'‘]/u.test(after.trimStart()) ? " " : ""}${sourceToMdx(after)}` : "";
  return tidyEmpty(wrapParagraph(html, lead, trail));
}

/** Puts `lead` / `trail` inside the outer `<p>…</p>` of the quote. */
function wrapParagraph(html, lead, trail) {
  const p = /^(\s*<p[^>]*>)([\s\S]*)(<\/p>\s*)$/.exec(html);
  return p ? `${p[1]}${lead}${p[2]}${trail}${p[3]}` : `${lead}${html}${trail}`;
}

/** Removes `<u></u>`-style pairs the split left empty. */
function tidyEmpty(html) {
  let prev;
  do {
    prev = html;
    html = html.replace(/<(u|mark|em|strong)(?: [^>]*)?><\/\1>/g, "");
  } while (html !== prev);
  return html;
}

/**
 * Recovers one card's quote from the source text.
 * Returns `{ status: "recovered", html, gaps, notes }` or
 * `{ status: "unrecovered", reason }`.
 */
export function recoverQuote(quoteHtml, source) {
  if (isRecovered(quoteHtml)) return { status: "unrecovered", reason: "already recovered" };
  const segments = quoteSegments(quoteHtml);
  if (segments.length < 2) return { status: "unrecovered", reason: "no [...] markers" };
  const found = locateSegments(source, segments);
  if (!found.ok) return { status: "unrecovered", reason: found.reason };
  const { spans, notes } = found;

  const lastSegment = segments.map((s, i) => (normOnly(s) ? i : -1)).filter((i) => i >= 0).at(-1);
  const firstSegment = segments.findIndex((s) => normOnly(s));
  const spanOf = (i) => spans.find((s) => s.index === i);
  const gaps = [];
  for (let m = 0; m < segments.length - 1; m++) {
    const left = spanOf(m);
    const right = spanOf(m + 1);
    if (!left || !right) {
      gaps.push(undefined);
      notes.push(`marker ${m + 1} is at the edge of the quote and was left as […]`);
      continue;
    }
    const raw = source.slice(left.end, right.start);
    const gap = eatTrailing(eatLeading(raw, segments[m]), segments[m + 1]).trim();
    if (!gap) {
      gaps.push(undefined);
      notes.push(`marker ${m + 1}: nothing between the pieces in the source`);
    } else if (raw.length > MAX_GAP_CHARS) {
      gaps.push(FAR);
      notes.push(`marker ${m + 1}: the pieces are ${raw.length} characters apart in the source, so it was left as […]`);
    } else {
      gaps.push(gap);
    }
  }
  if (gaps.every((g) => g === undefined)) return { status: "unrecovered", reason: "no text found between the quoted pieces" };

  const first = spanOf(firstSegment);
  const last = spanOf(lastSegment);
  const paraTail = (span, segment) => {
    const { end } = paragraphAt(source, Math.max(span.end - 1, 0));
    return eatLeading(source.slice(span.end, end), segment).trimEnd();
  };
  const paraHead = (span, segment) => {
    const { start } = paragraphAt(source, span.start);
    return eatTrailing(source.slice(start, span.start), segment).trimStart();
  };
  for (let m = 0; m < gaps.length; m++) {
    if (gaps[m] !== FAR) continue;
    gaps[m] = { far: true, tail: paraTail(spanOf(m), segments[m]), head: paraHead(spanOf(m + 1), segments[m + 1]) };
  }
  const before = paraHead(first, segments[firstSegment]);
  const after = paraTail(last, segments[lastSegment]);
  const status = gaps.some((g) => typeof g === "string") ? "recovered" : "partial";
  if (status === "partial") return { status: "unrecovered", reason: `the quoted pieces are not close together in the source: ${notes.join("; ")}` };
  return { status, html: rebuildQuote(quoteHtml, gaps, before, after), gaps, notes };
}

/** Replaces each card's quote in the MDX; `replacements` maps a parsed card to its new quote HTML. */
export function applyRecoveries(mdx, replacements) {
  const lines = mdx.split("\n");
  for (const [card, html] of replacements) {
    const line = lines[card.index];
    lines[card.index] = line.slice(0, card.quote.start) + html + line.slice(card.quote.end);
  }
  return lines.join("\n");
}
