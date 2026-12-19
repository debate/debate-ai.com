/**
 * @fileoverview The "first pull finished" signal deep-linked panels wait on
 * before calling a record missing (`account-sync/tool-record-pull-state`).
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginToolRecordPull,
  finishToolRecordPull,
  getToolRecordPullStatus,
  markToolRecordCollectionPulled,
  resetToolRecordPull,
  subscribeToolRecordPull,
} from "../../src/account-sync/tool-record-pull-state";

afterEach(() => resetToolRecordPull());

describe("tool-record pull state", () => {
  it("reads as unchecked, never pending, when nobody is pulling", () => {
    expect(getToolRecordPullStatus("flowSummaries")).toBe("unchecked");
  });

  it("is pending for every collection until the pull reports it", () => {
    beginToolRecordPull();
    expect(getToolRecordPullStatus("flowSummaries")).toBe("pending");
    expect(getToolRecordPullStatus("vulnerabilityReports")).toBe("pending");

    markToolRecordCollectionPulled("flowSummaries", true);
    expect(getToolRecordPullStatus("flowSummaries")).toBe("checked");
    expect(getToolRecordPullStatus("vulnerabilityReports")).toBe("pending");

    markToolRecordCollectionPulled("vulnerabilityReports", false);
    expect(getToolRecordPullStatus("vulnerabilityReports")).toBe("unchecked");
  });

  it("uses the finish default for collections the pull never reported", () => {
    beginToolRecordPull();
    finishToolRecordPull(true);
    expect(getToolRecordPullStatus("flowSummaries")).toBe("checked");

    resetToolRecordPull();
    beginToolRecordPull();
    markToolRecordCollectionPulled("flowSummaries", true);
    finishToolRecordPull(false);
    expect(getToolRecordPullStatus("flowSummaries")).toBe("checked");
    expect(getToolRecordPullStatus("vulnerabilityReports")).toBe("unchecked");
  });

  it("keeps a finished tab's answers through a later re-sync", () => {
    beginToolRecordPull();
    markToolRecordCollectionPulled("flowSummaries", true);
    finishToolRecordPull(false);

    beginToolRecordPull();
    expect(getToolRecordPullStatus("flowSummaries")).toBe("checked");
    expect(getToolRecordPullStatus("vulnerabilityReports")).toBe("unchecked");
  });

  it("forgets everything on reset (sign-out)", () => {
    beginToolRecordPull();
    markToolRecordCollectionPulled("flowSummaries", true);
    finishToolRecordPull(true);
    resetToolRecordPull();
    expect(getToolRecordPullStatus("flowSummaries")).toBe("unchecked");

    beginToolRecordPull();
    expect(getToolRecordPullStatus("flowSummaries")).toBe("pending");
  });

  it("notifies subscribers on each change, not on no-ops, and survives a throwing one", () => {
    const listener = vi.fn();
    const unsubscribeBad = subscribeToolRecordPull(() => {
      throw new Error("boom");
    });
    const unsubscribe = subscribeToolRecordPull(listener);

    beginToolRecordPull();
    beginToolRecordPull();
    markToolRecordCollectionPulled("flowSummaries", true);
    markToolRecordCollectionPulled("flowSummaries", true);
    finishToolRecordPull(false);
    finishToolRecordPull(false);
    resetToolRecordPull();
    resetToolRecordPull();
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    unsubscribeBad();
    beginToolRecordPull();
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
