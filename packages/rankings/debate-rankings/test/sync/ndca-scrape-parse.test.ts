/**
 * @fileoverview The NDCA standings page parse, run through the real HTML
 * parser: ranks, school/team labels, points and the tournament list.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grabMock = vi.fn();
vi.mock("grab-url", () => ({ default: (...args: unknown[]) => grabMock(...args) }));

const { getTabroomCookie, scrapeNdca } = await import("../../src/sync/sync-rankings-ndca");

const row = (cells: { rank: string; school?: string; teams?: string; points: string; tournaments?: string[] }) => `
  <tr>
    <td>${cells.rank}</td>
    <td>${cells.school ? `<div class="full marno">${cells.school}</div>` : ""}${cells.teams ? `<div class="full marno">${cells.teams}</div>` : ""}</td>
    <td>${cells.points}</td>
    <td>${(cells.tournaments ?? []).map((t) => `<span class="fivesixth nowrap"> ${t} </span>`).join("")}</td>
  </tr>`;
const page = (rows: string) => `<table id="ndca"><tbody>${rows}</tbody></table>`;

beforeEach(() => {
  grabMock.mockReset();
  delete process.env.TABROOM_API_KEY;
});

describe("scrapeNdca rows", () => {
  it("builds entries with the school, teams, points and tournaments", async () => {
    grabMock.mockResolvedValue({
      data: page(
        row({ rank: "1", school: "Northwestern", teams: "Miles & Vellayappan", points: "42", tournaments: ["Kentucky", "Wake Forest", " "] }) +
          row({ rank: "T-2", school: "Harvard", points: "30" }),
      ),
    });
    const entries = await scrapeNdca();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      rank: 1,
      teamName: "Northwestern (Miles & Vellayappan)",
      tocScore: 42,
      students: "Northwestern",
      bids: 3 - 1,
    });
    expect(entries[0].details?.map((d) => [d.tournament, d.placementNormalized, d.score])).toEqual([
      ["Kentucky", "t1", 42],
      ["Wake Forest", "t2", 42],
    ]);
    expect(entries[1]).toMatchObject({ rank: "T-2", teamName: "Harvard", bids: 0, details: undefined });
  });

  it("labels a row without a school as unknown and skips short rows", async () => {
    grabMock.mockResolvedValue({
      data: page(row({ rank: "3", points: "7" }) + "<tr><td>only</td><td>two</td></tr>"),
    });
    const entries = await scrapeNdca();
    expect(entries).toHaveLength(1);
    expect(entries[0].teamName).toBe("Unknown School");
  });

  it("returns [] for an empty body, a non-string body, or a page without the table", async () => {
    grabMock.mockResolvedValueOnce({ data: "" });
    expect(await scrapeNdca()).toEqual([]);
    grabMock.mockResolvedValueOnce({ data: { not: "html" } });
    expect(await scrapeNdca()).toEqual([]);
    grabMock.mockResolvedValueOnce({ data: "<table id='other'></table>" });
    expect(await scrapeNdca()).toEqual([]);
  });
});

describe("getTabroomCookie", () => {
  it("is empty without a key", () => {
    expect(getTabroomCookie()).toBe("");
    process.env.TABROOM_API_KEY = "   ";
    expect(getTabroomCookie()).toBe("");
  });

  it("encodes a raw token once and does not double-encode an encoded one", () => {
    process.env.TABROOM_API_KEY = "$6$abc";
    expect(getTabroomCookie()).toBe("TabroomToken=%246%24abc");
    process.env.TABROOM_API_KEY = "%246%24abc";
    expect(getTabroomCookie()).toBe("TabroomToken=%246%24abc");
  });

  it("treats a stray percent sign as part of a raw token", () => {
    process.env.TABROOM_API_KEY = "100%zz";
    expect(getTabroomCookie()).toBe("TabroomToken=100%25zz");
  });
});
