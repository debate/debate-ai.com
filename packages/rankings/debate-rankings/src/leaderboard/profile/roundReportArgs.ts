/**
 * @fileoverview Aggregate argument habits from a team's openCaselist round
 * reports: what they go for, what they win on, and what they lose to.
 *
 * Round reports are free text (often labelled lines like `1AC: Space`,
 * `2NR: Politics DA, States CP`, `Decision: Neg`). There are no structured
 * goes-for / loses-to columns in D1 — this parser is the product layer that
 * turns those strings into frequency lists for the team caselist UI.
 *
 * @module leaderboard/profile/roundReportArgs
 */

/** High-level argument family used for charts and "by type" lists. */
export type ArgType = "Case" | "DA" | "CP" | "K" | "T" | "Theory" | "Framework" | "Other"

/** One counted argument after normalisation. */
export interface ArgMention {
  /** Display label kept close to the report wording. */
  label: string
  /** Canonical key for counting (lowercased, trimmed). */
  key: string
  type: ArgType
  /** Recurring specific — e.g. "States" from "States CP", null when none. */
  specific: string | null
}

/** A frequency row with share of its bucket. */
export interface ArgFrequency {
  label: string
  key: string
  type: ArgType
  specific: string | null
  count: number
  /** 0–100 share of the bucket total (rounded to one decimal). */
  percent: number
}

/** Type rollup for charts / "by type" lists. */
export interface ArgTypeFrequency {
  type: ArgType
  count: number
  percent: number
}

/** One recurring specific (counterplan state, DA name, …). */
export interface ArgSpecificFrequency {
  specific: string
  type: ArgType
  count: number
  percent: number
  /** Most common full label that carried this specific. */
  exampleLabel: string
}

export type ArgOutcomeBucket = "goesFor" | "winsOn" | "losesTo"

export interface ArgBucketStats {
  totalMentions: number
  /** Rounds that contributed at least one mention to this bucket. */
  roundsWithMentions: number
  topByPercent: ArgFrequency[]
  topByType: ArgTypeFrequency[]
  recurringSpecifics: ArgSpecificFrequency[]
}

export interface TeamRoundArgAggregate {
  /** Rounds that had a non-empty report (own or paired opponent). */
  roundsWithReports: number
  /** Rounds whose report (or paired report) named a Decision: Aff/Neg. */
  roundsWithDecision: number
  goesFor: ArgBucketStats
  winsOn: ArgBucketStats
  losesTo: ArgBucketStats
  /** Chart rows: one per ArgType with counts across the three buckets. */
  chartByType: Array<{ type: ArgType; goesFor: number; winsOn: number; losesTo: number }>
}

/** Minimal round shape the aggregator needs (matches caselist payload rounds). */
export interface RoundReportSource {
  side: string
  report: string | null
  opponentRound?: { report: string | null; side?: string } | null
}

const TOP_N = 10

/** Speech / outcome line labels we recognise at the start of a report line. */
const LINE_LABEL =
  /^(1ac|2ac|ac|aff|pro|1nc|2nc|1nr|2nr|nr|neg|con|cx|decision|rfd|winner|went\s*for|goes\s*for|went\s*for\s*the)\s*[:\-–—]\s*/i

const DECISION_AFF = /\b(aff(?:irmative)?|pro|gov(?:ernment)?)\b/i
const DECISION_NEG = /\b(neg(?:ative)?|con|opp(?:osition)?)\b/i

const TYPE_PATTERNS: Array<{ type: ArgType; re: RegExp }> = [
  { type: "CP", re: /\b(counter\s*plans?|cps?|pics?)\b/i },
  { type: "DA", re: /\b(disads?(?:vantages?)?|das?|politics|midterms?|elections?)\b/i },
  { type: "K", re: /\b(kritiks?|critiques?|\bk\b|cap(?:italism)?|setcol|afropess|baudrillard)\b/i },
  { type: "T", re: /\b(topicality|\bt[\-\s]|t\-)/i },
  { type: "Theory", re: /\b(theory|condo|conditionality|disclosure|spec)\b/i },
  { type: "Framework", re: /\b(framework|\bfw\b|rob\b|role\s*of\s*the\s*ballot)\b/i },
]

/** Pull the recurring specific out of a typed offcase label when possible. */
function extractSpecific(label: string, type: ArgType): string | null {
  const cleaned = label.replace(/\s+/g, " ").trim()
  if (!cleaned) return null

  if (type === "CP") {
    const m =
      cleaned.match(/^(.+?)\s+(?:counter\s*plans?|cps?|pics?)\b/i) ||
      cleaned.match(/^(?:counter\s*plans?|cps?|pics?)\s*[\-–—:]?\s*(.+)$/i)
    if (m?.[1]?.trim()) return titleCase(m[1].trim())
  }
  if (type === "DA") {
    const m =
      cleaned.match(/^(.+?)\s+(?:disads?(?:vantages?)?|das?)\b/i) ||
      cleaned.match(/^(?:disads?(?:vantages?)?|das?)\s*[\-–—:]?\s*(.+)$/i)
    if (m?.[1]?.trim()) return titleCase(m[1].trim())
    // Bare "Politics" / "Midterms" without a DA suffix still counts as a DA specific.
    if (/^(politics|midterms?|elections?)$/i.test(cleaned)) return titleCase(cleaned)
  }
  if (type === "K") {
    const m =
      cleaned.match(/^(.+?)\s+(?:kritiks?|critiques?|\bk)\b/i) ||
      cleaned.match(/^(?:kritiks?|critiques?|\bk)\s*[\-–—:]?\s*(.+)$/i)
    if (m?.[1]?.trim()) return titleCase(m[1].trim())
  }
  if (type === "T") {
    const m = cleaned.match(/^t[\-\s]+(.+)$/i) || cleaned.match(/^topicality\s*[\-–—:]?\s*(.+)$/i)
    if (m?.[1]?.trim()) return titleCase(m[1].trim())
  }
  if (type === "Case") {
    // Whole case name is the specific when short enough to be a recurring tag.
    if (cleaned.length <= 48) return titleCase(cleaned)
  }
  return null
}

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .map((part) => {
      if (/^[A-Z0-9]+$/.test(part) && part.length <= 4) return part
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
    })
    .join(" ")
}

function classifyType(label: string, speechRole: "aff" | "neg" | "unknown"): ArgType {
  for (const { type, re } of TYPE_PATTERNS) {
    if (re.test(label)) return type
  }
  if (speechRole === "aff") return "Case"
  return "Other"
}

function splitArgList(raw: string): string[] {
  return raw
    .split(/\s*(?:,|;|\+|\/|&|\band\b)\s*/i)
    .map((part) => part.replace(/^[\-–—•*]+\s*/, "").trim())
    .filter((part) => part.length > 0 && !/^(n\/?a|none|drop|dropped|case)$/i.test(part))
}

function mentionFromLabel(label: string, speechRole: "aff" | "neg" | "unknown"): ArgMention | null {
  const trimmed = label.replace(/\s+/g, " ").trim()
  if (!trimmed || trimmed.length > 120) return null
  const type = classifyType(trimmed, speechRole)
  const specific = extractSpecific(trimmed, type)
  return {
    label: trimmed,
    key: trimmed.toLowerCase(),
    type,
    specific,
  }
}

export interface ParsedRoundReport {
  affArgs: ArgMention[]
  negArgs: ArgMention[]
  /** 2NR / "went for" collapse when labelled; otherwise empty (caller may fall back to negArgs). */
  wentFor: ArgMention[]
  /** Aff / Neg / null when the report does not name a winner. */
  decision: "A" | "N" | null
}

function speechRoleForLabel(label: string): "aff" | "neg" | "unknown" {
  if (/^(1ac|2ac|ac|aff|pro)\b/i.test(label)) return "aff"
  if (/^(1nc|2nc|1nr|2nr|nr|neg|con)\b/i.test(label)) return "neg"
  if (/^(went\s*for|goes\s*for)/i.test(label)) return "neg"
  return "unknown"
}

/**
 * Parse one free-text round report into Aff/Neg argument mentions and an
 * optional Decision side. Unlabelled single-line reports (e.g. `1AC Space`
 * without a colon) are treated as Aff case when they start with Aff markers,
 * Neg offs when they start with Neg markers, otherwise ignored for buckets.
 */
export function parseRoundReport(report: string | null | undefined): ParsedRoundReport {
  const empty: ParsedRoundReport = { affArgs: [], negArgs: [], wentFor: [], decision: null }
  if (!report?.trim()) return empty

  const affArgs: ArgMention[] = []
  const negArgs: ArgMention[] = []
  const wentFor: ArgMention[] = []
  let decision: "A" | "N" | null = null

  const push = (bucket: ArgMention[], label: string, role: "aff" | "neg" | "unknown") => {
    for (const part of splitArgList(label)) {
      const mention = mentionFromLabel(part, role)
      if (mention) bucket.push(mention)
    }
  }

  const lines = report.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  for (const line of lines) {
    const labelled = line.match(LINE_LABEL)
    if (labelled) {
      const head = labelled[1].replace(/\s+/g, " ").trim()
      const rest = line.slice(labelled[0].length).trim()
      if (/^(decision|rfd|winner)$/i.test(head)) {
        if (DECISION_AFF.test(rest) && !DECISION_NEG.test(rest)) decision = "A"
        else if (DECISION_NEG.test(rest) && !DECISION_AFF.test(rest)) decision = "N"
        else if (DECISION_AFF.test(rest) && /^(aff|pro|gov)/i.test(rest.trim())) decision = "A"
        else if (DECISION_NEG.test(rest) && /^(neg|con|opp)/i.test(rest.trim())) decision = "N"
        continue
      }
      const role = speechRoleForLabel(head)
      if (/^(went\s*for|goes\s*for|2nr|nr)$/i.test(head)) {
        // Collapse lines live only in wentFor; 1NC/Neg lines fill negArgs.
        push(wentFor, rest, "neg")
      } else if (role === "aff") {
        push(affArgs, rest, "aff")
      } else if (role === "neg") {
        push(negArgs, rest, "neg")
      }
      continue
    }

    // Single-line shorthand without a colon: "1AC Space" / "2NR Politics DA".
    const shorthand = line.match(
      /^(1ac|2ac|ac|aff|pro|1nc|2nc|2nr|nr|neg|con)\s+(.+)$/i,
    )
    if (shorthand) {
      const head = shorthand[1]
      const rest = shorthand[2]
      const role = speechRoleForLabel(head)
      if (/^(2nr|nr)$/i.test(head)) {
        push(wentFor, rest, "neg")
      } else if (role === "aff") {
        push(affArgs, rest, "aff")
      } else if (role === "neg") {
        push(negArgs, rest, "neg")
      }
      continue
    }

    // "Decision Aff" / "Neg wins" without a colon.
    if (/^decision\b/i.test(line) || /\bwins?\b/i.test(line)) {
      if (/\b(aff|pro|gov)\b/i.test(line) && !/\b(neg|con|opp)\b/i.test(line)) decision = "A"
      else if (/\b(neg|con|opp)\b/i.test(line) && !/\b(aff|pro|gov)\b/i.test(line)) decision = "N"
    }
  }

  return { affArgs, negArgs, wentFor, decision }
}

function normalizeSide(side: string): "A" | "N" | null {
  const s = side.trim().toUpperCase()
  if (s === "A" || s === "AFF" || s === "PRO" || s === "GOV") return "A"
  if (s === "N" || s === "NEG" || s === "CON" || s === "OPP") return "N"
  return null
}

function uniqueMentions(mentions: ArgMention[]): ArgMention[] {
  const seen = new Set<string>()
  const out: ArgMention[] = []
  for (const mention of mentions) {
    if (seen.has(mention.key)) continue
    seen.add(mention.key)
    out.push(mention)
  }
  return out
}

function ownGoesFor(ownSide: "A" | "N", own: ParsedRoundReport): ArgMention[] {
  if (ownSide === "N") {
    const collapse = own.wentFor.length > 0 ? own.wentFor : own.negArgs
    return uniqueMentions(collapse)
  }
  return uniqueMentions(own.affArgs)
}

function opponentWinningArgs(
  ownSide: "A" | "N",
  own: ParsedRoundReport,
  opp: ParsedRoundReport,
): ArgMention[] {
  // Prefer the opponent's own report of what they went for / ran.
  if (ownSide === "A") {
    const fromOpp = opp.wentFor.length > 0 ? opp.wentFor : opp.negArgs
    if (fromOpp.length) return uniqueMentions(fromOpp)
    const fromOwn = own.wentFor.length > 0 ? own.wentFor : own.negArgs
    return uniqueMentions(fromOwn)
  }
  const fromOpp = opp.affArgs
  if (fromOpp.length) return uniqueMentions(fromOpp)
  return uniqueMentions(own.affArgs)
}

function emptyBucket(): ArgBucketStats {
  return {
    totalMentions: 0,
    roundsWithMentions: 0,
    topByPercent: [],
    topByType: [],
    recurringSpecifics: [],
  }
}

function buildBucket(mentionsPerRound: ArgMention[][]): ArgBucketStats {
  const counts = new Map<string, { mention: ArgMention; count: number }>()
  const typeCounts = new Map<ArgType, number>()
  const specificCounts = new Map<
    string,
    { specific: string; type: ArgType; count: number; exampleLabel: string; exampleCount: number }
  >()
  let totalMentions = 0
  let roundsWithMentions = 0

  for (const roundMentions of mentionsPerRound) {
    if (roundMentions.length === 0) continue
    roundsWithMentions += 1
    for (const mention of roundMentions) {
      totalMentions += 1
      const prev = counts.get(mention.key)
      if (prev) prev.count += 1
      else counts.set(mention.key, { mention, count: 1 })
      typeCounts.set(mention.type, (typeCounts.get(mention.type) ?? 0) + 1)
      if (mention.specific) {
        const sk = `${mention.type}:${mention.specific.toLowerCase()}`
        const existing = specificCounts.get(sk)
        if (existing) {
          existing.count += 1
          // Keep the most frequent full label as the example.
          if (mention.label === existing.exampleLabel) existing.exampleCount += 1
          else if (existing.exampleCount <= 1) {
            existing.exampleLabel = mention.label
            existing.exampleCount = 1
          }
        } else {
          specificCounts.set(sk, {
            specific: mention.specific,
            type: mention.type,
            count: 1,
            exampleLabel: mention.label,
            exampleCount: 1,
          })
        }
      }
    }
  }

  const pct = (count: number) =>
    totalMentions > 0 ? Math.round((count / totalMentions) * 1000) / 10 : 0

  const topByPercent: ArgFrequency[] = [...counts.values()]
    .sort((a, b) =>
      b.count !== a.count ? b.count - a.count : a.mention.label.localeCompare(b.mention.label),
    )
    .slice(0, TOP_N)
    .map(({ mention, count }) => ({
      label: mention.label,
      key: mention.key,
      type: mention.type,
      specific: mention.specific,
      count,
      percent: pct(count),
    }))

  const topByType: ArgTypeFrequency[] = [...typeCounts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .map(([type, count]) => ({ type, count, percent: pct(count) }))

  const recurringSpecifics: ArgSpecificFrequency[] = [...specificCounts.values()]
    .filter((row) => row.count >= 2)
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.specific.localeCompare(b.specific)))
    .slice(0, TOP_N)
    .map((row) => ({
      specific: row.specific,
      type: row.type,
      count: row.count,
      percent: pct(row.count),
      exampleLabel: row.exampleLabel,
    }))

  return { totalMentions, roundsWithMentions, topByPercent, topByType, recurringSpecifics }
}

const ALL_TYPES: ArgType[] = ["Case", "DA", "CP", "K", "T", "Theory", "Framework", "Other"]

/**
 * Aggregate a team's caselist rounds into goes-for / wins-on / loses-to
 * frequency stats for the Argument profile tab.
 */
export function aggregateTeamRoundArgs(rounds: readonly RoundReportSource[]): TeamRoundArgAggregate {
  const goesForRounds: ArgMention[][] = []
  const winsOnRounds: ArgMention[][] = []
  const losesToRounds: ArgMention[][] = []
  let roundsWithReports = 0
  let roundsWithDecision = 0

  for (const round of rounds) {
    const ownSide = normalizeSide(round.side)
    if (!ownSide) continue
    const own = parseRoundReport(round.report)
    const opp = parseRoundReport(round.opponentRound?.report)
    if (
      !round.report?.trim() &&
      !round.opponentRound?.report?.trim()
    ) {
      continue
    }
    roundsWithReports += 1

    const goesFor = ownGoesFor(ownSide, own)
    goesForRounds.push(goesFor)

    const decision = own.decision ?? opp.decision
    if (!decision) continue
    roundsWithDecision += 1
    const weWon = decision === ownSide
    if (weWon) {
      winsOnRounds.push(goesFor)
    } else {
      losesToRounds.push(opponentWinningArgs(ownSide, own, opp))
    }
  }

  const goesFor = buildBucket(goesForRounds)
  const winsOn = buildBucket(winsOnRounds)
  const losesTo = buildBucket(losesToRounds)

  const chartByType = ALL_TYPES.map((type) => ({
    type,
    goesFor: goesFor.topByType.find((row) => row.type === type)?.count ?? 0,
    winsOn: winsOn.topByType.find((row) => row.type === type)?.count ?? 0,
    losesTo: losesTo.topByType.find((row) => row.type === type)?.count ?? 0,
  })).filter((row) => row.goesFor + row.winsOn + row.losesTo > 0)

  return {
    roundsWithReports,
    roundsWithDecision,
    goesFor,
    winsOn,
    losesTo,
    chartByType,
  }
}

/** True when any bucket has something to show. */
export function hasArgAggregateContent(aggregate: TeamRoundArgAggregate): boolean {
  return (
    aggregate.goesFor.totalMentions > 0 ||
    aggregate.winsOn.totalMentions > 0 ||
    aggregate.losesTo.totalMentions > 0
  )
}
