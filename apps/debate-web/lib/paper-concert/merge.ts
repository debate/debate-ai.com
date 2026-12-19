/**
 * @fileoverview Keep published Synergy formatting when Google Doc wording has
 * not changed: `==highlights==`, figures, YouTube embeds, and RefDoc cards.
 *
 * @module lib/paper-concert/merge
 */

import type { ConvertedPage } from "./convert";
import { stripPaperMarkup } from "./text";

function numberedItems(content: string): string[] {
  const items: string[] = [];
  for (const line of content.split("\n")) {
    const match = /^\d+\.\s+(.*)$/.exec(line);
    if (match) items.push(match[1]!);
  }
  return items;
}

function replaceNumberedItems(content: string, nextItems: readonly string[]): string {
  let i = 0;
  return content
    .split("\n")
    .map((line) => {
      const match = /^(\d+\.\s+)(.*)$/.exec(line);
      if (!match || i >= nextItems.length) return line;
      const replacement = nextItems[i++]!;
      return `${match[1]}${replacement}`;
    })
    .join("\n");
}

/**
 * When a converted paragraph matches an existing published paragraph after
 * markup is stripped, keep the published wording (highlights and all).
 */
export function mergeSectionPage(converted: ConvertedPage, existingContent: string | null): ConvertedPage {
  if (!existingContent?.trim()) return converted;
  if (converted.slug.endsWith("/references") || converted.slug.endsWith("/index")) {
    return converted.slug.endsWith("/index")
      ? { ...converted, content: mergeIndexPage(converted.content, existingContent) }
      : converted;
  }

  const existingItems = numberedItems(existingContent);
  const convertedItems = numberedItems(converted.content);
  if (existingItems.length === 0) return converted;

  const mergedItems = convertedItems.map((item) => {
    const key = stripPaperMarkup(item);
    const match = existingItems.find((old) => stripPaperMarkup(old) === key);
    return match ?? item;
  });

  // Keep the published page chrome (figure image, accordion import) and only
  // swap paragraphs whose wording changed.
  if (existingItems.length === convertedItems.length) {
    return { ...converted, content: replaceNumberedItems(existingContent, mergedItems) };
  }

  return { ...converted, content: replaceNumberedItems(converted.content, mergedItems) };
}

function mergeIndexPage(converted: string, existing: string): string {
  const convertedAbstract = /\*\*Abstract\.\*\*\s+(.+)/.exec(converted)?.[1];
  if (!convertedAbstract) return existing;
  const existingAbstract = /\*\*Abstract\.\*\*\s+(.+)/.exec(existing)?.[1];
  if (existingAbstract && stripPaperMarkup(existingAbstract) === stripPaperMarkup(convertedAbstract)) {
    return existing;
  }
  if (existingAbstract) {
    return existing.replace(/\*\*Abstract\.\*\*\s+.+/, `**Abstract.** ${convertedAbstract}`);
  }
  return existing;
}

export function mergeConvertedPages(
  pages: readonly ConvertedPage[],
  existingBySlug: ReadonlyMap<string, string>,
): ConvertedPage[] {
  return pages.map((page) => mergeSectionPage(page, existingBySlug.get(page.slug) ?? null));
}
