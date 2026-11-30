import { NPDL_SEASONS, type NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import npdlSnapshot from "@debate-ai/rankings/data/npdl-rankings.json";
import { getDBFromContext } from "@/lib/database/context";
import { readSavedNpdlSeason } from "@/lib/rankings/npdl-rankings-store";

const snapshot = npdlSnapshot as Record<string, NpdlSeasonRankings>;

/**
 * Every NPDL season's rankings: each season is read from D1
 * (`lib/rankings/npdl-rankings-store.ts`), falling back to the bundled
 * snapshot (`bun run sync-npdl`) when D1 cannot be read or does not have it.
 * Callers drop unfinished seasons themselves.
 *
 * @param tag - Route name for log lines.
 * @returns The seasons and whether every one came from D1.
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

  let fromDatabase = Boolean(db);
  const seasons: Record<string, NpdlSeasonRankings | null> = {};
  await Promise.all(
    NPDL_SEASONS.map(async (season) => {
      let saved: NpdlSeasonRankings | null = null;
      if (db) {
        try {
          saved = await readSavedNpdlSeason(db, season);
        } catch (error) {
          console.error(`[${tag}] ${season} D1 read failed:`, error instanceof Error ? error.message : String(error));
        }
      }
      if (!saved?.teams.length) {
        if (snapshot[season]?.teams.length) fromDatabase = false;
        saved = snapshot[season] ?? null;
      }
      seasons[season] = saved;
    }),
  );
  return { seasons, fromDatabase };
}
