/**
 * @fileoverview Opens the site's own markets — each division's top ten on a
 * monthly rating market, a winner market for every major tournament still
 * ahead, and a Yes / No "will it win" market on each top-ten team for each of
 * those majors — whichever of them aren't open yet. The plan itself is
 * `planPresetMarkets` in `@debate-ai/predictions`; this reads the rankings and
 * writes the missing rows.
 *
 * Runs on board reads and from the weekly cron. A plan only changes when the month turns, a
 * tournament starts or a deploy ships new rankings, so an isolate that has
 * seeded recently skips the check.
 *
 * @module lib/predictions/presets
 */

import { inArray } from "drizzle-orm";
import { PRESET_DIVISIONS, planPresetMarkets, type PresetRankings } from "@debate-ai/predictions";

import type { getDBFromContext } from "@/lib/database/context";
import { predictionMarkets } from "@/lib/database/schema";
import { inListBatches, insertMarket } from "./queries";
import { rankedTeams } from "@debate-ai/webview/lib/predictions/ratings";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** How long an isolate trusts its last seeding before checking again. */
const RESEED_AFTER_SECONDS = 10 * 60;

/**
 * The most markets one pass opens. A fresh season plans hundreds, and a board
 * read that wrote them all would stall; the rest open on the next passes.
 */
export const SEED_BATCH = 100;

let lastSeeded = 0;

/** Reads each preset division's rankings; a division that fails to load is skipped. */
export async function loadPresetRankings(): Promise<PresetRankings[]> {
  const loaded = await Promise.allSettled(
    PRESET_DIVISIONS.map(async (division) => ({ dataset: division.dataset, teams: await rankedTeams(division.dataset) })),
  );
  return loaded.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}

/**
 * Inserts planned preset markets that don't exist yet, up to `batch` of them.
 * Returns how many it opened. A market that settled or was voided keeps its id, so it is
 * never reopened.
 */
export async function seedPresetMarkets(
  db: Db,
  now: number,
  loadRankings: () => Promise<PresetRankings[]> = loadPresetRankings,
  batch: number = SEED_BATCH,
): Promise<number> {
  if (now - lastSeeded < RESEED_AFTER_SECONDS) return 0;
  const planned = planPresetMarkets(now, await loadRankings());
  if (planned.length === 0) return 0;

  // Batched: the planned list can pass D1's 100 bound-parameter limit.
  const existing: { id: string }[][] = await Promise.all(
    inListBatches(planned.map((market) => market.id)).map((ids) =>
      db.select({ id: predictionMarkets.id }).from(predictionMarkets).where(inArray(predictionMarkets.id, ids)),
    ),
  );
  const have = new Set(existing.flat().map((row) => row.id));

  let opened = 0;
  let deferred = false;
  for (const market of planned) {
    if (have.has(market.id)) continue;
    if (opened >= batch) {
      deferred = true;
      break;
    }
    try {
      await insertMarket(db, { ...market, creatorId: null });
      opened += 1;
    } catch {
      // Another request opened it first.
    }
  }
  // Until every planned market is open, the next pass picks up where this one stopped.
  if (!deferred) lastSeeded = now;
  return opened;
}

/** Forgets the last seeding, for tests. */
export function resetPresetSeeding(): void {
  lastSeeded = 0;
}
