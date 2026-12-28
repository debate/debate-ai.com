import { describe, expect, it } from "vite-plus/test";
import {
  addArgumentRow,
  addItemAfter,
  computeDroppedArguments,
  computeExtendedThread,
  computeUnansweredCells,
  createBlankRound,
  createExampleRound,
  createReplyInNextColumn,
  cycleItemTag,
  deleteArgumentRow,
  formatDecisionSummary,
  formatFlowForAi,
  removeItem,
  repairRoundData,
  roundHasContent,
  toggleItemMark,
  unlinkItemReply,
  updateItemText,
} from "../src/model";
import { visibleSpeechIndices } from "../src/speeches";

describe("flow2 round model", () => {
  it("creates a blank round with 2 Pro rows and 2 Con rows and detects blank state", () => {
    const blank = createBlankRound();
    expect(blank.pro_rows).toHaveLength(2);
    expect(blank.con_rows).toHaveLength(2);
    expect(blank.speaking_order).toBe("ProFirst");
    expect(roundHasContent(blank)).toBe(false);

    const edited = updateItemText(
      blank,
      "Pro",
      blank.pro_rows[0]!.id,
      0,
      blank.pro_rows[0]!.cells[0]!.items[0]!.id,
      "Contention 1: Deterrence",
    );
    expect(roundHasContent(edited)).toBe(true);
  });

  it("creates a rich example round with populated sheets, extended threads, and a dropped argument", () => {
    const example = createExampleRound();
    expect(roundHasContent(example)).toBe(true);
    expect(example.topic).toContain("single-use plastics");
    expect(example.pro_team).toBeTruthy();
    expect(example.con_team).toBeTruthy();

    // At step 10 (end of round), the example round detects dropped arguments
    const dropped = computeDroppedArguments(example, 10);
    expect(dropped.length).toBeGreaterThanOrEqual(1);

    const proRow0 = example.pro_rows[0]!;
    const extended = computeExtendedThread(proRow0, [0, 3, 4, 5, 6, 7]);
    expect(extended).not.toBeNull();
    expect(extended!.end).toBeGreaterThan(extended!.start);
  });

  it("supports adding, editing, tagging, marking, replying, unlinking, and removing items", () => {
    let round = createBlankRound();
    const rowId = round.pro_rows[0]!.id;
    const firstItemId = round.pro_rows[0]!.cells[0]!.items[0]!.id;

    // Edit text
    round = updateItemText(round, "Pro", rowId, 0, firstItemId, "Claim A");
    expect(round.pro_rows[0]!.cells[0]!.items[0]!.text).toBe("Claim A");

    // Add sub-point after first item
    const added = addItemAfter(round, "Pro", rowId, 0, firstItemId);
    round = added.round;
    expect(round.pro_rows[0]!.cells[0]!.items).toHaveLength(2);

    // Cycle tag: null -> Turn -> Weighing -> null
    round = cycleItemTag(round, "Pro", rowId, 0, added.newItemId);
    expect(round.pro_rows[0]!.cells[0]!.items[1]!.tag).toBe("Turn");
    round = cycleItemTag(round, "Pro", rowId, 0, added.newItemId);
    expect(round.pro_rows[0]!.cells[0]!.items[1]!.tag).toBe("Weighing");
    round = cycleItemTag(round, "Pro", rowId, 0, added.newItemId);
    expect(round.pro_rows[0]!.cells[0]!.items[1]!.tag).toBeNull();

    // Toggle marks: Key -> None
    round = toggleItemMark(round, "Pro", rowId, 0, firstItemId, "Key");
    expect(round.pro_rows[0]!.cells[0]!.items[0]!.mark).toBe("Key");
    round = toggleItemMark(round, "Pro", rowId, 0, firstItemId, "Key");
    expect(round.pro_rows[0]!.cells[0]!.items[0]!.mark).toBe("None");

    // Reply in next visible column (ProFirst Pro sheet: 0 -> 3)
    const reply = createReplyInNextColumn(round, "Pro", rowId, 0, firstItemId);
    expect(reply).not.toBeNull();
    expect(reply!.targetSpeechIndex).toBe(3);
    round = reply!.round;
    const targetItem = round.pro_rows[0]!.cells[3]!.items.find((i) => i.id === reply!.targetItemId);
    expect(targetItem?.reply_to_id).toBe(firstItemId);

    // Unlink reply
    round = unlinkItemReply(round, "Pro", rowId, 3, reply!.targetItemId);
    expect(
      round.pro_rows[0]!.cells[3]!.items.find((i) => i.id === reply!.targetItemId)?.reply_to_id,
    ).toBeNull();

    // Remove second item in speech 0 focuses first item
    const removed = removeItem(round, "Pro", rowId, 0, added.newItemId);
    round = removed.round;
    expect(removed.focusItemId).toBe(firstItemId);
    expect(round.pro_rows[0]!.cells[0]!.items).toHaveLength(1);

    // Cannot remove the last remaining item in a cell
    const cannotRemoveLast = removeItem(round, "Pro", rowId, 0, firstItemId);
    expect(cannotRemoveLast.focusItemId).toBeNull();
    expect(cannotRemoveLast.round.pro_rows[0]!.cells[0]!.items).toHaveLength(1);
  });

  it("adds and deletes argument rows while keeping at least one row per sheet", () => {
    let round = createBlankRound();
    round = addArgumentRow(round, "Con");
    expect(round.con_rows).toHaveLength(3);

    // Delete down to 1 row
    round = deleteArgumentRow(round, "Con", round.con_rows[2]!.id);
    round = deleteArgumentRow(round, "Con", round.con_rows[1]!.id);
    expect(round.con_rows).toHaveLength(1);

    // Deleting the final row keeps 1 row (resets it instead of leaving 0)
    round = deleteArgumentRow(round, "Con", round.con_rows[0]!.id);
    expect(round.con_rows).toHaveLength(1);
  });

  it("detects unanswered cells when an opponent argues and the sheet owner skips their reply", () => {
    let round = createBlankRound();
    const rowId = round.pro_rows[0]!.id;
    const caseId = round.pro_rows[0]!.cells[0]!.items[0]!.id;
    const conRebId = round.pro_rows[0]!.cells[3]!.items[0]!.id;

    round = updateItemText(round, "Pro", rowId, 0, caseId, "Nuclear deterrence keeps peace");
    round = updateItemText(round, "Pro", rowId, 3, conRebId, "No empirical link");

    const visiblePro = visibleSpeechIndices("Pro", "ProFirst");
    // Step 7 (Con Summary) is past Pro Summary (speech 4, step 6): Pro Summary is empty -> Unanswered?
    const unanswered = computeUnansweredCells(
      round.pro_rows[0]!,
      "Pro",
      visiblePro,
      7,
      "ProFirst",
    );
    expect(unanswered.has(4)).toBe(true);

    // Once Pro responds in Pro Summary, it is no longer unanswered
    const proSumId = round.pro_rows[0]!.cells[4]!.items[0]!.id;
    round = updateItemText(round, "Pro", rowId, 4, proSumId, "Cold War studies confirm it");
    const afterReply = computeUnansweredCells(
      round.pro_rows[0]!,
      "Pro",
      visiblePro,
      7,
      "ProFirst",
    );
    expect(afterReply.has(4)).toBe(false);
  });

  it("repairs corrupted or partial persisted round data gracefully", () => {
    const repaired = repairRoundData({
      topic: "Custom topic",
      speaking_order: "ConFirst",
      pro_rows: [{ id: 10, cells: [{ items: [{ id: 10, text: "Kept", reply_to_id: 9999 }] }] }],
      con_rows: [],
      winner: "InvalidWinner",
    });

    expect(repaired).not.toBeNull();
    expect(repaired!.topic).toBe("Custom topic");
    expect(repaired!.speaking_order).toBe("ConFirst");
    expect(repaired!.pro_rows).toHaveLength(1);
    expect(repaired!.pro_rows[0]!.cells).toHaveLength(8);
    expect(repaired!.pro_rows[0]!.cells[0]!.items[0]!.text).toBe("Kept");
    // Empty con_rows repaired to at least 1 row
    expect(repaired!.con_rows.length).toBeGreaterThanOrEqual(1);
    expect(repaired!.winner).toBe("");
  });

  it("formats decision summaries and AI flow transcripts cleanly", () => {
    const example = createExampleRound();
    const withBallot = { ...example, winner: "Pro" as const, rfd: "Pro outweighs on magnitude." };
    const summary = formatDecisionSummary(withBallot);
    expect(summary).toContain("Pro");
    expect(summary).toContain("Pro outweighs on magnitude.");
    expect(summary).toContain(example.topic);

    const transcript = formatFlowForAi(withBallot);
    expect(transcript).toContain("## Pro sheet");
    expect(transcript).toContain("## Con sheet");
  });
});
