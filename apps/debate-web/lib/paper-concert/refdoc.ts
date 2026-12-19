/**
 * @fileoverview Convert a Google Doc bibliography into the journal RefDoc
 * standard: a stats table, then one numbered `<details>` card per source.
 * Existing published cards are reused when the citation still matches.
 *
 * @module lib/paper-concert/refdoc
 */

import { stripPaperMarkup } from "./text";

export interface RefDocEntry {
  citation: string;
  cardHtml: string;
}

const URL_RE = /https?:\/\/[^\s)>\]]+/gi;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Split the References block into bibliography lines (one source each). */
export function parseBibliography(block: string): string[] {
  return block
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^references$/i.test(line) && !/^figure\s+\d+/i.test(line));
}

function linkifyCitation(citation: string): string {
  const escaped = escapeHtml(citation);
  return escaped.replace(URL_RE, (url) => {
    const href = url.replace(/[.,;]+$/, "");
    const trailing = url.slice(href.length);
    const label = href.replace(/^https?:\/\//, "");
    return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>${trailing}`;
  });
}

function stubCard(citation: string): string {
  return `<div className="debate-card"><p>${escapeHtml(citation)}</p></div>`;
}

function citationKey(citation: string): string {
  return stripPaperMarkup(citation).replace(/https?:\/\/\S+/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Read RefDoc `<details>` entries from an existing references.mdx page. */
export function parseExistingRefDoc(source: string): RefDocEntry[] {
  const entries: RefDocEntry[] = [];
  for (const line of source.split(/\r?\n/)) {
    const item = /^\d+\.\s+(.*)$/.exec(line);
    if (!item) continue;
    const body = item[1]!.trim();
    const details = /^<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>\s*$/.exec(body);
    if (!details) continue;
    entries.push({ citation: details[1]!.trim(), cardHtml: details[2]!.trim() });
  }
  return entries;
}

function findExisting(citation: string, existing: readonly RefDocEntry[]): RefDocEntry | undefined {
  const key = citationKey(citation);
  if (!key) return undefined;
  return existing.find((entry) => {
    const other = citationKey(entry.citation);
    return other === key || other.includes(key) || key.includes(other);
  });
}

function countMarks(html: string, tag: "mark" | "u"): number {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi");
  let words = 0;
  for (const match of html.matchAll(re)) {
    const text = match[1]!.replace(/<[^>]+>/g, " ").trim();
    if (text) words += text.split(/\s+/).length;
  }
  return words;
}

function statsTable(entries: readonly RefDocEntry[]): string {
  let highlighted = 0;
  let underlined = 0;
  let words = 0;
  for (const entry of entries) {
    highlighted += countMarks(entry.cardHtml, "mark");
    underlined += countMarks(entry.cardHtml, "u");
    const text = entry.cardHtml.replace(/<[^>]+>/g, " ").trim();
    if (text) words += text.split(/\s+/).length;
  }
  return [
    "| 🖍️ Highlighted words | 📝 Underlined words | 📄 Total words | 🗂️ Quotes |",
    "|---:|---:|---:|---:|",
    `| ${highlighted.toLocaleString("en-US")} | ${underlined.toLocaleString("en-US")} | ${words.toLocaleString("en-US")} | ${entries.length} |`,
  ].join("\n");
}

/**
 * Build a RefDoc references page. Matching published cards keep their quote,
 * qualifications and highlighting; new sources get a bibliography stub card.
 */
export function buildRefDocPage(options: {
  paperTitle: string;
  bibliography: readonly string[];
  existingSource?: string | null;
}): string {
  const existing = options.existingSource ? parseExistingRefDoc(options.existingSource) : [];
  const used = new Set<RefDocEntry>();
  const entries: RefDocEntry[] = options.bibliography.map((citation) => {
    const match = findExisting(citation, existing);
    if (match) {
      used.add(match);
      return match;
    }
    return { citation: linkifyCitation(citation), cardHtml: stubCard(citation) };
  });
  // The published journal RefDoc can list more quote cards than the Google Doc
  // bibliography. Keep those cards so a concert publish does not drop them.
  for (const leftover of existing) {
    if (!used.has(leftover)) entries.push(leftover);
  }

  const items = entries
    .map(
      (entry, i) =>
        `${i + 1}. <details><summary>${entry.citation}</summary>${entry.cardHtml}</details>`,
    )
    .join("\n");

  return [
    "---",
    'title: "References"',
    `description: "Sources cited in ${options.paperTitle.replace(/"/g, '\\"')}."`,
    "---",
    "",
    "<CitationStyleSwitcher />",
    "<ExpandAllDetails />",
    "",
    statsTable(entries),
    "",
    items,
    "",
  ].join("\n");
}
