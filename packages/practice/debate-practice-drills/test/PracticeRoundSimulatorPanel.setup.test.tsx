// @vitest-environment jsdom
/**
 * @fileoverview `PracticeRoundSimulatorPanel` setup-form paths beyond the main
 * render test: picking a format and side, the opponent difficulty, sharing a
 * saved custom persona with the team, reusing a teammate's shared persona,
 * non-Error AI failures, cross-tab refresh and opening the collapsed
 * simulator `<details>` for a persona deep link.
 */
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PracticeRoundSimulatorPanel } from "../src/panels/PracticeRoundSimulatorPanel";
import { getAiVersusRound, saveAiVersusRound } from "@debate-ai/round/src/state/aiVersusRounds";
import { getPracticeRound, listPracticeRounds, savePracticeRound } from "@debate-ai/round/src/state/practiceRounds";
import { buildAiVersusSpeechOrder } from "@debate-ai/round/src/round/ai-versus-speech-order";
import { debateStyleMap } from "@debate-ai/timer/src/formats/debate-format-times";
import { listCustomOpponentPersonaLibrary } from "../src/state/customOpponentPersonaLibrary";
import { saveFlowSummary } from "../src/state/flowSummaries";
import {
  bodyText,
  button,
  change,
  cleanup,
  click,
  flush,
  installDomShims,
  mount,
  selectOption,
  type Mounted,
} from "./helpers/panel-dom";

const ai = vi.hoisted(() => ({
  plain: vi.fn(),
  persona: vi.fn(),
  judge: vi.fn(),
  shared: vi.fn(),
}));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: ai.plain }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({ requestAiVersusSpeechWithPersona: ai.persona }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: ai.judge }));
vi.mock("../src/round/custom-opponent-persona-library-client", () => ({
  listMyCustomOpponentPersonas: async () => null,
  listSharedCustomOpponentPersonas: ai.shared,
  saveCustomOpponentPersonaToAccount: async () => {},
  deleteCustomOpponentPersonaFromAccount: async () => {},
}));

installDomShims();

let view: Mounted;
const root = () => view.container;
const q = <T extends Element = HTMLInputElement>(selector: string) => root().querySelector(selector) as unknown as T;

async function render(wrapInDetails = false) {
  const panel = createElement(PracticeRoundSimulatorPanel);
  view = mount(wrapInDetails ? createElement("details", null, panel) : panel);
  await flush();
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  ai.plain.mockReset().mockResolvedValue("plain");
  ai.persona.mockReset().mockResolvedValue("persona");
  ai.judge.mockReset();
  ai.shared.mockReset().mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("PracticeRoundSimulatorPanel setup form", () => {
  it("saves the chosen format, side and difficulty with a built-in persona", async () => {
    await render();
    selectOption(q("#practice-round-style"), "Lincoln Douglas");
    await flush();
    selectOption(q("#practice-round-side"), "neg");
    await flush();
    click(q("#practice-round-persona-lay"));
    click(q("#practice-round-difficulty-elite"));
    change(q("#practice-round-id"), "ld-round");
    click(button("Save round setup", root()));
    await flush();

    const saved = getPracticeRound("ld-round")!;
    expect(saved.setup.speechOrder).toEqual(buildAiVersusSpeechOrder("lincolnDouglas", "secondary"));
    expect(saved.setup.speechOrder[0].speaker).toBe("ai");
    expect(saved.setup.opponentDifficulty).toBe("elite");
    expect(saved.setup.opponentPersona?.id).toBe("lay");
    expect(bodyText()).toContain("Elite");
    // The chosen format and side stay selected for the next round.
    expect(q("#practice-round-style").textContent).toBe("Lincoln Douglas");
    expect(q("#practice-round-side").textContent).toBe("neg");
  });

  it("returns to the only side when switching to a one-sided format", async () => {
    await render();
    selectOption(q("#practice-round-style"), "Lincoln Douglas");
    await flush();
    selectOption(q("#practice-round-side"), "neg");
    await flush();
    selectOption(q("#practice-round-style"), "Congress");
    await flush();
    expect(q("#practice-round-side").textContent).toBe("bill");
    change(q("#practice-round-id"), "congress-round");
    click(button("Save round setup", root()));
    await flush();
    expect(getPracticeRound("congress-round")?.setup.speechOrder).toEqual(
      buildAiVersusSpeechOrder("congress", "primary"),
    );
  });

  it("shares a saved custom persona with the team when asked", async () => {
    await render();
    click(q("#practice-round-persona-custom"));
    change(q("#practice-round-id"), "shared-round");
    change(q("#practice-round-custom-persona-name"), "Team bot");
    change(q("#practice-round-custom-persona-notes"), "Opens on framework.");
    const labels = Array.from(root().querySelectorAll("label"));
    click(labels.find((l) => l.textContent?.includes("Save to my persona library"))!.querySelector("input")!);
    const share = Array.from(root().querySelectorAll("label"))
      .find((l) => l.textContent?.includes("Share with my team"))!
      .querySelector("input") as HTMLInputElement;
    expect(share.checked).toBe(false);
    click(share);
    expect(share.checked).toBe(true);
    click(button("Save round setup", root()));
    await flush();

    expect(listCustomOpponentPersonaLibrary()).toEqual([
      expect.objectContaining({ name: "Team bot", notes: "Opens on framework.", shared: true }),
    ]);
    expect(bodyText()).toContain("Shared with team");
  });

  it("lists personas shared by teammates and loads one into the custom form", async () => {
    ai.shared.mockResolvedValue([
      { id: "t1", name: "Coach Amy's K bot", notes: "Spreads the kritik.", shared: true, createdAt: 1, updatedAt: 1 },
    ]);
    await render();
    expect(bodyText()).toContain("Shared by your team");
    expect(bodyText()).toContain("Spreads the kritik.");
    click(button("Use this persona", root()));
    await flush();
    expect(q("#practice-round-custom-persona-name").value).toBe("Coach Amy's K bot");
    expect(q<HTMLTextAreaElement>("#practice-round-custom-persona-notes").value).toBe("Spreads the kritik.");
  });

  it("shows no team section when nobody has shared a persona", async () => {
    ai.shared.mockResolvedValue([]);
    await render();
    expect(bodyText()).not.toContain("Shared by your team");
  });

  it("keeps an unchanged round's feedback when its setup is saved again", async () => {
    await render();
    change(q("#practice-round-id"), "again");
    click(button("Save round setup", root()));
    await flush();
    const first = getPracticeRound("again")!;
    const feedback = { judgeParadigm: first.setup.judgeParadigm, coachingPrompts: [], sections: [] };
    savePracticeRound({ ...first, feedback });
    change(q("#practice-round-id"), "again");
    click(button("Save round setup", root()));
    await flush();
    expect(listPracticeRounds()).toHaveLength(1);
    expect(getPracticeRound("again")?.feedback).toEqual(feedback);
  });
});

describe("PracticeRoundSimulatorPanel failures and sync", () => {
  async function saveAndSeed(roundId: string) {
    change(q("#practice-round-id"), roundId);
    click(button("Save round setup", root()));
    await flush();
    const { setup } = getPracticeRound(roundId)!;
    const firstAi = setup.speechOrder.findIndex((slot) => slot.speaker === "ai");
    saveAiVersusRound({
      roundId,
      styleKey: debateStyleMap[0],
      userSide: "primary",
      submittedSpeeches: setup.speechOrder
        .slice(0, firstAi)
        .map((slot) => ({ name: slot.name, speaker: slot.speaker, text: `My ${slot.name}.` })),
    });
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "aiVersusRounds" }));
    });
  }

  it("generates the opponent's speech without a persona and records it as the AI's", async () => {
    await render();
    await saveAndSeed("plain-ai");
    const before = getAiVersusRound("plain-ai")!.submittedSpeeches.length;
    click(button("Generate AI opponent speech", root()));
    await flush();
    expect(ai.plain).toHaveBeenCalledTimes(1);
    expect(ai.persona).not.toHaveBeenCalled();
    const speeches = getAiVersusRound("plain-ai")!.submittedSpeeches;
    expect(speeches).toHaveLength(before + 1);
    expect(speeches.at(-1)).toMatchObject({ speaker: "ai", text: "plain" });
    expect(bodyText()).toContain(`${before + 1} / `);
  });

  it("falls back to a generic message when AI speech generation rejects with a non-Error", async () => {
    await render();
    await saveAndSeed("fail-ai");
    ai.plain.mockRejectedValueOnce("overloaded");
    click(button("Generate AI opponent speech", root()));
    await flush();
    expect(bodyText()).toContain("AI speech generation failed.");
    expect(button("Generate AI opponent speech", root()).disabled).toBe(false);
  });

  it("falls back to a generic message when the AI judge rejects with a non-Error", async () => {
    await render();
    change(q("#practice-round-id"), "fail-judge");
    click(button("Save round setup", root()));
    await flush();
    saveFlowSummary({
      roundId: "fail-judge",
      summaries: [
        {
          rowIndex: 0,
          isHeading: false,
          argument: "Solvency deficit.",
          originSpeech: "1AC",
          entries: [{ speech: "1AC", content: "Solvency deficit." }],
          lastSpeech: "1AC",
          isUnanswered: true,
        },
      ],
    });
    ai.judge.mockRejectedValueOnce(null);
    click(button("Get AI judge decision", root()));
    await flush();
    expect(bodyText()).toContain("AI judge decision failed.");
    expect(getPracticeRound("fail-judge")?.judgeDecision).toBeUndefined();
  });

  it("refreshes when another tab changes practice rounds, ignoring unrelated keys", async () => {
    await render();
    change(q("#practice-round-id"), "synced");
    click(button("Save round setup", root()));
    await flush();
    expect(bodyText()).toContain("Round synced");
    localStorage.removeItem("practiceRounds");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(bodyText()).toContain("Round synced");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "practiceRounds" }));
    });
    expect(bodyText()).toContain("No practice rounds yet.");
  });
});
