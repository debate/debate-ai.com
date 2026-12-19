/**
 * @fileoverview Video-index → Google Sheets export: grouping by format /
 * feature, row shaping, credentials, and the write path with a fake workbook.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { VIDEO_INDEX_FORMAT_VERSION, videoRowToIndexTuple } from "@debate-ai/videos/src/data/video-index";
import type { VideoRow } from "@debate-ai/videos/src/data/video-rows";
import {
  createSheetsJwt,
  exportVideoIndexToSheets,
  featureSheetTitle,
  formatSheetTitle,
  groupVideoIndexForSheets,
  normalizeGooglePrivateKey,
  readVideoIndexSheetsCredentials,
  sanitizeSheetTitle,
  sheetGroupForVideo,
  SHEET_ROW_BATCH,
  VIDEO_INDEX_SHEET_HEADERS,
  videoIndexSheetsStatus,
  videoRowsFromIndex,
  videoRowToSheetRecord,
  writeSheetGroup,
} from "../video-index-sheets";

function row(overrides: Partial<VideoRow> & Pick<VideoRow, "videoId">): VideoRow {
  return {
    source: "round",
    title: "A round",
    publishedAt: "2024-01-15",
    publishedMs: Date.parse("2024-01-15"),
    channel: "Chan",
    viewCount: 12,
    description: "desc",
    style: 2,
    category: null,
    categoryKey: null,
    tournament: "TOC",
    roundLevel: "Finals",
    affTeam: "A",
    negTeam: "B",
    affWin: true,
    judgeDecision: "2-1 Aff",
    arg1ac: "DA",
    arg2nr: "K",
    isTopPick: false,
    speechDocsUrl: null,
    seasonYear: 2024,
    stackKey: null,
    stackPosition: 0,
    searchText: "a round",
    affTeamLong: null,
    negTeamLong: null,
    computedTitle: null,
    demoStyle: null,
    ...overrides,
  };
}

describe("sanitizeSheetTitle / naming", () => {
  it("strips Sheets-forbidden characters and truncates", () => {
    expect(sanitizeSheetTitle("A:B/C?D*E[F]")).toBe("A B C D E F");
    expect(sanitizeSheetTitle("  spaced   out  ")).toBe("spaced out");
    expect(sanitizeSheetTitle("x".repeat(120))).toHaveLength(100);
    expect(sanitizeSheetTitle(":::")).toBe("Untitled");
  });

  it("names format and feature worksheets", () => {
    expect(formatSheetTitle(2)).toBe("Fmt · PF");
    expect(formatSheetTitle(1)).toBe("Fmt · Policy");
    expect(featureSheetTitle("Demo Debates")).toBe("Feat · Demo Debates");
  });
});

describe("grouping", () => {
  it("puts rounds on format sheets and lectures on feature sheets", () => {
    expect(sheetGroupForVideo(row({ videoId: "r1", style: 3 }))).toEqual({
      kind: "format",
      title: "Fmt · LD",
    });
    expect(
      sheetGroupForVideo(
        row({
          videoId: "l1",
          source: "lecture",
          style: null,
          category: "Demo Debates",
          categoryKey: "demo_debates",
        }),
      ),
    ).toEqual({ kind: "feature", title: "Feat · Demo Debates" });
    expect(
      sheetGroupForVideo(row({ videoId: "l2", source: "lecture", style: null, category: null, categoryKey: null })),
    ).toEqual({ kind: "feature", title: "Feat · Uncategorized" });
  });

  it("groups and sorts format sheets ahead of feature sheets", () => {
    const groups = groupVideoIndexForSheets([
      row({ videoId: "l1", source: "lecture", style: null, category: "Theory", categoryKey: "theory" }),
      row({ videoId: "r1", style: 2 }),
      row({ videoId: "r2", style: 1 }),
      row({ videoId: "l2", source: "lecture", style: null, category: "Theory", categoryKey: "theory" }),
    ]);
    expect(groups.map((g) => g.title)).toEqual(["Fmt · PF", "Fmt · Policy", "Feat · Theory"]);
    expect(groups.find((g) => g.title === "Feat · Theory")!.rows).toHaveLength(2);
  });
});

describe("row shaping", () => {
  it("flattens a video row into sheet cells with style labels", () => {
    const record = videoRowToSheetRecord(
      row({
        videoId: "abc",
        style: 4,
        isTopPick: true,
        stackKey: "abc",
        stackPosition: 1,
        computedTitle: "Computed",
        demoStyle: 2,
      }),
    );
    expect(record.videoId).toBe("abc");
    expect(record.style).toBe("College");
    expect(record.demoStyle).toBe("PF");
    expect(record.isTopPick).toBe(true);
    expect(record.stackPosition).toBe(1);
    expect(Object.keys(record)).toEqual([...VIDEO_INDEX_SHEET_HEADERS]);
  });

  it("rebuilds rows from an index payload", () => {
    const source = row({ videoId: "toc1", style: 2 });
    const index = {
      version: VIDEO_INDEX_FORMAT_VERSION,
      rows: [videoRowToIndexTuple(source)],
      partial: false,
      total: 1,
      syncedAt: 1,
      backend: "sql",
    };
    const rows = videoRowsFromIndex(index);
    expect(rows).toHaveLength(1);
    expect(rows[0].videoId).toBe("toc1");
    expect(rows[0].style).toBe(2);
  });
});

describe("credentials", () => {
  it("normalizes escaped newlines in the private key", () => {
    expect(normalizeGooglePrivateKey("-----BEGIN\\nKEY-----\\n")).toBe("-----BEGIN\nKEY-----");
  });

  it("reports status and reads credentials from env", () => {
    const empty: Record<string, string | undefined> = {};
    expect(videoIndexSheetsStatus({ getEnv: (k) => empty[k] })).toEqual({
      configured: false,
      emailSet: false,
      privateKeySet: false,
      spreadsheetId: null,
      spreadsheetUrl: null,
    });
    expect(readVideoIndexSheetsCredentials({ getEnv: (k) => empty[k] })).toBeNull();

    const env: Record<string, string | undefined> = {
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "bot@project.iam.gserviceaccount.com",
      GOOGLE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n",
      GOOGLE_VIDEO_INDEX_SPREADSHEET_ID: "sheet-id-1",
    };
    expect(videoIndexSheetsStatus({ getEnv: (k) => env[k] })).toEqual({
      configured: true,
      emailSet: true,
      privateKeySet: true,
      spreadsheetId: "sheet-id-1",
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/sheet-id-1",
    });
    const creds = readVideoIndexSheetsCredentials({ getEnv: (k) => env[k] })!;
    expect(creds.email).toBe("bot@project.iam.gserviceaccount.com");
    expect(creds.privateKey).toContain("\nABC\n");
    expect(creds.spreadsheetId).toBe("sheet-id-1");
    expect(createSheetsJwt(creds)).toBeTruthy();
  });
});

describe("exportVideoIndexToSheets", () => {
  it("writes each group through the sheet APIs and drops leftover worksheets", async () => {
    const added: Array<{ title: string; rows: number }> = [];
    const deleted: string[] = [];
    const sheets: Array<{
      title: string;
      clearRows: ReturnType<typeof vi.fn>;
      setHeaderRow: ReturnType<typeof vi.fn>;
      addRows: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    }> = [];

    const makeSheet = (title: string) => {
      const sheet = {
        title,
        clearRows: vi.fn(async () => undefined),
        setHeaderRow: vi.fn(async () => undefined),
        addRows: vi.fn(async (rows: unknown[]) => {
          added.push({ title, rows: rows.length });
          return rows;
        }),
        delete: vi.fn(async () => {
          deleted.push(title);
          const i = sheets.indexOf(sheet);
          if (i >= 0) sheets.splice(i, 1);
        }),
      };
      sheets.push(sheet);
      return sheet;
    };

    // Pre-existing leftover sheet that should be removed after export.
    makeSheet("Old junk");

    const doc = {
      spreadsheetId: "new-doc",
      get sheetsByTitle() {
        return Object.fromEntries(sheets.map((s) => [s.title, s]));
      },
      get sheetsByIndex() {
        return [...sheets];
      },
      get sheetCount() {
        return sheets.length;
      },
      addSheet: vi.fn(async ({ title }: { title: string }) => makeSheet(title)),
    };

    const index = {
      version: VIDEO_INDEX_FORMAT_VERSION,
      rows: [
        videoRowToIndexTuple(row({ videoId: "r1", style: 2 })),
        videoRowToIndexTuple(
          row({
            videoId: "l1",
            source: "lecture",
            style: null,
            category: "Demo Debates",
            categoryKey: "demo_debates",
          }),
        ),
      ],
      partial: false,
      total: 2,
      syncedAt: 1,
      backend: "sql",
    };

    const result = await exportVideoIndexToSheets({
      credentials: {
        email: "bot@example.com",
        privateKey: "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----",
        spreadsheetId: null,
      },
      index,
      openDocument: async () => ({ doc: doc as never, created: true }),
    });

    expect(result).toMatchObject({
      spreadsheetId: "new-doc",
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/new-doc",
      created: true,
      totalRows: 2,
      backend: "sql",
    });
    expect(result.sheets.map((s) => s.title).sort()).toEqual(["Feat · Demo Debates", "Fmt · PF"]);
    expect(added).toEqual(
      expect.arrayContaining([
        { title: "Fmt · PF", rows: 1 },
        { title: "Feat · Demo Debates", rows: 1 },
      ]),
    );
    expect(deleted).toEqual(["Old junk"]);
    expect(SHEET_ROW_BATCH).toBeGreaterThan(0);
  });

  it("writeSheetGroup creates a missing worksheet then rewrites headers and rows", async () => {
    const sheet = {
      title: "Fmt · PF",
      clearRows: vi.fn(async () => undefined),
      setHeaderRow: vi.fn(async () => undefined),
      addRows: vi.fn(async (rows: unknown[]) => rows),
    };
    const doc = {
      sheetsByTitle: {} as Record<string, typeof sheet>,
      addSheet: vi.fn(async ({ title }: { title: string }) => {
        sheet.title = title;
        doc.sheetsByTitle[title] = sheet;
        return sheet;
      }),
    };
    const group = {
      kind: "format" as const,
      title: "Fmt · PF",
      rows: [row({ videoId: "r1", style: 2 })],
    };
    await writeSheetGroup(doc as never, group);
    expect(doc.addSheet).toHaveBeenCalledWith({ title: "Fmt · PF" });
    expect(sheet.clearRows).toHaveBeenCalled();
    expect(sheet.setHeaderRow).toHaveBeenCalledWith([...VIDEO_INDEX_SHEET_HEADERS]);
    expect(sheet.addRows).toHaveBeenCalledTimes(1);
  });
});
