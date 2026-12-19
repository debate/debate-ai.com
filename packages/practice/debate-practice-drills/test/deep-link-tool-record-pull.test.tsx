// @vitest-environment jsdom
/**
 * @fileoverview The outcome-chart (`?outcomeRound=`) and speech-summary
 * (`/summaries?round=`) deep links wait for the shared tool-record sync to pull
 * their collection before saying the linked record isn't here.
 *
 * Both stores are synced by `debate-search-evidence`'s account-sync catalog,
 * not by a merge of their own, so the panels read
 * `account-sync/tool-record-pull-state` (driven by `useToolRecordSync` in the
 * app). These tests drive that store and the real merge write path
 * (`writeLocalToolRecords`), the way the app does.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { FlowSummaryRecord } from "../src/state/flowSummaries";
import { sampleFlow } from "./helpers/flow";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/flow/response-outcome-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requestCounselPanelAssessment: vi.fn(),
}));
vi.mock("../src/flow/counsel-panel-assessments-client", () => ({
  listSavedCounselPanelAssessments: async () => null,
  saveCounselPanelAssessmentToAccount: async () => {},
  deleteSavedCounselPanelAssessmentFromAccount: async () => {},
}));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
const scrolled: Element[] = [];

const summary = (roundId: string): FlowSummaryRecord => ({
  roundId,
  summaries: [
    {
      rowIndex: 0,
      isHeading: false,
      argument: `Argument for ${roundId}`,
      originSpeech: "1AC",
      entries: [{ speech: "1AC", content: `Argument for ${roundId}` }],
      lastSpeech: "1AC",
      isUnanswered: true,
    },
  ],
});

/** Runs a pull-state change inside `act`, so subscribed panels re-render. */
async function step(change: (state: PullState) => void) {
  await flush(async () => {
    change(pull);
  });
}

/** Writes records into a collection the way the account merge does. */
async function mergeFromAccount(collectionKey: string, records: readonly unknown[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  const collection = findToolRecordCollection(collectionKey);
  if (!collection) throw new Error(`${collectionKey} is not a synced tool collection`);
  await flush(async () => {
    writeLocalToolRecords(collection, records);
  });
}

function note(container: HTMLElement) {
  return container.querySelector('[role="status"]')?.textContent ?? null;
}

async function openSummaries(search: string, local: FlowSummaryRecord[], before?: (state: PullState) => void) {
  localStorage.setItem("flowSummaries", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  const { FlowSummariesPanel } = await import("../src/panels/FlowSummariesPanel");
  view = await mount(createElement(FlowSummariesPanel));
  await flush(async () => {});
  return view.container;
}

async function openCharts(search: string, roundIds: string[], before?: (state: PullState) => void) {
  const { buildAndSaveVulnerabilityReport } = await import("../src/state/vulnerabilityReports");
  for (const id of roundIds) buildAndSaveVulnerabilityReport(sampleFlow(), id);
  nav.params = new URLSearchParams(search);
  before?.(pull);
  const { VulnerabilityChartsPanel } = await import("../src/panels/VulnerabilityChartsPanel");
  view = await mount(createElement(VulnerabilityChartsPanel));
  await flush(async () => {});
  return view.container;
}

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  pull = await import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  pull.resetToolRecordPull();
});

describe("FlowSummariesPanel ?round= while the account pull runs", () => {
  it("says it is looking, not that the summary is missing, then outlines it once the pull brings it in", async () => {
    const container = await openSummaries("round=r2", [summary("r1")], (s) => s.beginToolRecordPull());
    expect(note(container)).toBe("Looking for round r2's saved summary in your account…");
    // The extraction form is not started on a round that may still arrive.
    expect(container.querySelector<HTMLInputElement>("#flow-summaries-extract-round-id")!.value).toBe("");

    await mergeFromAccount("flowSummaries", [summary("r1"), summary("r2")]);
    await step((s) => s.markToolRecordCollectionPulled("flowSummaries", true));

    expect(note(container)).toBeNull();
    const linked = container.querySelectorAll('[data-linked="true"]');
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round r2");
    expect(scrolled).toEqual([linked[0]]);
    expect(container.querySelector<HTMLInputElement>("#flow-summaries-extract-round-id")!.value).toBe("");
  });

  it("waits on its own collection, not another one", async () => {
    const container = await openSummaries("round=r2", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("vulnerabilityReports", true));
    expect(note(container)).toBe("Looking for round r2's saved summary in your account…");
  });

  it("says the account was checked once the pull finds nothing, and starts the form on that round", async () => {
    const container = await openSummaries("round=gone", [summary("r1")], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("flowSummaries", true));

    expect(note(container)).toContain("There's no saved summary for round gone on this device or in your account.");
    expect(container.querySelector<HTMLInputElement>("#flow-summaries-extract-round-id")!.value).toBe("gone");
  });

  it("says the account couldn't be checked when the pull failed", async () => {
    const container = await openSummaries("round=gone", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("flowSummaries", false));

    expect(note(container)).toContain("on this device yet, and your account couldn't be checked");
  });

  it("says the account couldn't be checked when signed out (nobody pulling)", async () => {
    const container = await openSummaries("round=gone", []);
    expect(note(container)).toContain("on this device yet, and your account couldn't be checked");
  });

  it("outlines a summary already on this device without waiting for the pull", async () => {
    const container = await openSummaries("round=r1", [summary("r1")], (s) => s.beginToolRecordPull());
    expect(note(container)).toBeNull();
    expect(container.querySelectorAll('[data-linked="true"]')).toHaveLength(1);
  });

  it("treats a tab that already reconciled as checked", async () => {
    const container = await openSummaries("round=gone", [], (s) => {
      s.beginToolRecordPull();
      s.finishToolRecordPull(true);
    });
    expect(note(container)).toContain("on this device or in your account");
  });
});

describe("VulnerabilityChartsPanel ?outcomeRound= while the account pull runs", () => {
  it("says it is looking, then outlines the chart once the pull brings it in", async () => {
    const container = await openCharts("outcomeRound=8", ["7"], (s) => s.beginToolRecordPull());
    expect(note(container)).toBe("Looking for the linked round's outcome chart in your account…");
    expect(container.querySelector('[data-linked="true"]')).toBeNull();

    // Build round 8's report elsewhere and bring it in through the merge's write path.
    const { buildAndSaveVulnerabilityReport, listVulnerabilityReports } = await import(
      "../src/state/vulnerabilityReports"
    );
    buildAndSaveVulnerabilityReport(sampleFlow(), "8");
    const reports = listVulnerabilityReports();
    localStorage.removeItem("vulnerabilityReports");
    buildAndSaveVulnerabilityReport(sampleFlow(), "7");
    await mergeFromAccount("vulnerabilityReports", reports);
    await step((s) => s.markToolRecordCollectionPulled("vulnerabilityReports", true));

    expect(note(container)).toBeNull();
    const linked = container.querySelectorAll('[data-linked="true"]');
    expect(linked).toHaveLength(1);
    expect(linked[0].querySelector("h2")?.textContent).toBe("Round 8");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("says the account was checked once the pull finds nothing", async () => {
    const container = await openCharts("outcomeRound=gone", ["7"], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("vulnerabilityReports", true));
    expect(note(container)).toBe(
      "The linked round's outcome chart isn't on this device or in your account. It may have been cleared — generate it again from that round's flow.",
    );
  });

  it("says the account couldn't be checked when the pull failed or nobody is pulling", async () => {
    const failed = await openCharts("outcomeRound=gone", ["7"], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("vulnerabilityReports", false));
    expect(note(failed)).toContain("isn't on this device, and your account couldn't be checked (signed out or offline)");
    await view?.unmount();
    view = null;
    pull.resetToolRecordPull();
    localStorage.clear();

    const signedOut = await openCharts("outcomeRound=gone", ["7"]);
    expect(note(signedOut)).toContain("isn't on this device, and your account couldn't be checked (signed out or offline)");
  });

  it("goes back to unchecked on sign-out mid-pull", async () => {
    const container = await openCharts("outcomeRound=gone", [], (s) => s.beginToolRecordPull());
    expect(note(container)).toContain("Looking for");
    await step((s) => s.resetToolRecordPull());
    expect(note(container)).toContain("your account couldn't be checked");
  });
});
