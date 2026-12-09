/**
 * @fileoverview Export the whole-library video index into a Google Sheets
 * workbook — one worksheet per debate format and per lecture feature shelf —
 * via `google-spreadsheet` with a service-account JWT.
 *
 * Mirrors how the library indexes videos: rounds land under their numeric
 * style (`DEBATE_STYLE_LABELS`), lectures under their category shelf
 * (`LECTURE_CATEGORIES` and whatever else is stored). Admin → Backups →
 * Video Sheets triggers {@link exportVideoIndexToSheets}.
 *
 * Secrets (Worker / `getEnv`):
 * - `GOOGLE_SERVICE_ACCOUNT_EMAIL` — service account client_email
 * - `GOOGLE_PRIVATE_KEY` — PEM private key (`\n` escaped is fine)
 * - `GOOGLE_VIDEO_INDEX_SPREADSHEET_ID` — optional; when unset a new workbook
 *   is created (needs Drive scope) and its id/url returned so an admin can
 *   save it
 *
 * @module lib/admin/video-index-sheets
 */

import { JWT } from "google-auth-library";
import { GoogleSpreadsheet, type GoogleSpreadsheetWorksheet } from "google-spreadsheet";
import { DEBATE_STYLE_LABELS, type DebateStyle } from "@debate-ai/videos/src/types/videos";
import {
  indexTupleToVideoRow,
  type VideoIndexResponse,
} from "@debate-ai/videos/src/data/video-index";
import {
  canonicalCategoryLabel,
  type VideoRow,
} from "@debate-ai/videos/src/data/video-rows";
import { getEnv } from "@/lib/env";

/** Scopes for read/write Sheets and creating a workbook owned by the bot. */
export const VIDEO_INDEX_SHEETS_SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.file",
] as const;

/** Column headers written on every worksheet (stable for row-based updates). */
export const VIDEO_INDEX_SHEET_HEADERS = [
  "videoId",
  "title",
  "publishedAt",
  "channel",
  "viewCount",
  "description",
  "style",
  "category",
  "tournament",
  "roundLevel",
  "affTeam",
  "negTeam",
  "affWin",
  "judgeDecision",
  "arg1ac",
  "arg2nr",
  "isTopPick",
  "speechDocsUrl",
  "seasonYear",
  "stackKey",
  "stackPosition",
  "computedTitle",
  "demoStyle",
  "source",
] as const;

export type VideoIndexSheetHeader = (typeof VIDEO_INDEX_SHEET_HEADERS)[number];
export type VideoIndexSheetRow = Record<VideoIndexSheetHeader, string | number | boolean | "">;

export type VideoIndexSheetKind = "format" | "feature";

export interface VideoIndexSheetGroup {
  kind: VideoIndexSheetKind;
  /** Worksheet title (already sanitized for Sheets). */
  title: string;
  rows: VideoRow[];
}

export interface VideoIndexSheetsCredentials {
  email: string;
  privateKey: string;
  /** Existing workbook id, or `null` to create one. */
  spreadsheetId: string | null;
}

export interface VideoIndexSheetsStatus {
  configured: boolean;
  emailSet: boolean;
  privateKeySet: boolean;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
}

export interface VideoIndexSheetsExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  created: boolean;
  sheets: Array<{ title: string; kind: VideoIndexSheetKind; rows: number }>;
  totalRows: number;
  backend: string;
}

/** Turns a PEM that was stored with literal `\n` into real newlines. */
export function normalizeGooglePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

/**
 * Sheet titles cannot contain `: \ / ? * [ ]` and max out at 100 chars.
 * Collapses whitespace and strips the forbidden set.
 */
export function sanitizeSheetTitle(raw: string): string {
  const cleaned = raw
    .replace(/[:\\/?*[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, 100) || "Untitled";
}

export function formatSheetTitle(style: DebateStyle): string {
  return sanitizeSheetTitle(`Fmt · ${DEBATE_STYLE_LABELS[style]}`);
}

export function featureSheetTitle(category: string): string {
  return sanitizeSheetTitle(`Feat · ${category}`);
}

/** Which worksheet a library row belongs on. */
export function sheetGroupForVideo(row: VideoRow): { kind: VideoIndexSheetKind; title: string } {
  if (row.style !== null && row.style in DEBATE_STYLE_LABELS) {
    return { kind: "format", title: formatSheetTitle(row.style as DebateStyle) };
  }
  const label = row.category ? canonicalCategoryLabel(row.category) : "Uncategorized";
  return { kind: "feature", title: featureSheetTitle(label) };
}

/** Groups index rows into format / feature worksheets (stable title order). */
export function groupVideoIndexForSheets(rows: readonly VideoRow[]): VideoIndexSheetGroup[] {
  const byTitle = new Map<string, VideoIndexSheetGroup>();
  for (const row of rows) {
    const { kind, title } = sheetGroupForVideo(row);
    const existing = byTitle.get(title);
    if (existing) existing.rows.push(row);
    else byTitle.set(title, { kind, title, rows: [row] });
  }
  return [...byTitle.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "format" ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}

/** Flattens a {@link VideoRow} into string/number cells for Sheets. */
export function videoRowToSheetRecord(row: VideoRow): VideoIndexSheetRow {
  const styleLabel =
    row.style !== null && row.style in DEBATE_STYLE_LABELS
      ? DEBATE_STYLE_LABELS[row.style as DebateStyle]
      : "";
  const demoLabel =
    row.demoStyle != null && row.demoStyle in DEBATE_STYLE_LABELS
      ? DEBATE_STYLE_LABELS[row.demoStyle as DebateStyle]
      : "";
  return {
    videoId: row.videoId,
    title: row.title,
    publishedAt: row.publishedAt,
    channel: row.channel,
    viewCount: row.viewCount,
    description: row.description,
    style: styleLabel,
    category: row.category ? canonicalCategoryLabel(row.category) : "",
    tournament: row.tournament ?? "",
    roundLevel: row.roundLevel ?? "",
    affTeam: row.affTeam ?? "",
    negTeam: row.negTeam ?? "",
    affWin: row.affWin === null ? "" : row.affWin,
    judgeDecision: row.judgeDecision ?? "",
    arg1ac: row.arg1ac ?? "",
    arg2nr: row.arg2nr ?? "",
    isTopPick: row.isTopPick,
    speechDocsUrl: row.speechDocsUrl ?? "",
    seasonYear: row.seasonYear,
    stackKey: row.stackKey ?? "",
    stackPosition: row.stackKey ? row.stackPosition : "",
    computedTitle: row.computedTitle ?? "",
    demoStyle: demoLabel,
    source: row.source,
  };
}

/** Rebuilds {@link VideoRow}s from an index payload. */
export function videoRowsFromIndex(index: VideoIndexResponse): VideoRow[] {
  const out: VideoRow[] = [];
  for (const tuple of index.rows) {
    const row = indexTupleToVideoRow(tuple);
    if (row) out.push(row);
  }
  return out;
}

export function readVideoIndexSheetsCredentials(
  env: { getEnv?: (key: string) => string | undefined } = {},
): VideoIndexSheetsCredentials | null {
  const read = env.getEnv ?? getEnv;
  const email = read("GOOGLE_SERVICE_ACCOUNT_EMAIL")?.trim();
  const rawKey = read("GOOGLE_PRIVATE_KEY");
  if (!email || !rawKey?.trim()) return null;
  const spreadsheetId = read("GOOGLE_VIDEO_INDEX_SPREADSHEET_ID")?.trim() || null;
  return { email, privateKey: normalizeGooglePrivateKey(rawKey), spreadsheetId };
}

export function videoIndexSheetsStatus(
  env: { getEnv?: (key: string) => string | undefined } = {},
): VideoIndexSheetsStatus {
  const read = env.getEnv ?? getEnv;
  const emailSet = Boolean(read("GOOGLE_SERVICE_ACCOUNT_EMAIL")?.trim());
  const privateKeySet = Boolean(read("GOOGLE_PRIVATE_KEY")?.trim());
  const spreadsheetId = read("GOOGLE_VIDEO_INDEX_SPREADSHEET_ID")?.trim() || null;
  return {
    configured: emailSet && privateKeySet,
    emailSet,
    privateKeySet,
    spreadsheetId,
    spreadsheetUrl: spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}` : null,
  };
}

export function createSheetsJwt(credentials: VideoIndexSheetsCredentials): JWT {
  return new JWT({
    email: credentials.email,
    key: credentials.privateKey,
    scopes: [...VIDEO_INDEX_SHEETS_SCOPES],
  });
}

/** Batch size for `addRows` — keeps each Sheets write under request limits. */
export const SHEET_ROW_BATCH = 500;

/**
 * Ensures a worksheet exists with the given title, then replaces its data with
 * header + rows via the google-spreadsheet row APIs (clear → header → addRows).
 */
export async function writeSheetGroup(
  doc: GoogleSpreadsheet,
  group: VideoIndexSheetGroup,
): Promise<{ title: string; kind: VideoIndexSheetKind; rows: number }> {
  let sheet: GoogleSpreadsheetWorksheet | undefined = doc.sheetsByTitle[group.title];
  if (!sheet) {
    sheet = await doc.addSheet({ title: group.title });
  }

  // Drop existing data rows, then rewrite — cheaper than per-cell updates for
  // a full library refresh, and still goes through the row APIs.
  await sheet.clearRows({ start: 2 });
  await sheet.setHeaderRow([...VIDEO_INDEX_SHEET_HEADERS]);

  const records = group.rows.map(videoRowToSheetRecord);
  for (let i = 0; i < records.length; i += SHEET_ROW_BATCH) {
    await sheet.addRows(records.slice(i, i + SHEET_ROW_BATCH));
  }

  return { title: group.title, kind: group.kind, rows: group.rows.length };
}

export interface ExportVideoIndexDeps {
  credentials: VideoIndexSheetsCredentials;
  index: VideoIndexResponse;
  /** Injected for tests; defaults to real GoogleSpreadsheet. */
  openDocument?: (auth: JWT, spreadsheetId: string | null) => Promise<{
    doc: GoogleSpreadsheet;
    created: boolean;
  }>;
}

async function defaultOpenDocument(
  auth: JWT,
  spreadsheetId: string | null,
): Promise<{ doc: GoogleSpreadsheet; created: boolean }> {
  if (spreadsheetId) {
    const doc = new GoogleSpreadsheet(spreadsheetId, auth);
    await doc.loadInfo();
    return { doc, created: false };
  }
  const doc = await GoogleSpreadsheet.createNewSpreadsheetDocument(auth, {
    title: `Debate AI video index ${new Date().toISOString().slice(0, 10)}`,
  });
  return { doc, created: true };
}

/**
 * Creates or updates the video-index workbook: one sheet per format and per
 * lecture feature, row-based writes through google-spreadsheet.
 */
export async function exportVideoIndexToSheets(
  deps: ExportVideoIndexDeps,
): Promise<VideoIndexSheetsExportResult> {
  const auth = createSheetsJwt(deps.credentials);
  const open = deps.openDocument ?? defaultOpenDocument;
  const { doc, created } = await open(auth, deps.credentials.spreadsheetId);

  const groups = groupVideoIndexForSheets(videoRowsFromIndex(deps.index));
  const sheets: VideoIndexSheetsExportResult["sheets"] = [];
  for (const group of groups) {
    sheets.push(await writeSheetGroup(doc, group));
  }

  // Remove worksheets that are no longer in the catalog (renamed shelf, empty
  // format) so the workbook stays aligned with the index — keep at least one
  // sheet because Google Sheets forbids deleting the last worksheet.
  const keep = new Set(groups.map((group) => group.title));
  const extras = doc.sheetsByIndex.filter((sheet) => !keep.has(sheet.title));
  for (const sheet of extras) {
    if (doc.sheetCount <= 1) break;
    await sheet.delete();
  }

  const spreadsheetId = doc.spreadsheetId;
  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    created,
    sheets,
    totalRows: groups.reduce((sum, group) => sum + group.rows.length, 0),
    backend: deps.index.backend,
  };
}
