import {
  SPEECHES,
  SPEECH_COUNT,
  constructiveSpeechIndex,
  oppositeSide,
  stepIndexForSpeech,
  visibleSpeechIndices,
} from "./speeches";
import type {
  ArgumentItem,
  CellData,
  CellMark,
  DroppedSummaryItem,
  ItemTag,
  NsdaTopic,
  RoundData,
  RowData,
  Side,
  SpeakingOrder,
} from "./types";

export const DEFAULT_NSDA_TOPIC: NsdaTopic = {
  resolution:
    "Resolved: European members of the North Atlantic Treaty Organization should ratify the Treaty on the Prohibition of Nuclear Weapons.",
  period: "2026 November/December",
  retrieved: "2026-12-21",
  source: "https://www.speechanddebate.org/topics/",
};

export function createItem(
  id: number,
  text = "",
  mark: CellMark = "None",
  tag: ItemTag = null,
  replyToId: number | null = null,
): ArgumentItem {
  return { id, text, mark, tag, reply_to_id: replyToId };
}

export function deriveCellMark(items: readonly ArgumentItem[]): CellMark {
  if (items.some((item) => item.mark === "Key")) return "Key";
  if (items.some((item) => item.mark === "Extended")) return "Extended";
  if (items.some((item) => item.mark === "Dropped")) return "Dropped";
  return "None";
}

export function syncCell(items: ArgumentItem[]): CellData {
  const safeItems = items.length > 0 ? items : [createItem(1)];
  const text = safeItems
    .map((item) => item.text)
    .filter((t) => t.trim().length > 0)
    .join("\n");
  return {
    text,
    mark: deriveCellMark(safeItems),
    items: safeItems,
  };
}

export function cellHasContent(cell: CellData | undefined): boolean {
  if (!cell) return false;
  if (cell.items.some((item) => item.text.trim().length > 0)) return true;
  return cell.text.trim().length > 0;
}

export function cellSummaryText(cell: CellData | undefined): string {
  if (!cell) return "";
  const firstNonEmpty = cell.items.find((item) => item.text.trim().length > 0)?.text.trim();
  if (firstNonEmpty) return firstNonEmpty;
  return cell.text.trim();
}

export function createEmptyRow(rowId: number, startItemId: number): {
  row: RowData;
  nextItemId: number;
} {
  let itemId = startItemId;
  const cells: CellData[] = [];
  for (let i = 0; i < SPEECH_COUNT; i++) {
    cells.push(syncCell([createItem(itemId++)]));
  }
  return { row: { id: rowId, cells }, nextItemId: itemId };
}

export function createBlankRound(topic: string = DEFAULT_NSDA_TOPIC.resolution): RoundData {
  let nextId = 1;
  let nextItemId = 1;
  const proRows: RowData[] = [];
  const conRows: RowData[] = [];

  for (let i = 0; i < 2; i++) {
    const res = createEmptyRow(nextId++, nextItemId);
    proRows.push(res.row);
    nextItemId = res.nextItemId;
  }
  for (let i = 0; i < 2; i++) {
    const res = createEmptyRow(nextId++, nextItemId);
    conRows.push(res.row);
    nextItemId = res.nextItemId;
  }

  return {
    topic,
    pro_team: "",
    con_team: "",
    speaking_order: "ProFirst",
    pro_rows: proRows,
    con_rows: conRows,
    notes: "",
    winner: "",
    rfd: "",
    next_id: nextId,
    next_item_id: nextItemId,
  };
}

export function createExampleRound(): RoundData {
  let itemId = 1;
  const makeCell = (
    defs: Array<{ text: string; mark?: CellMark; tag?: ItemTag; replyToId?: number | null }>,
  ): CellData =>
    syncCell(
      defs.map((d) =>
        createItem(itemId++, d.text, d.mark ?? "None", d.tag ?? null, d.replyToId ?? null),
      ),
    );

  const proRow1: RowData = {
    id: 10,
    cells: [
      makeCell([{ text: "Plastic → oceans, harms sea life" }]),
      makeCell([
        { text: "Con takeout: “cleanup crews handle it”" },
        { text: "Turn: cleanup crews do not stop leaks at source", tag: "Turn" },
        { text: "Impact defense: ocean harm is permanent" },
      ]),
      makeCell([{ text: "Pro defend: cleanup ≠ stopping leaks at source" }]),
      makeCell([{ text: "“Recycling fixes it” — only 9% recycled", mark: "Extended" }]),
      makeCell([{ text: "➜ Extend: harm is permanent", mark: "Extended" }]),
      makeCell([{ text: "Con sum: recycling + cleanup still answer C1" }]),
      makeCell([{ text: "⚖️ FF: ocean harm is permanent — vote Pro on C1", tag: "Weighing" }]),
      makeCell([{ text: "⚖️ Con FF: costs outweigh a speculative ocean impact", tag: "Weighing" }]),
    ],
  };

  const proRow2: RowData = {
    id: 11,
    cells: [
      makeCell([{ text: "Microplastics → drinking water", mark: "Key" }]),
      makeCell([{ text: "Con takeout: tap levels too low to matter" }]),
      makeCell([{ text: "Pro defend: daily dose adds up, no safe level" }]),
      makeCell([{ text: "Con reb: filters strip microplastics from water" }]),
      makeCell([{ text: "➜ Extend: filters don't stop exposure at the source" }]),
      makeCell([{ text: "Con sum: filtration is cheap, a ban isn't" }]),
      makeCell([{ text: "⚖️ FF: health harm is widespread + permanent", tag: "Weighing" }]),
      makeCell([{ text: "⚖️ Con FF: health risk is speculative, costs are real", tag: "Weighing" }]),
    ],
  };

  const conRow1: RowData = {
    id: 12,
    cells: [
      makeCell([{ text: "Pro takeout: shops adapt, paper scales cheap" }]),
      makeCell([{ text: "Ban → costs ↑ for small shops" }]),
      makeCell([{ text: "Shops adapt — paper is cheap now" }]),
      makeCell([{ text: "Con defend: paper still costs ↑ for small cafés" }]),
      makeCell([{ text: "↩️ Pro sum: shops already switched, costs ↓" }]),
      makeCell([{ text: "➜ Extend: small shops can't absorb the cost ↑" }]),
      makeCell([{ text: "⚖️ Pro FF: adaptation answers C1 economy", tag: "Weighing" }]),
      makeCell([{ text: "⚖️ FF: economy harm is immediate — vote Con on C1", tag: "Weighing" }]),
    ],
  };

  const conRow2: RowData = {
    id: 13,
    cells: [
      makeCell([{ text: "Pro constructive: no answer to alternatives" }]),
      makeCell([{ text: "Compostables replace plastic", mark: "Dropped" }]),
      makeCell([{ text: "Pro rebuttal: 💤 no answer — dropped" }]),
      makeCell([{ text: "Con defend: compostables work now — unanswered" }]),
      makeCell([{ text: "Pro summary: still no answer" }]),
      makeCell([{ text: "➜ Extend: alternatives are ready today" }]),
      makeCell([{ text: "Pro FF: no weighing against C2" }]),
      makeCell([{ text: "⚖️ FF: unanswered alternatives — vote Con on C2", tag: "Weighing" }]),
    ],
  };

  return {
    topic: "Resolved: The United States should ban single-use plastics.",
    pro_team: "Pro — Maya & Jun",
    con_team: "Con — Leo & Priya",
    speaking_order: "ProFirst",
    pro_rows: [proRow1, proRow2],
    con_rows: [conRow1, conRow2],
    notes: "",
    winner: "",
    rfd: "",
    next_id: 20,
    next_item_id: itemId,
  };
}

export function roundHasContent(round: RoundData): boolean {
  if (round.pro_team.trim() || round.con_team.trim() || round.notes.trim() || round.rfd.trim() || round.winner) {
    return true;
  }
  const allRows = [...round.pro_rows, ...round.con_rows];
  return allRows.some((row) => row.cells.some((cell) => cellHasContent(cell) || cell.mark !== "None"));
}

/**
 * Normalizes a deserialized RoundData so every row has 8 cells, every cell has
 * at least 1 ArgumentItem, and `next_id` / `next_item_id` stay above existing ids.
 */
export function repairRoundData(raw: unknown): RoundData | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.pro_rows) || !Array.isArray(obj.con_rows)) return null;

  let maxRowId = typeof obj.next_id === "number" && Number.isFinite(obj.next_id) ? obj.next_id - 1 : 0;
  let maxItemId =
    typeof obj.next_item_id === "number" && Number.isFinite(obj.next_item_id)
      ? obj.next_item_id - 1
      : 0;

  const allocItemId = () => ++maxItemId;

  const sanitizeMark = (m: unknown): CellMark =>
    m === "Dropped" || m === "Extended" || m === "Key" ? m : "None";

  const sanitizeTag = (t: unknown): ItemTag => (t === "Turn" || t === "Weighing" ? t : null);

  const sanitizeCell = (rawCell: unknown): CellData => {
    const c = rawCell && typeof rawCell === "object" ? (rawCell as Record<string, unknown>) : {};
    const fallbackText = typeof c.text === "string" ? c.text : "";
    const fallbackMark = sanitizeMark(c.mark);
    if (Array.isArray(c.items) && c.items.length > 0) {
      const items: ArgumentItem[] = c.items.map((rawItem) => {
        const it =
          rawItem && typeof rawItem === "object" ? (rawItem as Record<string, unknown>) : {};
        const id =
          typeof it.id === "number" && Number.isFinite(it.id) && it.id > 0
            ? Math.floor(it.id)
            : allocItemId();
        if (id > maxItemId) maxItemId = id;
        return {
          id,
          text: typeof it.text === "string" ? it.text : "",
          mark: sanitizeMark(it.mark),
          tag: sanitizeTag(it.tag),
          reply_to_id:
            typeof it.reply_to_id === "number" && Number.isFinite(it.reply_to_id)
              ? Math.floor(it.reply_to_id)
              : null,
        };
      });
      return syncCell(items);
    }
    const lines = fallbackText.length > 0 ? fallbackText.split("\n") : [""];
    const items = lines.map((line, i) =>
      createItem(allocItemId(), line, i === 0 ? fallbackMark : "None", null, null),
    );
    return syncCell(items);
  };

  const sanitizeRows = (rawRows: unknown[]): RowData[] => {
    const rows = rawRows.map((rawRow) => {
      const r = rawRow && typeof rawRow === "object" ? (rawRow as Record<string, unknown>) : {};
      const id =
        typeof r.id === "number" && Number.isFinite(r.id) && r.id > 0
          ? Math.floor(r.id)
          : ++maxRowId;
      if (id > maxRowId) maxRowId = id;
      const rawCells = Array.isArray(r.cells) ? r.cells : [];
      const cells: CellData[] = [];
      for (let i = 0; i < SPEECH_COUNT; i++) {
        cells.push(sanitizeCell(rawCells[i]));
      }
      return { id, cells };
    });
    if (rows.length === 0) {
      const fresh = createEmptyRow(++maxRowId, maxItemId + 1);
      maxItemId = fresh.nextItemId - 1;
      rows.push(fresh.row);
    }
    return rows;
  };

  const proRows = sanitizeRows(obj.pro_rows);
  const conRows = sanitizeRows(obj.con_rows);

  const speakingOrder: SpeakingOrder =
    obj.speaking_order === "ConFirst" ? "ConFirst" : "ProFirst";
  const winner: "" | Side = obj.winner === "Pro" || obj.winner === "Con" ? obj.winner : "";

  return {
    topic: typeof obj.topic === "string" ? obj.topic : DEFAULT_NSDA_TOPIC.resolution,
    pro_team: typeof obj.pro_team === "string" ? obj.pro_team : "",
    con_team: typeof obj.con_team === "string" ? obj.con_team : "",
    speaking_order: speakingOrder,
    pro_rows: proRows,
    con_rows: conRows,
    notes: typeof obj.notes === "string" ? obj.notes : "",
    winner,
    rfd: typeof obj.rfd === "string" ? obj.rfd : "",
    next_id: maxRowId + 1,
    next_item_id: maxItemId + 1,
  };
}

function mapSheetRows(
  round: RoundData,
  sheet: Side,
  fn: (rows: RowData[]) => RowData[],
): RoundData {
  return sheet === "Pro"
    ? { ...round, pro_rows: fn(round.pro_rows) }
    : { ...round, con_rows: fn(round.con_rows) };
}

function mapCell(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  fn: (cell: CellData) => CellData,
): RoundData {
  return mapSheetRows(round, sheet, (rows) =>
    rows.map((row) => {
      if (row.id !== rowId) return row;
      const cells = row.cells.map((cell, idx) => (idx === speechIndex ? fn(cell) : cell));
      return { ...row, cells };
    }),
  );
}

export function updateItemText(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  itemId: number,
  text: string,
): RoundData {
  return mapCell(round, sheet, rowId, speechIndex, (cell) =>
    syncCell(cell.items.map((item) => (item.id === itemId ? { ...item, text } : item))),
  );
}

export function cycleItemTag(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  itemId: number,
): RoundData {
  const nextTag = (tag: ItemTag): ItemTag => {
    if (tag === null) return "Turn";
    if (tag === "Turn") return "Weighing";
    return null;
  };
  return mapCell(round, sheet, rowId, speechIndex, (cell) =>
    syncCell(cell.items.map((item) => (item.id === itemId ? { ...item, tag: nextTag(item.tag) } : item))),
  );
}

export function toggleItemMark(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  itemId: number,
  mark: Exclude<CellMark, "None">,
): RoundData {
  return mapCell(round, sheet, rowId, speechIndex, (cell) =>
    syncCell(
      cell.items.map((item) =>
        item.id === itemId ? { ...item, mark: item.mark === mark ? "None" : mark } : item,
      ),
    ),
  );
}

export function addItemAfter(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  afterItemId: number,
): { round: RoundData; newItemId: number } {
  const newItemId = round.next_item_id;
  const nextRound = mapCell(
    { ...round, next_item_id: newItemId + 1 },
    sheet,
    rowId,
    speechIndex,
    (cell) => {
      const idx = cell.items.findIndex((item) => item.id === afterItemId);
      const insertAt = idx === -1 ? cell.items.length : idx + 1;
      const items = [
        ...cell.items.slice(0, insertAt),
        createItem(newItemId),
        ...cell.items.slice(insertAt),
      ];
      return syncCell(items);
    },
  );
  return { round: nextRound, newItemId };
}

export function removeItem(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  itemId: number,
): { round: RoundData; focusItemId: number | null } {
  let focusItemId: number | null = null;
  const nextRound = mapSheetRows(round, sheet, (rows) =>
    rows.map((row) => {
      if (row.id !== rowId) return row;
      const cells = row.cells.map((cell, idx) => {
        if (idx === speechIndex) {
          if (cell.items.length <= 1) return cell;
          const pos = cell.items.findIndex((it) => it.id === itemId);
          if (pos === -1) return cell;
          focusItemId = pos > 0 ? cell.items[pos - 1].id : cell.items[1]?.id ?? null;
          return syncCell(cell.items.filter((it) => it.id !== itemId));
        }
        // Clear dangling reply links pointing to the removed item
        if (cell.items.some((it) => it.reply_to_id === itemId)) {
          return syncCell(
            cell.items.map((it) => (it.reply_to_id === itemId ? { ...it, reply_to_id: null } : it)),
          );
        }
        return cell;
      });
      return { ...row, cells };
    }),
  );
  return { round: nextRound, focusItemId };
}

export function unlinkItemReply(
  round: RoundData,
  sheet: Side,
  rowId: number,
  speechIndex: number,
  itemId: number,
): RoundData {
  return mapCell(round, sheet, rowId, speechIndex, (cell) =>
    syncCell(cell.items.map((it) => (it.id === itemId ? { ...it, reply_to_id: null } : it))),
  );
}

/**
 * Starts (or focuses) a linked answer sub-point in the next visible speech
 * column on the same row. If the next cell currently has a single empty
 * unlinked item, reuses that item rather than leaving a blank #1 above it.
 */
export function createReplyInNextColumn(
  round: RoundData,
  sheet: Side,
  rowId: number,
  sourceSpeechIndex: number,
  sourceItemId: number,
): { round: RoundData; targetSpeechIndex: number; targetItemId: number } | null {
  const visible = visibleSpeechIndices(sheet, round.speaking_order);
  const visPos = visible.indexOf(sourceSpeechIndex);
  if (visPos === -1 || visPos >= visible.length - 1) return null;
  const targetSpeechIndex = visible[visPos + 1];

  const rows = sheet === "Pro" ? round.pro_rows : round.con_rows;
  const row = rows.find((r) => r.id === rowId);
  if (!row) return null;
  const targetCell = row.cells[targetSpeechIndex];
  if (!targetCell) return null;

  if (
    targetCell.items.length === 1 &&
    targetCell.items[0].text.trim() === "" &&
    targetCell.items[0].reply_to_id === null
  ) {
    const reuseId = targetCell.items[0].id;
    const nextRound = mapCell(round, sheet, rowId, targetSpeechIndex, (cell) =>
      syncCell(cell.items.map((it) => (it.id === reuseId ? { ...it, reply_to_id: sourceItemId } : it))),
    );
    return { round: nextRound, targetSpeechIndex, targetItemId: reuseId };
  }

  const targetItemId = round.next_item_id;
  const nextRound = mapCell(
    { ...round, next_item_id: targetItemId + 1 },
    sheet,
    rowId,
    targetSpeechIndex,
    (cell) => syncCell([...cell.items, createItem(targetItemId, "", "None", null, sourceItemId)]),
  );
  return { round: nextRound, targetSpeechIndex, targetItemId };
}

export function addArgumentRow(round: RoundData, sheet: Side): RoundData {
  const { row, nextItemId } = createEmptyRow(round.next_id, round.next_item_id);
  const base: RoundData = {
    ...round,
    next_id: round.next_id + 1,
    next_item_id: nextItemId,
  };
  return mapSheetRows(base, sheet, (rows) => [...rows, row]);
}

export function deleteArgumentRow(round: RoundData, sheet: Side, rowId: number): RoundData {
  return mapSheetRows(round, sheet, (rows) => {
    const filtered = rows.filter((r) => r.id !== rowId);
    if (filtered.length > 0) return filtered;
    const { row } = createEmptyRow(round.next_id, round.next_item_id);
    return [row];
  });
}

/**
 * Computes the visible column range `[startVisIdx, endVisIdx]` for a row's
 * extended thread. Returns null unless at least two visible cells in the row
 * are marked Extended.
 */
export function computeExtendedThread(
  row: RowData,
  visibleCols: readonly number[],
): { start: number; end: number } | null {
  let start = -1;
  let end = -1;
  visibleCols.forEach((speechIdx, visIdx) => {
    if (row.cells[speechIdx]?.mark === "Extended") {
      if (start === -1) start = visIdx;
      end = visIdx;
    }
  });
  if (start === -1 || start === end) return null;
  return { start, end };
}

/**
 * Auto-flags potential drops on a row: any empty cell belonging to the sheet
 * owner (after the constructive) whose speech step has already passed, when
 * an earlier visible opposing speech in the same row had text and no
 * intervening sheet-owner speech answered it.
 */
export function computeUnansweredCells(
  row: RowData,
  sheet: Side,
  visibleCols: readonly number[],
  currentStepIdx: number,
  speakingOrder: SpeakingOrder,
): Set<number> {
  const flagged = new Set<number>();
  let unansweredAttack = false;

  for (let i = 0; i < visibleCols.length; i++) {
    const speechIdx = visibleCols[i];
    const speech = SPEECHES[speechIdx];
    if (!speech) continue;
    const cell = row.cells[speechIdx];
    const hasText = cellHasContent(cell);

    if (i === 0) continue;

    if (speech.side !== sheet) {
      if (hasText) {
        unansweredAttack = true;
      }
      continue;
    }

    // Sheet owner's speech after the constructive
    if (hasText) {
      unansweredAttack = false;
    } else if (unansweredAttack) {
      const cellStep = stepIndexForSpeech(speakingOrder, speechIdx);
      if (cellStep < currentStepIdx) {
        flagged.add(speechIdx);
      }
    }
  }

  return flagged;
}

/**
 * Finds arguments that look dropped for the Section 3 ballot summary:
 * - Constructive explicitly marked `Dropped`, or
 * - Constructive has text, the opposing rebuttal step has passed, and no
 *   opposing speech on that row has any text.
 */
export function computeDroppedArguments(
  round: RoundData,
  currentStepIdx: number,
): DroppedSummaryItem[] {
  const results: DroppedSummaryItem[] = [];

  const checkSheet = (sheet: Side, rows: readonly RowData[]) => {
    const opp = oppositeSide(sheet);
    const constructiveIdx = constructiveSpeechIndex(sheet);
    const visible = visibleSpeechIndices(sheet, round.speaking_order);
    const oppVisibleCols = visible.filter((idx) => SPEECHES[idx]?.side === opp);
    const firstOppRebIdx = oppVisibleCols[0];
    const firstOppRebStep =
      firstOppRebIdx !== undefined
        ? stepIndexForSpeech(round.speaking_order, firstOppRebIdx)
        : Number.POSITIVE_INFINITY;

    for (const row of rows) {
      const cCell = row.cells[constructiveIdx];
      const rawLabel = cellSummaryText(cCell);
      const explicitMark = cCell?.mark === "Dropped";
      if (!rawLabel && !explicitMark) continue;

      const label = rawLabel || "Unnamed argument";
      const anyOppAnswer = oppVisibleCols.some((idx) => cellHasContent(row.cells[idx]));
      const extended = visible.some((idx) => row.cells[idx]?.mark === "Extended");
      const key = visible.some((idx) => row.cells[idx]?.mark === "Key");

      if (explicitMark) {
        results.push({
          side: sheet,
          label,
          explicitMark: true,
          extended,
          key,
          message: `💤 ${sheet}'s “${label}” — you marked this dropped; no ${opp} answer counts against it.`,
        });
      } else if (currentStepIdx > firstOppRebStep && !anyOppAnswer) {
        let suffix = " — if it was extended, it may decide the round.";
        if (extended && key) {
          suffix = " ➜ It was extended — that can decide the round. ⭐ You starred it as key.";
        } else if (extended) {
          suffix = " ➜ It was extended — that can decide the round.";
        } else if (key) {
          suffix = " ⭐ You starred it as key.";
        }
        results.push({
          side: sheet,
          label,
          explicitMark: false,
          extended,
          key,
          message: `💤 ${sheet}'s “${label}” got no ${opp} answer in any speech so far${suffix}`,
        });
      }
    }
  };

  checkSheet("Pro", round.pro_rows);
  checkSheet("Con", round.con_rows);
  return results;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function itemTagDisplay(tag: ItemTag, oneBasedIndex: number): string {
  if (tag === "Turn") return "T";
  if (tag === "Weighing") return "⚖";
  return String(oneBasedIndex);
}

/**
 * Formats the clipboard decision summary (matching flower.devfire.io's ballot
 * export, branded for flow2).
 */
export function formatDecisionSummary(round: RoundData): string {
  const lines: string[] = [
    "flow2 — PF decision",
    `Topic: ${round.topic.trim() || "(none)"}`,
    `Pro: ${round.pro_team.trim() || "Pro"} · Con: ${round.con_team.trim() || "Con"}`,
    `Winner: ${round.winner || "__________"}`,
    round.rfd.trim() ? `Reason: ${round.rfd.trim()}` : "Reason:",
  ];

  const collectMarked = (targetMark: Exclude<CellMark, "None">): string[] => {
    const out: string[] = [];
    const visit = (sheet: Side, rows: readonly RowData[]) => {
      const visible = visibleSpeechIndices(sheet, round.speaking_order);
      const constructiveIdx = constructiveSpeechIndex(sheet);
      for (const row of rows) {
        for (const speechIdx of visible) {
          const cell = row.cells[speechIdx];
          if (cell?.mark === targetMark) {
            const label =
              cellSummaryText(row.cells[constructiveIdx]) ||
              cellSummaryText(cell) ||
              "Unnamed argument";
            const speechName = SPEECHES[speechIdx]?.name ?? "";
            out.push(`- ${sheet}: “${label}” (${speechName})`);
            break;
          }
        }
      }
    };
    visit("Pro", round.pro_rows);
    visit("Con", round.con_rows);
    return out;
  };

  const keyLines = collectMarked("Key");
  if (keyLines.length > 0) {
    lines.push("⭐ Key arguments:", ...keyLines);
  }
  const extendedLines = collectMarked("Extended");
  if (extendedLines.length > 0) {
    lines.push("➜ Extended arguments:", ...extendedLines);
  }
  const droppedLines = collectMarked("Dropped");
  if (droppedLines.length > 0) {
    lines.push("💤 Marked dropped:", ...droppedLines);
  }

  return lines.join("\n");
}

/**
 * Serializes the flow and judge notes into a structured plain-text transcript
 * for the OpenRouter AI feedback prompts.
 */
export function formatFlowForAi(round: RoundData): string {
  const parts: string[] = [
    `Topic: ${round.topic.trim() || "(none)"}`,
    `Pro team: ${round.pro_team.trim() || "Pro"} · Con team: ${round.con_team.trim() || "Con"}`,
    `Speaking order: ${round.speaking_order === "ProFirst" ? "Pro speaks 1st" : "Con speaks 1st"}`,
  ];

  if (round.winner) {
    parts.push(`Winner: ${round.winner}`);
  }
  if (round.rfd.trim()) {
    parts.push(`Judge's Reason for Decision: ${round.rfd.trim()}`);
  }
  if (round.notes.trim()) {
    parts.push(`Notes: ${round.notes.trim()}`);
  }

  const formatSheet = (sheet: Side, rows: readonly RowData[]) => {
    const visible = visibleSpeechIndices(sheet, round.speaking_order);
    parts.push("", `## ${sheet} sheet (their arguments, top to bottom):`);
    rows.forEach((row, rIdx) => {
      const hasAny = visible.some((sIdx) => cellHasContent(row.cells[sIdx]));
      if (!hasAny) return;
      parts.push(`### ${sheet} Argument ${rIdx + 1}`);
      for (const sIdx of visible) {
        const cell = row.cells[sIdx];
        if (!cellHasContent(cell)) continue;
        const speechName = SPEECHES[sIdx]?.name ?? `Speech ${sIdx}`;
        const itemLines = cell.items
          .filter((it) => it.text.trim().length > 0)
          .map((it, i) => {
            const tagPrefix = it.tag === "Turn" ? "[Turn] " : it.tag === "Weighing" ? "[Weighing] " : "";
            const markSuffix =
              it.mark === "Dropped"
                ? " [💤 dropped]"
                : it.mark === "Extended"
                  ? " [➜ extended]"
                  : it.mark === "Key"
                    ? " [⭐ key]"
                    : "";
            const replySuffix = it.reply_to_id !== null ? ` (reply to #${it.reply_to_id})` : "";
            return `  - #${i + 1}: ${tagPrefix}${it.text.trim()}${replySuffix}${markSuffix}`;
          });
        parts.push(`${speechName}:`, ...itemLines);
      }
    });
  };

  formatSheet("Pro", round.pro_rows);
  formatSheet("Con", round.con_rows);

  return parts.join("\n");
}
