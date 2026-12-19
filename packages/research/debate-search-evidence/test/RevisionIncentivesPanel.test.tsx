// @vitest-environment jsdom
/**
 * @fileoverview `RevisionIncentivesPanel`: stale-evidence digest (undated vs
 * aged cites, singular/plural copy, revise links), reward leaderboard rows,
 * recent revisions list with the before/after diff toggle (no text captured,
 * unchanged text, changed text), and cross-tab storage refresh. Uses the real
 * localStorage-backed revision and evidence stores.
 */

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";

import { RevisionIncentivesPanel } from "../src/panels/RevisionIncentivesPanel";
import type { EvidenceLibraryEntry } from "../src/lib/shared-evidence-library";
import { saveEvidenceLibraryEntry } from "../src/state/evidenceLibraryEntries";
import { saveRevisionRecord, type CardRevisionRecord } from "../src/state/revisionHistory";
import { buttonByText, click, flush, mount } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

let view: Mounted;
const text = () => view.container.textContent ?? "";

const entry = (id: string, cite: string, argBlock = `Block ${id}`): EvidenceLibraryEntry => ({
  id,
  argBlock,
  wordCount: 100,
  topic: "Energy",
  caseArea: "DA",
  tags: [],
  kind: "card",
  text: "Some cut text.",
  cite,
});

const snap = (quality: number, citation = 0.4, year = 2010) => ({
  qualitySignals: [quality, quality],
  citationCompleteness: citation,
  evidenceYear: year,
  wordCount: 200,
});

const record = (id: string, patch: Partial<CardRevisionRecord> = {}): CardRevisionRecord => ({
  id,
  cardId: `card-${id}`,
  contributorId: "alice",
  revisedAt: "2026-01-01T00:00:00.000Z",
  before: snap(0.2),
  after: snap(0.9, 0.8, 2025),
  ...patch,
});

beforeEach(() => localStorage.clear());
afterEach(async () => {
  await view?.unmount();
  localStorage.clear();
});

describe("RevisionIncentivesPanel", () => {
  it("renders empty states for all three sections", async () => {
    view = await mount(createElement(RevisionIncentivesPanel));
    expect(text()).toContain("No stale cards right now");
    expect(text()).toContain("No card revisions recorded yet. The leaderboard fills in");
    expect(text()).toContain("No card revisions recorded yet.");
    expect(text()).not.toContain("Expand a row");
  });

  it("lists a single stale card in the singular with a revise link", async () => {
    saveEvidenceLibraryEntry(entry("e1", "", "Warming DA"));
    view = await mount(createElement(RevisionIncentivesPanel));
    expect(text()).toContain("1 card could use a fresher citation");
    expect(text()).toContain("Undated");
    expect(text()).toContain("Energy / DA");
    const link = view.container.querySelector<HTMLAnchorElement>('a[aria-label^="Revise"]')!;
    expect(link.getAttribute("href")).toBe("/research/cards/library?q=Warming%20DA");
    expect(link.getAttribute("aria-label")).toBe('Revise "Warming DA" in the Evidence Library');
  });

  it("sorts stale cards most urgent first: undated, then oldest", async () => {
    saveEvidenceLibraryEntry(entry("old", "Smith 2005", "Older"));
    saveEvidenceLibraryEntry(entry("older", "Jones 1999", "Oldest"));
    saveEvidenceLibraryEntry(entry("none", "", "Undated card"));
    saveEvidenceLibraryEntry(entry("fresh", `Lee ${new Date().getFullYear()}`, "Fresh"));
    view = await mount(createElement(RevisionIncentivesPanel));
    expect(text()).toContain("3 cards could use a fresher citation");
    const rows = Array.from(view.container.querySelectorAll("tbody tr")).map((r) => r.querySelector("td")?.textContent);
    expect(rows.slice(0, 3)).toEqual(["Undated card", "Oldest", "Older"]);
    expect(text()).not.toContain("Fresh");
    expect(text()).toMatch(/\d+y old/);
  });

  it("ranks contributors by reward points with tier and weak-card badges", async () => {
    saveRevisionRecord(record("r1"));
    saveRevisionRecord(record("r2", { cardId: "card-2", contributorId: "bob", before: snap(0.9), after: snap(0.9) }));
    view = await mount(createElement(RevisionIncentivesPanel));
    const leaderboard = Array.from(view.container.querySelectorAll("table")).find((t) => t.textContent?.includes("Reward points"))!;
    const rows = Array.from(leaderboard.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("alice");
    expect(rows[0].textContent).toContain("🌱 1");
    expect(rows[1].textContent).toContain("bob");
    expect(rows[1].textContent).toContain("—");
    expect(rows[0].querySelectorAll("td")[0].textContent).toBe("1");
    expect(rows[0].textContent).toMatch(/novice|apprentice|veteran|expert/);
  });

  it("explains when a revision has no captured text", async () => {
    saveRevisionRecord(record("r1"));
    view = await mount(createElement(RevisionIncentivesPanel));
    expect(text()).toContain("The 1 most recent revision, newest first.");
    await click(buttonByText("View diff", view.container)!);
    expect(text()).toContain("No before/after text was captured for this revision.");
    await click(buttonByText("Hide diff", view.container)!);
    expect(text()).not.toContain("No before/after text was captured");
  });

  it("reports unchanged text and shows a word-level diff when text changed", async () => {
    const same = { argBlock: "Warming", text: "Same words here.", cite: "Smith 24" };
    saveRevisionRecord(record("same", { beforeText: same, afterText: same, revisedAt: "2026-02-01T00:00:00.000Z" }));
    saveRevisionRecord(
      record("diff", {
        beforeText: { argBlock: "Warming", text: "Old claim about warming.", cite: "Smith 10" },
        afterText: { argBlock: "Warming", text: "New claim about warming.", cite: "Smith 10" },
      }),
    );
    view = await mount(createElement(RevisionIncentivesPanel));
    expect(text()).toContain("The 2 most recent revisions");
    const toggles = Array.from(view.container.querySelectorAll("button")).filter((b) => b.textContent === "View diff");
    await click(toggles[0]);
    expect(text()).toContain("No text fields changed in this revision.");
    await click(buttonByText("Hide diff", view.container)!);
    await click(Array.from(view.container.querySelectorAll("button")).filter((b) => b.textContent === "View diff")[1]);
    expect(text()).toContain("Card text");
    expect(text()).not.toContain("Citation");
    const removed = view.container.querySelector(".line-through");
    expect(removed?.textContent).toContain("Old");
    expect(text()).toContain("Before");
    expect(text()).toContain("After");
    expect(text()).toContain("New");
  });

  it("collapses one diff when another is opened", async () => {
    saveRevisionRecord(record("a", { revisedAt: "2026-02-01T00:00:00.000Z" }));
    saveRevisionRecord(record("b"));
    view = await mount(createElement(RevisionIncentivesPanel));
    const toggles = () => Array.from(view.container.querySelectorAll("button")).filter((b) => /diff$/.test(b.textContent ?? ""));
    await click(toggles()[0]);
    await click(toggles()[1]);
    expect(toggles().map((b) => b.textContent)).toEqual(["View diff", "Hide diff"]);
  });

  it("refreshes on relevant storage events only", async () => {
    view = await mount(createElement(RevisionIncentivesPanel));
    saveRevisionRecord(record("late"));
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" })));
    expect(text()).not.toContain("card-late");
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
    expect(text()).toContain("card-late");
  });
});
