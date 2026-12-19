// @vitest-environment jsdom
/**
 * @fileoverview `JudgeDecisionPanel` form edge cases: the `?roundId=` prefill,
 * blank side names falling back to "Primary"/"Secondary", non-Error failures,
 * un-ticking a paradigm and clearing one saved decision.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { getJudgeParadigm } from "@debate-ai/speech-writer/src/judge/judge-paradigms";
import { JudgeDecisionPanel } from "../src/panels/JudgeDecisionPanel";
import { saveFlowSummary } from "../src/state/flowSummaries";
import { saveJudgeParadigmSelection } from "../src/state/judgeParadigmSelections";
import { button } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const h = vi.hoisted(() => ({ params: null as URLSearchParams | null, judge: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => h.params }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: h.judge }));
vi.mock("../src/round/judge-decisions-client", () => ({
  listSavedJudgeDecisions: async () => null,
  saveJudgeDecisionToAccount: async () => {},
  deleteSavedJudgeDecisionFromAccount: async () => {},
}));

let view: Mounted;
const text = () => view.container.textContent ?? "";
const input = (selector: string) => view.container.querySelector(selector) as HTMLInputElement;
const checkboxes = () => Array.from(view.container.querySelectorAll('label input[type="checkbox"]')) as HTMLInputElement[];

function seedRound(roundId: string) {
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
  saveJudgeParadigmSelection({ roundId, paradigm: getJudgeParadigm("flow")! });
}

const verdict = (winner: "primary" | "secondary") => ({ winner, keyVotingIssues: ["Issue"], rationale: "Because." });

async function render(search: string | null = null) {
  h.params = search === null ? null : new URLSearchParams(search);
  view = await mount(createElement(JudgeDecisionPanel));
}

beforeEach(() => {
  localStorage.clear();
  h.judge.mockReset();
});

afterEach(async () => {
  await view.unmount();
});

describe("JudgeDecisionPanel form", () => {
  it("prefills the Round ID from ?roundId=", async () => {
    await render("roundId=round-42");
    expect(input("#judge-decision-round-id").value).toBe("round-42");
  });

  it("leaves the Round ID blank without the param", async () => {
    await render("other=1");
    expect(input("#judge-decision-round-id").value).toBe("");
  });

  it("falls back to Primary/Secondary when side names are blank", async () => {
    seedRound("r1");
    await render();
    h.judge.mockResolvedValueOnce(verdict("secondary"));
    await type(input("#judge-decision-round-id"), "r1");
    await type(input("#judge-decision-primary"), "  ");
    await type(input("#judge-decision-secondary"), "");
    await click(button(view.container, "Get AI judge decision"));
    expect(h.judge.mock.calls[0][0].sideNames).toEqual({ primary: "Primary", secondary: "Secondary" });
    expect(text()).toContain("Secondary wins");
  });

  it("sends custom side names, editable from the primary field", async () => {
    seedRound("r2");
    await render();
    h.judge.mockResolvedValueOnce(verdict("primary"));
    await type(input("#judge-decision-round-id"), "r2");
    await type(input("#judge-decision-primary"), "Lakeside");
    expect(input("#judge-decision-primary").value).toBe("Lakeside");
    await click(button(view.container, "Get AI judge decision"));
    expect(h.judge.mock.calls[0][0].sideNames.primary).toBe("Lakeside");
    expect(text()).toContain("Lakeside wins");
  });

  it("uses a generic message for a non-Error single-decision failure", async () => {
    seedRound("r3");
    await render();
    h.judge.mockRejectedValueOnce("nope");
    await type(input("#judge-decision-round-id"), "r3");
    await click(button(view.container, "Get AI judge decision"));
    expect(text()).toContain("AI judge decision failed.");
    expect(text()).toContain("No AI judge decisions yet.");
    expect(button(view.container, "Get AI judge decision").disabled).toBe(false);
  });

  it("uses a generic message for a non-Error panel failure and lets a paradigm be un-ticked", async () => {
    seedRound("r4");
    await render();
    await type(input("#judge-decision-round-id"), "r4");
    await click(checkboxes()[0]);
    await click(checkboxes()[1]);
    expect(checkboxes()[0].checked).toBe(true);
    await click(checkboxes()[0]);
    expect(checkboxes()[0].checked).toBe(false);
    await click(button(view.container, "Run multi-judge panel"));
    expect(text()).toContain("Select at least 2 paradigms");

    await click(checkboxes()[0]);
    h.judge.mockRejectedValueOnce(undefined);
    await click(button(view.container, "Run multi-judge panel"));
    expect(text()).toContain("Multi-judge panel run failed.");
  });

  it("clears a single saved decision without touching the others", async () => {
    seedRound("r5");
    await render();
    await type(input("#judge-decision-round-id"), "r5");
    h.judge.mockResolvedValueOnce(verdict("primary"));
    await click(button(view.container, "Get AI judge decision"));
    await type(input("#judge-decision-round-id"), "r5");
    h.judge.mockResolvedValueOnce(verdict("secondary"));
    await click(button(view.container, "Get AI judge decision"));
    expect(text()).toContain("Round r5 (2)");

    const clears = Array.from(view.container.querySelectorAll("button")).filter((b) => b.textContent === "Clear");
    await click(clears[clears.length - 1]);
    expect(text()).toContain("Round r5 (1)");
    expect(JSON.parse(localStorage.getItem("judgeDecisions") ?? "[]")).toHaveLength(1);
    await flush(() => {});
  });
});
