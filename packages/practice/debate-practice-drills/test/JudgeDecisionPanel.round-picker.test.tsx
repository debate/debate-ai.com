// @vitest-environment jsdom
/**
 * @fileoverview The AI Judge Decision page's saved-round picker and its
 * per-round "Judge paradigm for this round" select: picking a saved round
 * fills the Round ID, a round missing its paradigm can get one saved right
 * there (and then be decided), a round missing its flow summary links to
 * Speech Transcript Summaries, and a synced write refreshes the list.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { getJudgeParadigm } from "@debate-ai/speech-writer/src/judge/judge-paradigms";
import { JudgeDecisionPanel } from "../src/panels/JudgeDecisionPanel";
import { saveFlowSummary } from "../src/state/flowSummaries";
import { getJudgeParadigmSelection, saveJudgeParadigmSelection } from "../src/state/judgeParadigmSelections";
import { button } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const ai = vi.hoisted(() => ({ requestJudgeDecision: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: ai.requestJudgeDecision }));
vi.mock("../src/round/judge-decisions-client", () => ({
  listSavedJudgeDecisions: async () => null,
  saveJudgeDecisionToAccount: async () => {},
  deleteSavedJudgeDecisionFromAccount: async () => {},
}));

let view: Mounted | null = null;
const container = () => view!.container;
const text = () => container().textContent ?? "";
const roundInput = () => container().querySelector("#judge-decision-round-id") as HTMLInputElement;
const paradigmSelect = () => container().querySelector("#judge-decision-round-paradigm") as HTMLSelectElement | null;
const picker = () => container().querySelector('[data-testid="saved-round-picker"]');
const pickerButton = (roundId: string) =>
  Array.from(picker()?.querySelectorAll("button") ?? []).find((el) =>
    el.textContent?.startsWith(`Round ${roundId}`),
  ) as HTMLButtonElement | undefined;

function seedSummary(roundId: string) {
  saveFlowSummary({
    roundId,
    summaries: [
      {
        rowIndex: 0,
        isHeading: false,
        argument: "Solvency deficit",
        originSpeech: "1NC",
        entries: [{ speech: "1NC", content: "Solvency deficit" }],
        lastSpeech: "1NC",
        isUnanswered: true,
      },
    ],
  });
}

async function choose(select: HTMLSelectElement, value: string) {
  await flush(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function open() {
  view = await mount(createElement(JudgeDecisionPanel));
}

beforeEach(() => {
  localStorage.clear();
  ai.requestJudgeDecision.mockReset();
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("saved-round picker", () => {
  it("points to Speech Transcript Summaries when no round is saved", async () => {
    await open();
    expect(picker()).toBeNull();
    const empty = container().querySelector('[data-testid="saved-round-picker-empty"]');
    expect(empty?.textContent).toContain("No saved rounds yet.");
    expect(empty?.querySelector("a")?.getAttribute("href")).toBe("/summaries");
    expect(paradigmSelect()).toBeNull();
  });

  it("lists saved rounds with what each still needs, ready rounds first", async () => {
    seedSummary("round-2");
    seedSummary("round-1");
    saveJudgeParadigmSelection({ roundId: "round-1", paradigm: getJudgeParadigm("critic")! });
    saveJudgeParadigmSelection({ roundId: "round-3", paradigm: getJudgeParadigm("policymaker")! });
    await open();

    const labels = Array.from(picker()!.querySelectorAll("button")).map((el) => el.textContent);
    expect(labels[0]).toMatch(/^Round round-1Ready · /);
    expect(labels[1]).toBe("Round round-2Needs a judge paradigm");
    expect(labels[2]).toBe("Round round-3Needs a flow summary");
    const addSummary = Array.from(picker()!.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(addSummary).toEqual(["/summaries"]);
  });

  it("fills the Round ID when a round is picked and marks it pressed", async () => {
    seedSummary("round-7");
    await open();

    await click(pickerButton("round-7")!);
    expect(roundInput().value).toBe("round-7");
    expect(pickerButton("round-7")!.getAttribute("aria-pressed")).toBe("true");
    expect(paradigmSelect()?.value).toBe("");
    expect(text()).toContain('No paradigm saved for round "round-7" yet.');
  });

  it("saves a paradigm for the round, then decides it", async () => {
    seedSummary("round-7");
    await open();
    await click(pickerButton("round-7")!);

    await click(button(container(), "Get AI judge decision"));
    expect(text()).toContain("pick one under Judge paradigm for this round");

    await choose(paradigmSelect()!, "critic");
    expect(getJudgeParadigmSelection("round-7")?.paradigm.id).toBe("critic");
    expect(text()).toContain('Saved for round "round-7"');
    expect(pickerButton("round-7")!.textContent).toContain("Ready · ");
    expect(text()).not.toContain("pick one under Judge paradigm for this round");

    ai.requestJudgeDecision.mockResolvedValueOnce({
      winner: "primary",
      keyVotingIssues: ["The uncontested case"],
      rationale: "Aff extends the case.",
    });
    await click(button(container(), "Get AI judge decision"));
    expect(ai.requestJudgeDecision).toHaveBeenCalledTimes(1);
    expect(ai.requestJudgeDecision.mock.calls[0][0].paradigm.id).toBe("critic");
    expect(text()).toContain("The uncontested case");
    expect(pickerButton("round-7")!.textContent).toContain("1 decision");
  });

  it("shows and keeps a round's saved paradigm, including a custom one", async () => {
    seedSummary("round-1");
    saveJudgeParadigmSelection({
      roundId: "round-1",
      paradigm: { ...getJudgeParadigm("critic")!, id: "custom", name: "My coach" },
    });
    await open();
    await type(roundInput(), "round-1");

    expect(paradigmSelect()!.value).toBe("custom");
    expect(paradigmSelect()!.selectedOptions[0].textContent).toBe("My coach");
    await choose(paradigmSelect()!, "custom");
    expect(getJudgeParadigmSelection("round-1")?.paradigm.name).toBe("My coach");

    await choose(paradigmSelect()!, "policymaker");
    expect(getJudgeParadigmSelection("round-1")?.paradigm.id).toBe("policymaker");
  });

  it("refreshes when another tab or the account merge writes a round's sources", async () => {
    await open();
    expect(picker()).toBeNull();

    seedSummary("round-synced");
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "flowSummaries" }));
    });
    expect(pickerButton("round-synced")).toBeDefined();

    // Writes to unrelated keys don't need a refresh, but must not break anything.
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "somethingElse" }));
    });
    expect(pickerButton("round-synced")).toBeDefined();
  });
});
