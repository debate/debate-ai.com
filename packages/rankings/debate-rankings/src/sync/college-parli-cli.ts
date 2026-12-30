/**
 * @fileoverview CLI: fetch the college Parli head-to-head snapshot and write
 * the local (gitignored) `data/college-parli-h2h.json` plus derived
 * `data/college-parli-rankings.json`. Runtime reads D1 only; re-seed after a
 * refresh (`bun run db:seed:rankings` from `apps/debate-web`).
 *
 *   bun run sync-college-parli
 * @module sync/college-parli-cli
 */

import { writeFileSync } from "node:fs"
import {
  COLLEGE_PARLI_H2H_URL,
  buildCollegeParliRankings,
  type CollegeParliH2hFile,
} from "./college-parli-rankings"

const h2hOut = new URL("../../data/college-parli-h2h.json", import.meta.url)
const rankingsOut = new URL("../../data/college-parli-rankings.json", import.meta.url)

const response = await fetch(COLLEGE_PARLI_H2H_URL, {
  headers: { "User-Agent": "debate-ai-rankings-sync" },
})
if (!response.ok) {
  console.error(`college parli: ${COLLEGE_PARLI_H2H_URL} answered ${response.status}`)
  process.exit(1)
}
const file = (await response.json()) as CollegeParliH2hFile
const fetchedAt = new Date().toISOString()
const snapshot = buildCollegeParliRankings(file, { fetchedAt })
if (snapshot.seasons.length === 0 || snapshot.coverage.counted === 0) {
  console.error("college parli: snapshot has no counted debates; refusing to overwrite seed files")
  process.exit(1)
}

writeFileSync(h2hOut, `${JSON.stringify(file)}\n`)
writeFileSync(rankingsOut, `${JSON.stringify(snapshot)}\n`)
console.log(
  `college parli: ${snapshot.coverage.meetings} meetings, ${snapshot.coverage.counted} counted, ` +
    `${snapshot.seasons.length} seasons (${snapshot.seasons.at(-1)} to ${snapshot.seasons[0]}); ` +
    `newest ${snapshot.bySeason[snapshot.seasons[0]!]?.teams.length ?? 0} teams / ` +
    `${snapshot.bySeason[snapshot.seasons[0]!]?.schools.length ?? 0} schools`,
)
