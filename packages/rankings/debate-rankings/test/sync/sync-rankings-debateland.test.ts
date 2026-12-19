import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grabMock = vi.fn();
vi.mock("grab-url", () => ({ default: (...args: unknown[]) => grabMock(...args) }));

const { getDatasets, scrapeAll, scrapeDivision } = await import("../../src/sync/sync-rankings-debateland");

const table = (rows: string[]) => `<table><tbody>${rows.join("")}</tbody></table>`;
const row = (cells: string[]) => `<tr class="group">${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;

describe("getDatasets", () => {
  it("builds one leaderboard URL per division for the given season", () => {
    const sets = getDatasets("2025");
    expect(sets.map((s) => s.division)).toEqual(["VPF", "VLD"]);
    expect(sets[0].url).toContain("2025-national-varsity-public-forum/leaderboard");
    expect(sets[1].url).toContain("2025-national-varsity-lincoln-douglas/leaderboard");
  });

  it("defaults to the 2026 season", () => {
    expect(getDatasets()[0].url).toContain("2026-");
  });
});

describe("scrapeDivision", () => {
  beforeEach(() => {
    grabMock.mockReset();
  });
  const cfg = { division: "VPF", url: "https://example.test/lb" };

  it("parses '#rank team' cells, strips bid suffixes and types the values", async () => {
    grabMock.mockResolvedValue({
      data: table([
        row(["#1 Strake Jesuit AB TOC Bid", "1500.5", "75%", "3-1", "--"]),
        row(["2 Lexington CD", "1400"]),
      ]),
    });
    const entries = await scrapeDivision(cfg);
    expect(entries).toEqual([
      { rank: 1, teamSchool: "Strake Jesuit AB", division: "VPF", values: [1500.5, "75%", "3-1"] },
      { rank: 2, teamSchool: "Lexington CD", division: "VPF", values: [1400] },
    ]);
  });

  it("strips a TOC suffix glued to the team name", async () => {
    grabMock.mockResolvedValue({ data: table([row(["#3 Westlake JKTOC", "10"])]) });
    expect((await scrapeDivision(cfg))[0].teamSchool).toBe("Westlake JK");
  });

  it("keeps a non-numeric rank cell as the team name with an unknown-team fallback", async () => {
    grabMock.mockResolvedValue({ data: table([row(["Unranked Prep", "5"]), row(["", "6"])]) });
    const entries = await scrapeDivision(cfg);
    expect(entries[0]).toMatchObject({ rank: "", teamSchool: "Unranked Prep" });
    expect(entries[1]).toMatchObject({ rank: "", teamSchool: "Unknown Team" });
  });

  it("drops rows with no cells or no values", async () => {
    grabMock.mockResolvedValue({ data: table(['<tr class="group"></tr>', row(["#4 Nobody", "--"])]) });
    expect(await scrapeDivision(cfg)).toEqual([]);
  });

  it("returns nothing when the request fails or returns no body", async () => {
    grabMock.mockResolvedValueOnce({ error: "500" });
    expect(await scrapeDivision(cfg)).toEqual([]);
    grabMock.mockResolvedValueOnce({ data: "" });
    expect(await scrapeDivision(cfg)).toEqual([]);
  });
});

describe("scrapeAll", () => {
  beforeEach(() => {
    grabMock.mockReset();
  });

  it("concatenates every division", async () => {
    grabMock.mockResolvedValue({ data: table([row(["#1 Team A", "9"])]) });
    const all = await scrapeAll("2026");
    expect(all.map((e) => e.division)).toEqual(["VPF", "VLD"]);
  });

  it("keeps the other division when one throws", async () => {
    grabMock.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    grabMock.mockResolvedValueOnce({ data: table([row(["#1 Team A", "9"])]) });
    const all = await scrapeAll();
    expect(all).toHaveLength(1);
    expect(all[0].division).toBe("VLD");
  });
});
