/**
 * @fileoverview Turn one saved Practice vs AI round into a REASON document.
 *
 * Debate History's **Open as doc** saves a round to the user's own files
 * (`documents`, through `POST /api/doc/documents`) and opens it in the
 * REASON editor, so the transcript and the judge's reasons can be annotated,
 * cut into blocks or shared like any other doc — the "tool-to-tool action"
 * slice of the account-integration work.
 *
 * The content is the same as the Markdown **Download** (`history-export.ts`)
 * — result, judge's scores and reasons, Coach debrief, arguments chosen and
 * the transcript — written as Debate Editor HTML: the topic is a pocket
 * (`h1.pmd-pocket`), each section a hat (`h2.pmd-hat`), each sub-section a
 * block (`h3.pmd-block`), the scores a table, everything else plain
 * paragraphs with `<strong>` labels. Those are the classes the editor's schema parses
 * (`debate-editor/src/schema/nodes.ts`); a plain `<h1>` would be dropped to a
 * paragraph. Every piece of user or model text is HTML-escaped. Pure: nothing
 * is fetched or stored here — the request lives in `client/index.ts`.
 *
 * @module ui/history-doc
 */

import { DEFAULT_COACH_PERSONA_ID, resolveCoachPersona } from "@debate-ai/speech-writer"
import { parseJudgment, type DebateVsBotRecord, type JudgmentData, type RoundArgument } from "../backend"
import {
  JUDGED_PHASES,
  RESULT_LABELS,
  displayStance,
  formatSavedAt,
  speakerName,
  userStance,
} from "./history-export"
import { debateHistoryResult } from "./history-filter"

/** Longest document title this writes; the sidebar truncates long names anyway. */
export const DEBATE_DOC_TITLE_MAX = 120

/** Escapes text for HTML element content and attribute values. */
export function escapeHtml(text: string | undefined | null): string {
  return (text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** Collapses whitespace so a one-line value stays on one line. */
function oneLine(text: string | undefined | null): string {
  return (text ?? "").replace(/\s+/g, " ").trim()
}

const pocket = (text: string) => `<h1 class="pmd-pocket">${escapeHtml(text)}</h1>`
const hat = (text: string) => `<h2 class="pmd-hat">${escapeHtml(text)}</h2>`
const block = (text: string) => `<h3 class="pmd-block">${escapeHtml(text)}</h3>`

/** One paragraph, with an optional bold label ahead of the text. */
function para(text: string, label?: string): string {
  const lead = label ? `<strong>${escapeHtml(label)}:</strong> ` : ""
  return `<p>${lead}${escapeHtml(text)}</p>`
}

/**
 * Multi-line text as one paragraph per non-blank line; the label, if any,
 * goes on the first. Blank input gives no paragraphs at all.
 */
function paras(text: string | undefined | null, label?: string): string[] {
  const lines = (text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.map((line, index) => para(line, index === 0 ? label : undefined))
}

function argumentParas(args: readonly RoundArgument[]): string[] {
  if (args.length === 0) return [para("(none)")]
  return args.map((arg) => {
    const kind = arg.kind ? ` (${oneLine(arg.kind)})` : ""
    const summary = arg.summary ? ` — ${oneLine(arg.summary)}` : ""
    return `<p><strong>${escapeHtml(oneLine(arg.title))}</strong>${escapeHtml(kind + summary)}</p>`
  })
}

/** One table cell holding one paragraph, bold when it is a heading or the total. */
function cell(text: string | number, bold = false): string {
  const content = escapeHtml(String(text))
  return `<td><p>${bold ? `<strong>${content}</strong>` : content}</p></td>`
}

/**
 * The judge's scores as an editor table, like the Markdown download's: a
 * `Phase | You | <opponent>` heading row, one row per judged phase and a bold
 * Total row. Cells are `<td>` holding a `<p>`, which is what the editor's
 * `table_cell` (`paragraph+`) parses — the importer never makes header cells
 * either, so the heading row is bold text. `parseJudgment` only accepts a
 * judgment with an opening-statement score, so there is always a row.
 */
function scoreTable(judgment: JudgmentData, opponent: string): string {
  const rows: string[] = []
  for (const { key, label } of JUDGED_PHASES) {
    const scores = judgment[key]
    if (!scores) continue
    rows.push(`<tr>${cell(label)}${cell(scores.user?.score ?? "–")}${cell(scores.bot?.score ?? "–")}</tr>`)
  }
  if (judgment.total) {
    rows.push(`<tr>${cell("Total", true)}${cell(judgment.total.user, true)}${cell(judgment.total.bot, true)}</tr>`)
  }
  const heading = `<tr>${cell("Phase", true)}${cell("You", true)}${cell(opponent, true)}</tr>`
  return `<table><tbody>${heading}${rows.join("")}</tbody></table>`
}

function judgmentParts(judgment: JudgmentData, botName: string): string[] {
  const opponent = oneLine(botName) || "Opponent"
  const parts = [hat("Judge's decision")]
  const winner = judgment.verdict.winner?.toLowerCase()
  const winnerLabel =
    winner === "user" ? "You" : winner === "bot" ? opponent : winner === "draw" ? "Draw" : oneLine(judgment.verdict.winner)
  if (winnerLabel) parts.push(para(winnerLabel, "Winner"))
  parts.push(scoreTable(judgment, opponent))
  if (judgment.verdict.reason) parts.push(block("Reason for decision"), ...paras(judgment.verdict.reason))
  for (const { key, label } of JUDGED_PHASES) {
    const scores = judgment[key]
    const reasons = [
      scores?.user?.reason ? para(oneLine(scores.user.reason), "You") : null,
      scores?.bot?.reason ? para(oneLine(scores.bot.reason), opponent) : null,
    ].filter((line): line is string => line !== null)
    if (reasons.length > 0) parts.push(block(label), ...reasons)
  }
  if (judgment.verdict.opponent_analysis) {
    parts.push(block("About the opponent"), ...paras(judgment.verdict.opponent_analysis))
  }
  return parts
}

/**
 * One saved round as Debate Editor HTML. Sections the round doesn't have
 * (no verdict, debrief or plan) are left out; an outcome that isn't the
 * judge's JSON (a concede, an older free-text verdict) is quoted as stored.
 */
export function debateHistoryDocHtml(debate: DebateVsBotRecord): string {
  const botName = debate.botName || "Opponent"
  const parts: string[] = [pocket(oneLine(debate.topic) || "Untitled round")]

  const you = userStance(debate.stance)
  const level = debate.botLevel ? ` (${oneLine(debate.botLevel)})` : ""
  const botSide = displayStance(debate.stance)
  parts.push(para(`${oneLine(botName)}${level}${botSide ? `, arguing ${botSide}` : ""}`, "Opponent"))
  if (you) parts.push(para(you, "You argued"))
  parts.push(para(RESULT_LABELS[debateHistoryResult(debate.outcome)], "Result"))
  parts.push(para(formatSavedAt(debate.createdAt), "Saved"))
  if (debate.judgeFeedbackStyle) {
    parts.push(para(resolveCoachPersona(debate.judgeFeedbackStyle).name, "Judge feedback style"))
  }

  if (debate.outcome) {
    const judgment = parseJudgment(debate.outcome)
    if (judgment) parts.push(...judgmentParts(judgment, botName))
    else parts.push(hat("Outcome"), ...paras(debate.outcome))
  }

  if (debate.debrief?.text) {
    const persona = resolveCoachPersona(debate.debrief.personaId)
    parts.push(hat(persona.id === DEFAULT_COACH_PERSONA_ID ? "Coach debrief" : `Coach debrief (${persona.name} coach)`))
    parts.push(...paras(debate.debrief.text))
  }

  if (debate.plan) {
    parts.push(hat("Arguments chosen"))
    if (debate.plan.affPlan) parts.push(para(oneLine(debate.plan.affPlan), "Plan"))
    parts.push(block("Yours"), ...argumentParas(debate.plan.userArguments ?? []))
    parts.push(block(`${oneLine(botName)}'s`), ...argumentParas(debate.plan.botArguments ?? []))
  }

  parts.push(hat("Transcript"))
  const messages = (debate.history ?? []).filter((message) => typeof message?.text === "string" && message.text.trim())
  if (messages.length === 0) {
    parts.push(para("No transcript recorded for this round."))
  } else {
    let phase: string | undefined
    for (const message of messages) {
      if (message.phase && message.phase !== phase) {
        phase = message.phase
        parts.push(block(oneLine(phase)))
      }
      parts.push(...paras(message.text, speakerName(message.sender, botName)))
    }
  }

  return parts.join("\n")
}

/**
 * The new file's name in My Files: `Practice round: <topic>`, on one line
 * and cut to {@link DEBATE_DOC_TITLE_MAX} characters (with an ellipsis).
 */
export function debateHistoryDocTitle(debate: Pick<DebateVsBotRecord, "topic">): string {
  const title = `Practice round: ${oneLine(debate.topic) || "Untitled round"}`
  return title.length <= DEBATE_DOC_TITLE_MAX ? title : `${title.slice(0, DEBATE_DOC_TITLE_MAX - 1).trimEnd()}…`
}
