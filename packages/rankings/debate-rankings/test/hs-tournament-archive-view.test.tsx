// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  HsArchiveExplorer,
  HsArchiveTeamView,
  groupHsArchiveTeams,
  hsArchiveSchoolKey,
  matchHsArchiveSchools,
  resetHsArchiveCacheForTests,
  type HsArchiveLine,
} from "../src/leaderboard/profile/HsTournamentArchive";
import { click, mount, type, type Mounted } from "./helpers/mount";

const line = (over: Partial<HsArchiveLine>): HsArchiveLine => ({
  tournamentId: "2015-varsity-cougar",
  year: 2015,
  division: "Varsity",
  tournament: "Cougar Classic",
  school: "Westminster",
  schoolKey: "westminster",
  code: "CK",
  debaters: "Colesy Cotter & Alex Kong",
  handle: "westminster-cotter-kong",
  wins: 5,
  losses: 1,
  seed: 5,
  teams: 60,
  elim: "Finalist",
  speakers: [{ name: "Alex Kong", rank: 5 }],
  ...over,
});

describe("HS tournament archive views", () => {
  let mounted: Mounted | null = null;
  afterEach(async () => {
    await mounted?.unmount();
    mounted = null;
    resetHsArchiveCacheForTests();
    vi.unstubAllGlobals();
  });

  it("keys schools the way the archive does", () => {
    expect(hsArchiveSchoolKey("Glenbrook North (IL)")).toBe("glenbrook-north");
    expect(hsArchiveSchoolKey("Westminster Schools")).toBe("westminster");
  });

  it("shows an archive-only team's tournaments one line each", async () => {
    mounted = await mount(
      <HsArchiveTeamView
        lines={[
          line({}),
          line({ tournamentId: "2014-jv-glenbrooks", year: 2014, division: "JV", tournament: "Glenbrooks", elim: "Champion", speakers: [] }),
        ]}
      />,
    );
    const text = mounted.container.textContent ?? "";
    expect(text).toContain("Tournament archive");
    expect(text).toContain("5-1 · Finalist · 5th speaker (Alex Kong)");
    expect(text).toContain("Glenbrooks (JV)");
    expect(text).toContain("1 title");
    expect(mounted.container.querySelectorAll("[data-testid=hs-archive-line]").length).toBe(2);
  });

  it("groups lines by team and matches schools by every word", () => {
    const groups = groupHsArchiveTeams([line({}), line({ tournamentId: "x" }), line({ handle: "westminster-ab", debaters: null, code: "AB" })]);
    expect(groups.map((g) => [g.handle, g.lines.length])).toEqual([
      ["westminster-cotter-kong", 2],
      ["westminster-ab", 1],
    ]);
    const schools = [
      { key: "glenbrook-north", name: "Glenbrook North", firstYear: 1990, lastYear: 2015, teams: 40, entries: 300 },
      { key: "glenbrook-south", name: "Glenbrook South", firstYear: 1990, lastYear: 2015, teams: 40, entries: 300 },
    ];
    expect(matchHsArchiveSchools(schools, "glen north").map((s) => s.key)).toEqual(["glenbrook-north"]);
    expect(matchHsArchiveSchools(schools, "")).toEqual([]);
  });

  it("lists a season's teams with a season dropdown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          String(url).includes("season=")
            ? {
                lines: [
                  line({}),
                  line({
                    tournamentId: "2015-varsity-glenbrooks",
                    tournament: "Glenbrooks",
                    handle: "westminster-ab",
                    debaters: null,
                    code: "AB",
                    elim: "Elims",
                    wins: 2,
                    speakers: [],
                  }),
                ],
              }
            : {
                schools: [{ key: "westminster", name: "Westminster", firstYear: 1990, lastYear: 2015, teams: 3, entries: 9 }],
                seasons: [2015, 2014],
              },
      })),
    );
    mounted = await mount(<HsArchiveExplorer initialSeason={2015} />);
    await vi.waitFor(() => expect(mounted?.container.textContent).toContain("5-1 · Finalist"));
    const options = [...mounted.container.querySelectorAll("option")].map((o) => o.textContent);
    expect(options).toEqual(["2014–15", "2013–14"]);
    expect(mounted.container.querySelector("a[href='/@westminster-cotter-kong']")).not.toBeNull();
    const seasonTeams = mounted.container.querySelector("[data-testid=hs-archive-season-teams]");
    const ranks = [...(seasonTeams?.querySelectorAll(".text-blue-600") ?? [])].map((el) => el.textContent);
    expect(ranks).toEqual(["#1", "#2"]);
    expect(seasonTeams?.textContent).not.toContain("#$");
  });

  it("lets the rankings explorer open a school's archive seasons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        json: async () =>
          String(url).includes("season=") || String(url).includes("school=")
            ? { lines: [line({})] }
            : {
                schools: [{ key: "westminster", name: "Westminster", firstYear: 1990, lastYear: 2015, teams: 3, entries: 9 }],
                seasons: [2015, 2014],
              },
      })),
    );
    mounted = await mount(<HsArchiveExplorer initialSeason={2015} />);
    await vi.waitFor(() => expect(mounted?.container.querySelector("input[aria-label='Search archive schools']")).not.toBeNull());
    const input = mounted.container.querySelector<HTMLInputElement>("input[aria-label='Search archive schools']")!;
    await type(input, "west");
    await vi.waitFor(() => expect(mounted?.container.querySelector("[aria-label='Matching schools']")).not.toBeNull());
    const match = mounted.container.querySelector<HTMLButtonElement>("[aria-label='Matching schools'] button")!;
    await click(match);
    await vi.waitFor(() => expect(mounted?.container.querySelector("[data-testid=hs-archive-school]")).not.toBeNull());
    expect(mounted.container.querySelector("[data-testid=hs-archive-explorer] h2")?.textContent).toBe(
      "High school policy tournament archive",
    );
    expect(mounted.container.textContent).toContain("5-1 · Finalist");
    expect(mounted.container.textContent).not.toContain("Every team the school took to a tournament");
  });
});
