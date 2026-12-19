/**
 * @fileoverview Split a scraped Google Doc into journal MDX sections and a
 * separate References block. Outline summaries become the section accordion;
 * the second run of each numbered heading is the body.
 *
 * @module lib/paper-concert/convert
 */

import {
  escapeMdxProse,
  figureCaption,
  frontmatter,
  numberedParagraphs,
  parseOutlinePoints,
  summariesAccordion,
  type OutlinePoint,
} from "./mdx";
import type { PaperConcertPaper, PaperConcertSection } from "./papers";
import { buildRefDocPage } from "./refdoc";

export interface ConvertedPage {
  slug: string;
  title: string;
  description: string;
  content: string;
}

export interface ConvertedPaper {
  pages: ConvertedPage[];
  bibliography: string[];
  bodyText: string;
  referencesText: string;
}

function linesOf(text: string): string[] {
  return text.split("\n");
}

function findLine(lines: readonly string[], pred: (line: string) => boolean, from = 0): number {
  for (let i = from; i < lines.length; i++) {
    if (pred(lines[i]!)) return i;
  }
  return -1;
}

function splitReferences(text: string): { body: string; references: string } {
  const lines = linesOf(text);
  const idx = findLine(lines, (line) => /^\s*References\s*$/i.test(line));
  if (idx < 0) return { body: text.trim(), references: "" };
  return {
    body: lines.slice(0, idx).join("\n").trim(),
    references: lines.slice(idx + 1).join("\n").trim(),
  };
}

function isPartHeading(line: string): boolean {
  return /^\s*Part\s+[IVX]+[.:]/i.test(line);
}

function isSectionHeading(line: string, paper: PaperConcertPaper): boolean {
  return paper.sections.some((section) => section.heading.test(line));
}

function isStopHeading(line: string, paper: PaperConcertPaper): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (isPartHeading(trimmed)) return true;
  if (/^Conclusion\s*$/i.test(trimmed)) return true;
  if (/^Major Fields of Critical Theory\s*$/i.test(trimmed)) return true;
  if (/^Outline Summaries\s*$/i.test(trimmed)) return true;
  return isSectionHeading(trimmed, paper);
}

function firstBodyIndex(lines: readonly string[], paper: PaperConcertPaper): number {
  if (paper.id === "critical-theory") {
    const major = findLine(lines, (line) => /^\s*Major Fields of Critical Theory\s*$/i.test(line));
    if (major >= 0) return major;
  }
  if (paper.id === "critiques") {
    const secondPart = findLine(lines, (line) => /^\s*Part I\.\s+The Standard/i.test(line));
    if (secondPart >= 0) return secondPart;
  }
  // Fallback: last occurrence of the first mapped section heading.
  const first = paper.sections[0];
  if (!first) return 0;
  let last = 0;
  for (let i = 0; i < lines.length; i++) {
    if (first.heading.test(lines[i]!)) last = i;
  }
  return last;
}

function sliceSection(lines: readonly string[], start: number, paper: PaperConcertPaper, end: number): string[] {
  const out: string[] = [];
  for (let i = start + 1; i < end; i++) {
    const line = lines[i]!;
    if (isStopHeading(line, paper)) break;
    out.push(line);
  }
  return out;
}

function headingIndex(
  lines: readonly string[],
  section: PaperConcertSection,
  from: number,
  to: number,
): number {
  for (let i = from; i < to; i++) {
    if (section.heading.test(lines[i]!)) return i;
  }
  return -1;
}

function paragraphsOf(blockLines: readonly string[]): { figures: string[]; paragraphs: string[] } {
  const figures: string[] = [];
  const paragraphs: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join(" ").replace(/\s+/g, " ").trim();
    if (text) paragraphs.push(text);
    buf = [];
  };
  for (const raw of blockLines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const caption = figureCaption(line);
    if (caption) {
      flush();
      figures.push(caption);
      continue;
    }
    if (/^\d+\.\s+/.test(line) && !/^\d+\.\s+\S+:/.test(line)) {
      flush();
      paragraphs.push(line.replace(/^\d+\.\s+/, ""));
      continue;
    }
    buf.push(line);
  }
  flush();
  return { figures, paragraphs };
}

function extractAbstract(lines: readonly string[]): string {
  const line = lines.find((row) => /^\s*Abstract\./i.test(row));
  return line ? line.replace(/^\s*Abstract\.\s*/i, "").trim() : "";
}

function extractIntro(lines: readonly string[], bodyStart: number): string {
  const introAt = findLine(lines, (line) => /^\s*Introduction/i.test(line));
  if (introAt < 0 || introAt >= bodyStart) return "";
  const chunk: string[] = [];
  for (let i = introAt + 1; i < bodyStart; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    if (/^Outline/i.test(line) || isPartHeading(line) || /^\d+\.\s+/.test(line)) break;
    if (figureCaption(line)) continue;
    chunk.push(line);
  }
  return chunk.join(" ").replace(/\s+/g, " ").trim();
}

function sectionPage(
  paper: PaperConcertPaper,
  section: PaperConcertSection,
  outline: OutlinePoint[],
  bodyLines: string[],
): ConvertedPage {
  const { figures, paragraphs } = paragraphsOf(bodyLines);
  const description = figures[0] || outline[0]?.text.slice(0, 140) || section.title;
  const parts = [frontmatter(section.title, description), ""];
  if (figures[0]) {
    parts.push(`*Figure: ${escapeMdxProse(figures[0])}*`, "");
  }
  const accordion = summariesAccordion(outline);
  if (accordion) parts.push(accordion, "");
  if (paragraphs.length) parts.push(numberedParagraphs(paragraphs), "");
  return {
    slug: `${paper.paperSlug}/${section.slug}`,
    title: section.title,
    description,
    content: parts.join("\n"),
  };
}

function indexPage(paper: PaperConcertPaper, abstract: string, intro: string): ConvertedPage {
  const links = paper.sections
    .map((section) => `- [${section.title}](/journal/${paper.paperSlug}/${section.slug})`)
    .join("\n\n");
  const content = [
    frontmatter(paper.title, paper.description),
    "",
    abstract ? `**Abstract.** ${escapeMdxProse(abstract)}` : "",
    "",
    intro ? `## Introduction\n\n${escapeMdxProse(intro)}` : "",
    "",
    "## Outline",
    "",
    links,
    "",
    `- [Conclusion](/journal/${paper.paperSlug}/conclusion)`,
    "",
    `- [References](/journal/${paper.paperSlug}/references)`,
    "",
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n");
  return {
    slug: `${paper.paperSlug}/index`,
    title: paper.title,
    description: paper.description,
    content,
  };
}

function conclusionPage(paper: PaperConcertPaper, lines: readonly string[]): ConvertedPage | null {
  const idx = findLine(lines, (line) => /^\s*Conclusion\s*$/i.test(line));
  if (idx < 0) return null;
  const block = sliceSection(lines, idx, paper, lines.length);
  const { figures, paragraphs } = paragraphsOf(block);
  const description = figures[0] || "Conclusion";
  const parts = [frontmatter("Conclusion", description), ""];
  if (figures[0]) parts.push(`*Figure: ${escapeMdxProse(figures[0])}*`, "");
  if (paragraphs.length) parts.push(paragraphs.map((p) => escapeMdxProse(p)).join("\n\n"), "");
  return {
    slug: `${paper.paperSlug}/conclusion`,
    title: "Conclusion",
    description,
    content: parts.join("\n"),
  };
}

/** Convert scraped paper text into MDX section pages plus bibliography lines. */
export function convertPaperText(
  paper: PaperConcertPaper,
  text: string,
  existingReferences?: string | null,
): ConvertedPaper {
  const { body, references } = splitReferences(text);
  const lines = linesOf(body);
  const bodyStart = firstBodyIndex(lines, paper);
  const pages: ConvertedPage[] = [indexPage(paper, extractAbstract(lines), extractIntro(lines, bodyStart))];

  for (const section of paper.sections) {
    const outlineAt = headingIndex(lines, section, 0, bodyStart);
    const outlineLines = outlineAt >= 0 ? sliceSection(lines, outlineAt, paper, bodyStart) : [];
    const outline = parseOutlinePoints(outlineLines.join("\n"));
    const bodyAt = headingIndex(lines, section, bodyStart, lines.length);
    const bodyLines = bodyAt >= 0 ? sliceSection(lines, bodyAt, paper, lines.length) : [];
    pages.push(sectionPage(paper, section, outline, bodyLines));
  }

  const conclusion = conclusionPage(paper, lines);
  if (conclusion) pages.push(conclusion);

  const bibliography = references
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  pages.push({
    slug: `${paper.paperSlug}/references`,
    title: "References",
    description: `Sources cited in ${paper.title}.`,
    content: buildRefDocPage({
      paperTitle: paper.title,
      bibliography,
      existingSource: existingReferences,
    }),
  });

  return { pages, bibliography, bodyText: body, referencesText: references };
}
