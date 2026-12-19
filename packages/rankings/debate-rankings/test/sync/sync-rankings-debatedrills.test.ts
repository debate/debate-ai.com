import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grabMock = vi.fn();
vi.mock("grab-url", () => ({ default: (...args: unknown[]) => grabMock(...args) }));

const { getDatasets, scrapeAll, scrapeDivision } = await import("../../src/sync/sync-rankings-debatedrills");

const cfg = { division: "VPF", url: "https://example.test/a.csv", fallbackUrl: "https://example.test/b.csv" };

describe("getDatasets", () => {
  it("derives the academic year from the ending year", () => {
    const sets = getDatasets("2026");
    expect(sets).toHaveLength(2);
    expect(sets[0].url).toContain("/2025-2026/PF/PFRankings.csv");
    expect(sets[0].fallbackUrl).toContain("/2025-2026/PF/Rankings.csv");
    expect(sets[1].url).toContain("/2025-2026/LD/LDRankings.csv");
  });
});

describe("scrapeDivision", () => {
  beforeEach(() => {
    grabMock.mockReset();
  });

  it("parses ranks, rounds Elo and normalizes full-name school labels", async () => {
    grabMock.mockResolvedValue({
      data: [
        "Rank,School,Name,Elo",
        "1,Campbell Hall Jared Bart & Alexandra Kosloff,x,1650.6",
        "2,Westlake Jane Doe & John Smith,x,1500.2",
        "3,National Debate Club,x,1400",
        "4,Strake Stratton & Murthy,x,1300",
        "n/a,Plain School,x,oops",
        "",
      ].join("\r\n"),
    });
    const entries = await scrapeDivision(cfg);
    expect(entries).toEqual([
      { rank: 1, teamName: "Campbell Hall BK", debateElo: 1651, eloRank: 1 },
      { rank: 2, teamName: "Westlake DS", debateElo: 1500, eloRank: 2 },
      { rank: 3, teamName: "National Debate Club (NDC)", debateElo: 1400, eloRank: 3 },
      { rank: 4, teamName: "Strake Jesuit MS", debateElo: 1300, eloRank: 4 },
      { rank: "n/a", teamName: "Plain School", debateElo: "oops", eloRank: "n/a" },
    ]);
  });

  it("handles quoted commas and skips short rows", async () => {
    grabMock.mockResolvedValue({ data: 'Rank,School,Name,Elo\n1,"Smith, Jones & Co",x,1200\nshort,row' });
    const entries = await scrapeDivision(cfg);
    expect(entries).toHaveLength(1);
    expect(entries[0].teamName).toBe("Smith, Jones & Co");
  });

  it("falls back to the secondary URL when the first fails", async () => {
    grabMock.mockResolvedValueOnce({ error: "404" });
    grabMock.mockResolvedValueOnce({ data: "h\n1,S,n,1000" });
    const entries = await scrapeDivision(cfg);
    expect(grabMock.mock.calls[1][0]).toBe(cfg.fallbackUrl);
    expect(entries).toHaveLength(1);
  });

  it("reads Blob and Buffer bodies", async () => {
    grabMock.mockResolvedValueOnce({ data: new Blob(["h\n1,S,n,1000"]) });
    expect(await scrapeDivision(cfg)).toHaveLength(1);
    grabMock.mockResolvedValueOnce({ data: Buffer.from("h\n1,S,n,1000") });
    expect(await scrapeDivision(cfg)).toHaveLength(1);
  });

  it("returns [] for a missing, non-string or header-only body", async () => {
    grabMock.mockResolvedValueOnce({ error: "x" });
    expect(await scrapeDivision({ division: "VPF", url: "u" })).toEqual([]);
    grabMock.mockResolvedValueOnce({ data: 42 });
    expect(await scrapeDivision(cfg)).toEqual([]);
    grabMock.mockResolvedValueOnce({ data: "Rank,School,Name,Elo\n" });
    expect(await scrapeDivision(cfg)).toEqual([]);
  });

  it("propagates request exceptions", async () => {
    grabMock.mockImplementation(() => {
      throw new Error("network down");
    });
    await expect(scrapeDivision(cfg)).rejects.toThrow("network down");
  });
});

describe("scrapeAll", () => {
  beforeEach(() => {
    grabMock.mockReset();
  });

  it("skips a division whose scrape throws", async () => {
    grabMock.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    grabMock.mockResolvedValue({ data: "h\n1,S,n,1000" });
    const all = await scrapeAll("2026");
    expect(all).toHaveLength(1);
  });
});
