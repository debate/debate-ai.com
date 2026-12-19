/**
 * @fileoverview Scrape a stored Google Doc through the existing QwkSearch
 * article extractor (`GET /api/doc/article`). Tries the public export URLs
 * first, then the stored edit URL.
 *
 * @module lib/paper-concert/scrape
 */

import type { QwkSearchClient } from "@/lib/qwksearch/api-client";
import { googleDocExportUrl, type PaperConcertPaper } from "./papers";
import { paperTextFromExtract, wordCount } from "./text";

export interface ScrapedPaper {
  url: string;
  scrapedFrom: string;
  text: string;
  words: number;
  title?: string;
}

const MIN_WORDS = 80;

function candidateUrls(paper: PaperConcertPaper): string[] {
  return [googleDocExportUrl(paper.docId, "txt"), googleDocExportUrl(paper.docId, "html"), paper.url];
}

/** Extract one stored Google Doc with QwkSearch. */
export async function scrapePaperDoc(
  paper: PaperConcertPaper,
  qwk: QwkSearchClient,
  storedUrl = paper.url,
): Promise<ScrapedPaper> {
  const urls = storedUrl === paper.url ? candidateUrls(paper) : [storedUrl, ...candidateUrls(paper)];
  const seen = new Set<string>();
  let lastError: string | null = null;

  for (const url of urls) {
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const article = await qwk.article(url);
      if (!article?.html?.trim()) {
        lastError = `QwkSearch returned no article for ${url}`;
        continue;
      }
      const text = paperTextFromExtract(article.html);
      const words = wordCount(text);
      if (words < MIN_WORDS) {
        lastError = `Extracted only ${words} words from ${url}`;
        continue;
      }
      return { url: storedUrl, scrapedFrom: url, text, words, title: article.title };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(lastError || `Could not scrape ${paper.title}`);
}
