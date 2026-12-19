/**
 * @fileoverview Paper concert job: scrape stored Google Docs through QwkSearch,
 * detect text updates by hash, convert to MDX sections + RefDoc references,
 * and publish into `synergy_slayer_mdx`.
 *
 * @module lib/paper-concert/run
 */

import type { getDBFromContext } from "@/lib/database/context";
import type { QwkSearchClient } from "@/lib/qwksearch/api-client";
import { ensureSynergySlayerMdxSeeded } from "@/lib/synergy-slayer-mdx/seed";
import { getSynergySlayerMdx, listSynergySlayerMdx, upsertSynergySlayerMdx } from "@/lib/synergy-slayer-mdx/store";
import { convertPaperText } from "./convert";
import { mergeConvertedPages } from "./merge";
import { paperConcertPaper, PAPER_CONCERT_PAPERS, type PaperConcertPaper } from "./papers";
import { scrapePaperDoc } from "./scrape";
import {
  getPaperConcertDoc,
  listPaperConcertDocs,
  recordPaperConcertCheck,
  seedPaperConcertDocs,
} from "./store";
import { hashPaperText } from "./text";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export interface PaperConcertDocStatus {
  id: string;
  title: string;
  url: string;
  paperSlug: string;
  lastTextHash: string | null;
  lastWordCount: number;
  lastCheckedAt: string | null;
  lastPublishedAt: string | null;
  lastStatus: string;
  lastError: string | null;
  changed: boolean;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function paperForRow(id: string, url: string, paperSlug: string, title: string): PaperConcertPaper {
  const known = paperConcertPaper(id);
  if (known) {
    const docId = /\/document\/d\/([a-zA-Z0-9_-]+)/.exec(url)?.[1] ?? known.docId;
    return { ...known, url, title, docId };
  }
  return {
    id,
    title,
    url,
    docId: /\/document\/d\/([a-zA-Z0-9_-]+)/.exec(url)?.[1] ?? "",
    paperSlug,
    description: title,
    sections: [],
  };
}

export async function getPaperConcertStatus(db: Database): Promise<{ docs: PaperConcertDocStatus[] }> {
  const rows = await listPaperConcertDocs(db);
  return {
    docs: rows.map((row) => ({
      id: row.id,
      title: row.title,
      url: row.url,
      paperSlug: row.paperSlug,
      lastTextHash: row.lastTextHash,
      lastWordCount: row.lastWordCount,
      lastCheckedAt: iso(row.lastCheckedAt),
      lastPublishedAt: iso(row.lastPublishedAt),
      lastStatus: row.lastStatus,
      lastError: row.lastError,
      changed: row.lastStatus === "updated",
    })),
  };
}

async function scrapeAndHash(
  db: Database,
  qwk: QwkSearchClient,
  id: string,
): Promise<{ paper: PaperConcertPaper; text: string; hash: string; words: number; changed: boolean }> {
  const row = await getPaperConcertDoc(db, id);
  if (!row) throw new Error("not_found");
  const paper = paperForRow(row.id, row.url, row.paperSlug, row.title);
  const scraped = await scrapePaperDoc(paper, qwk, row.url);
  const hash = await hashPaperText(scraped.text);
  return {
    paper,
    text: scraped.text,
    hash,
    words: scraped.words,
    changed: row.lastTextHash !== hash,
  };
}

/** Scrape each stored Doc and record whether the text hash moved. Does not publish. */
export async function checkPaperConcert(
  db: Database,
  qwk: QwkSearchClient,
  paperId?: string,
): Promise<{ docs: PaperConcertDocStatus[] }> {
  await seedPaperConcertDocs(db);
  const ids = paperId ? [paperId] : PAPER_CONCERT_PAPERS.map((paper) => paper.id);
  for (const id of ids) {
    try {
      const result = await scrapeAndHash(db, qwk, id);
      await recordPaperConcertCheck(db, id, {
        lastTextHash: result.hash,
        lastWordCount: result.words,
        lastStatus: result.changed ? "updated" : "unchanged",
        lastError: null,
      });
    } catch (error) {
      await recordPaperConcertCheck(db, id, {
        lastStatus: "error",
        lastError: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return getPaperConcertStatus(db);
}

async function existingPages(db: Database, paperSlug: string): Promise<Map<string, string>> {
  await ensureSynergySlayerMdxSeeded(db);
  const rows = await listSynergySlayerMdx(db);
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.slug === paperSlug || row.slug.startsWith(`${paperSlug}/`)) {
      map.set(row.slug, row.content);
    }
  }
  return map;
}

/** Convert and publish papers whose text changed, or every paper when `force`. */
export async function ingestPaperConcert(
  db: Database,
  qwk: QwkSearchClient,
  options: { paperId?: string; force?: boolean } = {},
): Promise<{ docs: PaperConcertDocStatus[]; published: Array<{ id: string; pages: number }> }> {
  await seedPaperConcertDocs(db);
  const ids = options.paperId ? [options.paperId] : PAPER_CONCERT_PAPERS.map((paper) => paper.id);
  const published: Array<{ id: string; pages: number }> = [];

  for (const id of ids) {
    try {
      const result = await scrapeAndHash(db, qwk, id);
      if (!result.changed && !options.force) {
        await recordPaperConcertCheck(db, id, {
          lastTextHash: result.hash,
          lastWordCount: result.words,
          lastStatus: "unchanged",
          lastError: null,
        });
        continue;
      }

      const existing = await existingPages(db, result.paper.paperSlug);
      const converted = convertPaperText(
        result.paper,
        result.text,
        existing.get(`${result.paper.paperSlug}/references`) ?? null,
      );
      const merged = mergeConvertedPages(converted.pages, existing);
      for (const page of merged) {
        await upsertSynergySlayerMdx(db, page);
      }
      published.push({ id, pages: merged.length });
      await recordPaperConcertCheck(db, id, {
        lastTextHash: result.hash,
        lastWordCount: result.words,
        lastStatus: "published",
        lastError: null,
        published: true,
      });
    } catch (error) {
      await recordPaperConcertCheck(db, id, {
        lastStatus: "error",
        lastError: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { ...(await getPaperConcertStatus(db)), published };
}

/** Used by tests that need a page after ingest without listing everything. */
export { getSynergySlayerMdx };
