/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { VideoIndexSheetsPanel } from "../../../src/components/admin/data/VideoIndexSheetsPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

const API = "/api/admin/video-index-sheets";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VideoIndexSheetsPanel", () => {
  it("explains when the service account is not configured", async () => {
    mockFetch([
      {
        method: "GET",
        match: API,
        respond: {
          configured: false,
          emailSet: false,
          privateKeySet: false,
          spreadsheetId: null,
          spreadsheetUrl: null,
        },
      },
    ]);
    mount(<VideoIndexSheetsPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    expect(bodyText()).toContain("Not configured");
    expect(button("Export video index to Sheets").disabled).toBe(true);
  });

  it("exports and links the workbook when configured", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        match: API,
        respond: {
          configured: true,
          emailSet: true,
          privateKeySet: true,
          spreadsheetId: "abc",
          spreadsheetUrl: "https://docs.google.com/spreadsheets/d/abc",
        },
      },
      {
        method: "POST",
        match: API,
        respond: {
          spreadsheetId: "abc",
          spreadsheetUrl: "https://docs.google.com/spreadsheets/d/abc",
          created: false,
          sheets: [
            { title: "Fmt · PF", kind: "format", rows: 10 },
            { title: "Feat · Demo Debates", kind: "feature", rows: 3 },
          ],
          totalRows: 13,
          backend: "sql",
        },
      },
    ]);
    mount(<VideoIndexSheetsPanel />);
    await flush();
    expect(bodyText()).toContain("Service account is set");
    await clickAsync(button("Export video index to Sheets"));
    expect(bodyText()).toContain("Updated workbook with 13 videos");
    expect(bodyText()).toContain("1 format sheet");
    expect(bodyText()).toContain("1 feature sheet");
    expect(document.querySelector('a[href="https://docs.google.com/spreadsheets/d/abc"]')).not.toBeNull();
    expect(calls.some((c) => c.method === "POST" && c.url.includes(API))).toBe(true);
  });

  it("surfaces the server's details when export fails", async () => {
    mockFetch([
      {
        method: "GET",
        match: API,
        respond: {
          configured: true,
          emailSet: true,
          privateKeySet: true,
          spreadsheetId: null,
          spreadsheetUrl: null,
        },
      },
      {
        method: "POST",
        match: API,
        respond: { error: "Export failed", details: "quota exceeded" },
        status: 500,
      },
    ]);
    mount(<VideoIndexSheetsPanel />);
    await flush();
    await clickAsync(button("Export video index to Sheets"));
    expect(bodyText()).toContain("quota exceeded");
  });
});
