// @vitest-environment jsdom
/**
 * @fileoverview `DrillSetsPanel` with seeded drill sets: the practice-tier
 * badges once enough drills are practiced, the difficulty filter and clearing
 * a review reminder by emptying the date field.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DrillSetsPanel } from "../src/panels/DrillSetsPanel";
import { getDrillSet, saveDrillSet, type DrillSetRecord } from "../src/state/drillSets";
import { flush, mount, type Mounted } from "./helpers/mount";
import { selectOption } from "./helpers/panel-dom";

vi.mock("../src/round/drill-script-client", () => ({ requestDrillScript: vi.fn() }));
vi.mock("../src/round/drill-sets-client", () => ({
  listSavedDrillSets: async () => null,
  saveDrillSetToAccount: async () => {},
  deleteSavedDrillSetFromAccount: async () => {},
}));
vi.mock("@debate-ai/community", () => ({ recordDebaterActivity: vi.fn() }));

let view: Mounted;
const text = () => view.container.textContent ?? "";

function seed(over: Partial<DrillSetRecord> = {}) {
  saveDrillSet({
    roundId: "seeded",
    sideKey: "aff",
    drills: [
      { kind: "overview", rowIndex: null, prompt: "Give a 30 second overview.", difficulty: "medium" },
      { kind: "frontline", rowIndex: 1, prompt: "Frontline the solvency deficit.", difficulty: "easy" },
      { kind: "cross_ex", rowIndex: 2, prompt: "Ask about the counterplan text.", difficulty: "hard" },
      { kind: "collapse", rowIndex: 3, prompt: "Collapse to the disad.", difficulty: "hard" },
    ],
    ...over,
  });
}

async function open() {
  view = await mount(createElement(DrillSetsPanel));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  await view.unmount();
});

describe("DrillSetsPanel practice tier", () => {
  it("shows the earned badge and the drills still needed for the next tier", async () => {
    seed({ completedDrillIndexes: [0, 1, 2] });
    await open();
    expect(text()).toContain("3 drills practiced");
    expect(text()).toContain("Rising Researcher");
    expect(text()).toContain("apprentice");
    expect(text()).toMatch(/5 more practiced drills to reach veteran\./);
  });

  it("shows no badge before the first tier is earned", async () => {
    seed({ completedDrillIndexes: [0] });
    await open();
    expect(text()).not.toContain("Rising Researcher");
    expect(text()).toMatch(/2 more practiced drills to reach apprentice\./);
  });

  it("says when the top tier is reached", async () => {
    const drills = Array.from({ length: 20 }, (_, i) => ({
      kind: "frontline" as const,
      rowIndex: i,
      prompt: `Drill ${i}`,
      difficulty: "easy" as const,
    }));
    seed({ drills, completedDrillIndexes: drills.map((_, i) => i) });
    await open();
    expect(text()).toContain("20 drills practiced");
    expect(text()).toContain("Master Researcher");
    expect(text()).toContain("Top tier reached.");
  });
});

describe("DrillSetsPanel filters and reminders", () => {
  it("filters the drills by difficulty and back to all", async () => {
    seed();
    await open();
    expect(text()).toContain("Frontline the solvency deficit.");
    expect(text()).toContain("Ask about the counterplan text.");

    selectOption(view.container.querySelector("#drill-set-difficulty-filter")!, "Hard");
    await flush(() => {});
    expect(text()).toContain("Ask about the counterplan text.");
    expect(text()).toContain("Collapse to the disad.");
    expect(text()).not.toContain("Frontline the solvency deficit.");
    expect(text()).not.toContain("Give a 30 second overview.");

    selectOption(view.container.querySelector("#drill-set-difficulty-filter")!, "All difficulties");
    await flush(() => {});
    expect(text()).toContain("Frontline the solvency deficit.");
  });

  it("removes a reminder when its date field is emptied", async () => {
    seed({ scheduledReviewAt: { 1: "2099-01-01" } });
    await open();
    const input = view.container.querySelector("#drill-review-seeded\\:1") as HTMLInputElement;
    expect(input.value).toBe("2099-01-01");

    await flush(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(getDrillSet("seeded")?.scheduledReviewAt?.[1]).toBeUndefined();
    expect((view.container.querySelector("#drill-review-seeded\\:1") as HTMLInputElement).value).toBe("");
  });
});
