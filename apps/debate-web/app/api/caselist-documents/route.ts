import { NextResponse } from "next/server";
import { getCorpusDBFromContext } from "@/lib/database/context";
import { caselistDocuments } from "@/lib/database/schema";
import { hydrateCaselistDocHtml } from "@/lib/search/card-text-store";
import { eq, and, desc, sql } from "drizzle-orm";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idParam = searchParams.get("id");
  const school = searchParams.get("school");
  const team = searchParams.get("team");
  const caselistSlug = searchParams.get("caselistSlug");
  const limit = Number.parseInt(searchParams.get("limit") ?? "50", 10);
  const offset = Number.parseInt(searchParams.get("offset") ?? "0", 10);
  // `recent=1` with no school or team lists the newest files site-wide (the
  // News tab's "New Files"), capped so it can't page through the archive.
  const recent = searchParams.get("recent") === "1";

  // Single stored speech doc by id — homepage / FIAT full-debate open path.
  if (idParam != null && idParam !== "") {
    const id = Number.parseInt(idParam, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid document id" }, { status: 400 });
    }
    const db = await getCorpusDBFromContext();
    const [row] = await db
      .select({
        id: caselistDocuments.id,
        pathHash: caselistDocuments.pathHash,
        caselistSlug: caselistDocuments.caselistSlug,
        caselistLabel: caselistDocuments.caselistLabel,
        school: caselistDocuments.school,
        team: caselistDocuments.team,
        side: caselistDocuments.side,
        fileName: caselistDocuments.fileName,
        archivePath: caselistDocuments.archivePath,
        html: caselistDocuments.html,
        cardCount: caselistDocuments.cardCount,
        ingestedAt: caselistDocuments.ingestedAt,
        archiveDate: caselistDocuments.archiveDate,
      })
      .from(caselistDocuments)
      .where(eq(caselistDocuments.id, id))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    const [document] = await hydrateCaselistDocHtml([row]);
    return NextResponse.json(
      { document },
      { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" } },
    );
  }

  if (!school && !team && !recent) {
    return NextResponse.json(
      { error: "Either 'school' or 'team' query parameter is required" },
      { status: 400 },
    );
  }

  // Case-insensitive exact match. Not drizzle's `ilike`: it compiles to
  // Postgres' `ILIKE`, which D1/SQLite rejects as a syntax error, so every
  // request to this route returned a 500. COLLATE NOCASE cannot use the
  // BINARY school/team indexes (`SCAN caselist_documents`); the matching
  // NOCASE indexes are `idx_caselist_documents_*_nocase`.
  const conditions = [];
  if (school) conditions.push(sql`${caselistDocuments.school} = ${school} COLLATE NOCASE`);
  if (team) conditions.push(sql`${caselistDocuments.team} = ${team} COLLATE NOCASE`);
  if (caselistSlug) conditions.push(eq(caselistDocuments.caselistSlug, caselistSlug));

  const whereClause =
    conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : and(...conditions);
  const pageSize = recent && conditions.length === 0 ? Math.min(Math.max(1, limit || 1), 20) : limit;

  const db = await getCorpusDBFromContext();

  const stored = await db
    .select({
      id: caselistDocuments.id,
      pathHash: caselistDocuments.pathHash,
      caselistSlug: caselistDocuments.caselistSlug,
      caselistLabel: caselistDocuments.caselistLabel,
      school: caselistDocuments.school,
      team: caselistDocuments.team,
      side: caselistDocuments.side,
      fileName: caselistDocuments.fileName,
      archivePath: caselistDocuments.archivePath,
      html: caselistDocuments.html,
      cardCount: caselistDocuments.cardCount,
      ingestedAt: caselistDocuments.ingestedAt,
      archiveDate: caselistDocuments.archiveDate,
    })
    .from(caselistDocuments)
    .where(whereClause)
    .orderBy(desc(caselistDocuments.ingestedAt))
    .limit(pageSize)
    .offset(offset);
  // The HTML of a document moved off D1 lives in R2.
  const documents = await hydrateCaselistDocHtml(stored);

  const totalResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(caselistDocuments)
    .where(whereClause);

  return NextResponse.json({
    documents,
    total: totalResult[0]?.count ?? 0,
    limit: pageSize,
    offset,
  });
}