/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const shard = vi.hoisted(() => ({ upload: vi.fn(), send: vi.fn() }));

vi.mock("@debate-ai/research-evidence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@debate-ai/research-evidence")>();
  return {
    ...actual,
    createCardBatchSender: vi.fn(() => shard.send),
    uploadDebateCardShard: shard.upload,
  };
});

import { DebateCardParquetUpload } from "../../../src/components/data/DebateCardParquetUpload";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

const stats = {
  cards: 12000,
  caselists: 4,
  files: [
    { fileName: "shard-0.parquet", rowsImported: 5000, rowsSkipped: 12, lastImportedBy: "boss", lastImportedAt: 1_700_000_000 },
    { fileName: "shard-1.parquet", rowsImported: 7000, rowsSkipped: 0, lastImportedBy: "", lastImportedAt: 0 },
  ],
};

function pickFiles(files: File[] | null) {
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const progress = (over: Record<string, unknown> = {}) => ({ read: 10, imported: 10, duplicates: 0, skipped: 0, total: 20, ...over });

beforeAll(installDomShims);
beforeEach(() => {
  shard.upload.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DebateCardParquetUpload", () => {
  it("shows the library with per-file details, singular and plural", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: stats }]);
    mount(<DebateCardParquetUpload />);
    expect(bodyText()).toContain("loading…");
    await flush();
    expect(bodyText()).toContain(`${(12000).toLocaleString()} cards from 2 files, 4 caselists`);
    expect(bodyText()).toContain("12 skipped");
    expect(bodyText()).toContain("· boss");
    cleanup();

    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: { cards: 1, caselists: 1, files: [stats.files[1]] } }]);
    mount(<DebateCardParquetUpload />);
    await flush();
    expect(bodyText()).toContain("1 cards from 1 file, 1 caselists");
    expect(bodyText()).not.toContain("skipped");
  });

  it("reports a stats failure", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: {}, status: 500 }]);
    mount(<DebateCardParquetUpload />);
    await flush();
    expect(bodyText()).toContain("unavailable — Request failed: 500");
  });

  it("hides the library file list when the library is empty", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: { cards: 0, caselists: 0, files: [] } }]);
    mount(<DebateCardParquetUpload />);
    await flush();
    expect(bodyText()).toContain("0 cards from 0 files");
    expect(document.querySelector("li.flex-wrap")).toBeNull();
  });

  it("imports one file with progress and reads the shard through File.slice", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: stats }]);
    let sliced: ArrayBuffer | undefined;
    shard.upload.mockImplementationOnce(async (options: any) => {
      options.onProgress(progress({ read: 5, total: null }));
      sliced = await options.source.slice(1, 3);
      return { progress: progress({ read: 20, imported: 18, duplicates: 1, skipped: 1 }), failures: [{ rowIndex: 3, code: "NO_TAG", reason: "missing" }] };
    });
    mount(<DebateCardParquetUpload />);
    await flush();
    pickFiles([new File(["abcd"], "one.parquet")]);
    expect(bodyText()).toContain("Import 1 file");
    expect(bodyText()).not.toContain("Import 1 files");
    await clickAsync(button("Import 1 file"));
    expect(sliced!.byteLength).toBe(2);
    expect(bodyText()).toContain("one.parquet: 18 cards imported");
    expect(bodyText()).toContain("1 skipped row");
    expect(bodyText()).toContain("row 3: NO_TAG — missing");
    expect(document.querySelector<HTMLElement>("[role=progressbar] div")!.style.width).toBe("100%");
  });

  it("shows percent progress and a failure, then skips finished files on re-run", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: stats }]);
    let release!: () => void;
    shard.upload
      .mockImplementationOnce(async (options: any) => {
        options.onProgress(progress());
        await new Promise<void>((resolve) => (release = resolve));
        return { progress: progress({ read: 20, imported: 20 }), failures: [] };
      })
      .mockRejectedValueOnce(new Error("Corrupt footer"))
      .mockResolvedValueOnce({ progress: progress({ read: 20 }), failures: [] });
    mount(<DebateCardParquetUpload />);
    await flush();
    pickFiles([new File(["a"], "a.parquet"), new File(["b"], "b.parquet")]);
    await clickAsync(button("Import 2 files"));
    expect(bodyText()).toContain("10 imported · 10 rows read · 50%");
    expect(bodyText()).toContain("Importing…");
    expect(document.querySelector<HTMLInputElement>("input[type=file]")!.disabled).toBe(true);
    await act(async () => release());
    await flush();
    expect(bodyText()).toContain("Corrupt footer");
    expect(bodyText()).toContain("failed");

    await clickAsync(button("Import 2 files"));
    expect(shard.upload).toHaveBeenCalledTimes(3);
    expect(shard.upload.mock.calls[2][0].fileName).toBe("b.parquet");
  });

  it("stops after the current file and marks the rest cancelled", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: stats }]);
    let release!: () => void;
    shard.upload.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (release = resolve));
      return { progress: progress({ read: 20 }), failures: [] };
    });
    mount(<DebateCardParquetUpload />);
    await flush();
    pickFiles([new File(["a"], "a.parquet"), new File(["b"], "b.parquet")]);
    await clickAsync(button("Import 2 files"));
    await clickAsync(button("Stop"));
    await act(async () => release());
    await flush();
    expect(shard.upload).toHaveBeenCalledTimes(1);
    expect(bodyText().match(/cancelled/g)).toHaveLength(2);
  });

  it("ignores the import button with nothing picked and an empty selection", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/debate-cards", respond: stats }]);
    mount(<DebateCardParquetUpload />);
    await flush();
    expect(button("Import files").disabled).toBe(true);
    pickFiles(null);
    expect(button("Import files").disabled).toBe(true);
    expect(shard.upload).not.toHaveBeenCalled();
  });
});
