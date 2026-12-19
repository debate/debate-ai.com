/**
 * @fileoverview `download-caselist`'s `runDownload` and `runGrabUrl`: the empty
 * caselist error, flag-driven and prompted selection, dry runs, the download
 * loop, and `grab-url` spawning and exit handling, with the downloads lookup,
 * readline and child_process stubbed.
 */
import { EventEmitter } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const h = vi.hoisted(() => ({
  fetchDownloads: vi.fn(),
  question: vi.fn(),
  close: vi.fn(),
  spawn: vi.fn(),
}));

vi.mock("../../src/caselist/caselist-sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-sync")>()),
  fetchCaselistDownloads: h.fetchDownloads,
}));
vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question: h.question, close: h.close }),
}));
vi.mock("node:child_process", () => ({ spawn: h.spawn }));

const { runDownload, runGrabUrl } = await import("../../src/caselist/caselist-download-cli");
const { parseDownloadsHtml } = await import("../../src/caselist/downloads-page-parser");
const { HSPOLICY_DOWNLOADS_HTML } = await import("./caselist-downloads-fixture");

const downloads = parseDownloadsHtml(HSPOLICY_DOWNLOADS_HTML, "hspolicy26");

let out: string;
let logs: string[];
let answers: string[];

function grabUrlExits(code: number | "error") {
  h.spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => (code === "error" ? child.emit("error", new Error("spawn failed")) : child.emit("close", code)));
    return child;
  });
}

beforeEach(async () => {
  out = await fs.mkdtemp(path.join(os.tmpdir(), "caselist-dl-"));
  logs = [];
  answers = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  h.fetchDownloads.mockReset().mockResolvedValue(downloads);
  h.question.mockReset().mockImplementation(async () => answers.shift() ?? "");
  h.close.mockReset();
  h.spawn.mockReset();
  grabUrlExits(0);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(out, { recursive: true, force: true });
});

const text = () => logs.join("\n");

describe("runDownload", () => {
  it("fails with the discovery notes when the caselist has no archives", async () => {
    h.fetchDownloads.mockResolvedValue({ ...downloads, all: null, weekly: [], notes: ["login required"] });
    await expect(runDownload(["--caselist=hspolicy26"])).rejects.toThrow(
      "No ZIP archives found for hspolicy26.\n  · login required",
    );
  });

  it("downloads the all-files archive chosen by flag into --out", async () => {
    const target = path.join(out, "nested");
    const chosen = await runDownload(["--caselist=hspolicy26", "--select=a", `--out=${target}`]);
    expect(chosen.map((a) => a.fileName)).toEqual(["hspolicy26-all-2026-09-08.zip"]);
    expect(h.spawn).toHaveBeenCalledTimes(1);
    const [exe, args] = h.spawn.mock.calls[0];
    expect(exe).toBe(process.execPath);
    expect(args.slice(1)).toEqual([chosen[0].url, "-o", path.join(target, chosen[0].fileName)]);
    expect((await fs.stat(target)).isDirectory()).toBe(true);
    expect(text()).toContain("Downloading 1 ZIP file(s):");
    expect(text()).toContain(`Done. Saved to ${target}`);
  });

  it("downloads a date range of weekly archives in order", async () => {
    const chosen = await runDownload(["--from=2026-08-18", "--to=2026-09-01", `--out=${out}`]);
    expect(chosen).toHaveLength(3);
    expect(h.spawn).toHaveBeenCalledTimes(3);
  });

  it("lists what it would fetch under --dry-run without spawning", async () => {
    const chosen = await runDownload(["--select=w", "--dry-run", `--out=${out}`]);
    expect(chosen).toHaveLength(5);
    expect(text()).toContain("Would download 5 ZIP file(s):");
    expect(text()).toContain("- hspolicy26-weekly-2026-09-08.zip");
    expect(h.spawn).not.toHaveBeenCalled();
  });

  it("fails when the selection matches no archives", async () => {
    await expect(runDownload(["--from=2030-01-01", "--dry-run"])).rejects.toThrow("No archives matched that selection.");
  });

  it("prompts with a menu, then asks for a date range when R is chosen", async () => {
    answers = ["r", " 2026-08-18 ", ""];
    const chosen = await runDownload(["--dry-run"]);
    expect(text()).toContain("A. Latest all-files archive: hspolicy26-all-2026-09-08.zip");
    expect(text()).toContain("W. Download every weekly archive");
    expect(text()).toContain("1. 2026-09-08 — hspolicy26-weekly-2026-09-08.zip");
    expect(h.question).toHaveBeenCalledTimes(3);
    expect(chosen.map((a) => a.fileName)).toEqual([
      "hspolicy26-weekly-2026-09-08.zip",
      "hspolicy26-weekly-2026-09-01.zip",
      "hspolicy26-weekly-2026-08-25.zip",
      "hspolicy26-weekly-2026-08-18.zip",
    ]);
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it("omits the all-files line when the caselist has none, and picks by list number", async () => {
    h.fetchDownloads.mockResolvedValue({ ...downloads, all: null });
    answers = ["2"];
    const chosen = await runDownload(["--dry-run"]);
    expect(text()).not.toContain("A. Latest all-files archive");
    expect(chosen.map((a) => a.fileName)).toEqual(["hspolicy26-weekly-2026-09-01.zip"]);
  });

  it("rejects an invalid menu answer and still closes the prompt", async () => {
    answers = ["nonsense"];
    await expect(runDownload(["--dry-run"])).rejects.toThrow("Invalid selection.");
    expect(h.close).toHaveBeenCalledTimes(1);
  });
});

describe("runGrabUrl", () => {
  const archive = downloads.weekly[0];

  it("resolves when grab-url exits cleanly", async () => {
    await expect(runGrabUrl(archive, out)).resolves.toBeUndefined();
    expect(h.spawn).toHaveBeenCalledWith(process.execPath, expect.any(Array), { stdio: "inherit" });
  });

  it("rejects with the file name and exit code on failure", async () => {
    grabUrlExits(3);
    await expect(runGrabUrl(archive, out)).rejects.toThrow(`grab-url failed on ${archive.fileName} with exit code 3`);
  });

  it("rejects when the process cannot be spawned", async () => {
    grabUrlExits("error");
    await expect(runGrabUrl(archive, out)).rejects.toThrow("spawn failed");
  });
});
