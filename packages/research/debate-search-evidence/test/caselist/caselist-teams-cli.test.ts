/**
 * @fileoverview The team-page scraper CLI: argument/format parsing, the cites
 * markdown, and each command (`caselists`, `teams`, `team`, `find`) against a
 * stubbed openCaselist client, including file output to a temp directory.
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const api = vi.hoisted(() => ({
  client: {
    caselists: vi.fn(),
    schools: vi.fn(),
    teams: vi.fn(),
  },
  createCaselistClient: vi.fn(),
  listCaselistTeams: vi.fn(),
  scrapeTeam: vi.fn(),
}));

vi.mock("../../src/caselist/caselist-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/caselist/caselist-api")>()),
  createCaselistClient: api.createCaselistClient,
  listCaselistTeams: api.listCaselistTeams,
  scrapeTeam: api.scrapeTeam,
}));

const { citesMarkdown, parseFormat, parseTeamsArgs, run } = await import("../../src/caselist/caselist-teams-cli");

const caselists = [
  { name: "hspf25", display_name: "HS PF 25", year: 2025, event: "pf", level: "hs", archived: true },
  { name: "hspf26", display_name: "HS PF 26", year: 2026, event: "pf", level: "hs", archived: false },
  { name: "hsld26", display_name: "HS LD 26", year: 2026, event: "ld", level: "hs", archived: false },
  { name: "ndtceda26", display_name: "NDT 26", year: 2026, event: "cx", level: "college", archived: false },
];

const page = (overrides: Record<string, unknown> = {}) => ({
  caselist: "ndtceda26",
  school: { name: "Michigan", display_name: "Michigan" },
  team: { team_id: 1, school_id: 1, name: "AlBa", display_name: "Michigan Al Ba" },
  rounds: [
    { round_id: 1, opensource: "a/b.docx" },
    { round_id: 2, opensource: null },
  ],
  cites: [
    { cite_id: 1, round_id: 1, title: "Spec K", cites: "  Cite text  ", side: "A", tournament: "Georgetown", round: "3", opponent: "Wake" },
    { cite_id: 2, round_id: 2, title: null, cites: null, side: null },
  ],
  files: [{ path: "a/b.docx", fileName: "b.docx", bytes: new Uint8Array([1, 2, 3]) }],
  fileErrors: [{ path: "x.docx", error: "boom" }],
  ...overrides,
});

let stdout: string;
let stderr: string[];
let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "caselist-teams-"));
  stdout = "";
  stderr = [];
  Object.values(api.client).forEach((fn) => fn.mockReset());
  api.createCaselistClient.mockReset().mockReturnValue(api.client);
  api.listCaselistTeams.mockReset().mockResolvedValue([]);
  api.scrapeTeam.mockReset().mockResolvedValue(page());
  api.client.caselists.mockResolvedValue(caselists);
  vi.spyOn(process.stdout, "write").mockImplementation(((chunk: string) => {
    stdout += chunk;
    return true;
  }) as never);
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void stderr.push(args.join(" ")));
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void (stdout += `${args.join(" ")}\n`));
  vi.stubEnv("OPENCASELIST_API_KEY", "env-token");
  vi.stubEnv("CASELIST_USERNAME", "");
  vi.stubEnv("CASELIST_PASSWORD", "");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(directory, { recursive: true, force: true });
});

describe("parseTeamsArgs", () => {
  it("splits command, positionals and flags", () => {
    expect(parseTeamsArgs(["team", "ndtceda26", "Michigan", "--files", "--out=./dir", "AlBa"])).toEqual({
      command: "team",
      positional: ["ndtceda26", "Michigan", "AlBa"],
      flags: { files: true, out: "./dir" },
    });
  });

  it("defaults to help and keeps '=' in values", () => {
    expect(parseTeamsArgs([]).command).toBe("help");
    expect(parseTeamsArgs(["x", "--school=A=B"]).flags.school).toBe("A=B");
  });
});

describe("parseFormat", () => {
  it.each([
    ["pf", { event: "pf" }],
    ["LD", { event: "ld" }],
    ["policy", { event: "policy" }],
    ["cx", { event: "policy" }],
    ["hspolicy", { event: "policy", level: "hs" }],
    ["ceda", { event: "policy", level: "college" }],
    ["ndt", { event: "policy", level: "college" }],
    ["ndtceda", { event: "policy", level: "college" }],
  ])("maps %s", (value, expected) => expect(parseFormat(value)).toEqual(expected));

  it("returns null for unknown or missing formats", () => {
    expect(parseFormat("tennis")).toBeNull();
    expect(parseFormat(undefined)).toBeNull();
  });
});

describe("citesMarkdown", () => {
  it("groups cites by side with round metadata, trimmed text and an Untitled fallback", () => {
    const md = citesMarkdown(page() as never, "cx");
    expect(md.startsWith("# Michigan Al Ba — ndtceda26\n")).toBe(true);
    expect(md).toContain("## Aff");
    expect(md).toContain("### Spec K\n_Georgetown | R3 | vs Wake_\n\nCite text\n");
    expect(md).toContain("## Other");
    expect(md).toContain("### Untitled");
    expect(md.endsWith("\n")).toBe(true);
    expect(md.endsWith("\n\n")).toBe(false);
  });

  it("labels sides Pro/Con for PF", () => {
    const md = citesMarkdown(page({ cites: [{ cite_id: 1, round_id: 1, title: "T", cites: "c", side: "N" }] }) as never, "pf");
    expect(md).toContain("## Con");
  });
});

describe("run", () => {
  it("prints usage for help and unknown commands", async () => {
    await run([]);
    await run(["bogus"]);
    expect(stdout.match(/Usage: scrape-caselist-teams/g)).toHaveLength(2);
  });

  it("lists caselists as tab-separated rows, honoring --archived and the token flag", async () => {
    await run(["caselists", "--archived", "--token=flag-token"]);
    expect(api.client.caselists).toHaveBeenCalledWith({ archived: true });
    expect(api.createCaselistClient).toHaveBeenCalledWith(expect.objectContaining({ token: "flag-token" }));
    expect(stdout.split("\n")[0]).toBe("hspf25\tpf\ths\t2025\tHS PF 25");
  });

  it("falls back to the environment token when no flag is given", async () => {
    await run(["caselists"]);
    expect(api.createCaselistClient).toHaveBeenCalledWith(expect.objectContaining({ token: "env-token" }));
  });

  it("writes output to a file when --out is given", async () => {
    const out = path.join(directory, "nested", "caselists.tsv");
    await run(["caselists", `--out=${out}`]);
    expect(await fs.readFile(out, "utf8")).toContain("hsld26\tld\ths\t2026");
    expect(stderr).toContain(`Wrote ${out}`);
    expect(stdout).toBe("");
  });

  it("lists teams of only the newest season per format, as JSON lines", async () => {
    api.listCaselistTeams.mockImplementation(async (_c, slug: string) => [{ caselist: slug, team: `t-${slug}` }]);
    await run(["teams"]);
    const slugs = api.listCaselistTeams.mock.calls.map((call) => call[1]).sort();
    expect(slugs).toEqual(["hsld26", "hspf26", "ndtceda26"]);
    expect(stdout.trim().split("\n").map((line) => JSON.parse(line).caselist).sort()).toEqual(slugs);
    expect(stderr).toContain("3 team pages");
    expect(stderr).toContain("Listing hspf26…");
  });

  it("restricts teams by --format and includes archived seasons with --archived", async () => {
    api.listCaselistTeams.mockResolvedValue([]);
    await run(["teams", "--format=pf", "--archived"]);
    expect(api.listCaselistTeams.mock.calls.map((c) => c[1])).toEqual(["hspf26", "hspf25"]);
  });

  it("uses explicit --caselist slugs and writes a JSON array to a .json file", async () => {
    api.listCaselistTeams.mockResolvedValue([{ team: "a" }]);
    const out = path.join(directory, "teams.json");
    await run(["teams", "--caselist=one,two", `--out=${out}`]);
    expect(api.client.caselists).not.toHaveBeenCalled();
    expect(JSON.parse(await fs.readFile(out, "utf8"))).toEqual([{ team: "a" }, { team: "a" }]);
  });

  it("requires caselist, school and team for the team command", async () => {
    await expect(run(["team", "ndtceda26", "Michigan"])).rejects.toThrow("Usage: scrape-caselist-teams");
  });

  it("scrapes a team and prints JSON with file paths when no --out is given", async () => {
    await run(["team", "ndtceda26", "Michigan", "AlBa", "--files"]);
    expect(api.scrapeTeam).toHaveBeenCalledWith(
      api.client,
      "ndtceda26",
      "Michigan",
      "AlBa",
      expect.objectContaining({ downloadFiles: true }),
    );
    const printed = JSON.parse(stdout);
    expect(printed.files).toEqual(["a/b.docx"]);
    expect(printed.team.name).toBe("AlBa");
    expect(stderr).toContain("Michigan Al Ba: 2 rounds, 2 cites, 1 open-source files");
  });

  it("does not download files unless --files is passed, and reports file progress", async () => {
    await run(["team", "ndtceda26", "Michigan", "AlBa"]);
    const options = api.scrapeTeam.mock.calls[0][4];
    expect(options.downloadFiles).toBe(false);
    options.onFile("b.docx", 1, 2);
    expect(stderr).toContain("  [1/2] b.docx");
  });

  it("writes team.json, cites.md and files, and lists download failures, with --out", async () => {
    const out = path.join(directory, "michigan");
    await run(["team", "ndtceda26", "Michigan", "AlBa", "--files", `--out=${out}`]);
    expect(JSON.parse(await fs.readFile(path.join(out, "team.json"), "utf8")).files).toEqual(["a/b.docx"]);
    expect(await fs.readFile(path.join(out, "cites.md"), "utf8")).toContain("## Aff");
    expect([...(await fs.readFile(path.join(out, "b.docx")))]).toEqual([1, 2, 3]);
    expect(stderr.some((line) => line.endsWith(`→ ${out}`))).toBe(true);
    expect(stderr).toContain("  ! x.docx: boom");
  });

  it("finds a ranked team, resolves its page, and scrapes it with the format's event", async () => {
    api.client.schools.mockResolvedValue([
      { school_id: 1, caselist_id: 1, name: "Harker", display_name: "Harker", state: "CA" },
    ]);
    api.client.teams.mockResolvedValue([
      { team_id: 5, school_id: 1, name: "JaSm", display_name: "Harker Jane Smith", debater1_last: "Smith" },
    ]);
    await run(["find", "--format=ld", "--school=Harker", "--team=Jane Smith"]);
    expect(api.client.teams).toHaveBeenCalledWith("hsld26", "Harker");
    expect(api.scrapeTeam).toHaveBeenCalledWith(api.client, "hsld26", "Harker", "JaSm", expect.any(Object));
    expect(JSON.parse(stdout).school.name).toBe("Harker");
  });

  it("skips caselists without the school or team and fails when nothing matches", async () => {
    api.client.schools.mockResolvedValueOnce([]).mockResolvedValue([
      { school_id: 1, caselist_id: 1, name: "Harker", display_name: "Harker", state: null },
    ]);
    api.client.teams.mockResolvedValue([]);
    await expect(run(["find", "--caselist=a,b", "--school=Harker", "--team=Jane Smith"])).rejects.toThrow(
      "No caselist team page found for Harker Jane Smith",
    );
    expect(api.scrapeTeam).not.toHaveBeenCalled();
  });

  it("requires --school and --team for find", async () => {
    await expect(run(["find", "--school=Harker"])).rejects.toThrow("Usage:");
    await expect(run(["find", "--team=x"])).rejects.toThrow("Usage:");
  });
});
