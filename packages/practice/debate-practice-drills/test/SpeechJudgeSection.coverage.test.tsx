// @vitest-environment jsdom
/**
 * @fileoverview `SpeechJudgeSection` draft restoration and the save-status
 * line under a fresh verdict: restoring (or ignoring) a stored draft, storage
 * failures, account-sync messaging, the delete/expand interplay of saved
 * verdicts and non-Error request failures.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { SpeechJudgeSection } from "../src/panels/SpeechJudgeSection";
import { listSpeechJudgeDecisions } from "../src/state/speechJudgeDecisions";
import { button, buttons } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const ai = vi.hoisted(() => ({ judge: vi.fn(), syncEnabled: { value: false } }));
vi.mock("../src/round/speech-judge-ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requestSpeechJudgeDecision: ai.judge,
}));
vi.mock("@debate-ai/research-evidence/src/account-sync/tool-record-mirror", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isToolRecordSyncEnabled: () => ai.syncEnabled.value,
  mirrorToolRecordSave: () => {},
  mirrorToolRecordDelete: () => {},
}));

const DRAFT_KEY = "debate-ai:speech-judge-draft";
let view: Mounted | null = null;
const text = () => view!.container.textContent ?? "";
const field = (label: string) => view!.container.querySelector(`[aria-label="${label}"]`) as HTMLInputElement;
const textareas = () => Array.from(view!.container.querySelectorAll("textarea")) as HTMLTextAreaElement[];

async function render() {
  view = await mount(createElement(SpeechJudgeSection));
}

beforeEach(() => {
  localStorage.clear();
  ai.judge.mockReset();
  ai.syncEnabled.value = false;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await view?.unmount();
  view = null;
});

describe("draft restoration", () => {
  it("restores a stored draft over the 8-speech preset", async () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify([
        { id: "a", name: "1AC", side: "aff", text: "Restored case." },
        { id: "b", name: "1NC", side: "neg", text: "Restored reply." },
      ]),
    );
    await render();
    expect(textareas().map((t) => t.value)).toEqual(["Restored case.", "Restored reply."]);
    expect(field("Speech 2 name").value).toBe("1NC");
    expect(text()).toContain("2 words");
  });

  it("keeps only well-formed speeches from a stored draft", async () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify([
        { id: "a", name: "1AC", side: "aff", text: "Valid." },
        { id: "b", name: "1NC", side: "other", text: "Bad side." },
        { id: 3, name: "2AC", side: "aff", text: "Bad id." },
        null,
        "string",
      ]),
    );
    await render();
    expect(textareas().map((t) => t.value)).toEqual(["Valid."]);
  });

  it.each([
    ["an empty value", ""],
    ["invalid JSON", "{not json"],
    ["a non-array value", JSON.stringify({ id: "a" })],
    ["an array of unusable entries", JSON.stringify([{ id: 1 }, null])],
  ])("falls back to the preset for %s", async (_label, raw) => {
    localStorage.setItem(DRAFT_KEY, raw);
    await render();
    expect(textareas()).toHaveLength(8);
    expect(textareas().every((t) => t.value === "")).toBe(true);
  });

  it("still works when the draft cannot be saved", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await render();
    await type(field("Speech 1 text"), "Typed anyway.");
    expect(field("Speech 1 text").value).toBe("Typed anyway.");
    expect(setItem).toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});

describe("save status under a verdict", () => {
  async function judgeOnce(textValue = "A speech.") {
    await type(field("Speech 1 text"), textValue);
    ai.judge.mockResolvedValueOnce("Aff wins.");
    await click(button(view!.container, "Judge these speeches"));
  }

  it("says the verdict is on the account when sync is on", async () => {
    ai.syncEnabled.value = true;
    await render();
    await judgeOnce();
    expect(text()).toContain("Saved to your account.");
  });

  it("says the verdict stays on this device when the speeches are too long for an account row", async () => {
    ai.syncEnabled.value = true;
    localStorage.setItem(DRAFT_KEY, JSON.stringify([{ id: "a", name: "1AC", side: "aff", text: "word ".repeat(50_000) }]));
    await render();
    ai.judge.mockResolvedValueOnce("Aff wins.");
    await click(button(view!.container, "Judge these speeches"));
    expect(text()).toContain("Saved on this device only — these speeches are too long to save to your account.");
    expect(listSpeechJudgeDecisions()).toHaveLength(1);
  });

  it("warns when the verdict could not be stored, but still shows it", async () => {
    await render();
    await type(field("Speech 1 text"), "A speech.");
    ai.judge.mockResolvedValueOnce("Neg wins.");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation((key: string) => {
      if (key === "speechJudgeDecisions") throw new Error("quota");
    });
    await click(button(view!.container, "Judge these speeches"));
    expect(text()).toContain("Not saved — this browser's storage is full or unavailable.");
    expect(text()).toContain("Neg wins.");
    expect(listSpeechJudgeDecisions()).toEqual([]);
  });

  it("uses a generic message when the request rejects with a non-Error and re-enables judging", async () => {
    await render();
    await type(field("Speech 1 text"), "A speech.");
    ai.judge.mockRejectedValueOnce("boom");
    await click(button(view!.container, "Judge these speeches"));
    expect(text()).toContain("AI judge request failed.");
    expect(button(view!.container, "Judge these speeches").disabled).toBe(false);
    expect(listSpeechJudgeDecisions()).toEqual([]);
  });
});

describe("speech editing and saved verdicts", () => {
  it("flips a speech between Aff and Neg and back", async () => {
    await render();
    const side = () => view!.container.querySelector('[aria-label^="Speech 1 side"]') as HTMLElement;
    const first = side().getAttribute("aria-label");
    await click(side());
    const flipped = side().getAttribute("aria-label");
    expect(flipped).not.toBe(first);
    await click(side());
    expect(side().getAttribute("aria-label")).toBe(first);
  });

  it("keeps the expanded verdict open when a different verdict is deleted, and closes it with its own deletion", async () => {
    await render();
    for (const decision of ["First verdict.", "Second verdict."]) {
      await type(field("Speech 1 text"), `Speech for ${decision}`);
      ai.judge.mockResolvedValueOnce(decision);
      await click(button(view!.container, "Judge these speeches"));
    }
    expect(text()).toContain("Saved verdicts (2)");
    const records = listSpeechJudgeDecisions();
    const showButtons = () => buttons(view!.container, "Show");
    await click(showButtons()[0]);
    expect(text().split("Second verdict.").length).toBeGreaterThan(1);
    const deletes = () =>
      Array.from(view!.container.querySelectorAll('[aria-label^="Delete the verdict from"]')) as HTMLElement[];

    await click(deletes()[1]);
    expect(listSpeechJudgeDecisions().map((r) => r.id)).toEqual([records[0].id]);
    expect(buttons(view!.container, "Hide")).toHaveLength(1);

    await click(deletes()[0]);
    expect(text()).not.toContain("Saved verdicts");
    expect(listSpeechJudgeDecisions()).toEqual([]);
    await flush(() => {});
  });

  it("counts the speeches a verdict judged and ignores unrelated storage events", async () => {
    await render();
    await type(field("Speech 1 text"), "First.");
    await type(field("Speech 2 text"), "Second.");
    ai.judge.mockResolvedValueOnce("Decision.");
    await click(button(view!.container, "Judge these speeches"));
    expect(text()).toContain("2 speeches");

    localStorage.setItem("speechJudgeDecisions", "[]");
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "somethingElse" }));
    });
    expect(text()).toContain("Saved verdicts (1)");
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "speechJudgeDecisions" }));
    });
    expect(text()).not.toContain("Saved verdicts");
  });

  it("loads a saved verdict's speeches without confirmation when the editor is empty", async () => {
    await render();
    await type(field("Speech 1 text"), "Original.");
    ai.judge.mockResolvedValueOnce("Decision.");
    await click(button(view!.container, "Judge these speeches"));
    await type(field("Speech 1 text"), "");
    const confirm = vi.spyOn(window, "confirm");
    await click(button(view!.container, "Load speeches"));
    expect(confirm).not.toHaveBeenCalled();
    expect(field("Speech 1 text").value).toBe("Original.");
  });
});
