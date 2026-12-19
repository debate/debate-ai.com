// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  ProfileProgramStrengthHeadline,
  resetStrengthTableForTests,
} from "../src/leaderboard/profile/ProfileProgramStrength";
import { click, flush, mount, type Mounted } from "./helpers/mount";
import { stubNdtHistoryApi, unstubNdtHistoryApi } from "./helpers/stub-ndt-history";

/** Waits for the strength table (D1 NDT via stubbed API, CEDA and top-100 data) to load and render. */
async function settle(container: HTMLElement) {
  for (let i = 0; i < 100 && !container.querySelector("section"); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

describe("ProfileProgramStrengthHeadline", () => {
  let mounted: Mounted | null = null;
  beforeEach(() => {
    resetStrengthTableForTests();
    stubNdtHistoryApi();
  });
  afterEach(async () => {
    await mounted?.unmount();
    mounted = null;
    resetStrengthTableForTests();
    unstubNdtHistoryApi();
  });

  it("shows three rank cards whose list buttons open every program's ranking for that span", async () => {
    mounted = await mount(<ProfileProgramStrengthHeadline school="Georgetown University" />);
    await settle(mounted.container);
    const buttons = [...mounted.container.querySelectorAll<HTMLButtonElement>('button[aria-label^="Full ranking"]')];
    expect(buttons).toHaveLength(3);
    expect(buttons[0].parentElement!.textContent).toContain("Last 3 seasons");
    expect(buttons[0].parentElement!.getAttribute("title")).toMatch(/Last 3 seasons, \d{4}–\d{2} to \d{4}–\d{2}/);

    const allTimeCard = buttons[2].parentElement!;
    const [, ownRank, of] = allTimeCard.textContent!.match(/#(\d+) of (\d+)/)!;
    await click(buttons[2]);
    const dialog = mounted.container.querySelector("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Program strength: All time");
    expect(dialog.querySelectorAll("ol > li").length).toBe(Math.min(50, Number(of)));
    const own = dialog.querySelector("[data-own-school]")!;
    expect(own.textContent).toContain(`#${ownRank}`);
    expect(own.querySelector("a")!.getAttribute("href")).toBe("/@georgetown");

    const decadeTab = [...dialog.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Last decade")!;
    await click(decadeTab);
    expect(dialog.textContent).toContain("Program strength: Last decade");

    const threeTab = [...dialog.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Last 3 seasons")!;
    await click(threeTab);
    expect(dialog.textContent).toContain("Program strength: Last 3 seasons");
  });
});
