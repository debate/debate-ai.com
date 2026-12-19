/**
 * @fileoverview `caselist-grab-cli`'s `run`: menu prompts vs flags, listing,
 * every selection mode, validation errors, and the download path (the
 * `grab-url` CLI, its exit-code handling, and the streamed-fetch fallback),
 * with discovery, readline and child_process stubbed and a real temp dir.
 */
import { EventEmitter } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const h = vi.hoisted(() => ({
  answers: [] as string[],
  question: vi.fn(),
  close: vi.fn(),
  spawn: vi.fn(),
  discover: vi.fn(),
}));

vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question: h.question, close: h.close }),
}));
vi.mock("node:child_process", () => ({ spawn: h.spawn }));
vi.mock("../../src/caselist/caselist-discovery", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-discovery")>()),
  discoverCaselistArchives: h.discover,
}));

const { run } = await import("../../src/caselist/caselist-grab-cli");

const archive = (name: string, date: string | null, kind = "all") => ({
  url: `https://files.test/${name}`,
  fileName: name,
  date,
  kind,
  family: name.replace(/-\d{4}-\d{2}-\d{2}\.zip$/, ""),
  sourcePage: "https://opencaselist.com/hspf26/downloads",
});

const A_OLD = archive("hspf26-all-2026-01-01.zip", "2026-01-01");
const A_NEW = archive("hspf26-all-2026-02-01.zip", "2026-02-01");
const W_NEW = archive("hspf26-weekly-2026-02-08.zip", "2026-02-08", "weekly");

let out: string;
let logs: string[];

function grabUrlExits(code: number | "error") {
  h.spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => (code === "error" ? child.emit("error", new Error("ENOENT")) : child.emit("close", code)));
    return child;
  });
}

beforeEach(async () => {
  out = await fs.mkdtemp(path.join(os.tmpdir(), "caselist-grab-"));
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void logs.push(args.join(" ")));
  h.question.mockReset().mockImplementation(async () => h.answers.shift() ?? "");
  h.close.mockReset();
  h.answers = [];
  h.spawn.mockReset();
  grabUrlExits(0);
  h.discover.mockReset().mockResolvedValue({ archives: [W_NEW, A_NEW, A_OLD], notes: ["page skipped"], pages: ["p1", "p2"] });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await fs.rm(out, { recursive: true, force: true });
});

const text = () => logs.join("\n");

describe("run with flags", () => {
  it("lists what was found without downloading and closes the prompt", async () => {
    const found = await run(["--caselist=hspf26", "--style=5s", "--list", "--max-pages=7"]);
    expect(found).toEqual([W_NEW, A_NEW, A_OLD]);
    expect(h.discover).toHaveBeenCalledWith("hspf26", "5s", { maxPages: 7 });
    expect(text()).toContain("Scanning hspf26 (5s)");
    expect(text()).toContain("· page skipped");
    expect(text()).toContain("Found 3 ZIP archive(s) across 2 page(s).");
    expect(text()).toContain("[weekly] 2026-02-08 — hspf26-weekly-2026-02-08.zip");
    expect(h.spawn).not.toHaveBeenCalled();
    expect(h.question).not.toHaveBeenCalled();
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it("downloads the latest of each family through grab-url", async () => {
    const selected = await run(["--caselist=hspf26", "--style=all", "--select=latest", `--out=${out}`]);
    expect(selected.map((a) => a.fileName).sort()).toEqual([A_NEW.fileName, W_NEW.fileName]);
    expect(h.spawn).toHaveBeenCalledTimes(2);
    expect(h.spawn).toHaveBeenCalledWith(
      "npx",
      ["--no-install", "grab-url", expect.stringContaining("https://files.test/")],
      expect.objectContaining({ cwd: path.resolve(out) }),
    );
    expect(text()).toContain("Downloading 2 ZIP(s)");
    expect(text()).toContain("Complete.");
  });

  it("downloads only the newest ZIP with --select=newest", async () => {
    const selected = await run(["--caselist=hspf26", "--style=5s", "--select=newest", `--out=${out}`]);
    expect(selected).toEqual([W_NEW]);
  });

  it("downloads everything with --select=all", async () => {
    const selected = await run(["--caselist=hspf26", "--style=5s", "--select=all", `--out=${out}`]);
    expect(selected).toHaveLength(3);
  });

  it("honors --pick indexes into the newest-first list and skips out-of-range ones", async () => {
    const selected = await run(["--caselist=hspf26", "--style=5s", "--select=pick", "--pick=3,1,3,99", `--out=${out}`]);
    expect(selected).toEqual([A_OLD, W_NEW]);
  });

  it("fails when discovery finds nothing", async () => {
    h.discover.mockResolvedValue({ archives: [], notes: [], pages: [] });
    await expect(run(["--caselist=hspf26", "--style=5s"])).rejects.toThrow("No ZIP archives were found.");
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it("fails when the picks select nothing", async () => {
    await expect(run(["--caselist=hspf26", "--style=5s", "--select=pick", "--pick=42", `--out=${out}`])).rejects.toThrow(
      "No valid archives were selected.",
    );
  });
});

describe("run with prompts", () => {
  it("asks for caselist, style, selection and picks", async () => {
    h.answers = ["1", "1", "4", "2, 1"];
    const selected = await run([`--out=${out}`]);
    expect(h.question.mock.calls.map((call) => call[0])).toEqual([
      "\nSelection: ",
      "\nSelection: ",
      "\nSelection: ",
      "\nEnter comma-separated numbers, such as 1,3,7: ",
    ]);
    expect(selected).toEqual([A_NEW, W_NEW]);
    expect(text()).toContain("1. ");
    expect(text()).toContain("Latest archive of each family (2 ZIPs)");
    expect(text()).toContain("Every discovered ZIP (3 ZIPs)");
  });

  it("rejects an invalid menu choice", async () => {
    h.answers = ["99"];
    await expect(run([])).rejects.toThrow("Invalid selection.");
    expect(h.close).toHaveBeenCalledTimes(1);
  });

  it("uses a given slug but still prompts for the selection", async () => {
    h.answers = ["2"];
    const selected = await run(["--caselist=hspf26", "--style=5s", `--out=${out}`]);
    expect(selected).toEqual([W_NEW]);
    expect(h.question).toHaveBeenCalledTimes(1);
  });
});

describe("download fallback", () => {
  const body = () => new Response(new Blob(["zip-bytes"]), { status: 200 });

  it("streams via fetch when grab-url cannot be started", async () => {
    grabUrlExits("error");
    const fetchMock = vi.fn(async () => body());
    vi.stubGlobal("fetch", fetchMock);
    await run(["--caselist=hspf26", "--style=5s", "--select=newest", `--out=${out}`]);
    expect(fetchMock).toHaveBeenCalledWith(W_NEW.url);
    expect(await fs.readFile(path.join(out, W_NEW.fileName), "utf8")).toBe("zip-bytes");
  });

  it("streams via fetch when grab-url is not installed (exit 127)", async () => {
    grabUrlExits(127);
    vi.stubGlobal("fetch", vi.fn(async () => body()));
    await run(["--caselist=hspf26", "--style=5s", "--select=newest", `--out=${out}`]);
    expect(await fs.readFile(path.join(out, W_NEW.fileName), "utf8")).toBe("zip-bytes");
  });

  it("fails when grab-url exits with another error code", async () => {
    grabUrlExits(2);
    await expect(run(["--caselist=hspf26", "--style=5s", "--select=newest", `--out=${out}`])).rejects.toThrow(
      "grab-url exited with code 2",
    );
  });

  it("fails with the HTTP status when the fallback fetch is refused", async () => {
    grabUrlExits(127);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 403, statusText: "Forbidden" })));
    await expect(run(["--caselist=hspf26", "--style=5s", "--select=newest", `--out=${out}`])).rejects.toThrow(
      `${W_NEW.fileName}: 403 Forbidden`,
    );
  });
});
