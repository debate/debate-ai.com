/**
 * @fileoverview The watch page's flow charts this user made, one per video,
 * synced to their account.
 *
 * Each chart used to sit under its own `debate-ai:flow-chart:<videoId>` key,
 * so a chart made with edited instructions (which is never offered to the
 * shared store) stayed in the browser that paid for it — the "a chart made
 * with edited instructions stays only in this browser" Known gap in
 * `packages/platform/debate-help-docs/dev-docs/packages/debate-videos.mdx`. The sync
 * only knows one shape — a JSON array of records under one key, each with a
 * stable string id — so the charts now live in one array under
 * {@link FLOW_CHART_STORE_KEY}, keyed by `videoId`, and `videoFlowCharts` is
 * registered in `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS`. Its
 * auto-sync watcher pushes whatever this store gains, so a signed-in user's
 * chart follows them to another device.
 *
 * Capped at {@link MAX_SAVED_FLOW_CHARTS}, newest first. A chart under the
 * old per-video key is read once, moved into the store and the old key
 * removed, so nothing made before the move is lost.
 * @module state/flowChartStore
 */

import { readLocalRecords, writeLocalRecords } from "./localRecordStore";
import { parseFlowChartResponse, type DebateFlowChart } from "../lib/debate-flow-chart";

/** The synced store's `localStorage` key. Matches the `videoFlowCharts` catalog entry's `storageKey`. */
export const FLOW_CHART_STORE_KEY = "debate-videos:flow-charts";

/** The key prefix each chart was kept under before the store, read once and moved. */
export const LEGACY_FLOW_CHART_KEY_PREFIX = "debate-ai:flow-chart:";

/** How many videos' charts the store keeps; the least recently saved go first. */
export const MAX_SAVED_FLOW_CHARTS = 30;

/** One video's chart as stored (and synced). */
export interface SavedFlowChartRecord {
  /** The YouTube video id — the record's sync id. */
  videoId: string;
  /** The chart in the JSON shape the model replies with, so `parseFlowChartResponse` reads both. */
  chart: string;
  /** Epoch milliseconds of the last save. */
  savedAt: number;
}

function isSavedFlowChartRecord(value: unknown): value is SavedFlowChartRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<SavedFlowChartRecord>;
  return (
    typeof record.videoId === "string" &&
    record.videoId.trim() !== "" &&
    typeof record.chart === "string" &&
    typeof record.savedAt === "number" &&
    Number.isFinite(record.savedAt)
  );
}

/** Every stored chart record, newest first, one per video, without anything unreadable. */
export function readSavedFlowChartRecords(): SavedFlowChartRecord[] {
  const seen = new Set<string>();
  return readLocalRecords(FLOW_CHART_STORE_KEY)
    .filter(isSavedFlowChartRecord)
    .sort((a, b) => b.savedAt - a.savedAt)
    .filter((record) => {
      if (seen.has(record.videoId)) return false;
      seen.add(record.videoId);
      return true;
    });
}

/** A chart in the model's reply shape (`text`, `from` / `to`), so one parser reads saved and fresh charts. */
export function serializeFlowChart(chart: DebateFlowChart): string {
  return JSON.stringify({
    summary: chart.summary,
    nodes: chart.nodes.map(({ explanation, ...node }) => ({ ...node, text: explanation })),
    links: chart.links.map(({ source, target, ...link }) => ({ from: source, to: target, ...link })),
  });
}

function readLegacyChart(videoId: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(LEGACY_FLOW_CHART_KEY_PREFIX + videoId);
  } catch {
    return null;
  }
}

function removeLegacyChart(videoId: string): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(LEGACY_FLOW_CHART_KEY_PREFIX + videoId);
  } catch {
    // Blocked storage: the old key just stays; the store's copy wins on read.
  }
}

function writeRecord(record: SavedFlowChartRecord): void {
  const rest = readSavedFlowChartRecords().filter((other) => other.videoId !== record.videoId);
  writeLocalRecords(FLOW_CHART_STORE_KEY, [record, ...rest].slice(0, MAX_SAVED_FLOW_CHARTS));
}

/**
 * The chart this user last made for a video, or `null`. Falls back to the
 * old per-video key and moves a readable chart found there into the store.
 */
export function readSavedFlowChart(videoId: string, now: number = Date.now()): DebateFlowChart | null {
  const record = readSavedFlowChartRecords().find((saved) => saved.videoId === videoId);
  if (record) return parseFlowChartResponse(record.chart);

  const legacy = readLegacyChart(videoId);
  if (!legacy) return null;
  const chart = parseFlowChartResponse(legacy);
  if (chart) writeRecord({ videoId, chart: legacy, savedAt: now });
  removeLegacyChart(videoId);
  return chart;
}

/** Saves a video's chart as its newest record, replacing any earlier one. */
export function saveFlowChart(videoId: string, chart: DebateFlowChart, now: number = Date.now()): void {
  writeRecord({ videoId, chart: serializeFlowChart(chart), savedAt: now });
  removeLegacyChart(videoId);
}
