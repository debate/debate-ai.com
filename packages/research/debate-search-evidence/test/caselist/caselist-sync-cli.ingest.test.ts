/**
 * @fileoverview `caselist-sync-cli`'s `--ingest` path: downloading and loading
 * pending archives, per-archive failure isolation, the manifest's `synced` and
 * `lastIngest` bookkeeping, SQL seed output and local-database apply, with the
 * network, unzip and database layers stubbed.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const h = vi.hoisted(() => ({
  fetchDownloads: vi.fn(),
  downloadArchive: vi.fn(),
  loadArchive: vi.fn(),
  seedStatements: vi.fn(),
  execute: vi.fn(),
  close: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("../../src/caselist/caselist-sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-sync")>()),
  fetchCaselistDownloads: h.fetchDownloads,
  downloadArchive: h.downloadArchive,
}));
vi.mock("../../src/caselist/caselist-archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-archive")>()),
  loadCaselistArchive: h.loadArchive,
}));
vi.mock("../../src/caselist/caselist-document-sql", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-document-sql")>()),
  buildCaselistDocumentSeedStatements: h.seedStatements,
}));
vi.mock("@libsql/client", () => ({ createClient: h.createClient }));

const { run } = await import("../../src/caselist/caselist-sync-cli");

const archive = (name: string) => ({
  url: `https://files.test/${name}`,
  fileName: name,
  date: name.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null,
  kind: "weekly",
  family: "hspolicy26-weekly",
});
const ALL = archive("hspolicy26-all-2026-01-06.zip");
const WEEK1 = archive("hspolicy26-weekly-2026-01-13.zip");
const WEEK2 = archive("hspolicy26-weekly-2026-01-20.zip");

const downloads = (slug = "hspolicy26", patch: Record<string, unknown> = {}) => ({
  slug,
  label: "HS Policy",
  pageUrl: `https://opencaselist.com/${slug}/downloads`,
  source: "api",
  fetchedAt: "2026-01-21T00:00:00.000Z",
  all: ALL,
  weekly: [WEEK1, WEEK2],
  notes: ["a note"],
  ...patch,
});

let directory: string;
let manifestPath: string;
let logs: string[];
let originalExitCode: typeof process.exitCode;

const manifest = async () => JSON.parse(await fs.readFile(manifestPath, "utf8"));
const text = () => logs.join("\n");

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "caselist-ingest-"));
  manifestPath = path.join(directory, "manifest.json");
  logs = [];
  originalExitCode = process.exitCode;
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  Object.values(h).forEach((fn) => fn.mockReset());
  h.fetchDownloads.mockResolvedValue(downloads());
  h.downloadArchive.mockResolvedValue({ bytes: new Uint8Array([1]) });
  h.loadArchive.mockResolvedValue({ documents: [{ id: "d" }], failures: [], entryCount: 3, importedCount: 3 });
  h.seedStatements.mockReturnValue(["INSERT 1", "INSERT 2"]);
  h.execute.mockResolvedValue(undefined);
  h.createClient.mockReturnValue({ execute: h.execute, close: h.close });
});

afterEach(async () => {
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
  await fs.rm(directory, { recursive: true, force: true });
});

describe("run --ingest", () => {
  it("reports pending archives but ingests nothing without --ingest", async () => {
    await run(["--caselist=hspolicy26", `--out=${manifestPath}`]);
    expect(text()).toContain("HS Policy — 3 archive(s) via api");
    expect(text()).toContain("· a note");
    expect(text()).toContain("3 archive(s) not yet ingested");
    expect(h.downloadArchive).not.toHaveBeenCalled();
  });

  it("downloads and loads each pending archive, then records synced and lastIngest", async () => {
    const result = await run(["--caselist=hspolicy26", "--ingest", "--cards", "--limit=5", `--out=${manifestPath}`]);
    expect(h.downloadArchive).toHaveBeenCalledTimes(3);
    expect(h.loadArchive).toHaveBeenCalledWith(expect.any(Uint8Array), { slug: "hspolicy26", limit: 5, parseCards: true });
    expect(text()).toContain("downloading hspolicy26-all-2026-01-06.zip…");
    expect(text()).toContain("hspolicy26-all-2026-01-06.zip: 3/3 document(s), 0 failed");
    const entry = (await manifest()).caselists.hspolicy26;
    expect(entry.synced).toEqual([ALL.url, WEEK1.url, WEEK2.url].sort());
    expect(entry.lastIngest).toMatchObject({ archives: 3, documents: 9, failures: 0 });
    expect(result.caselists.hspolicy26.lastIngest?.archives).toBe(3);
  });

  it("prints at most five failures per archive", async () => {
    h.loadArchive.mockResolvedValue({
      documents: [],
      failures: Array.from({ length: 7 }, (_, i) => ({ path: `f${i}.docx`, reason: "bad" })),
      entryCount: 7,
      importedCount: 0,
    });
    await run(["--caselist=hspolicy26", "--ingest", `--out=${manifestPath}`]);
    const shown = logs.filter((line) => line.includes("! f"));
    expect(shown).toHaveLength(15);
    expect(text()).toContain("! f0.docx: bad");
    expect(text()).not.toContain("! f5.docx");
    expect((await manifest()).caselists.hspolicy26.lastIngest.failures).toBe(21);
  });

  it("skips a failed archive without marking it synced so the next run retries it", async () => {
    h.downloadArchive.mockImplementation(async (a: { fileName: string }) => {
      if (a.fileName === WEEK1.fileName) throw new Error("HTTP 500");
      return { bytes: new Uint8Array([1]) };
    });
    await run(["--caselist=hspolicy26", "--ingest", `--out=${manifestPath}`]);
    expect(text()).toContain(`! ${WEEK1.fileName}: HTTP 500`);
    const entry = (await manifest()).caselists.hspolicy26;
    expect(entry.synced).toEqual([ALL.url, WEEK2.url].sort());
    expect(entry.lastIngest.archives).toBe(2);
  });

  it("does not ingest what an earlier run already synced and says so", async () => {
    await fs.writeFile(
      manifestPath,
      JSON.stringify({ updatedAt: "x", caselists: { hspolicy26: { slug: "hspolicy26", synced: [ALL.url, WEEK1.url, WEEK2.url] } } }),
    );
    await run(["--caselist=hspolicy26", "--ingest", `--out=${manifestPath}`]);
    expect(text()).toContain("nothing new to ingest");
    expect(h.downloadArchive).not.toHaveBeenCalled();
    expect((await manifest()).caselists.hspolicy26.lastIngest).toBeUndefined();
  });

  it("does not ingest under --dry-run", async () => {
    await run(["--caselist=hspolicy26", "--ingest", "--dry-run", `--out=${manifestPath}`]);
    expect(h.downloadArchive).not.toHaveBeenCalled();
    expect(text()).toContain("--dry-run: manifest not written");
  });

  it("flags an unknown caselist slug and moves on without recording it", async () => {
    h.fetchDownloads.mockResolvedValue(downloads("nope99"));
    await run(["--caselist=nope99", "--ingest", `--out=${manifestPath}`]);
    expect(text()).toContain("! Unknown caselist slug: nope99");
    expect((await manifest()).caselists.nope99).toBeUndefined();
  });

  it("writes a SQL seed file from the loaded documents, dated from the archive name", async () => {
    const sqlPath = path.join(directory, "out", "seed.sql");
    await run(["--caselist=hspolicy26", "--ingest", `--sql-output=${sqlPath}`, `--out=${manifestPath}`]);
    expect(h.seedStatements).toHaveBeenCalledTimes(3);
    expect(h.seedStatements.mock.calls.map((call) => call[2]).sort()).toEqual(["2026-01-06", "2026-01-13", "2026-01-20"]);
    expect(h.seedStatements.mock.calls[0][3]).toEqual(expect.any(Number));
    const sql = await fs.readFile(sqlPath, "utf8");
    expect(sql.startsWith("INSERT 1;\n\nINSERT 2;")).toBe(true);
    expect(sql.endsWith(";\n")).toBe(true);
    expect(text()).toContain("wrote 6 statements");
  });

  it("does not build SQL for archives with no documents", async () => {
    h.loadArchive.mockResolvedValue({ documents: [], failures: [], entryCount: 0, importedCount: 0 });
    const sqlPath = path.join(directory, "seed.sql");
    await run(["--caselist=hspolicy26", "--ingest", `--sql-output=${sqlPath}`, `--out=${manifestPath}`]);
    expect(h.seedStatements).not.toHaveBeenCalled();
    await expect(fs.readFile(sqlPath, "utf8")).rejects.toThrow();
  });

  it("applies statements to the local database and closes the client", async () => {
    vi.stubEnv("DATABASE_URL", "file:/tmp/test.sqlite");
    await run(["--caselist=hspolicy26", "--ingest", "--apply-local", `--out=${manifestPath}`]);
    expect(h.createClient).toHaveBeenCalledWith(expect.objectContaining({ url: "file:/tmp/test.sqlite" }));
    expect(h.execute).toHaveBeenCalledTimes(6);
    expect(h.close).toHaveBeenCalledTimes(1);
    expect(text()).toContain("applied to the local SQLite database");
    vi.unstubAllEnvs();
  });

  it("falls back to the package's local sqlite file when DATABASE_URL is unset", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await run(["--caselist=hspolicy26", "--ingest", "--apply-local", `--out=${manifestPath}`]);
    expect(h.createClient.mock.calls[0][0].url).toMatch(/^file:.*data[\\/]db\.sqlite$/);
    vi.unstubAllEnvs();
  });

  it("reports a failed local apply, sets a non-zero exit code, and still writes the manifest", async () => {
    h.execute.mockRejectedValue(new Error("db locked"));
    await run(["--caselist=hspolicy26", "--ingest", "--apply-local", `--out=${manifestPath}`]);
    expect(text()).toContain("local apply failed");
    expect(process.exitCode).toBe(1);
    expect((await manifest()).caselists.hspolicy26.slug).toBe("hspolicy26");
  });
});
