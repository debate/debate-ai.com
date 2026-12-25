/**
 * @fileoverview Team and school pages for HS Parli and College Parli, loaded
 * from `/api/rankings/parli-profile`. A school already ranked in another
 * format keeps that page and gains a parliamentary section; a school or team
 * known only from parliamentary rankings gets its own `@handle` page.
 * @module leaderboard/profile/ParliProfile
 */

"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import {
  PARLI_PROFILE_PATH,
  parliSchoolHref,
  type ParliProfileResponse,
  type ParliSchoolProfile,
  type ParliTeamProfile,
} from "../../parli-profile"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/primitives/table"
import { ParliSchoolName } from "../ParliSchoolName"
import { FollowButton } from "./FollowButton"

const responses = new Map<string, Promise<ParliProfileResponse | null>>()

function fetchProfile(query: string): Promise<ParliProfileResponse | null> {
  const url = `${PARLI_PROFILE_PATH}?${query}`
  let pending = responses.get(url)
  if (!pending) {
    pending = fetch(url)
      .then(async (response) => {
        if (!response.ok) return null
        const body = (await response.json()) as ParliProfileResponse
        if (!body || typeof body !== "object") return null
        return {
          team: body.team && typeof body.team === "object" ? body.team : null,
          school: body.school && typeof body.school === "object" ? body.school : null,
        }
      })
      .catch(() => null)
    pending.then((body) => {
      if (!body) responses.delete(url)
    })
    responses.set(url, pending)
  }
  return pending
}

/** Clears the request cache, for tests. */
export function resetParliProfileCacheForTests(): void {
  responses.clear()
}

function useParliProfile(query: string | null): { loading: boolean; body: ParliProfileResponse | null } {
  const [state, setState] = useState<{ query: string; body: ParliProfileResponse | null } | null>(null)
  useEffect(() => {
    if (!query) return
    let cancelled = false
    void fetchProfile(query).then((body) => {
      if (!cancelled) setState({ query, body })
    })
    return () => {
      cancelled = true
    }
  }, [query])
  if (!query) return { loading: false, body: null }
  if (state?.query !== query) return { loading: true, body: null }
  return { loading: false, body: state.body }
}

/** Parliamentary team at `handle`, if any. */
export function useParliTeam(handle: string, enabled = true): { loading: boolean; team: ParliTeamProfile | null } {
  const { loading, body } = useParliProfile(enabled && handle ? `team=${encodeURIComponent(handle)}` : null)
  return { loading, team: body?.team ?? null }
}

/** Parliamentary school at `handle`, if any. */
export function useParliSchool(handle: string, enabled = true): { loading: boolean; school: ParliSchoolProfile | null } {
  const { loading, body } = useParliProfile(enabled && handle ? `school=${encodeURIComponent(handle)}` : null)
  return { loading, school: body?.school ?? null }
}

function levelLabel(level: ParliTeamProfile["level"]): string {
  return level === "hs" ? "HS Parli" : "College Parli"
}

function record(wins: number | null, losses: number | null): string {
  if (wins == null || losses == null) return "—"
  return `${wins}–${losses}`
}

/** Season table for one parliamentary team. */
export function ParliTeamSection({ team }: { team: ParliTeamProfile }) {
  const latest = team.seasons[0]
  return (
    <section className="mt-4" data-testid="parli-team-profile" aria-label={`${levelLabel(team.level)} seasons`}>
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">
        {levelLabel(team.level)}
        {latest ? ` · #${latest.rank} of ${latest.fieldSize} in ${latest.season}` : ""}
      </h2>
      <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table className="text-sm">
          <TableHeader>
            <TableRow>
              <TableHead>Season</TableHead>
              <TableHead className="text-right">Rank</TableHead>
              {team.level === "hs" ? (
                <TableHead className="text-right">Points</TableHead>
              ) : (
                <>
                  <TableHead className="text-right">W–L</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Win %</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {team.seasons.map((season) => (
              <TableRow key={season.season}>
                <TableCell>{season.season}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {season.rank}
                  <span className="text-muted-foreground"> / {season.fieldSize}</span>
                </TableCell>
                {team.level === "hs" ? (
                  <TableCell className="text-right tabular-nums">{season.points ?? "—"}</TableCell>
                ) : (
                  <>
                    <TableCell className="text-right tabular-nums">{record(season.wins, season.losses)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {season.winPct == null ? "—" : `${season.winPct}%`}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

/** Page body for a team known only from parliamentary rankings. */
export function ParliTeamProfileView({ team }: { team: ParliTeamProfile }) {
  return (
    <div className="mt-3">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">{team.debaters}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link href={parliSchoolHref(team.school, team.level)} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            <ParliSchoolName school={team.school} level={team.level === "college" ? "college" : "high-school"} variant="inline" />
          </Link>
          <FollowButton kind="team" slug={team.handle} name={`${team.school} ${team.debaters}`} inline />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{levelLabel(team.level)}</p>
      </header>
      <ParliTeamSection team={team} />
    </div>
  )
}

/** Parliamentary seasons and teams for a school page. */
export function ParliSchoolSection({ school }: { school: ParliSchoolProfile }) {
  const latest = school.seasons[0]
  return (
    <section className="mt-6" data-testid="parli-school-profile" aria-label={`${levelLabel(school.level)}`}>
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">
        {levelLabel(school.level)}
        {latest?.rank != null ? ` · #${latest.rank} of ${latest.fieldSize} in ${latest.season}` : latest ? ` · ${latest.season}` : ""}
      </h2>
      <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table className="text-sm">
          <TableHeader>
            <TableRow>
              <TableHead>Season</TableHead>
              <TableHead className="text-right">Rank</TableHead>
              {school.level === "hs" ? (
                <TableHead className="text-right">Points</TableHead>
              ) : (
                <TableHead className="text-right">W–L</TableHead>
              )}
              <TableHead className="text-right">Teams</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {school.seasons.map((season) => (
              <TableRow key={season.season}>
                <TableCell>{season.season}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {season.rank ?? "—"}
                  {season.rank != null && <span className="text-muted-foreground"> / {season.fieldSize}</span>}
                </TableCell>
                {school.level === "hs" ? (
                  <TableCell className="text-right tabular-nums">{season.points ?? "—"}</TableCell>
                ) : (
                  <TableCell className="text-right tabular-nums">{record(season.wins, season.losses)}</TableCell>
                )}
                <TableCell className="text-right tabular-nums">{season.teams.length}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {latest && latest.teams.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="text-sm">
            <TableHeader>
              <TableRow>
                <TableHead>Team</TableHead>
                <TableHead className="text-right">Rank</TableHead>
                {school.level === "hs" ? (
                  <TableHead className="text-right">Points</TableHead>
                ) : (
                  <TableHead className="text-right">W–L</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {latest.teams.map((team) => (
                <TableRow key={team.handle}>
                  <TableCell>
                    <Link href={`/@${team.handle}`} className="font-medium underline-offset-4 hover:underline">
                      {team.debaters}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{team.rank}</TableCell>
                  {school.level === "hs" ? (
                    <TableCell className="text-right tabular-nums">{team.points ?? "—"}</TableCell>
                  ) : (
                    <TableCell className="text-right tabular-nums">{record(team.wins, team.losses)}</TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}

/** Page body for a school known only from parliamentary rankings. */
export function ParliSchoolProfileView({ school }: { school: ParliSchoolProfile }) {
  return (
    <div className="mt-3">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">
          <ParliSchoolName school={school.name} level={school.level === "college" ? "college" : "high-school"} variant="inline" />
        </h1>
        <FollowButton kind="school" slug={school.handle} name={school.name} inline />
      </header>
      <p className="mt-1 text-sm text-muted-foreground">{levelLabel(school.level)}</p>
      <ParliSchoolSection school={school} />
    </div>
  )
}
