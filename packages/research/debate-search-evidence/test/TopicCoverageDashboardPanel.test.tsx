// @vitest-environment jsdom
/**
 * @fileoverview `TopicCoverageDashboardPanel`: topic selection, checklist
 * add/remove with validation, missing/thin/covered badges derived from
 * evidence cards, untracked blocks, the cross-topic heatmap, coverage-trend
 * snapshots and cross-tab storage refresh, on the real localStorage stores.
 */

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";

import { TopicCoverageDashboardPanel } from "../src/panels/TopicCoverageDashboardPanel";
import type { EvidenceLibraryEntry } from "../src/lib/shared-evidence-library";
import { saveEvidenceLibraryEntry } from "../src/state/evidenceLibraryEntries";
import { listCoverageSnapshots } from "../src/state/topicCoverageSnapshots";
import { listTrackedArguments, saveTrackedArgument } from "../src/state/trackedArguments";
import { buttonByText, click, flush, mount, type } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

let view: Mounted;
const $ = (id: string) => view.container.querySelector<HTMLInputElement>(`#${id}`)!;
const text = () => view.container.textContent ?? "";
const btn = (label: string) => buttonByText(label, view.container)!;

const track = (topic: string, argBlock: string, category?: string) =>
  saveTrackedArgument({ id: `${topic}-${argBlock}`, topic, argBlock, ...(category ? { category } : {}) });

let n = 0;
const card = (topic: string, argBlock: string, wordCount: number): EvidenceLibraryEntry => ({
  id: `card-${n++}`,
  argBlock,
  wordCount,
  topic,
  caseArea: "DA",
  tags: [],
  kind: "card",
  text: "text",
  cite: "Smith 24",
});
const addCards = (topic: string, argBlock: string, count: number, words: number) => {
  for (let i = 0; i < count; i++) saveEvidenceLibraryEntry(card(topic, argBlock, words));
};

beforeEach(() => {
  localStorage.clear();
  n = 0;
});
afterEach(async () => {
  await view?.unmount();
  localStorage.clear();
});

describe("TopicCoverageDashboardPanel", () => {
  it("prompts for a topic when none is chosen and hides the heatmap", async () => {
    view = await mount(createElement(TopicCoverageDashboardPanel));
    expect(text()).toContain("Enter a topic above to view or build its coverage checklist.");
    expect(text()).not.toContain("Cross-topic comparison");
    expect(view.container.querySelector("#coverage-argblock")).toBeNull();
  });

  it("shows an empty checklist for a new topic and validates the add form", async () => {
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await type($("coverage-topic"), "  Energy ");
    expect(text()).toContain("No tracked arguments yet for Energy.");
    await click(btn("Add to checklist"));
    expect(text()).toContain("Argument block name is required.");
    expect(listTrackedArguments("Energy")).toEqual([]);
  });

  it("adds a tracked argument with optional category and clears the form", async () => {
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await type($("coverage-topic"), "Energy");
    await type($("coverage-argblock"), " Warming DA ");
    await type($("coverage-category"), " DA ");
    await click(btn("Add to checklist"));
    expect(listTrackedArguments("Energy")).toMatchObject([{ argBlock: "Warming DA", category: "DA", topic: "Energy" }]);
    expect(text()).toContain("Missing");
    expect(text()).toContain("Warming DA");
    expect(text()).toContain("0 cards · 0 words");
    expect(text()).toContain("0/1 arguments covered, 0 thin, 1 missing");
    expect($("coverage-argblock").value).toBe("");
    expect(text()).not.toContain("is required");
    await type($("coverage-argblock"), "Spending DA");
    await click(btn("Add to checklist"));
    expect(listTrackedArguments("Energy").find((r) => r.argBlock === "Spending DA")!.category).toBeUndefined();
  });

  it("classifies missing, thin and covered arguments from evidence cards", async () => {
    track("Energy", "Covered DA", "DA");
    track("Energy", "Thin CP");
    track("Energy", "Missing K");
    addCards("Energy", "Covered DA", 3, 250);
    addCards("Energy", "Thin CP", 1, 50);
    addCards("Energy", "Untracked T", 2, 100);
    addCards("Other", "Missing K", 5, 500);
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await click(btn("Energy"));
    expect(text()).toContain("1/3 arguments covered, 1 thin, 1 missing (plus 1 untracked block with submitted cards)");
    expect(text()).toContain("3 cards · 750 words");
    expect(text()).toContain("1 card · 50 words");
    expect(text()).toContain("Needs the most work:");
    expect(text()).toContain("Untracked (cards filed here, but not on the checklist)");
    const untracked = view.container.querySelector(".border-dashed")!;
    expect(untracked.textContent).toContain("Untracked T");
    expect(untracked.textContent).toContain("2 cards · 200 words");
    expect(untracked.textContent).not.toContain("Remove");
    expect(text()).toContain("Covered");
    expect(text()).toContain("Thin");
  });

  it("removes a tracked argument", async () => {
    track("Energy", "Warming DA");
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await click(btn("Energy"));
    await click(btn("Remove"));
    expect(listTrackedArguments("Energy")).toEqual([]);
    expect(text()).toContain("No tracked arguments yet for Energy.");
  });

  it("highlights the selected topic button and switches between topics", async () => {
    track("Energy", "A");
    track("Trade", "B");
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await click(btn("Energy"));
    expect(text()).toContain("A");
    await click(btn("Trade"));
    expect($("coverage-topic").value).toBe("Trade");
    expect(text()).toContain("0/1 arguments covered");
    expect(text()).not.toContain("Needs the most work: A");
  });

  it("renders the cross-topic heatmap once two topics are tracked", async () => {
    track("Energy", "A");
    track("Trade", "B");
    addCards("Trade", "B", 3, 300);
    view = await mount(createElement(TopicCoverageDashboardPanel));
    expect(text()).toContain("Cross-topic comparison");
    const rows = Array.from(view.container.querySelectorAll("tbody tr"));
    const energy = rows.find((r) => r.textContent?.startsWith("Energy"))!;
    const trade = rows.find((r) => r.textContent?.startsWith("Trade"))!;
    expect(Array.from(energy.querySelectorAll("td")).map((td) => td.textContent)).toEqual(["Energy", "1", "0", "0", "0%"]);
    expect(Array.from(trade.querySelectorAll("td")).map((td) => td.textContent)).toEqual(["Trade", "0", "0", "1", "100%"]);
    expect((energy.querySelectorAll("td")[1] as HTMLElement).style.backgroundColor).not.toBe("");
    expect((energy.querySelectorAll("td")[2] as HTMLElement).style.backgroundColor).toBe("");
  });

  it("records, lists and clears coverage snapshots", async () => {
    track("Energy", "A");
    addCards("Energy", "A", 3, 300);
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await click(btn("Energy"));
    expect(text()).not.toContain("Coverage trend");
    await click(btn("Record snapshot"));
    expect(listCoverageSnapshots("Energy")).toHaveLength(1);
    expect(text()).toContain("Coverage trend");
    expect(text()).toContain("1/1 covered · 0 thin · 0 missing");
    await click(btn("Record snapshot"));
    expect(listCoverageSnapshots("Energy")).toHaveLength(2);
    await click(btn("Clear trend history"));
    expect(listCoverageSnapshots("Energy")).toEqual([]);
    expect(text()).not.toContain("Coverage trend");
  });

  it("refreshes from other tabs' writes but ignores unrelated storage keys", async () => {
    view = await mount(createElement(TopicCoverageDashboardPanel));
    await type($("coverage-topic"), "Energy");
    track("Energy", "Remote DA");
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" })));
    expect(text()).not.toContain("Remote DA");
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
    expect(text()).toContain("Remote DA");
    expect(text()).toContain("Energy");
  });
});
