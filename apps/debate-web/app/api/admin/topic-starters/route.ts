/**
 * @fileoverview Admin-only Topic Starter importer.
 *
 * Accepts one `.docx` or a `.zip` of them, converts each with Debate Editor to
 * its native `.cmir` and files it under a folder tree mirroring the archive.
 * Every file in the library is a `.cmir`: it is the only format that holds
 * what Debate Editor's importer reads out of a Verbatim document — the card
 * outline, comments, images and marks the card HTML this replaces flattened
 * away — and it is what the editor opens the file from.
 *
 * The admin picks a format, year and topic for the upload; its topic code
 * (`vcx27`, `lda27`) is stamped on every row the import creates, so the
 * files land in that topic's own tree in Debate Editor (see
 * `@debate-ai/reason-docs/lib/topic-starters/topic-scope`). An upload that
 * names no topic files under the default topic, as before.
 *
 * Each file row also gets its author — the `.docx`'s own `dc:creator`, else
 * the importing admin — and its size stats (quotes, blocks, pages,
 * characters; `lib/file-stats/columns.ts`), so the sidebar can show them on
 * hover.
 *
 * Imports are fault-tolerant per file: one unreadable DOCX no longer aborts
 * the batch, and every failure comes back with a coded reason the admin UI
 * can show and a structured `console.error` line the server logs can be
 * searched by.
 *
 * @module app/api/admin/topic-starters/route
 */
import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import {
  collectDocxEntries,
  describeDocxImportError,
  readDocxAuthor,
  summarizeImportOutcome,
  type DocxImportFailure,
} from "@debate-ai/card-parser";
import { TOPIC_STARTER_FORMATS } from "@debate-ai/reason-docs/lib/topic-starters/format";
import { docxToStoredCmir } from "@debate-ai/reason-docs/lib/topic-starters/import";
import { parseTopicStarterTopicCode } from "@debate-ai/reason-docs/lib/topic-starters/topic-scope";
import { findTopicByCode } from "@debate-ai/reason-docs/lib/reason-docs/topic-codes";
import { getAdminAccess, getStaffAccess } from "@/lib/auth/admin";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { topicStarterItems } from "@/lib/database/schema";
import { ensureTopicStarterColumns } from "@/lib/topic-starters/changes";
import { refreshTopicStarterFileIndexQuietly } from "@/lib/topic-starters/file-index";
import { logImportEvent, newImportId } from "@debate-ai/webview/lib/admin/import-log";
import { getSession } from "@/lib/auth/session";
import { fileStatColumns } from "@/lib/file-stats/columns";

/** Every catalogue row, published or not, without content — the admin panel's
 * Topic starters tree. Moderators too. */
export async function GET() {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = await getCorpusDBFromContext();
  await ensureTopicStarterColumns(db);
  // The tree only — every row's `.cmir` would make this a multi-megabyte read.
  return NextResponse.json({
    items: await db
      .select({
        id: topicStarterItems.id,
        title: topicStarterItems.title,
        format: topicStarterItems.format,
        parentId: topicStarterItems.parentId,
        isFolder: topicStarterItems.isFolder,
        tags: topicStarterItems.tags,
        published: topicStarterItems.published,
        year: topicStarterItems.year,
        topicCode: topicStarterItems.topicCode,
        updatedAt: topicStarterItems.updatedAt,
        author: topicStarterItems.author,
        quoteCount: topicStarterItems.quoteCount,
        blockCount: topicStarterItems.blockCount,
        pageCount: topicStarterItems.pageCount,
        charCount: topicStarterItems.charCount,
      })
      .from(topicStarterItems)
      .orderBy(asc(topicStarterItems.title)),
  });
}

export async function POST(request: NextRequest) {
  const importId = newImportId();
  const startedAt = Date.now();

  const { isAdmin, email } = await getAdminAccess();
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // The whole handler is wrapped so a thrown error can never reach the client
  // as an HTML error page — the uploader parses JSON, and an HTML body there
  // shows up as an unrelated "Unexpected token '<'" instead of the real cause.
  try {
    const form = await request.formData();
    const upload = form.get("file");
    if (!(upload instanceof File)) {
      return failure(importId, "no-file", "Choose a .docx or .zip file.", 400);
    }

    const rootName =
      form.get("title")?.toString().trim() || upload.name.replace(/\.(docx|zip)$/i, "");
    const published = form.get("published") !== "false";
    const rawTopic = form.get("topicCode")?.toString() ?? "";
    const topicCode = parseTopicStarterTopicCode(rawTopic);
    if (rawTopic.trim() && !findTopicByCode(topicCode)) {
      return failure(importId, "unknown-topic", `"${rawTopic.trim()}" is not a topic this site knows. Pick a format, year and topic from the lists.`, 400);
    }
    // The topic names its own year; a separate year field only matters for
    // an upload filed under no topic.
    const year = findTopicByCode(topicCode)?.year ?? parseYear(form.get("year")?.toString() ?? null);

    logImportEvent({
      importId,
      stage: "received",
      admin: email,
      fileName: upload.name,
      fileSize: upload.size,
      contentType: upload.type || null,
      topicCode,
    });

    let entries;
    try {
      entries = await collectDocxEntries(upload.name, await upload.arrayBuffer());
    } catch (error) {
      const { code, reason } = describeDocxImportError(error);
      logImportEvent({
        importId,
        stage: "rejected",
        fileName: upload.name,
        fileSize: upload.size,
        code,
        reason,
        error,
      });
      return NextResponse.json({ importId, error: reason, code }, { status: 400 });
    }

    const importerName = (await getSession())?.user?.name?.trim() || null;
    const db = await getCorpusDBFromContext();
    // A D1 made before `year` existed rejects every insert below without this.
    await ensureTopicStarterColumns(db);
    const [rootRow] = await db
      .insert(topicStarterItems)
      .values({
        title: rootName,
        isFolder: true,
        tags: JSON.stringify(["topic-starter"]),
        published,
        year,
        topicCode,
      })
      .returning();
    const root = requireRow(rootRow, "root folder");

    const folders = new Map<string, number>([["", root.id]]);
    const failures: DocxImportFailure[] = [];
    let imported = 0;

    for (const entry of entries) {
      try {
        // Convert before touching the database so a bad file leaves no
        // half-created folder rows behind.
        const content = await docxToStoredCmir(entry.bytes);
        const author = (await readDocxAuthor(entry.bytes)) ?? importerName;
        const stats = await fileStatColumns(content, TOPIC_STARTER_FORMATS.cmir);
        const parts = entry.path.split("/").filter(Boolean);
        let parentId = root.id;
        for (let index = 0; index < parts.length - 1; index++) {
          const path = parts.slice(0, index + 1).join("/");
          const existing = folders.get(path);
          if (existing !== undefined) {
            parentId = existing;
            continue;
          }
          const [folder] = await db
            .insert(topicStarterItems)
            .values({
              title: parts[index]!,
              parentId,
              isFolder: true,
              tags: JSON.stringify(["folder"]),
              published,
              year,
              topicCode,
            })
            .returning();
          const folderId: number = requireRow(folder, "folder").id;
          folders.set(path, folderId);
          parentId = folderId;
        }

        await db.insert(topicStarterItems).values({
          title: parts.at(-1)!.replace(/\.docx$/i, ""),
          parentId,
          content,
          // The row holds a `.cmir` whatever it was uploaded as, so the tag
          // names the format the file is kept in, not the one it arrived in.
          format: TOPIC_STARTER_FORMATS.cmir,
          tags: JSON.stringify(["cmir", published ? "public" : "private"]),
          published,
          year,
          topicCode,
          author,
          ...stats,
        });
        imported++;
      } catch (error) {
        const { code, reason } = describeDocxImportError(error);
        failures.push({ path: entry.path, code, reason });
        logImportEvent({
          importId,
          stage: "file-failed",
          fileName: entry.path,
          fileSize: entry.bytes.byteLength,
          code,
          reason,
          error,
        });
      }
    }

    // An import where every file failed leaves an empty folder that only
    // confuses the library, so drop the root we speculatively created.
    if (imported === 0) {
      await db.delete(topicStarterItems).where(eq(topicStarterItems.id, root.id));
    } else if (published) {
      // The sidebar paints from the stored file index; without a rebuild the
      // new files would stay out of every tree until the daily cron.
      await refreshTopicStarterFileIndexQuietly(db);
    }

    const summary = summarizeImportOutcome(imported, failures);
    logImportEvent({
      importId,
      stage: imported === 0 ? "failed" : failures.length > 0 ? "partial" : "succeeded",
      fileName: upload.name,
      fileSize: upload.size,
      reason: summary,
      counts: { found: entries.length, imported, failed: failures.length },
      durationMs: Date.now() - startedAt,
    });

    return NextResponse.json(
      {
        importId,
        root: imported === 0 ? null : root,
        found: entries.length,
        imported,
        failures,
        summary,
        ...(imported === 0 ? { error: summary, code: failures[0]?.code ?? "unknown" } : {}),
      },
      { status: imported === 0 ? 422 : 201 },
    );
  } catch (error) {
    const { code, reason } = describeDocxImportError(error);
    logImportEvent({ importId, stage: "crashed", code, reason, error });
    return NextResponse.json(
      {
        importId,
        code,
        error: `The import failed before it could run: ${reason} (import ${importId})`,
      },
      { status: 500 },
    );
  }
}

/**
 * Asserts that an insert returned the row it was supposed to.
 *
 * Drizzle types `.returning()` as a possibly-empty array; a silent `undefined`
 * here would surface much later as an unexplained null parent id.
 */
function requireRow<T>(row: T | undefined, label: string): T {
  if (!row) throw new Error(`The database did not return the inserted ${label} row.`);
  return row;
}

/** Logs and returns an early rejection in the same shape as a run failure. */
function failure(importId: string, code: string, error: string, status: number) {
  logImportEvent({ importId, stage: "rejected", code, reason: error });
  return NextResponse.json({ importId, code, error }, { status });
}

/**
 * The competition year a form field names, or `null` when it names none.
 *
 * The library groups starters by year, so an import that carries no year
 * leaves the column null rather than writing 0 — a row filed under no year
 * is not the same as one filed under the year 0, and the tree shows the
 * null group as "No year" rather than a bogus season.
 */
function parseYear(raw: string | null): number | null {
  if (raw == null) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const year = Number(trimmed)
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return null
  return year
}
