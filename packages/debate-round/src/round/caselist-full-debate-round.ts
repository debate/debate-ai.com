/**
 * @fileoverview Open a homepage / Newsfeed "full debate" (stored Aff + Neg
 * caselist speech docs) as a FIAT round: fetch both HTML docs, split block
 * titles into speech slots, and build a local round like featured rounds.
 *
 * Deep link: `/debate?affDoc=<id>&negDoc=<id>&style=<key>&title=…` (see
 * {@link buildFullDebateFiatHref} / {@link parseFullDebateOpenParams}).
 *
 * @module round/caselist-full-debate-round
 */

import { debateStyleMap, debateStyles, type DebateStyleKey } from "@debate-ai/timer/src/formats/debate-format-times"
import { newFlow } from "../utils/flow-utils"
import type { Flow, Round } from "../types/flow"
import { mergeSideSpeechDocs } from "./speech-block-slots"

/** Newsfeed / homepage format ids → FIAT `debateStyleMap` keys. */
export const FULL_DEBATE_STYLE_BY_FORMAT: Record<string, DebateStyleKey> = {
  college: "collegePolicy",
  policy: "policy",
  pf: "publicForum",
  ld: "lincolnDouglas",
}

/** Query fields that open a caselist Aff+Neg pair in FIAT. */
export interface FullDebateOpenParams {
  affDoc: number
  negDoc: number
  debateStyle: DebateStyleKey
  title: string
  tournament: string
  round: string
  affSchool: string
  affTeam: string
  negSchool: string
  negTeam: string
  /** Stable key for deduping reopen (caselist debate id). */
  debateKey: string
}

function positiveInt(value: string | null): number | null {
  if (!value) return null
  const n = Number.parseInt(value, 10)
  return Number.isInteger(n) && n > 0 ? n : null
}

function asStyle(value: string | null): DebateStyleKey | null {
  if (!value) return null
  if ((debateStyleMap as readonly string[]).includes(value)) return value as DebateStyleKey
  return FULL_DEBATE_STYLE_BY_FORMAT[value] ?? null
}

/** Read full-debate open params from a URLSearchParams / query map. */
export function parseFullDebateOpenParams(
  params: URLSearchParams | { get(name: string): string | null },
): FullDebateOpenParams | null {
  const affDoc = positiveInt(params.get("affDoc"))
  const negDoc = positiveInt(params.get("negDoc"))
  const debateStyle = asStyle(params.get("style"))
  if (!affDoc || !negDoc || !debateStyle) return null
  const title = (params.get("title") ?? "").trim() || "Full debate"
  const tournament = (params.get("tournament") ?? "").trim()
  const round = (params.get("round") ?? "").trim()
  const affSchool = (params.get("affSchool") ?? "").trim() || "Aff"
  const affTeam = (params.get("affTeam") ?? "").trim()
  const negSchool = (params.get("negSchool") ?? "").trim() || "Neg"
  const negTeam = (params.get("negTeam") ?? "").trim()
  const debateKey =
    (params.get("debateKey") ?? "").trim() || `caselist-${affDoc}-${negDoc}`
  return {
    affDoc,
    negDoc,
    debateStyle,
    title,
    tournament,
    round,
    affSchool,
    affTeam,
    negSchool,
    negTeam,
    debateKey,
  }
}

/** Shareable `/debate?…` href that loads both Aff and Neg docs into FIAT. */
export function buildFullDebateFiatHref(input: {
  affDoc: number
  negDoc: number
  /** Newsfeed format id (`policy`) or a `DebateStyleKey`. */
  format: string
  title: string
  tournament?: string
  round?: string
  affSchool: string
  affTeam: string
  negSchool: string
  negTeam: string
  debateKey?: string
}): string | null {
  if (!Number.isInteger(input.affDoc) || input.affDoc <= 0) return null
  if (!Number.isInteger(input.negDoc) || input.negDoc <= 0) return null
  const style = asStyle(input.format)
  if (!style) return null
  const q = new URLSearchParams()
  q.set("affDoc", String(input.affDoc))
  q.set("negDoc", String(input.negDoc))
  q.set("style", style)
  q.set("title", input.title)
  if (input.tournament) q.set("tournament", input.tournament)
  if (input.round) q.set("round", input.round)
  q.set("affSchool", input.affSchool)
  q.set("affTeam", input.affTeam)
  q.set("negSchool", input.negSchool)
  q.set("negTeam", input.negTeam)
  if (input.debateKey) q.set("debateKey", input.debateKey)
  return `/debate?${q.toString()}`
}

/** Flow column names for a debate style (primary board). */
export function speechSlotsForStyle(style: DebateStyleKey): readonly string[] {
  return debateStyles[style]?.primary.columns ?? []
}

/** Index of `style` in `debateStyleMap` for the timer setting. */
export function fullDebateStyleIndex(style: DebateStyleKey): number {
  return debateStyleMap.indexOf(style)
}

/** Round slug used to find a previously opened full debate. */
export function fullDebateLocalSlug(debateKey: string): string {
  return `caselist-full/${debateKey}`
}

/** A local round already built from this caselist pair, if any. */
export function findLocalFullDebateRound(
  debateKey: string,
  rounds: Round[],
  flows: Pick<Flow, "id">[],
): Round | undefined {
  const slug = fullDebateLocalSlug(debateKey)
  const flowIds = new Set(flows.map((flow) => flow.id))
  return rounds.find((round) => round.slug === slug && round.flowIds.some((id) => flowIds.has(id)))
}

export interface FullDebateSpeechDocsResult {
  docs: Record<string, string>
  missing: Array<"aff" | "neg">
}

/**
 * Fetches Aff and Neg caselist HTML by document id and maps block titles into
 * speech slots for `debateStyle`.
 */
export async function loadCaselistFullDebateSpeechDocs(
  params: Pick<FullDebateOpenParams, "affDoc" | "negDoc" | "debateStyle">,
  { fetchImpl = fetch }: { fetchImpl?: typeof fetch } = {},
): Promise<FullDebateSpeechDocsResult> {
  const slots = speechSlotsForStyle(params.debateStyle)
  const missing: Array<"aff" | "neg"> = []

  const loadOne = async (id: number, side: "aff" | "neg"): Promise<string> => {
    try {
      const res = await fetchImpl(`/api/caselist-documents?id=${id}`)
      if (!res.ok) {
        missing.push(side)
        return ""
      }
      const body = (await res.json()) as { document?: { html?: string }; html?: string }
      const html = (body.document?.html ?? body.html ?? "").trim()
      if (!html) missing.push(side)
      return html
    } catch {
      missing.push(side)
      return ""
    }
  }

  const [affHtml, negHtml] = await Promise.all([
    loadOne(params.affDoc, "aff"),
    loadOne(params.negDoc, "neg"),
  ])
  return { docs: mergeSideSpeechDocs(affHtml, negHtml, slots), missing }
}

export function fullDebateSpeechDocsMissingMessage(
  title: string,
  missing: Array<"aff" | "neg">,
): string | null {
  if (missing.length === 0) return null
  if (missing.length === 2) {
    return `Opened ${title} without speech docs — neither Aff nor Neg HTML could be loaded.`
  }
  const side = missing[0] === "aff" ? "Aff" : "Neg"
  return `Opened ${title}, but the ${side} speech doc could not be loaded.`
}

/**
 * Builds the flow and round for a caselist full debate, with `docs` already
 * mapped into speech slots.
 */
export function buildCaselistFullDebateRound(
  params: FullDebateOpenParams,
  docs: Record<string, string>,
  index: number,
  flowId: number = Date.now(),
): { flow: Flow; round: Omit<Round, "id" | "timestamp"> } {
  const styleIndex = fullDebateStyleIndex(params.debateStyle)
  const base = newFlow(index, "primary", false, styleIndex)
  if (!base) throw new Error(`Unknown debate format "${params.debateStyle}".`)
  const affLabel = [params.affSchool, params.affTeam].filter(Boolean).join(" ")
  const negLabel = [params.negSchool, params.negTeam].filter(Boolean).join(" ")
  const flow: Flow = {
    ...base,
    id: flowId,
    content: `${params.title} - Aff`,
    speechDocs: { ...docs },
    archived: false,
    speechNumber: 1,
  }
  const round: Omit<Round, "id" | "timestamp"> = {
    tournamentName: params.tournament || params.title,
    roundLevel: params.round ? `Round ${params.round}` : "",
    title: params.title,
    slug: fullDebateLocalSlug(params.debateKey),
    debaters: {
      aff: [affLabel || "Aff", affLabel || "Aff"],
      neg: [negLabel || "Neg", negLabel || "Neg"],
    },
    schools: {
      aff: [params.affSchool || "Aff", params.affSchool || "Aff"],
      neg: [params.negSchool || "Neg", params.negSchool || "Neg"],
    },
    judges: [],
    flowIds: [flowId],
    status: "active",
  }
  return { flow, round }
}
