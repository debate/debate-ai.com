// @vitest-environment jsdom
/**
 * @fileoverview `AiVersusRoundPanel` paths the main render test doesn't reach:
 * choosing a format and side, persona-conditioned AI speeches (generate and
 * regenerate, including non-Error failures), the blank round id message,
 * active/inactive round controls, the list-level transcript download, the
 * two-round transcript comparison (selection, same-round hint, diff rendering,
 * missing-tail rows, download) and cross-tab refresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, createElement } from "react";
import { AiVersusRoundPanel } from "../src/panels/AiVersusRoundPanel";
import {
  getAiVersusRound,
  listAiVersusRounds,
  saveAiVersusRound,
  type AiVersusRoundRecord,
} from "@debate-ai/round/src/state/aiVersusRounds";
import { buildAiVersusSpeechOrder } from "@debate-ai/round/src/round/ai-versus-speech-order";
import { saveOpponentPersonaSelection } from "../src/state/opponentPersonaSelections";
import { opponentPersonas } from "@debate-ai/speech-writer/src/opponent/opponent-personas";
import { captureDownloads } from "./helpers/dom";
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

const ai = vi.hoisted(() => ({ plain: vi.fn(), persona: vi.fn() }));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: ai.plain }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({
  requestAiVersusSpeechWithPersona: ai.persona,
}));

installDomShims();

let view: Mounted;
const root = () => view.container;

/** Seeds a round with the first `count` speeches already delivered in turn order. */
function seed(
  roundId: string,
  count: number,
  overrides: Partial<AiVersusRoundRecord> = {},
  textFor: (name: string, index: number) => string = (name, i) => `${roundId} ${name} ${i}`,
): AiVersusRoundRecord {
  const record: AiVersusRoundRecord = {
    roundId,
    styleKey: "lincolnDouglas",
    userSide: "primary",
    submittedSpeeches: [],
    ...overrides,
  };
  const order = buildAiVersusSpeechOrder(record.styleKey, record.userSide);
  record.submittedSpeeches = order.slice(0, count).map((slot, i) => ({
    name: slot.name,
    speaker: slot.speaker,
    text: textFor(slot.name, i),
  }));
  saveAiVersusRound(record);
  return record;
}

async function render() {
  view = mount(createElement(AiVersusRoundPanel));
  await flush();
}

const cardFor = (roundId: string) =>
  Array.from(root().querySelectorAll("h2"))
    .map((h) => h.closest("div.rounded-lg") as HTMLElement)
    .filter(Boolean)
    .find(
      (card) =>
        card.querySelector("h2")?.textContent?.includes(`Round ${roundId}`) &&
        card.textContent?.includes("speeches delivered"),
    )!;
const inCard = (roundId: string, label: string) => button(label, cardFor(roundId));

beforeEach(() => {
  localStorage.clear();
  ai.plain.mockReset().mockResolvedValue("plain AI speech");
  ai.persona.mockReset().mockResolvedValue("persona AI speech");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AiVersusRoundPanel setup", () => {
  it("starts a round in the chosen format and side, and resets the side for a single-sided format", async () => {
    await render();
    selectOption(root().querySelector("#ai-versus-style")!, "Lincoln Douglas");
    await flush();
    selectOption(root().querySelector("#ai-versus-side")!, "neg");
    await flush();
    change(root().querySelector("#ai-versus-round-id")!, "  r-ld  ");
    click(button("Start round", root()));
    await flush();

    expect(getAiVersusRound("r-ld")).toMatchObject({ styleKey: "lincolnDouglas", userSide: "secondary" });
    expect(bodyText()).toContain("(Lincoln Douglas, you are neg)");
    expect((root().querySelector("#ai-versus-round-id") as HTMLInputElement).value).toBe("");

    selectOption(root().querySelector("#ai-versus-side")!, "aff");
    await flush();
    selectOption(root().querySelector("#ai-versus-side")!, "neg");
    await flush();
    selectOption(root().querySelector("#ai-versus-style")!, "Congress");
    await flush();
    expect(root().querySelector("#ai-versus-side")!.textContent).toBe("bill");
    change(root().querySelector("#ai-versus-round-id")!, "r-congress");
    click(button("Start round", root()));
    await flush();
    expect(getAiVersusRound("r-congress")?.userSide).toBe("primary");
  });

  it("falls back to the raw side when a stored round's format has no second side", async () => {
    seed("odd", 0, { styleKey: "congress", userSide: "secondary" });
    await render();
    expect(bodyText()).toContain("(Congress, you are secondary)");
  });

  it("shows the blank-id message once a round is open and doesn't overwrite an existing round", async () => {
    seed("r1", 1);
    await render();
    click(button("Continue", root()));
    await flush();
    click(button("Start round", root()));
    await flush();
    expect(bodyText()).toContain("Round ID is required.");

    change(root().querySelector("#ai-versus-round-id")!, "r1");
    selectOption(root().querySelector("#ai-versus-style")!, "Policy");
    await flush();
    click(button("Start round", root()));
    await flush();
    expect(getAiVersusRound("r1")).toMatchObject({ styleKey: "lincolnDouglas" });
    expect(getAiVersusRound("r1")?.submittedSpeeches).toHaveLength(1);
    expect(listAiVersusRounds()).toHaveLength(1);
  });

  it("disables Continue on the active round and keeps it open when another round is cleared", async () => {
    seed("a", 0);
    seed("b", 0);
    await render();
    click(inCard("a", "Continue"));
    await flush();
    expect(inCard("a", "Active").disabled).toBe(true);

    click(inCard("b", "Clear"));
    await flush();
    expect(getAiVersusRound("b")).toBeUndefined();
    expect(bodyText()).toContain(`Your "${buildAiVersusSpeechOrder("lincolnDouglas")[0].name}"`);

    click(inCard("a", "Clear"));
    await flush();
    expect(bodyText()).not.toContain("Submit speech");
    expect(bodyText()).toContain("No AI-versus rounds yet.");
  });

  it("rejects a blank submission, then saves the typed speech and advances the turn", async () => {
    await render();
    change(root().querySelector("#ai-versus-round-id")!, "typed");
    click(button("Start round", root()));
    await flush();
    click(button("Submit speech", root()));
    await flush();
    expect(bodyText()).toContain("Speech text is required.");

    change(root().querySelector("#ai-versus-speech-text")!, "Opening case");
    click(button("Submit speech", root()));
    await flush();
    expect(bodyText()).not.toContain("Speech text is required.");
    expect(getAiVersusRound("typed")?.submittedSpeeches[0]).toMatchObject({ speaker: "user", text: "Opening case" });
  });
});

describe("AiVersusRoundPanel persona opponents", () => {
  const persona = opponentPersonas["policy-heavy"];

  /** Round where the user is on the secondary side, so the AI delivers first. */
  const aiFirst = (roundId = "ai-first") => seed(roundId, 0, { userSide: "secondary" });

  it("names the persona and difficulty, and generates the speech through the persona client", async () => {
    aiFirst();
    saveOpponentPersonaSelection({ sessionId: "ai-first", persona, difficulty: "elite" });
    await render();
    click(button("Continue", root()));
    await flush();
    expect(bodyText()).toContain("Arguing as");
    expect(bodyText()).toContain("Policy Heavy");
    expect(bodyText()).toContain("Elite");

    click(button("Generate AI speech", root()));
    await flush();
    expect(ai.persona).toHaveBeenCalledTimes(1);
    expect(ai.persona.mock.calls[0][1]).toEqual(persona);
    expect(ai.persona.mock.calls[0][2]).toBe("elite");
    expect(ai.plain).not.toHaveBeenCalled();
    expect(getAiVersusRound("ai-first")?.submittedSpeeches[0]).toMatchObject({ speaker: "ai", text: "persona AI speech" });
  });

  it("omits the persona line when none is chosen, and reports a non-Error generation failure", async () => {
    aiFirst();
    await render();
    click(button("Continue", root()));
    await flush();
    expect(bodyText()).not.toContain("Arguing as");

    ai.plain.mockRejectedValueOnce("timeout");
    click(button("Generate AI speech", root()));
    await flush();
    expect(bodyText()).toContain("AI speech generation failed.");
    expect(getAiVersusRound("ai-first")?.submittedSpeeches).toHaveLength(0);
    expect(button("Generate AI speech", root()).disabled).toBe(false);
  });

  it("regenerates an earlier AI speech through the persona client, leaving later speeches alone", async () => {
    seed("regen", 3, { userSide: "secondary" });
    saveOpponentPersonaSelection({ sessionId: "regen", persona });
    await render();
    click(button("Continue", root()));
    await flush();
    const before = getAiVersusRound("regen")!.submittedSpeeches.map((s) => s.text);

    click(button("Regenerate", root()));
    await flush();
    expect(ai.persona).toHaveBeenCalledTimes(1);
    expect(ai.persona.mock.calls[0][2]).toBe("intermediate");
    const after = getAiVersusRound("regen")!.submittedSpeeches.map((s) => s.text);
    expect(after[0]).toBe("persona AI speech");
    expect(after.slice(1)).toEqual(before.slice(1));
  });

  it("reports regeneration failures, including non-Error rejections", async () => {
    seed("regen-fail", 1, { userSide: "secondary" });
    await render();
    click(button("Continue", root()));
    await flush();
    ai.plain.mockRejectedValueOnce(new Error("quota exceeded"));
    click(button("Regenerate", root()));
    await flush();
    expect(bodyText()).toContain("quota exceeded");

    ai.plain.mockRejectedValueOnce(42);
    click(button("Regenerate", root()));
    await flush();
    expect(bodyText()).toContain("AI speech generation failed.");
    expect(getAiVersusRound("regen-fail")?.submittedSpeeches[0].text).toContain("regen-fail");
  });
});

describe("AiVersusRoundPanel list actions and sync", () => {
  it("downloads a completed round's transcript straight from the list, not for an unfinished one", async () => {
    const total = buildAiVersusSpeechOrder("lincolnDouglas").length;
    seed("done", total);
    seed("open", 1);
    await render();
    expect(bodyText()).toContain(`${total} / ${total} speeches delivered — complete`);
    expect(bodyText()).toContain("— next:");
    const downloads = captureDownloads();
    click(inCard("done", "Download transcript"));
    expect(downloads).toEqual(["ai-versus-done-transcript.txt"]);
    expect(
      Array.from(cardFor("open").querySelectorAll("button")).some((b) => b.textContent?.includes("Download transcript")),
    ).toBe(false);
  });

  it("refreshes when another tab changes rounds, ignoring unrelated keys", async () => {
    seed("one", 0);
    await render();
    expect(bodyText()).toContain("Round one");
    localStorage.clear();
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(bodyText()).toContain("Round one");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "aiVersusRounds" }));
    });
    expect(bodyText()).toContain("No AI-versus rounds yet.");
  });
});

describe("AiVersusRoundPanel transcript comparison", () => {
  const pickRound = async (id: "ai-versus-compare-a" | "ai-versus-compare-b", label: string) => {
    selectOption(root().querySelector(`#${id}`)!, label);
    await flush();
  };

  it("is offered only once two rounds exist", async () => {
    seed("solo", 1);
    await render();
    expect(bodyText()).not.toContain("Compare transcripts");
  });

  it("diffs two rounds word by word, marks speeches one round never delivered, and downloads the comparison", async () => {
    seed("alpha", 3, {}, (name) => `we win on the economy ${name}`);
    seed("beta", 2, { userSide: "secondary" }, (name) => `we win on the climate ${name}`);
    await render();
    expect(bodyText()).toContain("Compare transcripts");
    expect(bodyText()).not.toContain("aligned by delivery position");

    await pickRound("ai-versus-compare-a", "Round alpha");
    await pickRound("ai-versus-compare-b", "Round alpha");
    expect(bodyText()).toContain("Pick two different rounds to compare.");
    expect(bodyText()).not.toContain("aligned by delivery position");

    await pickRound("ai-versus-compare-b", "Round beta");
    expect(bodyText()).not.toContain("Pick two different rounds to compare.");
    expect(bodyText()).toContain("Round alpha vs. Round beta, aligned by delivery position.");
    expect(bodyText()).toContain("(not delivered in this round)");
    expect(root().querySelectorAll("span.line-through").length).toBeGreaterThan(0);
    expect(bodyText()).toContain("— You —");
    expect(bodyText()).toContain("— AI —");

    const downloads = captureDownloads();
    click(button("Download comparison", root()));
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toContain("alpha");
    expect(downloads[0]).toContain("beta");
  });

  it("renders the one-sided rows undiffed when a round has delivered nothing yet", async () => {
    seed("full", 2);
    seed("empty", 0);
    await render();
    await pickRound("ai-versus-compare-a", "Round full");
    await pickRound("ai-versus-compare-b", "Round empty");
    expect(bodyText()).toContain("Round full vs. Round empty");
    expect(root().querySelectorAll("span.line-through")).toHaveLength(0);
    expect(bodyText()).toContain("(not delivered in this round)");
    const firstSlot = buildAiVersusSpeechOrder("lincolnDouglas")[0].name;
    expect(bodyText()).toContain(`full ${firstSlot}`);
  });
});
