/**
 * @fileoverview Download one saved Practice vs AI round as a Markdown file.
 *
 * A signed-in round lives in `practice_vs_ai_debates`, and Debate History
 * can show it, but the only way to take it out of the app was Settings'
 * **Export all as JSON** — the whole account, as raw records. These pure
 * helpers turn one `DebateVsBotRecord` into a readable Markdown document
 * (topic, sides, result, judge's scores and reasons, Coach debrief, the
 * arguments chosen and the full transcript) for the **Download** button on
 * an expanded round, and the rounds the list shows into one file for
 * **Download N rounds** above the list. Nothing is fetched or stored.
 *
 * @module ui/history-export
 */

import { DEFAULT_COACH_PERSONA_ID, resolveCoachPersona } from "@debate-ai/speech-writer"
import { parseJudgment, type DebateVsBotRecord, type JudgmentData, type RoundArgument } from "../backend"
import {
  DEBATE_HISTORY_RESULT_OPTIONS,
  debateHistoryRecordLabel,
  debateHistoryResult,
  tallyDebateHistory,
  type DebateHistoryFilter,
  type DebateHistoryResult,
} from "./history-filter"

/** The result as the exported file states it. */
export const RESULT_LABELS: Record<DebateHistoryResult, string> = {
  won: "Won",
  lost: "Lost",
  draw: "Draw",
  conceded: "Conceded",
  inProgress: "In progress",
}

/** The judged phases, in round order, with the headings the scorecard uses. */
export const JUDGED_PHASES: ReadonlyArray<{ key: keyof Omit<JudgmentData, "total" | "verdict">; label: string }> = [
  { key: "opening_statement", label: "Opening statement" },
  { key: "cross_examination", label: "Cross-examination" },
  { key: "answers", label: "Answers" },
  { key: "closing", label: "Closing" },
]

/** The side the user argued: the opposite of the bot's stored stance. */
export function userStance(botStance: string | undefined): string | null {
  const stance = (botStance ?? "").trim().toLowerCase()
  if (stance === "for") return "Against"
  if (stance === "against") return "For"
  return null
}

/** Capitalizes a stance for display ("for" → "For"); blank stays blank. */
export function displayStance(stance: string | undefined): string {
  const text = (stance ?? "").trim()
  return text ? text[0].toUpperCase() + text.slice(1) : ""
}

/**
 * Makes free text safe on one Markdown line: collapses whitespace and
 * escapes the characters that would start a heading, list or table.
 */
function inline(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim().replace(/([\\`*_[\]|<>#])/g, "\\$1")
}

/** A multi-line block kept as written, with any leading "#" escaped so it can't become a heading. */
function block(text: string | undefined): string {
  return (text ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .split("\n")
    .map((line) => line.replace(/^(\s*)([#>])/, "$1\\$2"))
    .join("\n")
}

/** Who said a transcript line: "You" for the user, the opponent's name for the bot. */
export function speakerName(sender: string, botName: string): string {
  if (sender === "User") return "You"
  if (sender === "Bot") return botName || "Opponent"
  return sender || "Unknown"
}

/** UTC timestamp for the file, so the same round exports the same text on every device. */
export function formatSavedAt(createdAt: number): string {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return "Unknown"
  const iso = new Date(createdAt * 1000).toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
}

function argumentLines(args: readonly RoundArgument[]): string[] {
  if (args.length === 0) return ["- (none)"]
  return args.map((arg) => {
    const kind = arg.kind ? ` (${inline(arg.kind)})` : ""
    const summary = arg.summary ? ` — ${inline(arg.summary)}` : ""
    return `- **${inline(arg.title)}**${kind}${summary}`
  })
}

function judgmentLines(judgment: JudgmentData, botName: string): string[] {
  const opponent = inline(botName) || "Opponent"
  const lines = ["## Judge's decision", ""]
  const winner = judgment.verdict.winner?.toLowerCase()
  const winnerLabel = winner === "user" ? "You" : winner === "bot" ? opponent : winner === "draw" ? "Draw" : inline(judgment.verdict.winner)
  if (winnerLabel) lines.push(`**Winner:** ${winnerLabel}`, "")
  lines.push(`| Phase | You | ${opponent} |`, "| --- | --- | --- |")
  for (const { key, label } of JUDGED_PHASES) {
    const scores = judgment[key]
    if (!scores) continue
    lines.push(`| ${label} | ${scores.user?.score ?? "–"} | ${scores.bot?.score ?? "–"} |`)
  }
  if (judgment.total) lines.push(`| **Total** | **${judgment.total.user}** | **${judgment.total.bot}** |`)
  lines.push("")
  if (judgment.verdict.reason) lines.push("### Reason for decision", "", block(judgment.verdict.reason), "")
  for (const { key, label } of JUDGED_PHASES) {
    const scores = judgment[key]
    const reasons = [
      scores?.user?.reason ? `- You: ${inline(scores.user.reason)}` : null,
      scores?.bot?.reason ? `- ${opponent}: ${inline(scores.bot.reason)}` : null,
    ].filter((line): line is string => line !== null)
    if (reasons.length > 0) lines.push(`### ${label}`, "", ...reasons, "")
  }
  if (judgment.verdict.opponent_analysis) {
    lines.push("### About the opponent", "", block(judgment.verdict.opponent_analysis), "")
  }
  return lines
}

/**
 * One saved round as a Markdown document. Sections the round doesn't have
 * (no verdict, debrief or plan) are left out; an outcome that isn't the
 * judge's JSON (a concede, an older free-text verdict) is quoted as stored.
 */
export function debateHistoryMarkdown(debate: DebateVsBotRecord): string {
  const botName = debate.botName || "Opponent"
  const lines: string[] = [`# ${inline(debate.topic) || "Untitled round"}`, ""]

  const you = userStance(debate.stance)
  const level = debate.botLevel ? ` (${inline(debate.botLevel)})` : ""
  const botSide = displayStance(debate.stance)
  lines.push(`- **Opponent:** ${inline(botName)}${level}${botSide ? `, arguing ${botSide}` : ""}`)
  if (you) lines.push(`- **You argued:** ${you}`)
  lines.push(`- **Result:** ${RESULT_LABELS[debateHistoryResult(debate.outcome)]}`)
  lines.push(`- **Saved:** ${formatSavedAt(debate.createdAt)}`)
  if (debate.judgeFeedbackStyle) {
    lines.push(`- **Judge feedback style:** ${resolveCoachPersona(debate.judgeFeedbackStyle).name}`)
  }
  lines.push("")

  if (debate.outcome) {
    const judgment = parseJudgment(debate.outcome)
    if (judgment) lines.push(...judgmentLines(judgment, botName))
    else lines.push("## Outcome", "", block(debate.outcome), "")
  }

  if (debate.debrief?.text) {
    const persona = resolveCoachPersona(debate.debrief.personaId)
    const heading = persona.id === DEFAULT_COACH_PERSONA_ID ? "## Coach debrief" : `## Coach debrief (${persona.name} coach)`
    lines.push(heading, "", block(debate.debrief.text), "")
  }

  if (debate.plan) {
    lines.push("## Arguments chosen", "")
    if (debate.plan.affPlan) lines.push(`**Plan:** ${inline(debate.plan.affPlan)}`, "")
    lines.push("### Yours", "", ...argumentLines(debate.plan.userArguments ?? []), "")
    lines.push(`### ${inline(botName)}'s`, "", ...argumentLines(debate.plan.botArguments ?? []), "")
  }

  lines.push("## Transcript", "")
  const messages = (debate.history ?? []).filter((message) => typeof message?.text === "string" && message.text.trim())
  if (messages.length === 0) {
    lines.push("No transcript recorded for this round.", "")
  } else {
    let phase: string | undefined
    for (const message of messages) {
      if (message.phase && message.phase !== phase) {
        phase = message.phase
        lines.push(`### ${inline(phase)}`, "")
      }
      lines.push(`**${inline(speakerName(message.sender, botName))}:** ${block(message.text)}`, "")
    }
  }

  return `${lines.join("\n").trimEnd()}\n`
}

/**
 * The download's file name: `practice-round-<date>-<topic>.md`, with the
 * topic slugged to at most 60 characters. Falls back to the round id when
 * the topic has no letters or digits.
 */
export function debateHistoryFilename(debate: Pick<DebateVsBotRecord, "id" | "topic" | "createdAt">): string {
  const slug = (debate.topic ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "")
  const date = Number.isFinite(debate.createdAt) && debate.createdAt > 0
    ? new Date(debate.createdAt * 1000).toISOString().slice(0, 10)
    : null
  const idPart = String(debate.id ?? "").replace(/[^a-zA-Z0-9-]+/g, "").slice(0, 24) || "round"
  return ["practice-round", date, slug || idPart].filter(Boolean).join("-") + ".md"
}

/**
 * Pushes every heading of a round's document one level down (`#` → `##`), so
 * the rounds nest under the collection's title. Only real headings move:
 * `inline` and `block` escape a leading `#` in anything the user or the model
 * wrote, so a line that starts with `#` here was put there by
 * `debateHistoryMarkdown`.
 */
function demoteHeadings(markdown: string): string {
  return markdown.replace(/^(#{1,5}) /gm, "#$1 ")
}

/** "Search: “tariffs” · Result: Won" for a filtered download; null with no filter on. */
function filterLine({ query = "", result = "all" }: DebateHistoryFilter): string | null {
  const parts: string[] = []
  const words = query.replace(/\s+/g, " ").trim()
  if (words) parts.push(`Search: “${inline(words)}”`)
  if (result !== "all") {
    const label = DEBATE_HISTORY_RESULT_OPTIONS.find((option) => option.value === result)?.label ?? result
    parts.push(`Result: ${inline(label)}`)
  }
  return parts.length > 0 ? parts.join(" · ") : null
}

export interface DebateHistoryCollectionOptions {
  /** The search and result filter the list was narrowed by, stated at the top of the file. */
  filter?: DebateHistoryFilter
  /** How many rounds the account holds, for the "3 of 12 rounds" line. Defaults to `debates.length`. */
  total?: number
  /** When the file was made, in ms (tests pin it). Defaults to now. */
  now?: number
}

/**
 * Several saved rounds as one Markdown document: a title, how many rounds
 * (and of how many, when filtered), the record over them, the filter used and
 * when it was made, then a contents list and each round as
 * `debateHistoryMarkdown` writes it, one heading level down and separated by
 * rules. Rounds keep the order given (the list's newest first).
 */
export function debateHistoryCollectionMarkdown(
  debates: readonly DebateVsBotRecord[],
  { filter = {}, total = debates.length, now = Date.now() }: DebateHistoryCollectionOptions = {},
): string {
  const count = debates.length
  const noun = (n: number) => (n === 1 ? "round" : "rounds")
  const outOf = Math.max(total, count)
  const countLine = count === total ? `${count} ${noun(count)}` : `${count} of ${outOf} ${noun(outOf)}`
  const lines: string[] = ["# Practice vs AI rounds", ""]
  lines.push(`- **Rounds:** ${countLine}`)
  const record = debateHistoryRecordLabel(tallyDebateHistory(debates))
  if (record) lines.push(`- **${record.replace(/^Record: /, "Record:** ")}`)
  const filtered = filterLine(filter)
  if (filtered) lines.push(`- **Filtered by:** ${filtered}`)
  lines.push(`- **Downloaded:** ${formatSavedAt(Math.floor(now / 1000))}`, "")

  if (count === 0) {
    lines.push("No rounds to download.", "")
    return `${lines.join("\n").trimEnd()}\n`
  }

  lines.push("## Contents", "")
  debates.forEach((debate, index) => {
    const result = RESULT_LABELS[debateHistoryResult(debate.outcome)]
    lines.push(`${index + 1}. ${inline(debate.topic) || "Untitled round"} — vs ${inline(debate.botName) || "Opponent"} · ${result}`)
  })
  lines.push("")

  for (const debate of debates) {
    lines.push("---", "", demoteHeadings(debateHistoryMarkdown(debate)).trimEnd(), "")
  }
  return `${lines.join("\n").trimEnd()}\n`
}

/** The collection's file name: `practice-rounds-<date>.md`, dated when it was made (UTC). */
export function debateHistoryCollectionFilename(now: number = Date.now()): string {
  const date = Number.isFinite(now) && now > 0 ? new Date(now).toISOString().slice(0, 10) : null
  return ["practice-rounds", date].filter(Boolean).join("-") + ".md"
}
