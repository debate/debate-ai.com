// @vitest-environment jsdom
/**
 * @fileoverview usePastHighSchoolTeam: candidate school keys are tried in
 * turn against the school-seasons table, nationals finishes are merged in,
 * and the view renders a seasons table with its caselist/video sections.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { schoolNationals } from "../../src/leaderboard/profile/nationalsHistory";
import { pastHighSchoolTeamHandle } from "../../src/leaderboard/profile/pastHighSchoolTeam";
import { flush, mount, renderHook, type Mounted } from "../helpers/mount";

const m = vi.hoisted(() => ({ fetchSchoolSeasons: vi.fn() }));
vi.mock("../../src/index", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/index")>()),
  fetchSchoolSeasons: m.fetchSchoolSeasons,
}));

const { PastHighSchoolTeamView, usePastHighSchoolTeam } = await import(
  "../../src/leaderboard/profile/PastHighSchoolTeamProfile"
);

const KEY = "lincoln-high-school";
const SEASONS = [
  {
    year: 2019,
    event: "Policy",
    teams: [{ rank: 4, fieldSize: 900, name: "Smith & Jones", bids: 3, rating: 85 }],
  },
  {
    year: 2021,
    event: "Policy",
    teams: [{ rank: 2, fieldSize: 800, name: "Smith & Jones", bids: 5, rating: 92 }],
  },
];
const SLUG = pastHighSchoolTeamHandle(KEY, "Smith & Jones");

let views: Mounted[] = [];
beforeEach(() => {
  m.fetchSchoolSeasons.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});
afterEach(async () => {
  for (const v of views) await v.unmount();
  views = [];
  vi.unstubAllGlobals();
});

async function useHook(slug: string, enabled = true, datasets: never[] = []) {
  const hook = await renderHook(() => usePastHighSchoolTeam(slug, enabled, datasets));
  views.push(hook);
  await flush();
  return hook;
}

describe("usePastHighSchoolTeam", () => {
  it("finds the team in the school's seasons, newest first", async () => {
    m.fetchSchoolSeasons.mockResolvedValue({ seasons: SEASONS });
    const hook = await useHook(SLUG);
    expect(m.fetchSchoolSeasons).toHaveBeenCalledWith(KEY, 1);
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.team).toMatchObject({ schoolKey: KEY, name: "Smith & Jones" });
    expect(hook.result.current.team?.seasons.map((s) => s.year)).toEqual([2021, 2019]);
  });

  it("is loading until the lookup settles", async () => {
    let resolve!: (v: unknown) => void;
    m.fetchSchoolSeasons.mockReturnValue(new Promise((r) => (resolve = r)));
    const hook = await renderHook(() => usePastHighSchoolTeam(SLUG));
    views.push(hook);
    expect(hook.result.current).toEqual({ loading: true, team: null });
    await flush(() => resolve({ seasons: SEASONS }));
    expect(hook.result.current.loading).toBe(false);
  });

  it("tries the next candidate school when one fails or lacks the team", async () => {
    // Slug words: lincoln-high-school-smith-jones → keys dropping 2 words, then 1, ...
    m.fetchSchoolSeasons.mockRejectedValueOnce(new Error("unknown school")).mockResolvedValueOnce({ seasons: [] });
    m.fetchSchoolSeasons.mockResolvedValue({ seasons: [] });
    const hook = await useHook(SLUG);
    expect(m.fetchSchoolSeasons.mock.calls.length).toBeGreaterThan(1);
    expect(m.fetchSchoolSeasons.mock.calls[0][0]).toBe("lincoln-high-school");
    expect(hook.result.current).toEqual({ loading: false, team: null });
  });

  it("does not look anything up when disabled or for a one-word handle", async () => {
    const disabled = await useHook(SLUG, false);
    expect(disabled.result.current).toEqual({ loading: false, team: null });
    const school = await useHook("harvard");
    expect(school.result.current).toEqual({ loading: false, team: null });
    expect(m.fetchSchoolSeasons).not.toHaveBeenCalled();
  });

  it("gives a nationals-only team a page even when no season lists it", async () => {
    m.fetchSchoolSeasons.mockResolvedValue({ seasons: [] });
    const rows = schoolNationals("St. Mark's School of Texas (TX)").rows.filter((r) => r.competitors.includes("Steven Sklaver"));
    const slug = pastHighSchoolTeamHandle("st-mark-s-school-of-texas-tx", rows[0].competitors);
    const hook = await useHook(slug);
    const team = hook.result.current.team;
    expect(team?.seasons).toEqual([]);
    expect(team?.name).toBe(rows[0].competitors);
    expect(team?.nationals?.length).toBeGreaterThan(0);
  });
});

describe("PastHighSchoolTeamView with seasons", () => {
  it("lists each season's rank, rating and TOC bids", async () => {
    const view = await mount(
      <PastHighSchoolTeamView
        team={{
          schoolKey: KEY,
          name: "Smith & Jones",
          seasons: [
            { year: 2021, event: "Policy", rank: 2, fieldSize: 800, bids: 5, name: "Smith & Jones", rating: 92 },
            { year: 2019, event: "Policy", rank: 4, fieldSize: 900, bids: 3, name: "Smith & Jones", rating: 85 },
          ],
        }}
        datasets={[]}
      />,
    );
    views.push(view);
    await flush();
    const text = view.container.textContent ?? "";
    expect(text).toContain("Past seasons");
    expect(text).toContain("#2 / 800");
    expect(text).toContain("#4 / 900");
    expect(text).toContain("9.2");
    expect(text).toContain("8.5");
    expect(text).toContain("Lincoln HS");
    expect(text).toContain("2020–21");
    expect(text).toContain("not in this season's rankings");
    expect(view.container.querySelector('[data-testid="past-high-school-seasons"]')).toBeTruthy();
    expect(view.container.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("says 'Past season' for a single season", async () => {
    const view = await mount(
      <PastHighSchoolTeamView
        team={{ schoolKey: KEY, name: "Ann Wu", seasons: [{ year: 2021, event: "Lincoln-Douglas", rank: 9, fieldSize: 1200, bids: 2, name: "Ann Wu" }] }}
        datasets={[]}
      />,
    );
    views.push(view);
    await flush();
    expect(view.container.textContent).toContain("Past season · Lincoln-Douglas");
  });
});
