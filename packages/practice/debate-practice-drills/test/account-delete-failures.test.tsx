// @vitest-environment jsdom
/**
 * @fileoverview Drill Sets, AI Judge Decision and Outcome Charts say when a
 * record cleared here couldn't be removed from the account, and **Try again**
 * sends the delete again.
 */
import { createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { sampleFlow } from "./helpers/flow";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const remove = vi.hoisted(() => vi.fn<(id: string) => Promise<void>>());
/** Rejects while the account can't be loaded. */
const load = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@debate-ai/community", () => ({ recordDebaterActivity: vi.fn() }));
vi.mock("../src/round/drill-sets-client", () => ({
  loadSavedDrillSets: () => load().then(() => ({ records: [], accountId: "alex" })),
  saveDrillSetToAccount: async () => {},
  deleteSavedDrillSetFromAccount: remove,
}));
vi.mock("../src/round/judge-decisions-client", () => ({
  loadSavedJudgeDecisions: () => load().then(() => ({ decisions: [], accountId: "alex" })),
  saveJudgeDecisionToAccount: async () => ({ trimmedIds: [] }),
  deleteSavedJudgeDecisionFromAccount: remove,
}));
vi.mock("../src/flow/counsel-panel-assessments-client", () => ({
  loadSavedCounselPanelAssessments: () => load().then(() => ({ assessments: [], accountId: "alex" })),
  saveCounselPanelAssessmentToAccount: async () => {},
  deleteSavedCounselPanelAssessmentFromAccount: remove,
}));

let view: Mounted | null = null;

const alertText = () => view!.container.querySelector('[role="alert"]')?.textContent ?? null;
const button = (text: RegExp) => {
  const found = [...view!.container.querySelectorAll("button")].find((el) => text.test(el.textContent ?? ""));
  if (!found) throw new Error(`no button ${text}`);
  return found;
};

async function open(Panel: ComponentType) {
  view = await mount(createElement(Panel));
  await flush(async () => {});
}

/** Clears a record while the account is down, then retries once it's back. */
async function clearThenRetry(clearButton: RegExp, id: string, message: string) {
  expect(alertText()).toBeNull();
  await click(button(clearButton));
  await flush(async () => {});
  expect(alertText()).toContain(message);

  remove.mockResolvedValue(undefined);
  await click(button(/^Try again$/));
  await flush(async () => {});
  expect(alertText()).toBeNull();
  expect(remove.mock.calls).toEqual([[id], [id]]);
}

/** Clears a record on a page whose account load failed, then retries once the account can be loaded. */
async function clearAfterFailedLoad(clearButton: RegExp, id: string, message: string) {
  expect(alertText()).toBeNull();
  await click(button(clearButton));
  await flush(async () => {});
  expect(alertText()).toContain(message);
  expect(remove).not.toHaveBeenCalled();

  load.mockResolvedValue(undefined);
  remove.mockResolvedValue(undefined);
  await click(button(/^Try again$/));
  await flush(async () => {});
  expect(alertText()).toBeNull();
  expect(load).toHaveBeenCalledTimes(2);
  expect(remove.mock.calls).toEqual([[id]]);
}

/** This browser has synced with an account before, and can't load it now. */
function failLoad() {
  localStorage.setItem("toolRecordSyncedIds", JSON.stringify({ accountId: "alex", collections: {} }));
  load.mockRejectedValue(new Error("offline"));
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  load.mockReset();
  load.mockResolvedValue(undefined);
  remove.mockReset();
  remove.mockRejectedValue(new Error("503"));
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("a clear the account didn't take", () => {
  it("is reported by Drill Sets", async () => {
    localStorage.setItem(
      "drillSets",
      JSON.stringify([
        {
          roundId: "7",
          sideKey: "aff",
          drills: [{ kind: "overview", rowIndex: null, prompt: "Overview", difficulty: "easy" }],
          updatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/DrillSetsPanel")).DrillSetsPanel);
    await clearThenRetry(/^Clear/, "7", "1 drill set couldn't be removed from your account.");
  });

  it("is reported by AI Judge Decision", async () => {
    localStorage.setItem(
      "judgeDecisions",
      JSON.stringify([
        {
          id: "d1",
          roundId: "round-1",
          paradigmName: "Tabula Rasa",
          sideNames: { primary: "Aff", secondary: "Neg" },
          result: { winner: "primary", keyVotingIssues: ["Issue"], rationale: "Rationale" },
          generatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/JudgeDecisionPanel")).JudgeDecisionPanel);
    await clearThenRetry(/^Clear all history/, "d1", "1 judge decision couldn't be removed from your account.");
  });

  it("is reported by Outcome Charts, for a round's counsel panel history", async () => {
    const { buildAndSaveVulnerabilityReport } = await import("../src/state/vulnerabilityReports");
    buildAndSaveVulnerabilityReport(sampleFlow(), "round-1");
    localStorage.setItem(
      "counselPanelAssessments",
      JSON.stringify([
        {
          id: "c1",
          roundId: "round-1",
          result: { overallAssessment: "Even", argumentAssessments: [] },
          generatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/VulnerabilityChartsPanel")).VulnerabilityChartsPanel);
    await clearThenRetry(/^Clear history$/, "c1", "1 AI counsel panel result couldn't be removed from your account.");
  });
});

describe("a clear made after the account load failed", () => {
  it("is reported by Drill Sets, and sent once the account loads", async () => {
    failLoad();
    localStorage.setItem(
      "drillSets",
      JSON.stringify([
        {
          roundId: "7",
          sideKey: "aff",
          drills: [{ kind: "overview", rowIndex: null, prompt: "Overview", difficulty: "easy" }],
          updatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/DrillSetsPanel")).DrillSetsPanel);
    await clearAfterFailedLoad(/^Clear/, "7", "1 drill set couldn't be removed from your account.");
  });

  it("is reported by AI Judge Decision, and sent once the account loads", async () => {
    failLoad();
    localStorage.setItem(
      "judgeDecisions",
      JSON.stringify([
        {
          id: "d1",
          roundId: "round-1",
          paradigmName: "Tabula Rasa",
          sideNames: { primary: "Aff", secondary: "Neg" },
          result: { winner: "primary", keyVotingIssues: ["Issue"], rationale: "Rationale" },
          generatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/JudgeDecisionPanel")).JudgeDecisionPanel);
    await clearAfterFailedLoad(/^Clear all history/, "d1", "1 judge decision couldn't be removed from your account.");
  });

  it("is reported by Outcome Charts, and sent once the account loads", async () => {
    failLoad();
    const { buildAndSaveVulnerabilityReport } = await import("../src/state/vulnerabilityReports");
    buildAndSaveVulnerabilityReport(sampleFlow(), "round-1");
    localStorage.setItem(
      "counselPanelAssessments",
      JSON.stringify([
        {
          id: "c1",
          roundId: "round-1",
          result: { overallAssessment: "Even", argumentAssessments: [] },
          generatedAt: 1,
        },
      ]),
    );
    await open((await import("../src/panels/VulnerabilityChartsPanel")).VulnerabilityChartsPanel);
    await clearAfterFailedLoad(/^Clear history$/, "c1", "1 AI counsel panel result couldn't be removed from your account.");
  });
});
