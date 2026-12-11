import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth/admin";
import { getCloudflareContext, getCorpusDBFromContext } from "@/lib/database/context";
import {
  countAuthorsSharedCiteCards,
  ensureAuthorsSharedCitesSeeded,
  seedAuthorsSharedCitesFromBundle,
} from "@/lib/authors/ingest-authors-shared-cites";
import type { CardTextBucket } from "@/lib/search/card-text-store";

/**
 * Seeds journal References from `authors-snapshot.json` into Shared Cites
 * (`debate_cards`) so they appear in `/api/search` / `/research/cards`.
 *
 * Does not touch the separate `/authors` tables — those stay on
 * `POST /api/admin/authors/sync`. Re-running upserts the same hashed ids.
 */
export async function POST(request: Request) {
  const { isAdmin, email } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const db = await getCorpusDBFromContext();
    const textBucket = (getCloudflareContext()?.env?.CARD_TEXT as CardTextBucket | undefined) ?? null;
    const body = (await request.json().catch(() => ({}))) as { ensure?: boolean };
    const result = body.ensure
      ? await ensureAuthorsSharedCitesSeeded(db, { actor: email ?? "admin", textBucket })
      : await seedAuthorsSharedCitesFromBundle(db, { actor: email ?? "admin", textBucket });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Error seeding authors Shared Cites:", error);
    const err = error as Error & { cause?: unknown };
    const cause = err.cause instanceof Error ? err.cause.message : undefined;
    return NextResponse.json(
      {
        error: "Failed to seed authors Shared Cites",
        details: cause ?? err.message?.slice(0, 500),
      },
      { status: 500 },
    );
  }
}

/** How many Shared Cites rows currently come from the authors snapshot. */
export async function GET() {
  const { isAdmin } = await getAdminAccess();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const db = await getCorpusDBFromContext();
    const cards = await countAuthorsSharedCiteCards(db);
    return NextResponse.json({
      cards,
      servingFrom: cards > 0 ? "sql" : "unseeded",
      sourcePrefix: "authors-ref:",
    });
  } catch (error) {
    console.error("Error reading authors Shared Cites status:", error);
    return NextResponse.json({ cards: 0, servingFrom: "unseeded", sourcePrefix: "authors-ref:" });
  }
}
