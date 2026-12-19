// @vitest-environment jsdom
/**
 * @fileoverview `CardScoringPanel`: scoring a card (validation, persistence,
 * ranking), tracked-topic keyword fill, bulk import summaries, the per-card AI
 * assessment (success, refresh, failure), the contributor score-trend section
 * and cross-tab storage refresh. State modules run on real localStorage; only
 * the AI proxy client and the Radix Select (not openable in jsdom) are stubbed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

vi.mock("../src/ui/primitives/select", () => import("./helpers/select-mock"));
const ai = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../src/lib/llm-card-scoring-client", () => ({ requestCardScoringAiAssessment: ai.request }));

import { CardScoringPanel } from "../src/panels/CardScoringPanel";
import { getAiAssessment } from "../src/state/aiCardAssessments";
import { getScoredCard, listScoredCards } from "../src/state/cardScores";
import { saveTrackedArgument } from "../src/state/trackedArguments";
import { buttonByText, choose, click, flush, mount, type } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

let view: Mounted;
const $ = (id: string) => view.container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
const text = () => view.container.textContent ?? "";

const assessment = {
  overallScore: 77,
  verdict: "Strong, clear evidence.",
  notes: { relevance: "R-note", clarity: "C-note", uniqueness: "U-note", evidenceQuality: "E-note", usability: "S-note" },
};

async function submitCard(id: string, body: string, extra: Record<string, string> = {}) {
  await type($("card-score-id"), id);
  await type($("card-score-text"), body);
  for (const [field, value] of Object.entries(extra)) await type($(`card-score-${field}`), value);
  await click(buttonByText("Score card", view.container)!);
}

beforeEach(() => {
  localStorage.clear();
  ai.request.mockReset().mockResolvedValue(assessment);
});
afterEach(async () => {
  await view?.unmount();
  localStorage.clear();
});

describe("CardScoringPanel", () => {
  it("starts with an empty state and no trend section", async () => {
    view = await mount(createElement(CardScoringPanel));
    expect(text()).toContain("No cards scored yet.");
    expect(text()).not.toContain("My score trend");
  });

  it("requires an id and text before scoring", async () => {
    view = await mount(createElement(CardScoringPanel));
    await click(buttonByText("Score card", view.container)!);
    expect(text()).toContain("Card ID is required.");
    await type($("card-score-id"), "a-1");
    await click(buttonByText("Score card", view.container)!);
    expect(text()).toContain("Card text is required.");
    expect(listScoredCards()).toEqual([]);
  });

  it("scores a card with parsed keywords and a clamped quality, clears the form, and ranks it", async () => {
    view = await mount(createElement(CardScoringPanel));
    await submitCard("warming-1", "  Warming causes extinction of many species.  ", {
      keywords: " warming , ,extinction ",
      quality: "7",
    });
    const saved = getScoredCard("warming-1")!;
    expect(saved.text).toBe("Warming causes extinction of many species.");
    expect(saved.argBlockKeywords).toEqual(["warming", "extinction"]);
    expect(saved.qualitySignals).toEqual([1]);
    expect(text()).toContain("warming-1");
    expect(text()).toMatch(/overall \d+\/100/);
    for (const label of ["Relevance", "Clarity", "Uniqueness", "Evidence quality", "Usability"]) expect(text()).toContain(label);
    expect($("card-score-id").value).toBe("");
    expect($("card-score-quality").value).toBe("0.5");
    expect(text()).not.toContain("Card ID is required.");
  });

  it("treats an unparseable quality as zero and flags duplicates", async () => {
    view = await mount(createElement(CardScoringPanel));
    const body = "The exact same card text repeated verbatim for duplicate detection purposes here.";
    await submitCard("dup-1", body, { quality: "abc" });
    expect(getScoredCard("dup-1")!.qualitySignals).toEqual([0]);
    await submitCard("dup-2", body);
    expect(text()).toContain("Likely duplicate");
  });

  it("fills keywords from a tracked topic and explains the failure cases", async () => {
    saveTrackedArgument({ id: "t1", topic: "Energy", argBlock: "Nuclear Power Bad" } as never);
    view = await mount(createElement(CardScoringPanel));
    await click(buttonByText("Use tracked keywords", view.container)!);
    expect(text()).toContain("Choose a topic first.");
    await type($("card-score-topic"), "Unknown");
    await click(buttonByText("Use tracked keywords", view.container)!);
    expect(text()).toContain('"Unknown" has no tracked arguments yet');
    await click(buttonByText("Energy", view.container)!);
    expect($("card-score-topic").value).toBe("Energy");
    await click(buttonByText("Use tracked keywords", view.container)!);
    expect($("card-score-keywords").value).toContain("Nuclear Power Bad");
    expect($("card-score-keywords").value).toContain("nuclear");
    expect(text()).not.toContain("has no tracked arguments yet");
  });

  it("imports a bulk batch and reports imported and skipped entries", async () => {
    view = await mount(createElement(CardScoringPanel));
    const bulk = view.container.querySelector<HTMLTextAreaElement>("textarea:not(#card-score-text)")!;
    await click(buttonByText("Import cards", view.container)!);
    expect(text()).toContain("Paste at least one card first.");

    await type(bulk, "id: b-1\nkeywords: a, b\nquality: 0.9\nFirst card body text\n---\nid: b-2\nSecond card body\n---\nno id line here");
    await click(buttonByText("Import cards", view.container)!);
    expect(text()).toContain("Imported 2 cards. Skipped 1 malformed entry.");
    expect(listScoredCards().map((c) => c.id).sort()).toEqual(["b-1", "b-2"]);
    expect(bulk.value).toBe("");

    await type(bulk, "---\nid: only-id");
    await click(buttonByText("Import cards", view.container)!);
    expect(text()).toContain("No cards imported");
    expect(text()).toContain("missing an id or text");
  });

  it("reports a single imported card in the singular", async () => {
    view = await mount(createElement(CardScoringPanel));
    const bulk = view.container.querySelector<HTMLTextAreaElement>("textarea:not(#card-score-text)")!;
    await type(bulk, "id: solo\nOnly card");
    await click(buttonByText("Import cards", view.container)!);
    expect(text()).toContain("Imported 1 card.");
    expect(text()).not.toContain("Skipped");
  });

  it("requests an AI assessment, persists it, and offers a refresh", async () => {
    view = await mount(createElement(CardScoringPanel));
    await submitCard("ai-1", "Body of the card", { keywords: "x, y" });
    await click(buttonByText("Get AI assessment", view.container)!);
    expect(ai.request).toHaveBeenCalledWith({ text: "Body of the card", argBlockKeywords: ["x", "y"] });
    expect(getAiAssessment("ai-1")).toMatchObject({ overallScore: 77 });
    expect(text()).toContain("Strong, clear evidence.");
    expect(text()).toContain("Evidence quality: E-note");
    expect(buttonByText("Get AI assessment", view.container)).toBeUndefined();
    await click(buttonByText("Refresh AI assessment", view.container)!);
    expect(ai.request).toHaveBeenCalledTimes(2);
  });

  it("shows a per-card error when the AI request fails, with a generic fallback", async () => {
    view = await mount(createElement(CardScoringPanel));
    await submitCard("ai-2", "Body");
    ai.request.mockRejectedValueOnce(new Error("Sign in to use AI features."));
    await click(buttonByText("Get AI assessment", view.container)!);
    expect(text()).toContain("Sign in to use AI features.");
    ai.request.mockRejectedValueOnce("weird");
    await click(buttonByText("Get AI assessment", view.container)!);
    expect(text()).toContain("AI assessment failed.");
    expect(getAiAssessment("ai-2")).toBeUndefined();
  });

  it("disables the button and shows progress while the request is pending", async () => {
    let finish!: (v: unknown) => void;
    ai.request.mockReturnValue(new Promise((r) => (finish = r)));
    view = await mount(createElement(CardScoringPanel));
    await submitCard("ai-3", "Body");
    await click(buttonByText("Get AI assessment", view.container)!);
    const busy = buttonByText("Scoring…", view.container)!;
    expect(busy.disabled).toBe(true);
    await flush(() => finish(assessment));
    expect(text()).toContain("Refresh AI assessment");
  });

  it("charts a contributor's history and switches between contributors", async () => {
    view = await mount(createElement(CardScoringPanel));
    await submitCard("c-1", "Alpha card body", { contributor: "alex" });
    await submitCard("c-2", "Beta card body", { contributor: "bea" });
    expect(text()).toContain("My score trend");
    const picker = view.container.querySelector<HTMLSelectElement>('[data-testid="select"]')!;
    expect(Array.from(picker.options).map((o) => o.value)).toEqual(["", "alex", "bea"]);
    expect(text()).toContain("— c-1");
    await choose(picker, "bea");
    expect(text()).toContain("— c-2");
    expect(text()).not.toContain("— c-1");
  });

  it("refreshes from another tab's scoring writes but ignores unrelated storage events", async () => {
    view = await mount(createElement(CardScoringPanel));
    localStorage.setItem(
      "cardScores",
      JSON.stringify([{ id: "remote-1", text: "Remote card", argBlockKeywords: [], qualitySignals: [0.5] }]),
    );
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "somethingElse" }));
    });
    expect(text()).toContain("No cards scored yet.");
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "cardScores" }));
    });
    expect(text()).toContain("remote-1");
  });
});
