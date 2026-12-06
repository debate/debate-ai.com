/**
 * @fileoverview Public Newsfeed for `/news?section=newsfeed`: latest caselist
 * files and full debates (both Aff and Neg speech docs stored), grouped by the
 * four main formats, newest first, limited to the last three months.
 *
 * @module lib/news/newsfeed
 */

import { desc, gte } from "drizzle-orm"
import type { getDBFromContext } from "@/lib/database/context"
import { caselistDocuments } from "@/lib/database/schema"
import { listCoverageCaselists } from "@/lib/caselist/opponent-coverage"
import { listFullDebates, type FullDebate } from "@/lib/caselist/full-debates"
import { parseCaselistSlug } from "@debate-ai/research-evidence/src/caselist/caselist-config"

type Database = Awaited<ReturnType<typeof getDBFromContext>>

/** How far back the Newsfeed looks. */
export const NEWSFEED_MONTHS = 3

/** Cap on files returned in one feed response. */
export const NEWSFEED_FILES_LIMIT = 200

/** Cap on full debates per caselist when assembling the feed. */
export const NEWSFEED_DEBATES_PER_CASELIST = 40

/** Cap on full debates in the combined feed. */
export const NEWSFEED_DEBATES_LIMIT = 120

/** The four format buckets the Newsfeed groups under. */
export type NewsfeedFormatId = "college" | "policy" | "pf" | "ld"

/** Display order matching the video library's main format badges. */
export const NEWSFEED_FORMATS: readonly { id: NewsfeedFormatId; label: string }[] = [
  { id: "college", label: "College Policy" },
  { id: "policy", label: "HS Policy" },
  { id: "pf", label: "Public Forum" },
  { id: "ld", label: "Lincoln-Douglas" },
]

/** One recently ingested caselist speech file. */
export interface NewsfeedFile {
  kind: "file"
  id: string
  format: NewsfeedFormatId
  title: string
  body: string
  /** Epoch ms. */
  timestamp: number
  href: string
  school: string
  team: string | null
  side: string | null
  caselistLabel: string
  cardCount: number
}

/** One paired debate with Aff and Neg speech docs both stored. */
export interface NewsfeedDebate {
  kind: "debate"
  id: string
  format: NewsfeedFormatId
  title: string
  body: string
  /** Epoch ms. */
  timestamp: number
  href: string
  tournament: string
  round: string
  aff: { school: string; team: string; documentId: number | null; cardCount: number }
  neg: { school: string; team: string; documentId: number | null; cardCount: number }
  caselistLabel: string
}

export interface NewsfeedFormatGroup {
  id: NewsfeedFormatId
  label: string
  items: Array<NewsfeedFile | NewsfeedDebate>
}

export interface NewsfeedPayload {
  /** Inclusive lower bound (epoch ms) used for the query. */
  since: number
  formats: NewsfeedFormatGroup[]
}

/** Maps an openCaselist family to one of the four Newsfeed formats. */
export function newsfeedFormatForSlug(slug: string): NewsfeedFormatId | null {
  const parsed = parseCaselistSlug(slug)
  if (!parsed) return null
  if (parsed.event === "policy" && parsed.level === "college") return "college"
  if (parsed.event === "policy") return "policy"
  if (parsed.event === "pf") return "pf"
  if (parsed.event === "ld") return "ld"
  return null
}

export function monthsAgoMs(months: number, now = Date.now()): number {
  const date = new Date(now)
  date.setUTCMonth(date.getUTCMonth() - months)
  return date.getTime()
}

function schoolPath(school: string): string {
  const handle = school
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return handle ? `/@${handle}` : "/news"
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

export function toEpochMs(value: unknown): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
    const asNum = Number(value)
    if (Number.isFinite(asNum)) return asNum < 1e12 ? asNum * 1000 : asNum
  }
  return 0
}

/** Builds a Newsfeed file item from a caselist_documents row. */
export function buildNewsfeedFile(row: {
  id: number
  caselistSlug: string
  caselistLabel: string
  school: string
  team: string | null
  side: string | null
  fileName: string
  cardCount: number
  ingestedAt: unknown
}): NewsfeedFile | null {
  const format = newsfeedFormatForSlug(row.caselistSlug)
  if (!format) return null
  const timestamp = toEpochMs(row.ingestedAt)
  if (!timestamp) return null
  return {
    kind: "file",
    id: `file-${row.id}`,
    format,
    title: row.fileName,
    body: [[row.school, row.team].filter(Boolean).join(" "), row.caselistLabel, plural(row.cardCount, "card"), row.side]
      .filter(Boolean)
      .join(" · "),
    timestamp,
    href: schoolPath(row.school),
    school: row.school,
    team: row.team,
    side: row.side,
    caselistLabel: row.caselistLabel,
    cardCount: row.cardCount,
  }
}

/** Builds a Newsfeed debate item when both Aff and Neg speech docs are stored. */
export function buildNewsfeedDebate(debate: FullDebate): NewsfeedDebate | null {
  if (!debate.aff.stored || !debate.neg.stored) return null
  const format = newsfeedFormatForSlug(debate.caselistSlug)
  if (!format) return null
  const timestamp = toEpochMs(debate.createdAt)
  if (!timestamp) return null
  return {
    kind: "debate",
    id: `debate-${debate.caselistSlug}-${debate.id}`,
    format,
    title: `${debate.aff.school} ${debate.aff.team} vs ${debate.neg.school} ${debate.neg.team}`,
    body: [debate.tournament, debate.round ? `Round ${debate.round}` : null, debate.caselistLabel]
      .filter(Boolean)
      .join(" · "),
    timestamp,
    href: schoolPath(debate.aff.school),
    tournament: debate.tournament,
    round: debate.round,
    aff: {
      school: debate.aff.school,
      team: debate.aff.team,
      documentId: debate.aff.documentId,
      cardCount: debate.aff.cardCount,
    },
    neg: {
      school: debate.neg.school,
      team: debate.neg.team,
      documentId: debate.neg.documentId,
      cardCount: debate.neg.cardCount,
    },
    caselistLabel: debate.caselistLabel,
  }
}

/**
 * Assembles the public Newsfeed payload: files and full debates from the last
 * {@link NEWSFEED_MONTHS} months, grouped by format, newest first in each group.
 */
export async function buildNewsfeed(db: Database, now = Date.now()): Promise<NewsfeedPayload> {
  const since = monthsAgoMs(NEWSFEED_MONTHS, now)
  const sinceDate = new Date(since)

  const fileRows = await db
    .select({
      id: caselistDocuments.id,
      caselistSlug: caselistDocuments.caselistSlug,
      caselistLabel: caselistDocuments.caselistLabel,
      school: caselistDocuments.school,
      team: caselistDocuments.team,
      side: caselistDocuments.side,
      fileName: caselistDocuments.fileName,
      cardCount: caselistDocuments.cardCount,
      ingestedAt: caselistDocuments.ingestedAt,
    })
    .from(caselistDocuments)
    .where(gte(caselistDocuments.ingestedAt, sinceDate))
    .orderBy(desc(caselistDocuments.ingestedAt))
    .limit(NEWSFEED_FILES_LIMIT)

  type NewsfeedFileRow = Parameters<typeof buildNewsfeedFile>[0]
  const files = (fileRows as NewsfeedFileRow[])
    .map(buildNewsfeedFile)
    .filter((item): item is NewsfeedFile => item !== null && item.timestamp >= since)

  const caselists = await listCoverageCaselists(db)
  const debates: NewsfeedDebate[] = []
  for (const entry of caselists) {
    if (debates.length >= NEWSFEED_DEBATES_LIMIT) break
    if (!newsfeedFormatForSlug(entry.slug)) continue
    const listed = await listFullDebates(db, entry.slug, { limit: NEWSFEED_DEBATES_PER_CASELIST })
    if (!listed) continue
    for (const debate of listed.debates) {
      const item = buildNewsfeedDebate(debate)
      if (!item || item.timestamp < since) continue
      debates.push(item)
      if (debates.length >= NEWSFEED_DEBATES_LIMIT) break
    }
  }

  const byFormat = new Map<NewsfeedFormatId, Array<NewsfeedFile | NewsfeedDebate>>()
  for (const format of NEWSFEED_FORMATS) byFormat.set(format.id, [])
  for (const item of [...files, ...debates]) {
    byFormat.get(item.format)?.push(item)
  }

  const formats: NewsfeedFormatGroup[] = NEWSFEED_FORMATS.map((format) => ({
    id: format.id,
    label: format.label,
    items: (byFormat.get(format.id) ?? []).sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id)),
  })).filter((group) => group.items.length > 0)

  return { since, formats }
}
