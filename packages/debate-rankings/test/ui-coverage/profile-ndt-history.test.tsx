// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NdtSchoolHistory } from "../../src/sync/ndt-school-history";
import { click, mount, type Mounted } from "../helpers/mount";

const mocks = vi.hoisted(() => ({
  schools: null as NdtSchoolHistory[] | null,
  allTime: null as { rank: number; of: number; total: number } | null,
}));

vi.mock("../../src/leaderboard/profile/ndtHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/ndtHistory")>()),
  useNdtHistory: () => mocks.schools,
}));
vi.mock("../../src/leaderboard/profile/useNdtAllTimeRanks", () => ({
  useNdtSchoolAllTimeRank: () => mocks.allTime,
}));
vi.mock("../../src/leaderboard/profile/NdtAllSeasonsDialog", () => ({
  NdtAllSeasonsButton: ({ school }: { school: string }) => <button data-testid="all-seasons">{school}</button>,
}));

import { ProfileNdtHeadline, ProfileNdtHistory } from "../../src/leaderboard/profile/ProfileNdtHistory";
import { latestNdtYear } from "../../src/leaderboard/profile/ndtHistory";

const school = (name: string, extra: Partial<NdtSchoolHistory> = {}): NdtSchoolHistory => ({
  school: name,
  years: [],
  elims: [],
  championships: [],
  atLargeBids: [],
  copelandWinners: [],
  speakerAwards: [],
  coachingAwards: [],
  ...extra,
});

const RICH = school("Macalester College", {
  elims: [
    { year: 2022, team: "Ann Lee & Bo Chan", round: "Champion", record: "8-0", seed: "1" },
    { year: 2021, team: "Cy Dee & Di Eng", round: "Octas" },
    { year: 2019, team: "Ed Fox & Flo Gil", round: "Finals" },
  ],
  championships: [
    { year: 2022, team: "Ann Lee & Bo Chan", round: "Champion", rank: 2 },
    { year: 1990, team: "Old Pair & Older Pair" },
  ],
  atLargeBids: [
    { year: 2021, team: "Cy Dee & Di Eng (Rank: 7 )" },
    { year: 2020, team: "Hal Ito & Ivy Jay", rank: 3 },
    { year: 2018, team: "Kim Lo & Moe Ng" },
  ],
  copelandWinners: [{ year: 2022, team: "Ann Lee & Bo Chan" }],
  speakerAwards: [
    { year: 2022, speaker: "Ann Lee", rank: 1 },
    { year: 2021, speaker: "Cy Dee" },
  ],
  coachingAwards: [{ year: 2020, coach: "Pat Coach", award: "Coach of the Year" }],
});

let view: Mounted | null = null;
beforeEach(() => {
  mocks.schools = null;
  mocks.allTime = null;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("ProfileNdtHistory", () => {
  it("renders nothing while history is loading or the school never attended", async () => {
    view = await mount(<ProfileNdtHistory school="Macalester College" />);
    expect(view.container.innerHTML).toBe("");
    await view.unmount();

    mocks.schools = [RICH];
    view = await mount(<ProfileNdtHistory school="Harvard-Westlake School" />);
    expect(view.container.innerHTML).toBe("");
  });

  it("lists championships, elims with first-round bids, awards and the CEDA titles", async () => {
    mocks.schools = [RICH];
    view = await mount(<ProfileNdtHistory school="Macalester College" />);
    const text = view.container.textContent ?? "";

    expect(text).toContain("College NDT record");
    expect(text).toContain("NDT championships (2)");
    expect(text).toContain("CEDA national championships");
    expect(text).toContain("Elim qualifiers (5)");
    expect(text).toContain("(first round #7)");
    expect(text).toContain("(first round #3)");
    expect(text).toContain("(first round)");
    expect(text).toContain("Copeland Award winners (1)");
    expect(text).toContain("Speaker awards (2)");
    expect(text).toContain("speaker #1");
    expect(text).toContain("Coaching awards (1)");
    expect(text).toContain("Coach of the Year");
    expect(text).toContain("8-0 · seed 1");
    expect(text).toContain("rank 2");

    const yearLink = view.container.querySelector<HTMLAnchorElement>('a[href$="2022-ndt-results/"]');
    expect(yearLink?.target).toBe("_blank");
    expect(view.container.querySelector('[data-testid="all-seasons"]')?.textContent).toBe("Macalester College");
  });

  it("omits the championships column and optional award lists when empty", async () => {
    mocks.schools = [school("Nowhere State University", { elims: [{ year: 2019, team: "Zed A & Zed B", round: "Octas" }] })];
    view = await mount(<ProfileNdtHistory school="Nowhere State University" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("Elim qualifiers (1)");
    expect(text).not.toContain("NDT championships");
    expect(text).not.toContain("Speaker awards");
    expect(text).not.toContain("Coaching awards");
    expect(text).not.toContain("Copeland");
  });
});

describe("ProfileNdtHeadline", () => {
  it("renders nothing without a matching history", async () => {
    view = await mount(<ProfileNdtHeadline school="Macalester College" />);
    expect(view.container.innerHTML).toBe("");
  });

  it("shows the headline tiles with an all-time rank and opens the elim rank dialogs", async () => {
    mocks.schools = [RICH, school("Other University", { elims: [{ year: 2022, team: "Q & R", round: "Semis" }] })];
    mocks.allTime = { rank: 4, of: 120, total: 1234.4 };
    view = await mount(<ProfileNdtHeadline school="Macalester College" className="extra" />);

    const section = view.container.querySelector("section");
    expect(section?.className).toBe("extra");
    expect(section?.getAttribute("aria-label")).toBe("College NDT and CEDA record");
    const text = section?.textContent ?? "";
    expect(text).toContain("#4");
    expect(text).toContain("of 120 schools · 1234 NDT pts");
    expect(text).toContain("Championships");
    expect(text).toContain("Finalists");
    expect(text).toContain("Top speakers");
    const decadeStart = latestNdtYear(mocks.schools) - 9;
    expect(text).toContain(`Elim qualifiers, ${decadeStart}–${decadeStart + 9}`);

    const open = view.container.querySelector<HTMLButtonElement>(`button[aria-label="Full ranking: Elim finish rank, all years"]`);
    expect(open).not.toBeNull();
    await click(open!);
    const dialog = view.container.querySelector("dialog") as HTMLDialogElement;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.querySelector("h2")?.textContent).toBe("Elim finish rank, all years");

    const decade = view.container.querySelector<HTMLButtonElement>(
      `button[aria-label="Full ranking: Elim finish rank, ${decadeStart}–${decadeStart + 9}"]`,
    );
    expect(decade).not.toBeNull();
  });

  it("shows placeholders when the school has no all-time rank or elims", async () => {
    mocks.schools = [school("Quiet College", { years: [2010] })];
    view = await mount(<ProfileNdtHeadline school="Quiet College" />);
    const text = view.container.textContent ?? "";
    expect(text).toContain("—");
    expect(text).toContain("no elims");
    expect(text).not.toContain("NDT pts");
  });

  it("reports a single elim without a plural", async () => {
    const year = 2024;
    mocks.schools = [school("Solo College", { elims: [{ year, team: "A & B", round: "Octas" }] })];
    view = await mount(<ProfileNdtHeadline school="Solo College" />);
    expect(view.container.textContent).toMatch(/of 1 schools · \d+(\.\d+)? pts · 1 elim(?!s)/);
  });
});
