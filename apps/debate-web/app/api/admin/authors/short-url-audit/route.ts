/**
 * @fileoverview Admin audit for extracted Synergy / journal author citations:
 * list short URLs, classify books vs has-URL vs no-URL, validate short links,
 * and attempt to find URLs where missing (Open Library / Crossref).
 *
 * `GET` → audit from the authors SQL tables (no network).
 * `POST { action: "validate", urls?: string[], timeoutMs? }` → check short (or
 * listed) URLs.
 * `POST { action: "find", citationIds?: string[], limit?, timeoutMs? }` → try
 * to resolve missing URLs for a page of no-URL citations.
 *
 * @module app/api/admin/authors/short-url-audit/route
 */
import { NextRequest, NextResponse } from "next/server";
import { buildCitationUrlAudit } from "@debate-ai/help-docs/lib/authors/short-url-audit";
import { getStaffAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { loadAuthorsDatasetFromDb } from "@/lib/authors/load-authors-dataset";
import { checkCitationUrl, findCitationUrl } from "@/lib/authors/short-url-check";

const DEFAULT_VALIDATE_LIMIT = 25;
const MAX_VALIDATE_LIMIT = 100;
const DEFAULT_FIND_LIMIT = 10;
const MAX_FIND_LIMIT = 40;
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_TIMEOUT_MS = 30_000;

async function requireEditor() {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

async function loadDataset() {
  return loadAuthorsDatasetFromDb(await getDBFromContext());
}

/** SQL audit: short URLs, books, has-URL, no-URL. */
export async function GET() {
  const denied = await requireEditor();
  if (denied) return denied;

  try {
    const dataset = await loadDataset();
    const audit = buildCitationUrlAudit(dataset.citations);
    return NextResponse.json({
      ok: true,
      collections: dataset.collections,
      stats: audit.stats,
      shortUrls: audit.shortUrls,
      books: audit.books.map((row) => ({
        id: row.id,
        title: row.title,
        url: row.url,
        urlPresence: row.urlPresence,
        sourceKind: row.sourceKind,
        collection: row.collection,
        entryNumber: row.entryNumber,
        findQueries: row.findQueries,
      })),
      withoutUrl: audit.withoutUrl.map((row) => ({
        id: row.id,
        title: row.title,
        sourceKind: row.sourceKind,
        isBook: row.isBook,
        collection: row.collection,
        entryNumber: row.entryNumber,
        chicagoText: row.chicagoText,
        findQueries: row.findQueries,
      })),
      withUrl: audit.withUrl.map((row) => ({
        id: row.id,
        title: row.title,
        url: row.url,
        sourceKind: row.sourceKind,
        isBook: row.isBook,
        isShortUrl: row.isShortUrl,
        shortUrlProvider: row.shortUrlProvider,
        collection: row.collection,
        entryNumber: row.entryNumber,
      })),
    });
  } catch (error) {
    console.error("authors short-url-audit GET failed:", error);
    return NextResponse.json(
      { error: "Failed to build URL audit", details: (error as Error).message?.slice(0, 500) },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireEditor();
  if (denied) return denied;

  let body: {
    action?: unknown;
    urls?: unknown;
    citationIds?: unknown;
    limit?: unknown;
    timeoutMs?: unknown;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  const timeoutMs = Math.min(
    MAX_TIMEOUT_MS,
    Math.max(1_000, Math.trunc(Number(body.timeoutMs) || DEFAULT_TIMEOUT_MS)),
  );

  try {
    const dataset = await loadDataset();
    const audit = buildCitationUrlAudit(dataset.citations);

    if (action === "validate") {
      const requested =
        Array.isArray(body.urls) && body.urls.every((u) => typeof u === "string")
          ? (body.urls as string[]).map((u) => u.trim()).filter(Boolean)
          : audit.shortUrls.map((row) => row.url);
      const limit = Math.min(
        MAX_VALIDATE_LIMIT,
        Math.max(1, Math.trunc(Number(body.limit) || DEFAULT_VALIDATE_LIMIT)),
      );
      const urls = [...new Set(requested)].slice(0, limit);
      const results = [];
      let valid = 0;
      let invalid = 0;
      let errors = 0;
      let unsafe = 0;
      for (const url of urls) {
        const result = await checkCitationUrl(url, { timeoutMs });
        results.push(result);
        if (result.status === "valid") valid += 1;
        else if (result.status === "invalid") invalid += 1;
        else if (result.status === "unsafe") unsafe += 1;
        else errors += 1;
      }
      return NextResponse.json({
        ok: true,
        action: "validate",
        checked: results.length,
        valid,
        invalid,
        errors,
        unsafe,
        results,
      });
    }

    if (action === "find") {
      const limit = Math.min(
        MAX_FIND_LIMIT,
        Math.max(1, Math.trunc(Number(body.limit) || DEFAULT_FIND_LIMIT)),
      );
      const idFilter =
        Array.isArray(body.citationIds) && body.citationIds.every((id) => typeof id === "string")
          ? new Set(body.citationIds as string[])
          : null;
      const targets = dataset.citations
        .filter((citation) => !citation.url?.trim())
        .filter((citation) => (idFilter ? idFilter.has(citation.id) : true))
        .slice(0, limit);

      const results = [];
      let found = 0;
      let notFound = 0;
      let errors = 0;
      let skipped = 0;
      for (const citation of targets) {
        const result = await findCitationUrl(citation, { timeoutMs });
        results.push(result);
        if (result.status === "found") found += 1;
        else if (result.status === "not_found") notFound += 1;
        else if (result.status === "skipped") skipped += 1;
        else errors += 1;
      }
      return NextResponse.json({
        ok: true,
        action: "find",
        processed: results.length,
        found,
        notFound,
        errors,
        skipped,
        results,
      });
    }

    return NextResponse.json(
      { error: 'action must be "validate" or "find"' },
      { status: 400 },
    );
  } catch (error) {
    console.error("authors short-url-audit POST failed:", error);
    return NextResponse.json(
      { error: "Short URL audit failed", details: (error as Error).message?.slice(0, 500) },
      { status: 500 },
    );
  }
}
