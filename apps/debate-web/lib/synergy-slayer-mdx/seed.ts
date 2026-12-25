/**
 * @fileoverview Synergy Slayer MDX snapshot used to populate D1 (first deploy,
 * missing slugs, and the admin "Seed" button). Generated from
 * `packages/platform/debate-help-docs/journal-mdx/` (not from `content/docs` — those
 * stubs stay out of the Worker bundle).
 *
 * Production reads the ~1.5 MB JSON through the ASSETS binding
 * (`/_data/synergy-slayer-mdx-seed.json`) so it is not compiled into a Worker
 * module. The snapshot file lives under `journal-mdx/seed.json` (outside the
 * app tree); Vite publishes it as a static asset via `ROOT_ASSETS`.
 *
 * @module lib/synergy-slayer-mdx/seed
 */
import type { getDBFromContext } from "@/lib/database/context";
import { getCloudflareContext } from "@/lib/database/context";
import {
  insertSynergySlayerMdxIfAbsent,
  listSynergySlayerMdxSummaries,
  normalizeSynergySlug,
  seedSynergySlayerMdx,
  type SynergySlayerMdxInput,
} from "./store";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/**
 * Where the build publishes the snapshot among the static assets (`ROOT_ASSETS`
 * in vite.config.ts).
 */
export const SYNERGY_SLAYER_SEED_ASSET_PATH = "/_data/synergy-slayer-mdx-seed.json";

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

async function fetchSeedAsset(): Promise<SynergySlayerMdxInput[]> {
  const assets = getCloudflareContext()?.env?.ASSETS as AssetsFetcher | undefined;
  if (!assets) throw new Error("no ASSETS binding in this context");
  const response = await assets.fetch(
    new Request(new URL(SYNERGY_SLAYER_SEED_ASSET_PATH, "https://assets.invalid")),
  );
  if (!response.ok) throw new Error(`${SYNERGY_SLAYER_SEED_ASSET_PATH} answered ${response.status}`);
  return (await response.json()) as SynergySlayerMdxInput[];
}

function normalizeSeedPages(rows: SynergySlayerMdxInput[]): SynergySlayerMdxInput[] {
  return rows.map((row) => ({
    slug: row.slug,
    title: row.title ?? "",
    description: row.description ?? "",
    content: row.content,
  }));
}

/** Isolate cache: journal pages call ensure on every request. */
let cachedSeedPages: Promise<SynergySlayerMdxInput[]> | null = null;

/** Test-only: drop the isolate seed cache. */
export function resetSynergySlayerSeedCache(): void {
  cachedSeedPages = null;
}

/**
 * Load the seed snapshot. Production always uses ASSETS (no JSON import in the
 * Worker graph). Dev/tests read `journal-mdx/seed.json` from the help-docs
 * package via a dynamic import that Vite leaves out of production builds
 * (`import.meta.env.PROD`).
 */
async function loadSeedPages(): Promise<SynergySlayerMdxInput[]> {
  if (!cachedSeedPages) {
    cachedSeedPages = (
      import.meta.env.PROD
        ? fetchSeedAsset()
        : import("../../../../packages/platform/debate-help-docs/journal-mdx/seed.json").then(
            (module) => (module.default ?? module) as SynergySlayerMdxInput[],
          )
    )
      .then(normalizeSeedPages)
      .catch((error) => {
        cachedSeedPages = null;
        throw error;
      });
  }
  return cachedSeedPages;
}

/** The committed snapshot of every Synergy Slayer journal page. */
export async function synergySlayerSeedPages(): Promise<SynergySlayerMdxInput[]> {
  return loadSeedPages();
}

/** Upsert the bundled snapshot. Replaces bodies for matching slugs. */
export async function seedSynergySlayerMdxFromBundle(db: Database): Promise<{ upserted: number }> {
  const pages = await loadSeedPages();
  // An unloadable production asset reads as a throw above; refuse an empty
  // list the same way authors seed does, so a missing asset cannot wipe D1.
  if (pages.length === 0) {
    throw new Error(
      "The Synergy Slayer MDX seed snapshot could not be loaded (empty), so the table was left as it was.",
    );
  }
  return seedSynergySlayerMdx(db, pages);
}

/**
 * Insert any seed slug that D1 does not already have. A count>0 short-circuit
 * left later papers as empty stubs after Paper concert wrote only the two
 * Google Doc papers into a table that was no longer empty. Existing rows stay
 * as they are so concert and admin edits are not overwritten.
 */
export async function ensureSynergySlayerMdxSeeded(db: Database): Promise<{ upserted: number; seeded: boolean }> {
  const pages = await loadSeedPages();
  // An unloadable production asset reads as a throw above; refuse an empty
  // list the same way authors seed does, so a missing asset cannot look seeded.
  if (pages.length === 0) {
    throw new Error(
      "The Synergy Slayer MDX seed snapshot could not be loaded (empty), so the table was left as it was.",
    );
  }
  const existing = await listSynergySlayerMdxSummaries(db);
  const have = new Set(existing.map((row) => row.slug));
  const missing = pages.filter((page) => !have.has(normalizeSynergySlug(page.slug)));
  if (missing.length === 0) return { upserted: 0, seeded: false };
  let upserted = 0;
  for (const page of missing) {
    await insertSynergySlayerMdxIfAbsent(db, page);
    upserted += 1;
  }
  return { upserted, seeded: existing.length === 0 };
}
