/**
 * @fileoverview Matches Tabroom entry codes to ranked NPDL (Parli) teams. The
 * NPDL publishes points per team, not pairings, so the rounds come from the
 * Tabroom sync (`sync/parli-tabroom-rounds.ts`, snapshot in
 * `data/npdl-tabroom-rounds.json`). Tabroom names a team by an entry *code*
 * (school plus the debaters' last-name initials, `"Nueva AW"`), while the
 * rankings name it by school and last names, so teams are matched by school
 * and initials; a code that two ranked teams could both own is left unmatched
 * rather than guessed.
 *
 * React-free and type-only imports from the sync module, so the browser never
 * pulls in its HTML parser.
 * @module @debate-ai/rankings/leaderboard/network/parliEntryCodes
 */

import type { NpdlRankingRow } from "../../sync/sync-npdl-rankings"

/** First letter of a debater's last name: `"T. Greenleaf"` → `G`, `"Bollin-Small"` → `B`. */
function lastInitials(name: string): string[] {
  const words = name
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/gi, "")
    .split(/\s+/)
    .filter(Boolean)
  const last = words.at(-1) ?? ""
  const parts = last.split("-").filter(Boolean)
  const letters = [parts[0]?.[0], parts.at(-1)?.[0]].filter((c): c is string => !!c && /[a-z]/i.test(c))
  return [...new Set(letters.map((c) => c.toUpperCase()))]
}

/** The code suffixes a ranked team's debaters could produce, in either order. */
function initialSuffixes(row: Pick<NpdlRankingRow, "debater1" | "debater2">): { any: Set<string>; ordered: Set<string> } {
  const first = lastInitials(row.debater1 ?? "")
  const second = lastInitials(row.debater2 ?? "")
  const any = new Set<string>()
  const ordered = new Set<string>()
  for (const a of first) {
    for (const b of second) {
      ordered.add(`${a}${b}`)
      any.add(`${a}${b}`)
      any.add(`${b}${a}`)
    }
  }
  return { any, ordered }
}

/** A school name with punctuation and filler words dropped, for loose comparison. */
function schoolKey(school: string): string {
  return school
    .toLowerCase()
    .replace(/\b(independent|indepen|indep|high school|hs|academy|school|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "")
}

/**
 * `"Nueva AW"` → school `Nueva`, initials `AW`; `"Nueva Asudani & Wee"` →
 * the same initials plus the last names. `null` when the code has neither.
 */
export function splitEntryCode(code: string): { school: string; initials: string; lastNames?: [string, string] } | null {
  const trimmed = code.trim()
  const full = trimmed.match(/^(.*\S)\s+(\S+)\s*&\s*(\S+)$/)
  if (full) {
    const [, school, a, b] = full
    return { school, initials: `${a[0]}${b[0]}`.toUpperCase(), lastNames: [a, b] }
  }
  const m = trimmed.match(/^(.*\S)\s+([A-Z]{2,3})$/)
  return m ? { school: m[1], initials: m[2] } : null
}

/** Whether a code that spells out both last names is this ranked team, whatever school the entry listed. */
function lastNamesMatch(row: Pick<NpdlRankingRow, "debater1" | "debater2">, names: [string, string]): boolean {
  const last = (name: string | null) => (name ?? "").trim().split(/\s+/).at(-1)?.toLowerCase() ?? ""
  const [a, b] = [last(row.debater1), last(row.debater2)]
  const [x, y] = names.map((n) => n.toLowerCase())
  return !!a && !!b && ((a === x && b === y) || (a === y && b === x))
}

/** Whether a ranked team's school and a code's school name the same program. */
function schoolMatches(rankSchool: string, codeSchool: string): boolean {
  const independent = /\bindep/i
  if (independent.test(rankSchool)) return independent.test(codeSchool) || schoolKey(codeSchool) === ""
  const a = schoolKey(rankSchool)
  const b = schoolKey(codeSchool)
  if (!a || !b) return false
  if (a === b) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length >= 4 && long.startsWith(short)
}

/**
 * Maps each Tabroom entry code to the ranked team it belongs to. A code that
 * fits two ranked teams goes to the one whose debaters' order spells it
 * exactly, if only one does, and to nobody otherwise.
 */
export function matchEntryCodes(rows: readonly NpdlRankingRow[], codes: Iterable<string>): Map<string, NpdlRankingRow> {
  const suffixes = rows.map((row) => initialSuffixes(row))
  const out = new Map<string, NpdlRankingRow>()
  for (const code of new Set(codes)) {
    const parts = splitEntryCode(code)
    if (!parts) continue
    const hits: number[] = []
    rows.forEach((row, i) => {
      if (parts.lastNames && lastNamesMatch(row, parts.lastNames)) hits.push(i)
      else if (suffixes[i].any.has(parts.initials) && schoolMatches(row.school, parts.school)) hits.push(i)
    })
    if (hits.length === 1) out.set(code, rows[hits[0]])
    else if (hits.length > 1) {
      const exact = hits.filter((i) => suffixes[i].ordered.has(parts.initials))
      if (exact.length === 1) out.set(code, rows[exact[0]])
    }
  }
  return out
}

/** A stable id for a ranked team (rank, school, debaters), for graph node keys. */
export function parliTeamId(row: Pick<NpdlRankingRow, "rank" | "school" | "debater1" | "debater2">): string {
  return `parli-team-${row.rank}-${`${row.school}-${row.debater1 ?? ""}-${row.debater2 ?? ""}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.replace(/-+$/, "")
}
