// @vitest-environment jsdom
/**
 * @fileoverview The past college team page: the hook that gathers
 * debatedata's tables, the NDT history and CEDA titles for a handle, and the
 * view that lists seasons, high school seasons, nationals results and the
 * all-time rank.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CollegeHistoryEntry } from "../../src/index";
import type { NdtSchoolHistory } from "../../src/sync/ndt-school-history";
import { flush, mount, renderHook, type Mounted } from "../helpers/mount";

const row = (rank: number, school: string, name: string): CollegeHistoryEntry => ({
  rank,
  school,
  name,
  rating: 30 - rank / 10,
  mu: 34,
  sigma: 1.4,
});

const NDT: NdtSchoolHistory[] = [
  {
    school: "Harvard University (MA)",
    years: [2012, 2013],
    elims: [{ year: 2012, team: "Stephen Weil & Andrew Halpern", round: "Quarters", record: "6-2", seed: 4 }],
    championships: [],
    atLargeBids: [],
    copelandWinners: [],
    speakerAwards: [],
    coachingAwards: [],
  },
];

const m = vi.hoisted(() => ({
  loadCollegeHistory: vi.fn(),
  allTime: null as unknown,
}));
vi.mock("../../src/index", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/index")>()),
  loadCollegeHistory: m.loadCollegeHistory,
}));
vi.mock("../../src/leaderboard/profile/ndtHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/ndtHistory")>()),
  useNdtHistory: () => NDT,
}));
vi.mock("../../src/leaderboard/profile/useNdtAllTimeRanks", () => ({
  useNdtTeamAllTimeRank: () => m.allTime,
}));

let views: Mounted[] = [];
let mod: typeof import("../../src/leaderboard/profile/PastTeamProfile");

beforeEach(async () => {
  vi.resetModules();
  m.loadCollegeHistory.mockReset();
  m.allTime = null;
  m.loadCollegeHistory.mockImplementation(async (year: number) =>
    year === 2012
      ? [row(3, "Harvard", "Halpern & Weil")]
      : year === 2013
        ? [row(1, "Harvard University", "Weil & Halpern")]
        : [],
  );
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  mod = await import("../../src/leaderboard/profile/PastTeamProfile");
});
afterEach(async () => {
  for (const v of views) await v.unmount();
  views = [];
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function useProfile(slug: string, enabled = true) {
  const hook = await renderHook(() => mod.usePastTeamProfile(slug, enabled));
  views.push(hook);
  await flush();
  return hook;
}

describe("usePastTeamProfile", () => {
  it("loads every season's table once and finds the team", async () => {
    const hook = await useProfile("harvard-university-wh");
    expect(m.loadCollegeHistory).toHaveBeenCalledTimes(2026 - 2010 + 1);
    expect(hook.result.current.loading).toBe(false);
    const team = hook.result.current.profile;
    expect(team?.school).toMatch(/Harvard/);
    expect(team?.seasons.map((s) => s.season)).toEqual([2013, 2012]);
    expect(team?.ndt.length).toBeGreaterThan(0);

    const again = await useProfile("harvard-university-wh");
    expect(again.result.current.profile?.seasons).toHaveLength(2);
    expect(m.loadCollegeHistory).toHaveBeenCalledTimes(2026 - 2010 + 1);
  });

  it("skips the lookup when disabled or for a one-word handle", async () => {
    expect((await useProfile("harvard-university-wh", false)).result.current).toEqual({ loading: false, profile: null });
    expect((await useProfile("harvard")).result.current).toEqual({ loading: false, profile: null });
    expect(m.loadCollegeHistory).not.toHaveBeenCalled();
  });

  it("falls back to the NDT history alone when the debatedata tables fail, and retries next time", async () => {
    m.loadCollegeHistory.mockRejectedValue(new Error("offline"));
    const failed = await useProfile("harvard-university-wh");
    expect(failed.result.current.loading).toBe(false);
    expect(failed.result.current.profile?.seasons ?? []).toEqual([]);
    expect(failed.result.current.profile?.ndt.length).toBeGreaterThan(0);

    m.loadCollegeHistory.mockImplementation(async () => [row(2, "Harvard", "Halpern & Weil")]);
    const retried = await useProfile("harvard-university-wh");
    expect(retried.result.current.profile?.seasons.length).toBeGreaterThan(0);
  });
});

describe("PastTeamProfileView", () => {
  const team = () => ({
    school: "Harvard University",
    name: "Halpern & Weil",
    code: "HW",
    slug: "harvard-halpern-weil",
    seasons: [{ season: 2013, entry: row(1, "Harvard University", "Weil & Halpern") }],
    ndt: [
      { year: 2012, kind: "Elims" as const, round: "Quarters", team: "Stephen Weil & Andrew Halpern", record: "6-2", seed: 4 },
      { year: 2010, kind: "Championship" as const, team: "Pat & Kim" },
    ],
    ceda: [{ year: 2011, team: "Weil & Halpern", school: "Harvard University" }],
  });

  async function view(t = team()) {
    const v = await mount(<mod.PastTeamProfileView team={t as never} />);
    views.push(v);
    await flush();
    return v.container;
  }

  it("shows seasons, nationals results and the explanation", async () => {
    const root = await view();
    const text = root.textContent ?? "";
    expect(text).toContain("Past seasons");
    expect(text).toContain("#1");
    expect(text).toContain("CEDA Champion");
    expect(text).toContain("NDT Quarters");
    expect(text).toContain("NDT Championship");
    expect(text).toContain("6-2 · seed 4");
    expect(text).toContain("Past-season college policy team");
    const seasonLink = [...root.querySelectorAll("a")].find((a) => a.getAttribute("href") === "/rank/college-policy?season=2013");
    expect(seasonLink?.textContent).toMatch(/2012-13/);
    const ndtLinks = [...root.querySelectorAll("a")].filter((a) => a.href.includes("nationaldebatetournament.org"));
    expect(ndtLinks.map((a) => a.textContent)).toEqual(["2012", "2010"]);
    expect(ndtLinks[0].href).toBe("https://nationaldebatetournament.org/tournament-results/2012-ndt-results/");
  });

  it("lists high school seasons under Past seasons, including a different HS partner", async () => {
    const root = await view({
      ...team(),
      school: "Georgetown University",
      name: "Andrew Arsht & Andrew Markoff",
      slug: "georgetown-arsht-markoff",
      seasons: [{ season: 2013, entry: row(1, "Georgetown", "Arsht & Markoff") }],
      ndt: [{ year: 2012, kind: "Championship" as const, team: "Andrew Arsht & Andrew Markoff" }],
      ceda: [],
    });
    const text = root.textContent ?? "";
    const past = text.indexOf("Past seasons");
    const hs = text.indexOf("High school seasons");
    const nationals = text.indexOf("National tournaments");
    expect(past).toBeGreaterThanOrEqual(0);
    expect(hs).toBeGreaterThan(past);
    expect(nationals).toBeGreaterThan(hs);
    expect(text).toContain("Andrew Markoff");
    expect(text).toContain("with Zack Elias");
    expect(text).toContain("Andrew Arsht");
    expect(root.querySelector('[data-testid="past-team-hs-seasons"]')).toBeTruthy();
  });

  it("omits sections that have no records", async () => {
    const root = await view({
      ...team(),
      name: "Nobody & Nowhere",
      seasons: [],
      ndt: [],
      ceda: [],
    });
    const text = root.textContent ?? "";
    expect(text).not.toContain("Past seasons");
    expect(text).not.toContain("National tournaments");
    expect(text).not.toContain("High school seasons");
  });

  it("shows the all-time NDT rank when the team has one", async () => {
    m.allTime = { name: "x", rank: 7, of: 1500, total: 123.4, mode: "teams" };
    const root = await view();
    const tile = root.querySelector('[data-testid="past-team-all-time-rank"]');
    expect(tile?.textContent).toContain("#7");
    expect(tile?.textContent).toContain("of 1500 NDT teams · 123 pts");
  });

  it("rewrites an older link to the team's short address, keeping the query", async () => {
    window.history.replaceState(null, "", "/@harvard-hw?tab=videos#top");
    await view();
    expect(window.location.pathname).toBe("/@harvard-halpern-weil");
    expect(window.location.search).toBe("?tab=videos");
    expect(window.location.hash).toBe("#top");
  });

  it("leaves the address alone when the team has no single slug or is already there", async () => {
    window.history.replaceState(null, "", "/@harvard-hw");
    await view({ ...team(), slug: null as unknown as string });
    expect(window.location.pathname).toBe("/@harvard-hw");
    window.history.replaceState(null, "", "/@harvard-halpern-weil");
    const spy = vi.spyOn(window.history, "replaceState");
    await view();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
