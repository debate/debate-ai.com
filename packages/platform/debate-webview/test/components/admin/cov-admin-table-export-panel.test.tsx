/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { TableExportPanel } from "../../../src/components/admin/data/TableExportPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount, toggle } from "../../helpers/dom";

const API = "/api/admin/table-export";

const GROUPS = [
  {
    key: "videos",
    label: "Videos",
    tables: [
      { name: "videos", rows: 12345 },
      { name: "video_tags", rows: 3 },
    ],
  },
  { key: "empty", label: "Missing group", tables: [] },
  { key: "teams", label: "Teams & schools", tables: [{ name: "teams", rows: 1 }] },
];

const checkboxes = () => [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
const tableBox = (name: string) =>
  checkboxes().find((c) => c.closest("label")?.textContent?.includes(name) && c.closest("li"))!;
const groupBox = (label: string) => checkboxes().find((c) => c.closest("label")?.textContent === label)!;
const formatRadio = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")].find((r) => r.closest("label")!.textContent!.trim() === label)!;
const bulk = () => document.querySelector("a[aria-disabled]") as HTMLAnchorElement;
const rowLink = (name: string) => tableBox(name).closest("li")!.querySelector("a") as HTMLAnchorElement;

async function render(groups: unknown = GROUPS) {
  mockFetch([{ method: "GET", match: API, respond: { groups } }]);
  mount(<TableExportPanel />);
  await flush();
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TableExportPanel", () => {
  it("lists non-empty groups with localized row counts and hides empty groups", async () => {
    mockFetch([{ method: "GET", match: API, respond: { groups: GROUPS } }]);
    mount(<TableExportPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    const text = bodyText();
    expect(text).toContain("Videos");
    expect(text).toContain("12,345 rows");
    expect(text).toContain("Teams & schools");
    expect(text).not.toContain("Missing group");
    expect(text).not.toContain("Loading…");
  });

  it("says so when no exportable table exists", async () => {
    await render([{ key: "g", label: "G", tables: [] }]);
    expect(bodyText()).toContain("None of the exportable tables exist in this database.");
  });

  it("shows the server's details or error, or a fallback, when loading fails", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "e", details: "D1 down" }, status: 500 }]);
    mount(<TableExportPanel />);
    await flush();
    expect(bodyText()).toContain("D1 down");
    expect(bodyText()).not.toContain("Loading…");
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: { error: "Forbidden" }, status: 403 }]);
    mount(<TableExportPanel />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: {}, status: 500 }]);
    mount(<TableExportPanel />);
    await flush();
    expect(bodyText()).toContain("Failed to load tables");
  });

  it("builds a per-table download link for the chosen format", async () => {
    await render();
    expect(rowLink("videos").getAttribute("href")).toBe("/api/admin/table-export/download?tables=videos&format=csv");
    expect(formatRadio("CSV").checked).toBe(true);
    toggle(formatRadio("JSON"));
    expect(formatRadio("JSON").checked).toBe(true);
    expect(rowLink("video_tags").getAttribute("href")).toBe("/api/admin/table-export/download?tables=video_tags&format=json");
  });

  it("keeps the bulk link disabled until a table is picked", async () => {
    await render();
    expect(bulk().getAttribute("aria-disabled")).toBe("true");
    expect(bulk().getAttribute("href")).toBeNull();
    expect(bulk().className).toContain("pointer-events-none");
    expect(bulk().textContent).toBe("Download selected");
    expect(bodyText()).not.toContain("Clear");
  });

  it("selecting one table enables a single-file link; several switch to a zip label, URL-encoding names", async () => {
    await render();
    toggle(tableBox("video_tags"));
    expect(bulk().getAttribute("aria-disabled")).toBe("false");
    expect(bulk().getAttribute("href")).toBe("/api/admin/table-export/download?tables=video_tags&format=csv");
    expect(bulk().textContent).toBe("Download selected");

    toggle(tableBox("teams"));
    expect(bulk().textContent).toBe("Download 2 tables (.zip)");
    expect(bulk().getAttribute("href")).toBe("/api/admin/table-export/download?tables=video_tags%2Cteams&format=csv");

    toggle(formatRadio("JSON"));
    expect(bulk().getAttribute("href")).toContain("format=json");

    toggle(tableBox("video_tags"));
    expect(bulk().textContent).toBe("Download selected");
  });

  it("the group checkbox selects every table in the group, is checked only when all are, and toggles off", async () => {
    await render();
    expect(groupBox("Videos").checked).toBe(false);
    toggle(tableBox("videos"));
    expect(groupBox("Videos").checked).toBe(false);

    toggle(groupBox("Videos"));
    expect(tableBox("videos").checked).toBe(true);
    expect(tableBox("video_tags").checked).toBe(true);
    expect(groupBox("Videos").checked).toBe(true);
    expect(bulk().textContent).toBe("Download 2 tables (.zip)");

    toggle(groupBox("Videos"));
    expect(tableBox("videos").checked).toBe(false);
    expect(tableBox("video_tags").checked).toBe(false);
    expect(bulk().getAttribute("aria-disabled")).toBe("true");
  });

  it("Clear empties the selection", async () => {
    await render();
    toggle(groupBox("Teams & schools"));
    toggle(tableBox("videos"));
    expect(bodyText()).toContain("Clear");
    await clickAsync(button("Clear"));
    expect(checkboxes().every((c) => !c.checked)).toBe(true);
    expect(bodyText()).not.toContain("Clear");
  });
});
