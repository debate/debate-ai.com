/**
 * @fileoverview MDX helpers for Paper concert output: escape prose that is
 * not already markup, and emit the Synergy Slayer section chrome (frontmatter,
 * figure caption, Summaries accordion).
 *
 * @module lib/paper-concert/mdx
 */

/** Escape `{ } < >` in Google Doc prose so MDX does not treat them as JSX. */
export function escapeMdxProse(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function yamlQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function frontmatter(title: string, description: string): string {
  return `---\ntitle: ${yamlQuote(title)}\ndescription: ${yamlQuote(description)}\n---`;
}

export interface OutlinePoint {
  label: string;
  text: string;
}

const OUTLINE_LINE = /^\s*(\d+)\.\s+(?:\*\*)?([^:*]+?)(?:\*\*)?:\s+(.+)$/;

/** Parse `1. Label: summary` outline lines from a Google Doc section. */
export function parseOutlinePoints(block: string): OutlinePoint[] {
  const points: OutlinePoint[] = [];
  for (const line of block.split("\n")) {
    const match = OUTLINE_LINE.exec(line.trim());
    if (!match) continue;
    points.push({ label: match[2]!.trim(), text: match[3]!.trim() });
  }
  return points;
}

export function summariesAccordion(points: readonly OutlinePoint[]): string {
  if (points.length === 0) return "";
  const items = points
    .map((point, i) => `${i + 1}. **${escapeMdxProse(point.label)}:** ${escapeMdxProse(point.text)}`)
    .join("\n");
  return [
    "import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';",
    "",
    '<Accordions type="single" defaultValue="Summaries">',
    '<Accordion title="Summaries">',
    "",
    items,
    "",
    "</Accordion>",
    "</Accordions>",
  ].join("\n");
}

export function figureCaption(line: string): string | null {
  const match = /^\s*Figure\s+\d+:\s*(.+)$/i.exec(line.trim());
  return match ? match[1]!.trim() : null;
}

/** Number body paragraphs `1. …` the way the journal papers do. */
export function numberedParagraphs(paragraphs: readonly string[]): string {
  return paragraphs
    .map((paragraph, i) => `${i + 1}. ${escapeMdxProse(paragraph)}`)
    .join("\n\n");
}
