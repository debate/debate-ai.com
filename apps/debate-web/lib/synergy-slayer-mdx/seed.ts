/**
 * @fileoverview Bundled Synergy Slayer MDX snapshot used to populate D1 when
 * the table is empty (first deploy / admin "Seed" button). Generated from the
 * journal MDX under packages/debate-help-docs/content/docs/journal/ (folders
 * critiques, critical-theory, intrinsicness, activism,
 * collective-consciousness).
 *
 * The JSON is loaded with a dynamic import so journal page views that only
 * read existing rows do not pull the ~1.5 MB snapshot into the isolate.
 *
 * @module lib/synergy-slayer-mdx/seed
 */
import type { getDBFromContext } from "@/lib/database/context";
import {
  countSynergySlayerMdx,
  seedSynergySlayerMdx,
  type SynergySlayerMdxInput,
} from "./store";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

async function loadSeedPages(): Promise<SynergySlayerMdxInput[]> {
  const mod = await import("./seed-data.json");
  const seedData = (mod.default ?? mod) as SynergySlayerMdxInput[];
  return seedData.map((row) => ({
    slug: row.slug,
    title: row.title ?? "",
    description: row.description ?? "",
    content: row.content,
  }));
}

/** The committed snapshot of every Synergy Slayer journal page. */
export async function synergySlayerSeedPages(): Promise<SynergySlayerMdxInput[]> {
  return loadSeedPages();
}

/** Upsert the bundled snapshot. Replaces bodies for matching slugs. */
export async function seedSynergySlayerMdxFromBundle(db: Database): Promise<{ upserted: number }> {
  return seedSynergySlayerMdx(db, await loadSeedPages());
}

/**
 * When the table has no rows, load the bundled snapshot so journal pages
 * render after a fresh D1 without a manual admin seed.
 */
export async function ensureSynergySlayerMdxSeeded(db: Database): Promise<{ upserted: number; seeded: boolean }> {
  const existing = await countSynergySlayerMdx(db);
  if (existing > 0) return { upserted: 0, seeded: false };
  const { upserted } = await seedSynergySlayerMdxFromBundle(db);
  return { upserted, seeded: true };
}
