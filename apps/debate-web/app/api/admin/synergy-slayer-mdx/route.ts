/**
 * @fileoverview Admin CRUD for Synergy Slayer journal MDX rows in D1.
 *
 * GET — list summaries (no bodies) or one page with `?slug=`
 * POST — upsert one page, or `{ action: "seed" }` to load the bundled snapshot
 * DELETE — `?slug=`
 *
 * @module app/api/admin/synergy-slayer-mdx/route
 */
import { NextRequest, NextResponse } from "next/server";
import { getStaffAccess } from "@/lib/auth/admin";
import { getDBFromContext } from "@/lib/database/context";
import { seedSynergySlayerMdxFromBundle } from "@/lib/synergy-slayer-mdx/seed";
import {
  deleteSynergySlayerMdx,
  getSynergySlayerMdx,
  isValidSynergySlug,
  listSynergySlayerMdxSummaries,
  normalizeSynergySlug,
  upsertSynergySlayerMdx,
} from "@/lib/synergy-slayer-mdx/store";

export async function GET(request: NextRequest) {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = await getDBFromContext();
  const slugParam = request.nextUrl.searchParams.get("slug");
  if (slugParam) {
    const row = await getSynergySlayerMdx(db, slugParam);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({
      page: {
        slug: row.slug,
        title: row.title,
        description: row.description,
        content: row.content,
        updatedAt: row.updatedAt.toISOString(),
      },
    });
  }

  const rows = await listSynergySlayerMdxSummaries(db);
  return NextResponse.json({
    pages: rows.map((row) => ({
      slug: row.slug,
      title: row.title,
      description: row.description,
      updatedAt: row.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = await getDBFromContext();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body && typeof body === "object" && (body as { action?: string }).action === "seed") {
    const result = await seedSynergySlayerMdxFromBundle(db);
    return NextResponse.json({ ok: true, ...result });
  }

  const input = body as {
    slug?: unknown;
    title?: unknown;
    description?: unknown;
    content?: unknown;
  };
  if (typeof input.slug !== "string" || typeof input.content !== "string") {
    return NextResponse.json({ error: "slug and content are required" }, { status: 400 });
  }
  const slug = normalizeSynergySlug(input.slug);
  if (!isValidSynergySlug(slug)) {
    return NextResponse.json({ error: "invalid_slug" }, { status: 400 });
  }

  try {
    const row = await upsertSynergySlayerMdx(db, {
      slug,
      title: typeof input.title === "string" ? input.title : "",
      description: typeof input.description === "string" ? input.description : "",
      content: input.content,
    });
    return NextResponse.json({
      ok: true,
      page: {
        slug: row.slug,
        title: row.title,
        description: row.description,
        content: row.content,
        updatedAt: row.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "upsert_failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const { canEditContent } = await getStaffAccess();
  if (!canEditContent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const slugParam = request.nextUrl.searchParams.get("slug");
  if (!slugParam) return NextResponse.json({ error: "slug required" }, { status: 400 });

  const db = await getDBFromContext();
  await deleteSynergySlayerMdx(db, slugParam);
  return NextResponse.json({ ok: true });
}
