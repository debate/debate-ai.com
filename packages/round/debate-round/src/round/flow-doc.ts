/**
 * @fileoverview Turn one `/debate` flow into a REASON document.
 *
 * Helpers used to save a selected flow to the user's own files (`documents`,
 * through `POST /api/doc/documents`; see `round/save-flow-doc.ts`) as a REASON
 * document so a flow can be annotated, cut into blocks, turned into a
 * backfile or shared like any other doc. (The FIAT sidebar
 * **Tools for this round** entry point was removed.)
 *
 * The flow is written as Debate Editor HTML, using the classes the editor's
 * schema parses (`debate-editor/src/schema/nodes.ts`): the flow name is a
 * pocket (`h1.pmd-pocket`), each heading row a hat (`h2.pmd-hat`), each
 * argument row a block (`h3.pmd-block`). Every response under an argument is
 * a paragraph labelled with the speech (column) it was flowed in, walked
 * depth-first so a line reads argument → answer → extension in order.
 * Crossed-out cells keep their text inside `<s>`. Every piece of user text
 * is HTML-escaped. Pure: nothing is fetched or stored here.
 *
 * @module round/flow-doc
 */

import type { Box, Flow, Round } from "../types/flow"

/** Longest document title this writes; the sidebar truncates long names anyway. */
export const FLOW_DOC_TITLE_MAX = 120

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
function para(text: string, label?: string, crossed = false): string {
  const lead = label ? `<strong>${escapeHtml(label)}:</strong> ` : ""
  const body = crossed ? `<s>${escapeHtml(text)}</s>` : escapeHtml(text)
  return `<p>${lead}${body}</p>`
}

/** The speech name for a cell at `depth` columns from the left. */
function columnLabel(columns: readonly string[], depth: number): string {
  return oneLine(columns[depth]) || `Column ${depth + 1}`
}

/** The round a flow belongs to, if the store still has it. */
export function findFlowRound(flow: Pick<Flow, "roundId">, rounds: readonly Round[] | undefined): Round | undefined {
  if (flow.roundId === undefined || flow.roundId === null) return undefined
  return rounds?.find((round) => round.id === flow.roundId)
}

/** "A & B" for a team's two debaters, skipping blanks. */
function teamNames(names: readonly string[] | undefined): string {
  return (names ?? []).map(oneLine).filter(Boolean).join(" & ")
}

/** The round's details as labelled paragraphs; blank fields are left out. */
function roundParas(round: Round): string[] {
  const rows: Array<[string, string]> = [
    ["Round", oneLine(round.title)],
    ["Tournament", round.title ? "" : oneLine(round.tournamentName)],
    ["Level", round.title ? "" : oneLine(round.roundLevel)],
    ["Aff", teamNames(round.debaters?.aff)],
    ["Neg", teamNames(round.debaters?.neg)],
    ["Judges", (round.judges ?? []).map(oneLine).filter(Boolean).join(", ")],
    ["Decision", round.winner === "aff" ? "Aff" : round.winner === "neg" ? "Neg" : ""],
  ]
  return rows.filter(([, value]) => value).map(([label, value]) => para(value, label))
}

/**
 * Every response under `box` (not `box` itself), depth-first, as labelled
 * paragraphs. Empty cells are skipped but their children are still walked,
 * so an answer flowed beside a blank cell isn't lost.
 */
function responseParas(box: Box, columns: readonly string[], depth: number, out: string[]): void {
  for (const child of box.children ?? []) {
    const text = oneLine(child.content)
    if (text) out.push(para(text, columnLabel(columns, depth), Boolean(child.crossed)))
    responseParas(child, columns, depth + 1, out)
  }
}

/** True when no cell anywhere in the flow has text. */
function isEmptyFlow(boxes: readonly Box[]): boolean {
  return boxes.every((box) => !oneLine(box.content) && isEmptyFlow(box.children ?? []))
}

/**
 * One flow as Debate Editor HTML: the flow name, the round it belongs to
 * (when known), the speech order, then one hat per heading row and one block
 * per argument row with every response under it.
 */
export function flowDocHtml(flow: Flow, round?: Round): string {
  const columns = flow.columns ?? []
  const parts: string[] = [pocket(oneLine(flow.content) || "Untitled flow")]
  if (round) parts.push(...roundParas(round))
  const speeches = columns.map(oneLine).filter(Boolean)
  if (speeches.length > 0) parts.push(para(speeches.join(" · "), "Speeches"))

  const rows = flow.children ?? []
  if (isEmptyFlow(rows)) {
    parts.push(para("(Nothing has been flowed yet.)"))
    return parts.join("\n")
  }

  for (const row of rows) {
    const text = oneLine(row.content)
    if (row.isHeading) {
      if (text) parts.push(hat(text))
    } else if (text) {
      parts.push(block(text))
      if (row.crossed) parts.push(para("Crossed out on the flow."))
    }
    responseParas(row, columns, 1, parts)
  }
  return parts.join("\n")
}

/** The new file's name: the flow name, plus the round's title when known. */
export function flowDocTitle(flow: Flow, round?: Round): string {
  const name = oneLine(flow.content)
  const roundTitle = oneLine(round?.title)
  const title = roundTitle
    ? `${name || "Untitled flow"} — ${roundTitle}`
    : name
      ? `${name} flow`
      : "Untitled flow"
  return title.length > FLOW_DOC_TITLE_MAX ? `${title.slice(0, FLOW_DOC_TITLE_MAX - 1).trimEnd()}…` : title
}
