/**
 * @fileoverview Persistent storage for `flow/argument-tree.ts`'s derived
 * `ArgumentTreeNode[]` outline, keyed by `roundId` — the data half of the
 * "(a) a React tree/outline panel in @debate-ai/round that renders the filtered
 * tree next to (or instead of) FlowSpreadsheet and reads/writes through the
 * persistence store" follow-up named under idea #10 ("Outline Filters and
 * Argument Tree View") in TODO.md. Stores a round's computed tree in
 * localStorage, mirroring the existing
 * `flowSummaries.ts`/`drillSets.ts` persistence convention — the filter
 * *selection* itself already persists separately via
 * `state/argumentTreeFilters.ts`.
 *
 * @module state/argumentTrees
 */

import type { Flow } from "../types/flow";
import { buildArgumentTree, flattenArgumentTree, type ArgumentTreeNode } from "../flow/argument-tree";

import {
  mirrorToolRecordDelete,
  mirrorToolRecordSave,
  mirrorToolRecordsClear,
} from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";

export type ArgumentTreeRecord = {
  roundId: string;
  tree: ArgumentTreeNode[];
};

const STORAGE_KEY = "argumentTrees";

function readAll(): ArgumentTreeRecord[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ArgumentTreeRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAll(records: ArgumentTreeRecord[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

/**
 * True when a tree has no row with any text in it — the outline of a flow
 * that was opened but never flowed. Such a tree renders as an empty
 * "Round <id>" card with 0 pros / 0 cons, so it is neither auto-saved nor
 * shown in the outline panel.
 */
export function isEmptyArgumentTree(tree: ArgumentTreeNode[]): boolean {
  return flattenArgumentTree(tree).every((node) => !node.content?.trim());
}

/** Lists every persisted argument tree, across all rounds. */
export function listArgumentTrees(): ArgumentTreeRecord[] {
  return readAll();
}

/** Looks up the persisted argument tree for a round, if any. */
export function getArgumentTree(roundId: string): ArgumentTreeRecord | undefined {
  return readAll().find((record) => record.roundId === roundId);
}

/** Saves a round's argument tree, overwriting any existing record for that `roundId`. */
export function saveArgumentTree(record: ArgumentTreeRecord): void {
  const records = readAll();
  const index = records.findIndex((existing) => existing.roundId === record.roundId);
  if (index === -1) {
    records.push(record);
  } else {
    records[index] = record;
  }
  writeAll(records);
  mirrorToolRecordSave("argumentTrees", record);
}

/** Deletes a round's persisted argument tree; a no-op if it isn't stored. */
export function deleteArgumentTree(roundId: string): void {
  writeAll(readAll().filter((record) => record.roundId !== roundId));
  mirrorToolRecordDelete("argumentTrees", roundId);
}

/**
 * Deletes every persisted argument tree across all rounds, returning the
 * `roundId`s that were removed (empty when there was nothing to clear).
 *
 * Mirrors the account copy with a single collection-wide clear rather than one
 * delete per record, and — unlike `hydrateToolRecords`, which merges unions —
 * this is what makes a bulk delete stick: a record only still in the account
 * would otherwise be pulled back on the next hydrate.
 */
export function clearArgumentTrees(): string[] {
  const existing = readAll();
  if (existing.length === 0) return [];
  writeAll([]);
  mirrorToolRecordsClear("argumentTrees");
  return existing.map((record) => record.roundId);
}

/**
 * Derives a round's argument tree from its flowed grid via `buildArgumentTree`
 * and saves the result, returning the saved record. Lets a caller compute and
 * persist a round's outline in one step once an already-flowed `Flow` is
 * available, without hand-building the tree itself.
 */
export function buildAndSaveArgumentTree(
  flow: Pick<Flow, "children" | "columns">,
  roundId: string,
): ArgumentTreeRecord {
  const record: ArgumentTreeRecord = { roundId, tree: buildArgumentTree(flow) };
  saveArgumentTree(record);
  return record;
}

/**
 * Every persisted argument tree, sorted by `roundId` for a stable display
 * order — the "(a) a React tree/outline panel ... that reads/writes through
 * the persistence store" follow-up named under idea #10 ("Outline Filters
 * and Argument Tree View") in TODO.md. Used by
 * `panels/ArgumentTreePanel.tsx`.
 */
export function buildArgumentTreesPanelView(): ArgumentTreeRecord[] {
  return listArgumentTrees()
    .filter((record) => !isEmptyArgumentTree(record.tree ?? []))
    .sort((a, b) => a.roundId.localeCompare(b.roundId));
}

/**
 * Derives and saves an argument tree straight from the live round-flowing
 * page's currently selected `Flow`, keyed by that flow's own `id` — mirroring
 * `roundContributorFlows.ts`'s `buildAndSaveRoundContributorFlow` "the flow's
 * own numeric id, stringified, stands in for `roundId`" convention, since a
 * `Flow` isn't always linked to a separate `Round` entity. This is the pure
 * half of `panels/ArgumentTreePanel.tsx`'s "Generate from current round"
 * action, extracted so it doesn't need a live `Flow` object mounted in a
 * browser to Vitest-cover — closing the "Nothing in the live round-flowing
 * page ... calls `buildAndSaveArgumentTree` yet" gap noted in
 * `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx`.
 */
export function buildAndSaveArgumentTreeFromCurrentFlow(
  flow: Pick<Flow, "id" | "children" | "columns">,
): ArgumentTreeRecord {
  return buildAndSaveArgumentTree(flow, String(flow.id));
}

/**
 * Like {@link buildAndSaveArgumentTree}, but skips the write (and returns
 * `undefined`) when the derived tree is structurally identical to what's
 * already stored for `roundId`. Used by `hooks/useFlowEffects.ts`'s
 * `useArgumentTreeAutoSync`, which calls this on a debounce tick as a round
 * is flowed — without this check, every tick would rewrite localStorage
 * even when nothing about the flow's derived outline actually changed.
 *
 * An empty derived tree is never saved: every flow opened in the round
 * workspace would otherwise leave a blank "Round <id>" outline behind. If the
 * flow had a saved outline and has since been emptied, that record is
 * removed instead.
 */
export function buildAndSaveArgumentTreeIfChanged(
  flow: Pick<Flow, "children" | "columns">,
  roundId: string,
): ArgumentTreeRecord | undefined {
  const tree = buildArgumentTree(flow);
  const existing = getArgumentTree(roundId);
  if (isEmptyArgumentTree(tree)) {
    if (existing) deleteArgumentTree(roundId);
    return undefined;
  }
  if (existing && JSON.stringify(existing.tree) === JSON.stringify(tree)) {
    return undefined;
  }
  const record: ArgumentTreeRecord = { roundId, tree };
  saveArgumentTree(record);
  return record;
}
