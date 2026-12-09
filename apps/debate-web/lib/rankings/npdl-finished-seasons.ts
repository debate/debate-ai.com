import { NPDL_SEASONS, type NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import { getDBFromContext } from "@/lib/database/context";
import { readSavedNpdlSeason } from "@/lib/rankings/npdl-rankings-store";

/**
 * Every NPDL season's rankings from D1 only
 * (`lib/rankings/npdl-rankings-store.ts`). Missing seasons are `null` —
 * there is no bundled JSON fallback. Callers drop unfinished seasons
 * themselves. Seed with `bun run db:seed:rankings` or the daily NPDL cron.
 *
 * @param tag - Route name for log lines.
 * @returns The seasons and whether D1 answered (false when the binding failed).
 */
export async function loadNpdlSeasons(tag: string): Promise<{
  seasons: Record<string, NpdlSeasonRankings | null>;
  fromDatabase: boolean;
}> {
  let db: Awaited<ReturnType<typeof getDBFromContext>> | null = null;
  try {
    db = await getDBFromContext();
  } catch (error) {
    console.error(`[${tag}] D1 unavailable:`, error instanceof Error ? error.message : String(error));
  }

  const seasons: Record<string, NpdlSeasonRankings | null> = {};
  if (!db) {
    for (const season of NPDL_SEASONS) seasons[season] = null;
    return { seasons, fromDatabase: false };
  }

  await Promise.all(
    NPDL_SEASONS.map(async (season) => {
      try {
        seasons[season] = await readSavedNpdlSeason(db, season);
      } catch (error) {
        console.error(`[${tag}] ${season} D1 read failed:`, error instanceof Error ? error.message : String(error));
        seasons[season] = null;
      }
    }),
  );
  return { seasons, fromDatabase: true };
}
