/**
 * @fileoverview D1 store for Synergy Slayer journal MDX pages. Rows are loaded
 * at request time by the docs page (`@fumadocs/mdx-remote`) and edited in the
 * admin Synergy MDX tab (`/api/admin/synergy-slayer-mdx`).
 *
 * @module lib/synergy-slayer-mdx/store
 */
import { asc, eq, sql } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { createMissingSchemaObjects, ensureSchemaOnce, forgetSchemaGuard } from "@/lib/database/schema-guard";
import { synergySlayerMdx, type SynergySlayerMdxRow } from "@/lib/database/schema";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const GUARD_KEY = "synergy-slayer-mdx-table";

const DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "synergy_slayer_mdx" (
  "slug" text PRIMARY KEY NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "content" text NOT NULL,
  "updated_at" integer DEFAULT (unixepoch()) NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS "idx_synergy_slayer_mdx_updated" ON "synergy_slayer_mdx" ("updated_at")`,
];

/** Creates the table once per isolate when migrations have not yet run. */
export function ensureSynergySlayerMdxTable(db: Database): Promise<void> {
  return ensureSchemaOnce(GUARD_KEY, async () => {
    await createMissingSchemaObjects(db, DDL);
  });
}

/** Test-only: forget that the table was already created. */
export function resetEnsuredSynergySlayerMdxTable(): void {
  forgetSchemaGuard(GUARD_KEY);
}

export type SynergySlayerMdxInput = {
  slug: string;
  title: string;
  description: string;
  content: string;
};

/** Normalize a slug: trim, drop leading `journal/`, drop `.mdx`. */
export function normalizeSynergySlug(slug: string): string {
  return slug
    .trim()
    .replace(/^\/+/, "")
    .replace(/^journal\//, "")
    .replace(/\.mdx?$/i, "");
}

export function isValidSynergySlug(slug: string): boolean {
  return /^[a-z0-9]+(?:[a-z0-9/_-]*[a-z0-9])?$/i.test(slug) && !slug.includes("..");
}

/** Every Synergy Slayer MDX row, oldest slug first (stable admin list). */
export async function listSynergySlayerMdx(db: Database): Promise<SynergySlayerMdxRow[]> {
  await ensureSynergySlayerMdxTable(db);
  return db.select().from(synergySlayerMdx).orderBy(asc(synergySlayerMdx.slug));
}

/** Titles only — for the admin index without pulling multi-hundred-KB bodies. */
export async function listSynergySlayerMdxSummaries(
  db: Database,
): Promise<Pick<SynergySlayerMdxRow, "slug" | "title" | "description" | "updatedAt">[]> {
  await ensureSynergySlayerMdxTable(db);
  return db
    .select({
      slug: synergySlayerMdx.slug,
      title: synergySlayerMdx.title,
      description: synergySlayerMdx.description,
      updatedAt: synergySlayerMdx.updatedAt,
    })
    .from(synergySlayerMdx)
    .orderBy(asc(synergySlayerMdx.slug));
}

export async function getSynergySlayerMdx(db: Database, slug: string): Promise<SynergySlayerMdxRow | null> {
  await ensureSynergySlayerMdxTable(db);
  const normalized = normalizeSynergySlug(slug);
  const rows = await db.select().from(synergySlayerMdx).where(eq(synergySlayerMdx.slug, normalized)).limit(1);
  return rows[0] ?? null;
}

function normalizeSynergyPageInput(input: SynergySlayerMdxInput): SynergySlayerMdxInput {
  const slug = normalizeSynergySlug(input.slug);
  if (!isValidSynergySlug(slug)) throw new Error("invalid_slug");
  const title = input.title.trim();
  const description = input.description.trim();
  const content = input.content;
  if (!content.trim()) throw new Error("empty_content");
  return { slug, title, description, content };
}

/** Insert or replace one page. */
export async function upsertSynergySlayerMdx(db: Database, input: SynergySlayerMdxInput): Promise<SynergySlayerMdxRow> {
  await ensureSynergySlayerMdxTable(db);
  const page = normalizeSynergyPageInput(input);

  await db
    .insert(synergySlayerMdx)
    .values({
      slug: page.slug,
      title: page.title,
      description: page.description,
      content: page.content,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: synergySlayerMdx.slug,
      set: {
        title: page.title,
        description: page.description,
        content: page.content,
        updatedAt: new Date(),
      },
    });

  const row = await getSynergySlayerMdx(db, page.slug);
  if (!row) throw new Error("upsert_failed");
  return row;
}

/**
 * Insert a page only when that slug is absent. Used to fill seed gaps without
 * overwriting Paper concert or admin edits already stored for the slug.
 */
export async function insertSynergySlayerMdxIfAbsent(
  db: Database,
  input: SynergySlayerMdxInput,
): Promise<boolean> {
  await ensureSynergySlayerMdxTable(db);
  const page = normalizeSynergyPageInput(input);
  await db
    .insert(synergySlayerMdx)
    .values({
      slug: page.slug,
      title: page.title,
      description: page.description,
      content: page.content,
      updatedAt: new Date(),
    })
    .onConflictDoNothing({ target: synergySlayerMdx.slug });
  const row = await getSynergySlayerMdx(db, page.slug);
  return row?.content === page.content && row.title === page.title;
}

export async function deleteSynergySlayerMdx(db: Database, slug: string): Promise<boolean> {
  await ensureSynergySlayerMdxTable(db);
  const normalized = normalizeSynergySlug(slug);
  const result = await db.delete(synergySlayerMdx).where(eq(synergySlayerMdx.slug, normalized));
  // drizzle-orm/libsql / D1: rowsAffected may be on the result or missing.
  const affected = (result as { rowsAffected?: number } | undefined)?.rowsAffected;
  return affected === undefined ? true : affected > 0;
}

export async function countSynergySlayerMdx(db: Database): Promise<number> {
  await ensureSynergySlayerMdxTable(db);
  const rows = await db.select({ n: sql<number>`count(*)` }).from(synergySlayerMdx);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Upsert every seed page. Used by the admin Seed action and tests. Bound
 * parameters keep each large References page under D1's statement size limit.
 */
export async function seedSynergySlayerMdx(
  db: Database,
  pages: readonly SynergySlayerMdxInput[],
): Promise<{ upserted: number }> {
  await ensureSynergySlayerMdxTable(db);
  let upserted = 0;
  for (const page of pages) {
    await upsertSynergySlayerMdx(db, page);
    upserted += 1;
  }
  return { upserted };
}
