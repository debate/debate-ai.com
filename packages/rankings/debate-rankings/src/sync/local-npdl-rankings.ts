/**
 * Reads the gitignored local NPDL seed file. Sync CLIs that used to import
 * `data/npdl-rankings.json` call this instead.
 *
 * @module sync/local-npdl-rankings
 */

import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { NpdlSeasonRankings } from "./sync-npdl-rankings"

export const LOCAL_NPDL_RANKINGS_PATH = join(dirname(fileURLToPath(import.meta.url)), "../../data/npdl-rankings.json")

export function readLocalNpdlRankings(path = process.env.NPDL_RANKINGS_JSON || LOCAL_NPDL_RANKINGS_PATH): Record<
  string,
  NpdlSeasonRankings
> {
  if (!existsSync(path)) {
    throw new Error(`NPDL rankings file missing at ${path}; run bun run sync-npdl -- --all-seasons`)
  }
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, NpdlSeasonRankings>
}
