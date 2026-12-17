/**
 * @fileoverview The docs pages' flow charts this user made, one per page,
 * synced to their account.
 *
 * The docs toolbar's **Flow chart** (`PageFlowChartDialog`) used to keep each
 * page's last chart under its own `debate-ai:page-flow-chart:<page url>` key,
 * so a chart — a paid model call — stayed in the browser that made it: the
 * "page charts are kept only in this browser" Known gap in
 * `packages/platform/debate-help-docs/dev-docs/packages/debate-videos.mdx`. The account
 * sync only knows one shape — a JSON array of records under one key, each with
 * a stable string id — so the charts now live in one array under
 * {@link PAGE_FLOW_CHART_STORE_KEY}, keyed by `pageKey`, and `pageFlowCharts`
 * is registered in `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS`. Its
 * auto-sync watcher pushes whatever this store gains, so a signed-in reader's
 * chart is in their `saved_tool_records` rows and follows them to another
 * device.
 *
 * Capped at {@link MAX_SAVED_PAGE_FLOW_CHARTS}, newest first. A chart under
 * the old per-page key is read once, moved into the store and the old key
 * removed, so nothing made before the move is lost. The reader's edited
 * prompt (`debate-ai:page-flow-chart:instructions`) stays a per-browser draft
 * and is not touched here.
 * @module state/pageFlowChartStore
 */

import { readLocalRecords, writeLocalRecords } from "./localRecordStore";
import { parseFlowChartResponse, type DebateFlowChart } from "../lib/debate-flow-chart";
import type { PageFlowChartSection } from "../lib/page-flow-chart";
import { serializeFlowChart } from "./flowChartStore";

/** The synced store's `localStorage` key. Matches the `pageFlowCharts` catalog entry's `storageKey`. */
export const PAGE_FLOW_CHART_STORE_KEY = "debate-videos:page-flow-charts";

/** The key prefix each page's chart was kept under before the store, read once and moved. */
export const LEGACY_PAGE_FLOW_CHART_KEY_PREFIX = "debate-ai:page-flow-chart:";

/** How many pages' charts the store keeps; the least recently saved go first. */
export const MAX_SAVED_PAGE_FLOW_CHARTS = 30;

/** A section's tag and heading, kept so the chart's columns are titled when it is reopened. */
export type SavedPageChartSection = Pick<PageFlowChartSection, "label" | "heading">;

/** A page's chart as the dialog shows it. */
export interface SavedPageChart {
  chart: DebateFlowChart;
  sections: SavedPageChartSection[];
}

/** One page's chart as stored (and synced). */
export interface SavedPageFlowChartRecord {
  /** The page's stable key (its URL path) — the record's sync id. */
  pageKey: string;
  /** The chart in the JSON shape the model replies with, so `parseFlowChartResponse` reads both. */
  chart: string;
  /** The page's sections when the chart was made, for the column titles. */
  sections: SavedPageChartSection[];
  /** Epoch milliseconds of the last save. */
  savedAt: number;
}

function isSection(value: unknown): value is SavedPageChartSection {
  if (typeof value !== "object" || value === null) return false;
  const section = value as Partial<SavedPageChartSection>;
  return typeof section.label === "string" && typeof section.heading === "string";
}

/** Keeps only well-formed sections; anything else in the array is dropped, not fatal. */
function readSections(value: unknown): SavedPageChartSection[] {
  return Array.isArray(value)
    ? value.filter(isSection).map(({ label, heading }) => ({ label, heading }))
    : [];
}

function isSavedPageFlowChartRecord(value: unknown): value is SavedPageFlowChartRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<SavedPageFlowChartRecord>;
  return (
    typeof record.pageKey === "string" &&
    record.pageKey.trim() !== "" &&
    typeof record.chart === "string" &&
    typeof record.savedAt === "number" &&
    Number.isFinite(record.savedAt)
  );
}

/**
 * Every stored chart record, newest first, one per page, without anything
 * unreadable. A record's malformed `sections` read as none.
 */
export function readSavedPageFlowChartRecords(): SavedPageFlowChartRecord[] {
  const seen = new Set<string>();
  return readLocalRecords(PAGE_FLOW_CHART_STORE_KEY)
    .filter(isSavedPageFlowChartRecord)
    .map((record) => ({ ...record, sections: readSections(record.sections) }))
    .sort((a, b) => b.savedAt - a.savedAt)
    .filter((record) => {
      if (seen.has(record.pageKey)) return false;
      seen.add(record.pageKey);
      return true;
    });
}

function writeRecord(record: SavedPageFlowChartRecord): void {
  const rest = readSavedPageFlowChartRecords().filter((other) => other.pageKey !== record.pageKey);
  writeLocalRecords(PAGE_FLOW_CHART_STORE_KEY, [record, ...rest].slice(0, MAX_SAVED_PAGE_FLOW_CHARTS));
}

function legacyKey(pageKey: string): string {
  return LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + pageKey;
}

function readLegacyChart(pageKey: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(legacyKey(pageKey));
  } catch {
    return null;
  }
}

function removeLegacyChart(pageKey: string): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(legacyKey(pageKey));
  } catch {
    // Blocked storage: the old key just stays; the store's copy wins on read.
  }
}

/**
 * Reads the old per-page value: `{ chart, sections }`, where `chart` is the
 * model's reply shape as an object.
 */
function parseLegacyChart(raw: string): { chart: string; parsed: DebateFlowChart; sections: SavedPageChartSection[] } | null {
  try {
    const value = JSON.parse(raw) as { chart?: unknown; sections?: unknown } | null;
    const chart = JSON.stringify(value?.chart ?? null);
    const parsed = parseFlowChartResponse(chart);
    return parsed ? { chart, parsed, sections: readSections(value?.sections) } : null;
  } catch {
    return null;
  }
}

/**
 * The chart this user last made for a page, or `null`. Falls back to the old
 * per-page key and moves a readable chart found there into the store; an
 * unreadable one is removed.
 *
 * @param pageKey - The page's stable key (its URL path).
 * @param now - The save time given to a chart moved from the old key.
 */
export function readSavedPageFlowChart(pageKey: string, now: number = Date.now()): SavedPageChart | null {
  const record = readSavedPageFlowChartRecords().find((saved) => saved.pageKey === pageKey);
  if (record) {
    const chart = parseFlowChartResponse(record.chart);
    return chart ? { chart, sections: record.sections } : null;
  }

  const raw = readLegacyChart(pageKey);
  if (!raw) return null;
  const legacy = parseLegacyChart(raw);
  if (legacy) writeRecord({ pageKey, chart: legacy.chart, sections: legacy.sections, savedAt: now });
  removeLegacyChart(pageKey);
  return legacy ? { chart: legacy.parsed, sections: legacy.sections } : null;
}

/**
 * Saves a page's chart as its newest record, replacing any earlier one.
 *
 * @param pageKey - The page's stable key (its URL path).
 * @param saved - The chart and the sections it was drawn from.
 * @param now - The save time, epoch milliseconds.
 */
export function savePageFlowChart(pageKey: string, { chart, sections }: SavedPageChart, now: number = Date.now()): void {
  writeRecord({ pageKey, chart: serializeFlowChart(chart), sections: readSections(sections), savedAt: now });
  removeLegacyChart(pageKey);
}
