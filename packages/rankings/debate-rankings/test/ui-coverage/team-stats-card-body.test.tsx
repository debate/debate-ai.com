// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReactNode } from "react";
import type { HsAllTimeTeam } from "../../src/leaderboard/profile/hsAllTimeTeams";
import { flush, mount, type Mounted } from "../helpers/mount";

const m = vi.hoisted(() => ({
  lookup: vi.fn(),
  loadRanks: vi.fn(),
  loadMaps: vi.fn(),
  loadHs: vi.fn(),
}));

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("../../src/leaderboard/profile/ndtAllTimeRanks", () => ({
  loadNdtAllTimeRanks: m.loadRanks,
  loadNdtAllTimeRankMaps: m.loadMaps,
}));
vi.mock("../../src/leaderboard/profile/hsAllTimeTeams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/hsAllTimeTeams")>()),
  loadHsAllTimeTeams: m.loadHs,
}));

import TeamStatsCardBody from "../../src/leaderboard/team-label/TeamStatsCardBody";

const hsTeam = (over: Partial<HsAllTimeTeam> = {}): HsAllTimeTeam => ({
  rank: 5,
  event: "Policy",
  school: "Glenbrook North",
  schoolKey: "glenbrook north",
  sourceSchool: "Glenbrook North (IL)",
  debaters: "Ann Lee & Bo Kim",
  lastNames: "Lee & Kim",
  firstYear: 2010,
  lastYear: 2012,
  total: 100,
  nationals: 100,
  collegeCredit: 0,
  titles: 2,
  finishes: [
    { tournament: "TOC", year: 2012, place: "Champion", points: 50 },
    { tournament: "NDCA", year: 2011, place: "Finals", points: 50 },
    { tournament: "Barkley", year: 2010, place: "Semis", points: 20 },
    { tournament: "Cal", year: 2010, place: "Octas", points: 5 },
  ],
  college: [],
  notes: [],
  ...over,
});

const emptyHs = () => ({ Policy: [], "Lincoln-Douglas": [], "Public Forum": [] });

let view: Mounted | null = null;
beforeEach(() => {
  m.lookup.mockReset();
  m.loadRanks.mockReset();
  m.loadMaps.mockReset();
  m.loadHs.mockReset();
  m.loadRanks.mockResolvedValue(m.lookup);
  m.lookup.mockReturnValue(null);
  m.loadMaps.mockResolvedValue({ schools: new Map() });
  m.loadHs.mockResolvedValue(emptyHs());
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const settle = () => flush(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("TeamStatsCardBody GOAT round trophy", () => {
  it("links a GOAT trophy to the team's curated round outside the team-page link", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        videos: [["goatVid", "TOC Finals Iowa LR vs Kansas EM"]],
        total: 1,
      }) as Response,
    );
    view = await mount(
      <TeamStatsCardBody href="/@iowa-lr" query={{ label: "Iowa LR", school: "Iowa" }} />,
    );
    await settle();
    await settle();
    const goat = view.container.querySelector("a[data-team-goat-round]");
    expect(goat?.getAttribute("href")).toBe("/videos/watch/goatVid");
    expect(goat?.getAttribute("aria-label")).toMatch(/GOAT round/i);
    const teamLink = view.container.querySelector("a[data-team-page-link]");
    expect(teamLink).not.toBeNull();
    expect(teamLink?.contains(goat)).toBe(false);
    fetchMock.mockRestore();
  });
});

describe("TeamStatsCardBody", () => {
  it("shows the empty note once records settle with nothing found", async () => {
    view = await mount(<TeamStatsCardBody query={{ school: "Harker" }} />);
    await settle();
    expect(view.container.textContent).toContain("No rankings or all-time records found for this team yet.");
    expect(view.container.querySelector("footer a")?.getAttribute("href")).toMatch(/harker/i);
    expect(view.container.querySelector("a[data-team-page-link]")).toBeNull();
  });

  it("shows a rating badge for a current ranking at 6.0 or up (diamond Perfect 10 at the cap, gold Legend from 9.0, silver Top from 7.5, plain Elite from 6.0), none for past seasons", async () => {
    const base = { school: "Northwestern", name: "Lee & Kim", rank: 1, matches: 12 };
    view = await mount(<TeamStatsCardBody query={{ label: "NW LK", ranking: { ...base, adjustedRating: 100 } }} />);
    await settle();
    expect(view.container.querySelector('[data-rating-tier="diamond"]')?.textContent).toBe("Perfect 10");
    await view.unmount();
    view = await mount(<TeamStatsCardBody query={{ label: "NW LK", ranking: { ...base, adjustedRating: 75 } }} />);
    await settle();
    expect(view.container.querySelector('[data-rating-tier="silver"]')?.textContent).toBe("Top");
    await view.unmount();
    view = await mount(<TeamStatsCardBody query={{ label: "NW LK", ranking: { ...base, adjustedRating: 74 } }} />);
    await settle();
    expect(view.container.querySelector('[data-rating-tier="bronze"]')?.textContent).toBe("Elite");
    await view.unmount();
    view = await mount(<TeamStatsCardBody query={{ label: "NW LK", ranking: { ...base, adjustedRating: 59 } }} />);
    await settle();
    expect(view.container.querySelector("[data-rating-tier]")).toBeNull();
    await view.unmount();
    view = await mount(<TeamStatsCardBody query={{ label: "NW LK", ranking: { ...base, adjustedRating: 100, season: 2024 } }} />);
    await settle();
    expect(view.container.querySelector("[data-rating-tier]")).toBeNull();
  });

  it("shows a loading note while the all-time tables are pending", async () => {
    m.loadRanks.mockReturnValue(new Promise(() => {}));
    view = await mount(<TeamStatsCardBody query={{ label: "Harker LL" }} />);
    expect(view.container.textContent).toContain("Loading all-time records…");
    expect(view.container.textContent).not.toContain("No rankings or all-time records");
  });

  it("lists the season stats, NDT ranks, school rank and badges", async () => {
    m.lookup.mockReturnValue({
      school: "Northwestern University (IL)",
      team: { rank: 3, of: 1204, total: 10, mode: "strict" },
      debaters: [{ name: "Ann Lee", rank: 9, of: 2000, total: 4 }],
    });
    m.loadMaps.mockResolvedValue({ schools: new Map([["Northwestern University (IL)", { rank: 2, of: 300, total: 5 }]]) });
    view = await mount(
      <TeamStatsCardBody
        side="neg"
        href="/@nw-lee"
        query={{
          label: "Northwestern AL",
          ranking: { school: "Northwestern", name: "Lee & Kim", rank: 1, matches: 12, debaters: ["Ann Lee", "Bo Kim"], tocBids: ["a"] },
        }}
      />,
    );
    await settle();
    const text = view.container.textContent ?? "";
    expect(text).toContain("Ann Lee & Bo Kim");
    expect(text).toContain("👑 #1 team");
    expect(text).toContain("🎖️ GOAT #3");
    expect(text).toContain("1 TOC bid");
    expect(text).toContain("This season");
    expect(view.container.querySelector('[data-team-radar="compact"]')).not.toBeNull();
    expect(view.container.querySelector('[data-team-radar="compact"]')?.getAttribute("aria-label")).toMatch(
      /Aff win|Neg win|Elim aff|Elim neg|Rating|Matches/,
    );
    expect(text).not.toContain("Rounds");
    expect(text).toContain("NDT team (together)");
    expect(text).toContain("#3 of 1,204");
    expect(text).toContain("Ann Lee");
    expect(text).toContain("#9 of 2,000 debaters");
    expect(text).toContain("School (NDT)");
    expect(text).toContain("#2 of 300");
    expect(text).toContain("Team page →");
    const link = view.container.querySelector("a[data-team-page-link]");
    expect(link?.getAttribute("aria-label")).toBe("Open Northwestern's team page");
    const tocBadge = [...view.container.querySelectorAll("li")].find((li) => li.textContent === "1 TOC bid");
    expect(tocBadge?.className).toContain("bg-red-50");
  });

  it("uses a plain NDT team row and a past season heading", async () => {
    m.lookup.mockReturnValue({ school: "X", team: { rank: 40, of: 100, total: 1, mode: "teams" }, debaters: [] });
    view = await mount(
      <TeamStatsCardBody query={{ label: "X AB", ranking: { school: "X", name: "A & B", rank: 20, season: 2019 } }} />,
    );
    await settle();
    const text = view.container.textContent ?? "";
    expect(text).toContain("That season");
    expect(text).toContain("2018-19");
    expect(text).toContain("NDT team");
    expect(text).not.toContain("(together)");
    expect(text).toContain("Top 25");
    expect(m.lookup).toHaveBeenCalledWith("X AB", 2019);
  });

  it("shows the high school all-time entry with its top three finishes", async () => {
    m.loadHs.mockResolvedValue({ ...emptyHs(), Policy: [hsTeam()] });
    view = await mount(<TeamStatsCardBody query={{ label: "Glenbrook North KL", debaters: "KL" }} />);
    await settle();
    const text = view.container.textContent ?? "";
    expect(text).toContain("HS Policy team");
    expect(text).toContain("#5");
    expect(text).toContain("2010–2012");
    expect(text).toContain("National titles");
    expect(text).toContain("Ann Lee & Bo Kim");
    const finishes = [...view.container.querySelectorAll("ul.space-y-px li")].map((li) => li.textContent);
    expect(finishes).toEqual(["2012 TOC Champion", "2011 NDCA Finals", "2010 Barkley Semis"]);
  });

  it("collapses a single-year HS team and skips titles when there are none", async () => {
    m.loadHs.mockResolvedValue({
      ...emptyHs(),
      "Public Forum": [hsTeam({ event: "Public Forum", firstYear: 2015, lastYear: 2015, titles: 0, finishes: [] })],
    });
    view = await mount(<TeamStatsCardBody query={{ label: "Glenbrook North KL" }} />);
    await settle();
    const text = view.container.textContent ?? "";
    expect(text).toContain("HS PF team");
    expect(text).toMatch(/HS years2015(?!–)/);
    expect(text).not.toContain("National titles");
    expect(view.container.querySelector("ul.space-y-px")).toBeNull();
  });

  it("leaves records out when the loaders fail", async () => {
    m.loadRanks.mockRejectedValue(new Error("boom"));
    m.loadHs.mockRejectedValue(new Error("boom"));
    view = await mount(<TeamStatsCardBody query={{ label: "Harker LL" }} />);
    await settle();
    expect(view.container.textContent).toContain("No rankings or all-time records found for this team yet.");
  });

  it("falls back to the debater text and the team page label when no school is known", async () => {
    view = await mount(<TeamStatsCardBody query={{ debaters: "LL" }} href="/@ll" />);
    await settle();
    expect(view.container.querySelector("a[data-team-page-link]")?.getAttribute("aria-label")).toBe("Open LL's team page");
    expect(view.container.querySelector("footer")).toBeNull();
    await view.rerender(<TeamStatsCardBody query={{}} href="/@x" />);
    await settle();
    expect(view.container.querySelector("a[data-team-page-link]")?.getAttribute("aria-label")).toBe("Open this team's team page");
  });
});
