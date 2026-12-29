// @vitest-environment jsdom
/**
 * @fileoverview Settings → My team: the form edits a draft of the stored
 * value, follows the store until the first edit, and reports whether the save
 * reached the account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingEntry } from "../../src/types";
import type { MyRankedTeams } from "../../src/leaderboard/my-ranked-teams/my-ranked-teams";
import { teamSlug } from "../../src/leaderboard/profile/rankingProfileHelpers";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const m = vi.hoisted(() => ({
  datasets: { datasets: [] as unknown[], loading: false, error: null as string | null },
  mine: { value: { role: "debater", partner: "", teams: {} } as unknown, save: vi.fn() },
}));
vi.mock("../../src/leaderboard/hooks/useAllRankingDatasets", () => ({
  useAllRankingDatasets: () => m.datasets,
}));
vi.mock("../../src/leaderboard/my-ranked-teams/useMyRankedTeams", () => ({
  useMyRankedTeams: () => m.mine,
}));

const { MyRankedTeamsSettings } = await import("../../src/leaderboard/profile/MyRankedTeamsSettings");

const entry = (rank: number, name: string, school: string): RankingEntry => ({
  rank,
  name,
  school,
  adjustedRating: 1800 - rank,
  deviation: 40,
  matches: 20,
  rating: 1900,
  hash: `${school}-${name}`,
  affWinRate: 50,
  negWinRate: 50,
  affElimWinRate: null,
  negElimWinRate: null,
});

const AW = entry(1, "Asudani & Wee", "Nueva");
const SC = entry(2, "Chien & Suto", "Carlmont");

let view: Mounted | null = null;

beforeEach(() => {
  m.datasets = { datasets: [{ id: "hspf", label: "HS PF", entries: [AW, SC] }, { id: "hsld", label: "HS LD", entries: [SC] }], loading: false, error: null };
  m.mine = { value: { role: "debater", partner: "", teams: {} }, save: vi.fn() };
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

async function show() {
  view = await mount(<MyRankedTeamsSettings />);
  return view.container;
}
const select = (root: HTMLElement, label: string) => root.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
async function choose(el: HTMLSelectElement, value: string) {
  await flush(() => {
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const saveButton = (root: HTMLElement) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent === "Save my team") as HTMLButtonElement;

describe("MyRankedTeamsSettings", () => {
  it("lists the roles and a picker per division, with Save disabled until something changes", async () => {
    const root = await show();
    const roleSelect = root.querySelector("select") as HTMLSelectElement;
    expect([...roleSelect.options].map((o) => o.textContent)).toEqual(["I debate on it", "I coach it", "I assist / judge for it"]);
    expect(select(root, "HS PF").options).toHaveLength(3);
    expect(select(root, "HS LD").options).toHaveLength(2);
    expect([...select(root, "HS PF").options].map((o) => o.textContent)).toContain("#1 Asudani & Wee — Nueva");
    expect(saveButton(root).disabled).toBe(true);
  });

  it("shows a loading note or the load error instead of the pickers", async () => {
    m.datasets = { datasets: [], loading: true, error: null };
    let root = await show();
    expect(root.textContent).toContain("Loading rankings…");
    await view!.unmount();
    m.datasets = { datasets: [], loading: false, error: "Failed to load rankings" };
    root = await show();
    expect(root.textContent).toContain("Failed to load rankings");
    expect(root.querySelector('select[aria-label="HS PF"]')).toBeNull();
  });

  it("starts from the stored value, including the picked team and partner", async () => {
    m.mine.value = { role: "coach", partner: "Pat", teams: { hspf: teamSlug(SC) } } satisfies MyRankedTeams;
    const root = await show();
    expect((root.querySelector("select") as HTMLSelectElement).value).toBe("coach");
    expect((root.querySelector('input[maxlength="160"]') as HTMLInputElement).value).toBe("Pat");
    expect(select(root, "HS PF").value).toBe(teamSlug(SC));
  });

  it("adapts the partner placeholder to the role", async () => {
    const root = await show();
    const partner = root.querySelector('input[maxlength="160"]') as HTMLInputElement;
    expect(partner.placeholder).toBe("Your partner's name");
    await choose(root.querySelector("select") as HTMLSelectElement, "coach");
    expect(partner.placeholder).toBe("Optional");
  });

  it("saves the edited draft and says it reached the account", async () => {
    m.mine.save.mockResolvedValue("saved");
    const root = await show();
    await choose(root.querySelector("select") as HTMLSelectElement, "assistant");
    await type(root.querySelector('input[maxlength="160"]') as HTMLInputElement, "Sam");
    await choose(select(root, "HS PF"), teamSlug(AW));
    expect(saveButton(root).disabled).toBe(false);
    await click(saveButton(root));
    expect(m.mine.save).toHaveBeenCalledWith({ role: "assistant", partner: "Sam", teams: { hspf: teamSlug(AW) } });
    expect(root.textContent).toContain("Saved to your account.");
    expect(saveButton(root).disabled).toBe(true);
  });

  it("says when the save only reached this browser", async () => {
    m.mine.save.mockResolvedValue("signed-out");
    const root = await show();
    await type(root.querySelector('input[maxlength="160"]') as HTMLInputElement, "Sam");
    await click(saveButton(root));
    expect(root.textContent).toContain("Saved in this browser — sign in to keep it on every device.");
  });

  it.each([
    ["unsent", "It will be sent again when you're back online"],
    ["refused", "Your account didn't accept this team."],
  ])("explains a save that ended %s", async (result, message) => {
    m.mine.save.mockResolvedValue(result);
    const root = await show();
    await type(root.querySelector('input[maxlength="160"]') as HTMLInputElement, "Sam");
    await click(saveButton(root));
    expect(root.querySelector('[role="status"]')?.textContent).toContain(message);
  });

  it("keeps an edit made while a save is on its way", async () => {
    let finish = (_result: string) => {};
    m.mine.save.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const root = await show();
    const partner = root.querySelector('input[maxlength="160"]') as HTMLInputElement;
    await type(partner, "Sam");
    await click(saveButton(root));
    await type(partner, "Sam Lee");
    await flush(() => finish("saved"));
    expect(partner.value).toBe("Sam Lee");
    expect(saveButton(root).disabled).toBe(false);
    expect(root.textContent).not.toContain("Saved to your account.");
  });

  it("clears a division's team when the empty choice is picked", async () => {
    m.mine.value = { role: "debater", partner: "", teams: { hspf: teamSlug(AW), hsld: teamSlug(SC) } };
    m.mine.save.mockResolvedValue("saved");
    const root = await show();
    await choose(select(root, "HS PF"), "");
    await click(saveButton(root));
    expect(m.mine.save).toHaveBeenCalledWith({ role: "debater", partner: "", teams: { hsld: teamSlug(SC) } });
  });

  it("filters a division's picker but keeps the current pick listed", async () => {
    m.mine.value = { role: "debater", partner: "", teams: { hspf: teamSlug(AW) } };
    const root = await show();
    await type(root.querySelector('input[aria-label="HS PF: filter teams"]') as HTMLInputElement, "carlmont");
    expect([...select(root, "HS PF").options].map((o) => o.textContent)).toEqual([
      "Choose a team…",
      "#1 Asudani & Wee — Nueva",
      "#2 Chien & Suto — Carlmont",
    ]);
    await type(root.querySelector('input[aria-label="HS PF: filter teams"]') as HTMLInputElement, "zzz");
    expect([...select(root, "HS PF").options].map((o) => o.textContent)).toEqual(["Choose a team…", "#1 Asudani & Wee — Nueva"]);
  });

  it("follows the stored value until the user starts editing", async () => {
    const root = await show();
    m.mine = { ...m.mine, value: { role: "coach", partner: "Loaded later", teams: {} } };
    await view!.rerender(<MyRankedTeamsSettings />);
    expect((root.querySelector('input[maxlength="160"]') as HTMLInputElement).value).toBe("Loaded later");
    await type(root.querySelector('input[maxlength="160"]') as HTMLInputElement, "Mine");
    m.mine = { ...m.mine, value: { role: "assistant", partner: "Overwrite?", teams: {} } };
    await view!.rerender(<MyRankedTeamsSettings />);
    expect((root.querySelector('input[maxlength="160"]') as HTMLInputElement).value).toBe("Mine");
  });
});
