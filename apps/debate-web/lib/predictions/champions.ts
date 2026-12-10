/**
 * Champions for prediction-market settlement. Runtime rows come from D1
 * (`debate_champions`, seeded from rankings JSON); pure helpers stay in
 * `@debate-ai/webview`.
 */

export {
  championsFromRows,
  findChampion,
  loadChampionResults,
  type ChampionResult,
} from "@debate-ai/webview/lib/predictions/champions";

import { championsFromRows, type ChampionResult } from "@debate-ai/webview/lib/predictions/champions";
import type { getDBFromContext } from "@/lib/database/context";
import { readDebateChampions } from "@/lib/rankings/rankings-catalog-store";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Champion results from D1, or an empty list when unseeded. */
export async function loadChampionResultsFromDb(db: Database): Promise<ChampionResult[]> {
  const rows = await readDebateChampions(db);
  if (!rows) return [];
  return championsFromRows(rows as { year: number; ndt_champion?: string; policy_champion?: string; ld_champion?: string; pf_champion?: string }[]);
}
