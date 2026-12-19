/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const archive = vi.hoisted(() => ({
  loadCaselistArchive: vi.fn(),
  loadRemoteCaselistArchive: vi.fn(),
  toRows: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@debate-ai/research-evidence/src/caselist/caselist-archive", () => ({
  loadCaselistArchive: archive.loadCaselistArchive,
  loadRemoteCaselistArchive: archive.loadRemoteCaselistArchive,
}));
vi.mock("@debate-ai/research-evidence/src/caselist/caselist-cards", () => ({
  caselistDocumentToCardRows: archive.toRows,
}));
vi.mock("@debate-ai/research-evidence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@debate-ai/research-evidence")>();
  return {
    ...actual,
    createCardBatchSender: vi.fn(() => archive.send),
    normalizeDebateCardRows: vi.fn((rows: unknown[]) => ({ cards: rows, failures: [] })),
    dedupeCardsById: vi.fn((cards: unknown[]) => ({ cards, duplicates: 0 })),
  };
});

import { CaselistSyncPanel, formatCaselistLog, type CaselistLogEntry } from "../../../src/components/admin/data/CaselistSyncPanel";
import {
  bodyText,
  button,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  toggle,
} from "../../helpers/dom";

const LOG_KEY = "caselist-sync-log";

const caselist = { slug: "hspolicy26", label: "HS Policy 2026-27", event: "policy", level: "hs", year: 2026 };
const pending = { url: "https://bucket/one.zip", fileName: "one.zip", slug: "hspolicy26", kind: "weekly" };
const plan = (over: Record<string, unknown> = {}) => ({
  caselist,
  source: "bucket",
  notes: [],
  archives: [pending],
  latest: ["one.zip"],
  imported: [],
  pending: [pending],
  ...over,
});

function routes(planBody: unknown = plan(), extra: Parameters<typeof mockFetch>[0] = []) {
  return mockFetch([
    ...extra,
    { match: /caselist-sync$/, respond: { caselists: [caselist] } },
    { match: "caselist-sync?slug=hspolicy26", respond: planBody },
  ]);
}

const logItems = () => [...document.querySelectorAll("section[aria-label='Import log'] li")].map((li) => li.textContent!);
const logSummary = () => document.querySelector("section[aria-label='Import log']")!.textContent!;

beforeAll(installDomShims);
beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  archive.loadRemoteCaselistArchive.mockReset();
  archive.loadRemoteCaselistArchive.mockResolvedValue({ importedCount: 0, failures: [] });
  archive.loadCaselistArchive.mockReset();
  archive.toRows.mockReset();
  archive.send.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("formatCaselistLog", () => {
  it("renders one tab-separated line per entry with dashes for missing fields", () => {
    const entries: CaselistLogEntry[] = [
      { at: "2026-01-01T00:00:00.000Z", level: "error", stage: "download", caselist: "hsld26", archive: "a.zip", message: "boom" },
      { at: "2026-01-01T00:00:01.000Z", level: "info", stage: "list", message: "Run finished." },
    ];
    expect(formatCaselistLog(entries)).toBe(
      "2026-01-01T00:00:00.000Z\tERROR\tdownload\thsld26\ta.zip\tboom\n2026-01-01T00:00:01.000Z\tINFO\tlist\t-\t-\tRun finished.",
    );
    expect(formatCaselistLog([])).toBe("");
  });
});

describe("CaselistSyncPanel import log persistence", () => {
  const saved: CaselistLogEntry[] = [
    { at: "2026-01-01T10:20:30.000Z", level: "error", stage: "download", caselist: "hsld26", archive: "a.zip", message: "old failure" },
    { at: "2026-01-01T10:20:31.000Z", level: "warn", stage: "convert", message: "old warning" },
    { at: "2026-01-01T10:20:32.000Z", level: "info", stage: "list", message: "old info" },
  ];

  it("restores the previous run's log with counts and formatting", async () => {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(saved));
    mount(<CaselistSyncPanel />);
    await flush();
    expect(logSummary()).toContain("1 error(s) · 1 warning(s) · 3 entries");
    expect(logItems()[0]).toContain("10:20:30 error download hsld26 a.zip: old failure");
    expect(logItems()[2]).toContain("info list: old info");
  });

  it("ignores a corrupt or non-array saved log", async () => {
    window.localStorage.setItem(LOG_KEY, "{broken");
    mount(<CaselistSyncPanel />);
    await flush();
    expect(document.querySelector("section[aria-label='Import log']")).toBeNull();
    cleanup();

    window.localStorage.setItem(LOG_KEY, JSON.stringify({ not: "an array" }));
    mount(<CaselistSyncPanel />);
    await flush();
    expect(document.querySelector("section[aria-label='Import log']")).toBeNull();
  });

  it("filters to errors and warnings, clears the log, and persists the clear", async () => {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(saved));
    mount(<CaselistSyncPanel />);
    await flush();
    toggle(document.querySelector("section[aria-label='Import log'] input[type=checkbox]") as HTMLInputElement);
    expect(logItems()).toHaveLength(2);
    expect(logItems().join(" ")).not.toContain("old info");
    toggle(document.querySelector("section[aria-label='Import log'] input[type=checkbox]") as HTMLInputElement);
    expect(logItems()).toHaveLength(3);

    await clickAsync(button("Clear", document.querySelector("section[aria-label='Import log']")!));
    expect(document.querySelector("section[aria-label='Import log']")).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(LOG_KEY)!)).toEqual([]);
  });

  it("copies the log as text", async () => {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(saved));
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    mount(<CaselistSyncPanel />);
    await flush();
    await clickAsync(button("Copy"));
    expect(writeText).toHaveBeenCalledWith(formatCaselistLog(saved));
  });

  it("downloads the log as a timestamped text file", async () => {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(saved));
    const create = vi.fn(() => "blob:log");
    const revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    const timers: Array<() => void> = [];
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms === 1_000) {
        timers.push(fn);
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }
      return realSetTimeout(fn, ms, ...rest);
    }) as unknown as typeof setTimeout);
    mount(<CaselistSyncPanel />);
    await flush();
    await clickAsync(button("Download"));
    const blob = (create.mock.calls[0] as unknown as [Blob])[0];
    expect(await blob.text()).toBe(formatCaselistLog(saved));
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toMatch(/^caselist-sync-log-\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.txt$/);
    expect(revoke).not.toHaveBeenCalled();
    timers[0]();
    expect(revoke).toHaveBeenCalledWith("blob:log");
  });
});

describe("CaselistSyncPanel archive handling", () => {
  it("reads by byte range when it can, shows progress sizes, and skips the whole-file download", async () => {
    let step!: () => void;
    archive.loadRemoteCaselistArchive.mockImplementation(async (_url: string, options: { onProgress: (p: unknown) => void }) => {
      options.onProgress({ bytesRead: 512 * 1024, bytesTotal: 5 * 1024 ** 2 });
      await new Promise<void>((resolve) => (step = resolve));
      options.onProgress({ bytesRead: 3 * 1024 ** 3, bytesTotal: 3 * 1024 ** 3 });
      await new Promise<void>((resolve) => (step = resolve));
      return { importedCount: 4, failures: [{ path: "bad.docx", reason: "corrupt", code: "PARSE" }] };
    });
    const { calls } = routes();
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush();
    expect(bodyText()).toContain("Importing one.zip · 512 KB of 5.0 MB read");
    await act(async () => step());
    await flush();
    expect(bodyText()).toContain("3.00 GB of 3.00 GB read");
    await act(async () => step());
    await flush(10);

    expect(calls.some((c) => c.url === "https://bucket/one.zip")).toBe(false);
    expect(archive.loadCaselistArchive).not.toHaveBeenCalled();
    expect(bodyText()).toContain("1 archive(s) · 4 docs · 0 cards · 1 unreadable docs");
    expect(logItems().some((l) => l.includes("convert hspolicy26 one.zip: bad.docx: corrupt (PARSE)"))).toBe(true);
    expect(logItems().some((l) => l.includes("Imported 4 doc(s), 0 card(s), 1 unreadable."))).toBe(true);
    expect(logItems().at(-1)).toContain("Run finished.");
    expect(JSON.parse(window.localStorage.getItem(LOG_KEY)!).length).toBe(logItems().length);
  });

  it("does not retry a rejected upload batch by downloading the whole file", async () => {
    archive.loadRemoteCaselistArchive.mockRejectedValue(new Error("Batch 2 of 4 was rejected: too big"));
    const { calls } = routes();
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush(10);
    expect(calls.some((c) => c.url === "https://bucket/one.zip")).toBe(false);
    expect(bodyText()).toContain("Batch 2 of 4 was rejected: too big");
    expect(bodyText()).toContain("failed");
    expect(logItems().some((l) => l.includes("error upload hspolicy26 one.zip"))).toBe(true);
    expect(button("Sync all speech docs").disabled).toBe(false);
  });

  it("names a network failure of the whole-file fallback", async () => {
    archive.loadRemoteCaselistArchive.mockRejectedValue(new Error("Range unsupported"));
    routes(plan(), [
      {
        match: "https://bucket/one.zip",
        respond: () => {
          throw new Error("connection reset");
        },
      },
    ]);
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush(10);
    expect(bodyText()).toContain("Downloading one.zip failed: connection reset");
    expect(logItems().some((l) => l.includes("error download hspolicy26 one.zip"))).toBe(true);
    expect(logItems().some((l) => l.includes("warn download hspolicy26 one.zip: Reading by byte range failed (Range unsupported)"))).toBe(true);
  });

  it("names a failure while reading the fallback body", async () => {
    archive.loadRemoteCaselistArchive.mockRejectedValue(new Error("Range unsupported"));
    const broken = new Response("x");
    vi.spyOn(broken, "arrayBuffer").mockRejectedValue(new Error("stream aborted"));
    routes(plan(), [{ match: "https://bucket/one.zip", respond: () => broken }]);
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush(10);
    expect(bodyText()).toContain("Downloading one.zip failed while reading the body: stream aborted");
  });

  it("falls back to a whole-file download and converts it when the range read fails", async () => {
    archive.loadRemoteCaselistArchive.mockRejectedValue(new Error("Range unsupported"));
    archive.loadCaselistArchive.mockImplementation(async (bytes: ArrayBuffer) => {
      expect(bytes.byteLength).toBe(3);
      return { importedCount: 2, failures: [] };
    });
    routes(plan(), [{ match: "https://bucket/one.zip", respond: () => new Response(new Uint8Array([1, 2, 3])) }]);
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush(10);
    expect(archive.loadCaselistArchive).toHaveBeenCalledTimes(1);
    expect(bodyText()).toContain("1 archive(s) · 2 docs · 0 cards");
    expect(bodyText()).toContain("done");
  });

  it("uploads cards converted from each document", async () => {
    archive.toRows.mockImplementation(() => [{ id: 1 }, { id: 2 }, { id: 3 }]);
    archive.send.mockImplementation(async (batch: unknown[]) => ({ imported: batch.length }));
    archive.loadRemoteCaselistArchive.mockImplementation(async (_u: string, options: { onDocument: (d: unknown) => Promise<void> }) => {
      await options.onDocument({ name: "d1" });
      return { importedCount: 1, failures: [] };
    });
    routes();
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush(10);
    expect(archive.send).toHaveBeenCalledTimes(1);
    expect(archive.send.mock.calls[0][0]).toHaveLength(3);
    expect(bodyText()).toContain("1 archive(s) · 1 docs · 3 cards");
  });

  it("Stop aborts the in-flight read and the run reports it", async () => {
    archive.loadRemoteCaselistArchive.mockImplementation(
      (_u: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => reject(new Error("The operation was aborted")));
        }),
    );
    routes();
    mount(<CaselistSyncPanel />);
    await clickAsync(button("Sync all speech docs"));
    await flush();
    await clickAsync(button("Stop"));
    await flush(10);
    expect(bodyText()).toContain("The operation was aborted");
    expect(button("Sync all speech docs").disabled).toBe(false);
    expect(logItems().at(-1)).toContain("Run finished.");
  });

  it("logs discovery notes as errors only when no source was found, and a clean run as up to date", async () => {
    routes(plan({ source: "none", notes: ["No downloads page"], archives: [], latest: [], pending: [] }));
    mount(<CaselistSyncPanel />);
    toggle(document.querySelector("input[type=checkbox]") as HTMLInputElement);
    await clickAsync(button("Check for new archives"));
    await flush();
    expect(logItems().some((l) => l.includes("error discovery hspolicy26: No downloads page"))).toBe(true);
    expect(logItems().some((l) => l.includes("Up to date (0 archive(s) via none)."))).toBe(true);
    expect(logSummary()).toContain("1 error(s)");
    cleanup();

    window.localStorage.clear();
    routes(plan({ source: "bucket", notes: ["Using bucket listing"], pending: [], imported: ["one.zip"] }));
    mount(<CaselistSyncPanel />);
    toggle(document.querySelector("input[type=checkbox]") as HTMLInputElement);
    await clickAsync(button("Check for new archives"));
    await flush();
    expect(logItems().some((l) => l.includes("info discovery hspolicy26: Using bucket listing"))).toBe(true);
    expect(logSummary()).toContain("0 error(s)");
  });

  it("disables Clear while a sync is running", async () => {
    window.localStorage.setItem(LOG_KEY, JSON.stringify([{ at: "2026-01-01T00:00:00.000Z", level: "info", stage: "list", message: "x" }]));
    let release!: (r: Response) => void;
    mockFetch([]);
    globalThis.fetch = vi.fn(async () => new Promise<Response>((resolve) => (release = resolve))) as unknown as typeof fetch;
    mount(<CaselistSyncPanel />);
    await flush();
    await clickAsync(button("Sync all speech docs"));
    expect(button("Clear", document.querySelector("section[aria-label='Import log']")!).disabled).toBe(true);
    await act(async () => release(jsonResponse({ error: "down" }, 500)));
    await flush();
    expect(button("Clear", document.querySelector("section[aria-label='Import log']")!).disabled).toBe(false);
  });
});
