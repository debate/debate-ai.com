/**
 * @fileoverview flow2's saved round: setup, both flow sheets, notes and the
 * ballot, plus the pure helpers the page uses to edit it, spot dropped
 * arguments, and write the decision summary. The round being written is saved to
 * localStorage only; `saved-rounds.ts` holds the ones the judge chose to keep.
 *
 * @module debate-flow2/lib/round-state
 */

import { type Side, type Speech, otherSide, sheetColumns, sideName, speakingOrder } from "./speeches"

/** One box on the flow: what was said, plus the judge's marks. */
export interface FlowCell {
  text: string
  /** 💤 Nobody answered this. */
  dropped: boolean
  /** ➜ The team carried this forward into a later speech. */
  extended: boolean
  /** ⭐ The judge thinks the round turns on this. */
  starred: boolean
}

/** One argument read left to right across a sheet. Cells are keyed by speech id. */
export interface FlowRow {
  id: string
  cells: Record<string, FlowCell>
}

/** Which sheet(s) the flow section shows. */
export type SheetView = Side | "both"

/** Everything flow2 saves for one round. */
export interface RoundState {
  version: 1
  topic: string
  /** Where the topic came from, e.g. "NSDA · November 2026"; blank once edited. */
  topicSource: string
  proTeam: string
  conTeam: string
  /** Who won the coin toss to speak first. */
  firstSide: Side
  /** Index into {@link speakingOrder}. */
  speechIndex: number
  view: SheetView
  /** Dim every column but the one being spoken, and follow the speech. */
  focus: boolean
  sheets: Record<Side, FlowRow[]>
  notes: string
  vote: Side | null
  rfd: string
  /** The saved round this one was saved to or opened from. */
  savedId?: string
  /** That saved round's `updatedAt` at the time, to notice a change made elsewhere. */
  savedAt?: number
}

/** localStorage key for the saved round. */
export const ROUND_STORAGE_KEY = "debate-ai:flow2:round-v1"

/** Rows each sheet starts with. */
export const STARTING_ROWS = 2

let rowCounter = 0

/** A fresh, unique row id. */
export function newRowId(): string {
  rowCounter += 1
  return `r${Date.now().toString(36)}${rowCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** An empty cell. */
export function emptyCell(): FlowCell {
  return { text: "", dropped: false, extended: false, starred: false }
}

/** An empty row. */
export function emptyRow(): FlowRow {
  return { id: newRowId(), cells: {} }
}

/** A blank round on `topic`. */
export function newRound(topic = "", topicSource = ""): RoundState {
  return {
    version: 1,
    topic,
    topicSource,
    proTeam: "",
    conTeam: "",
    firstSide: "pro",
    speechIndex: 0,
    view: "pro",
    focus: true,
    sheets: {
      pro: Array.from({ length: STARTING_ROWS }, emptyRow),
      con: Array.from({ length: STARTING_ROWS }, emptyRow),
    },
    notes: "",
    vote: null,
    rfd: "",
  }
}

/** The cell at (`row`, `speechId`), empty when nothing was written. */
export function cellAt(row: FlowRow, speechId: string): FlowCell {
  return row.cells[speechId] ?? emptyCell()
}

/** `state` with one cell changed. */
export function updateCell(
  state: RoundState,
  sheet: Side,
  rowId: string,
  speechId: string,
  patch: Partial<FlowCell>,
): RoundState {
  const rows = state.sheets[sheet].map((row) =>
    row.id === rowId ? { ...row, cells: { ...row.cells, [speechId]: { ...cellAt(row, speechId), ...patch } } } : row,
  )
  return { ...state, sheets: { ...state.sheets, [sheet]: rows } }
}

/** `state` with a blank row added to the bottom of `sheet`. */
export function addRow(state: RoundState, sheet: Side): RoundState {
  return { ...state, sheets: { ...state.sheets, [sheet]: [...state.sheets[sheet], emptyRow()] } }
}

/** `state` without row `rowId` on `sheet`. */
export function removeRow(state: RoundState, sheet: Side, rowId: string): RoundState {
  return { ...state, sheets: { ...state.sheets, [sheet]: state.sheets[sheet].filter((r) => r.id !== rowId) } }
}

/** The speech being given now. */
export function currentSpeech(state: RoundState): Speech {
  const order = speakingOrder(state.firstSide)
  return order[Math.min(Math.max(state.speechIndex, 0), order.length - 1)]!
}

/** Whether speech `id` has already been given (is before the current one). */
export function isPast(state: RoundState, speechId: string): boolean {
  const order = speakingOrder(state.firstSide)
  return order.findIndex((s) => s.id === speechId) < state.speechIndex
}

/** A row whose case box has something in it. */
function hasCase(row: FlowRow, sheet: Side): boolean {
  return cellAt(row, `${sheet}-constructive`).text.trim() !== ""
}

/** A short name for a row in hints and summaries: "Pro #2 (economy tanks…)". */
export function rowLabel(row: FlowRow, sheet: Side, index: number): string {
  const text = cellAt(row, `${sheet}-constructive`).text.trim().replace(/\s+/g, " ")
  const short = text.length > 40 ? `${text.slice(0, 40).trimEnd()}…` : text
  return short ? `${sideName(sheet)} #${index + 1} (${short})` : `${sideName(sheet)} #${index + 1}`
}

/** One thing the judge should notice when deciding. */
export interface FlowHint {
  sheet: Side
  rowId: string
  kind: "unanswered" | "not-extended" | "marked-dropped"
  message: string
}

/**
 * What a new judge should look at before voting, found from the flow alone:
 * case arguments the other team never answered once its rebuttal is over,
 * arguments a team dropped from its own summary, and boxes the judge marked 💤.
 */
export function findHints(state: RoundState): FlowHint[] {
  const hints: FlowHint[] = []
  for (const sheet of ["pro", "con"] as const) {
    const rival = otherSide(sheet)
    const columns = sheetColumns(sheet, state.firstSide)
    state.sheets[sheet].forEach((row, index) => {
      if (!hasCase(row, sheet)) return
      const label = rowLabel(row, sheet, index)
      const marked = columns.some((c) => cellAt(row, c.id).dropped)
      if (marked) {
        hints.push({ sheet, rowId: row.id, kind: "marked-dropped", message: `You marked ${label} as dropped 💤.` })
        return
      }
      const rivalAnswered = columns.some((c) => c.side === rival && cellAt(row, c.id).text.trim() !== "")
      if (!rivalAnswered && isPast(state, `${rival}-rebuttal`)) {
        hints.push({
          sheet,
          rowId: row.id,
          kind: "unanswered",
          message: `${sideName(rival)} never answered ${label}. That's a point for ${sideName(sheet)} if they kept it.`,
        })
      }
      const ownSummary = cellAt(row, `${sheet}-summary`)
      if (isPast(state, `${sheet}-summary`) && !ownSummary.extended && ownSummary.text.trim() === "") {
        hints.push({
          sheet,
          rowId: row.id,
          kind: "not-extended",
          message: `${sideName(sheet)} didn't bring ${label} into Summary, so it's likely out of the round.`,
        })
      }
    })
  }
  return hints
}

/** Rows the judge starred, as labels. */
export function starredRows(state: RoundState): string[] {
  const out: string[] = []
  for (const sheet of ["pro", "con"] as const) {
    const columns = sheetColumns(sheet, state.firstSide)
    state.sheets[sheet].forEach((row, index) => {
      if (columns.some((c) => cellAt(row, c.id).starred)) out.push(rowLabel(row, sheet, index))
    })
  }
  return out
}

function teamLine(side: Side, name: string): string {
  return name.trim() ? `${sideName(side)} (${name.trim()})` : sideName(side)
}

/** The flow as plain text, one sheet after the other: used for the AI summary. */
export function flowAsText(state: RoundState): string {
  const parts: string[] = []
  for (const sheet of ["pro", "con"] as const) {
    const columns = sheetColumns(sheet, state.firstSide)
    parts.push(`== ${sideName(sheet)} case ==`)
    state.sheets[sheet].forEach((row, index) => {
      const cells = columns
        .map((c) => {
          const cell = cellAt(row, c.id)
          const marks = [cell.dropped && "dropped", cell.extended && "extended", cell.starred && "key"]
            .filter(Boolean)
            .join(", ")
          const text = cell.text.trim()
          if (!text && !marks) return ""
          return `  ${c.label}: ${text || "(blank)"}${marks ? ` [${marks}]` : ""}`
        })
        .filter(Boolean)
      if (cells.length) parts.push(`Argument ${index + 1}:`, ...cells)
    })
  }
  if (state.notes.trim()) parts.push("== Judge notes ==", state.notes.trim())
  return parts.join("\n")
}

/** The ballot as text for the clipboard: topic, teams, decision, reasons, key arguments. */
export function decisionSummary(state: RoundState): string {
  const lines = [
    state.topic.trim() || "Public Forum round",
    `${teamLine("pro", state.proTeam)} vs ${teamLine("con", state.conTeam)}`,
    "",
    state.vote ? `Decision: ${teamLine(state.vote, state.vote === "pro" ? state.proTeam : state.conTeam)}` : "Decision: not chosen yet",
  ]
  if (state.rfd.trim()) lines.push("", "Reason for decision:", state.rfd.trim())
  const stars = starredRows(state)
  if (stars.length) lines.push("", "Arguments that decided it:", ...stars.map((s) => `- ${s}`))
  return lines.join("\n")
}

function isSide(value: unknown): value is Side {
  return value === "pro" || value === "con"
}

function parseCell(value: unknown): FlowCell {
  const v = (value ?? {}) as Partial<FlowCell>
  return {
    text: typeof v.text === "string" ? v.text : "",
    dropped: v.dropped === true,
    extended: v.extended === true,
    starred: v.starred === true,
  }
}

function parseRows(value: unknown): FlowRow[] {
  if (!Array.isArray(value)) return []
  return value.map((raw) => {
    const r = (raw ?? {}) as Partial<FlowRow>
    const cells: Record<string, FlowCell> = {}
    for (const [key, cell] of Object.entries(r.cells ?? {})) cells[key] = parseCell(cell)
    return { id: typeof r.id === "string" && r.id ? r.id : newRowId(), cells }
  })
}

/**
 * A saved round read back from storage, with anything missing or malformed
 * filled from a blank round. Returns null when the text isn't a flow2 round.
 */
export function parseRound(raw: string | null): RoundState | null {
  if (!raw) return null
  try {
    return toRound(JSON.parse(raw))
  } catch {
    return null
  }
}

/** {@link parseRound} for a value that is already parsed JSON. */
export function toRound(value: unknown): RoundState | null {
  if (!value || typeof value !== "object" || (value as { version?: unknown }).version !== 1) return null
  const data = value as Partial<RoundState>
  const base = newRound()
  const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback)
  const maxIndex = speakingOrder("pro").length - 1
  return {
    version: 1,
    topic: str(data.topic, base.topic),
    topicSource: str(data.topicSource, ""),
    proTeam: str(data.proTeam, ""),
    conTeam: str(data.conTeam, ""),
    firstSide: isSide(data.firstSide) ? data.firstSide : "pro",
    speechIndex:
      typeof data.speechIndex === "number" && Number.isFinite(data.speechIndex)
        ? Math.min(Math.max(Math.round(data.speechIndex), 0), maxIndex)
        : 0,
    view: data.view === "both" || isSide(data.view) ? data.view : "pro",
    focus: data.focus !== false,
    sheets: {
      pro: parseRows(data.sheets?.pro),
      con: parseRows(data.sheets?.con),
    },
    notes: str(data.notes, ""),
    vote: isSide(data.vote) ? data.vote : null,
    rfd: str(data.rfd, ""),
    ...(typeof data.savedId === "string" && data.savedId && typeof data.savedAt === "number"
      ? { savedId: data.savedId, savedAt: data.savedAt }
      : {}),
  }
}
