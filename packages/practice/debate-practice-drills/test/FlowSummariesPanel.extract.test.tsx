// @vitest-environment jsdom
/**
 * @fileoverview `FlowSummariesPanel`'s bulk "Generate from raw speech text"
 * form (validation, add/remove entries, AI extraction success / partial /
 * total failure, appending to an existing round), microphone dictation into
 * the targeted entry, per-round Clear, the Send-to-Prep-Notes toggle and
 * guard, and cross-tab refresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { FlowSummariesPanel } from "../src/panels/FlowSummariesPanel";
import { getFlowSummary, saveFlowSummary, type FlowSummaryRecord } from "../src/state/flowSummaries";
import { FakeRecognition, installSpeechRecognition } from "./helpers/speech-recognition";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const extraction = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../src/round/transcript-extraction-client", () => ({
  requestTranscriptExtraction: extraction.request,
}));

const RECORD: FlowSummaryRecord = {
  roundId: "round-1",
  summaries: [
    {
      rowIndex: 4,
      isHeading: false,
      argument: "Solvency deficit",
      originSpeech: "1AC",
      entries: [{ speech: "1AC", content: "Solvency deficit" }],
      lastSpeech: "1AC",
      isUnanswered: true,
      evidenceStatus: "cited",
    },
  ],
};

let view: Mounted;
let uninstall: (() => void) | null = null;
const root = () => view.container;
const text = () => root().textContent ?? "";
const q = <T extends Element>(sel: string) => root().querySelector(sel) as T;
const btn = (label: string) =>
  Array.from(root().querySelectorAll("button")).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
const roundInput = () => q<HTMLInputElement>("#flow-summaries-extract-round-id");
const speechInput = (i = 0) => q<HTMLInputElement>(`#flow-summaries-extract-speech-${i}`);
const transcript = (i = 0) => q<HTMLTextAreaElement>(`#flow-summaries-extract-transcript-${i}`);

async function fill(roundId: string, speech: string, body: string, i = 0) {
  await type(roundInput(), roundId);
  await type(speechInput(i), speech);
  await type(transcript(i), body);
}

beforeEach(() => {
  localStorage.clear();
  extraction.request.mockReset();
});

afterEach(async () => {
  await view?.unmount();
  uninstall?.();
  uninstall = null;
  localStorage.clear();
});

describe("FlowSummariesPanel bulk extraction form", () => {
  it("requires a round id and at least one speech with text", async () => {
    view = await mount(<FlowSummariesPanel />);
    await click(btn("Extract with AI"));
    expect(text()).toContain("Round ID and at least one speech with transcript text are required.");

    await type(roundInput(), "round-9");
    await type(speechInput(), "1AC");
    await click(btn("Extract with AI"));
    expect(text()).toContain("Round ID and at least one speech with transcript text are required.");
    expect(extraction.request).not.toHaveBeenCalled();
  });

  it("extracts a speech into a new round summary and resets the form", async () => {
    extraction.request.mockResolvedValue([{ claim: "Warming is real", impact: "Extinction" }]);
    view = await mount(<FlowSummariesPanel />);
    await fill("round-9", " 1AC ", "  Warming is real.  ");
    await click(btn("Extract with AI"));

    expect(extraction.request).toHaveBeenCalledWith({ speech: "1AC", transcriptText: "Warming is real." });
    expect(text()).toContain("Extracted 1 speech successfully.");
    expect(text()).toContain("Round round-9");
    expect(getFlowSummary("round-9")?.summaries).toHaveLength(1);
    expect(getFlowSummary("round-9")?.summaries[0]).toMatchObject({ rowIndex: 0, originSpeech: "1AC" });
    expect(speechInput().value).toBe("");
    expect(transcript().value).toBe("");
  });

  it("appends to an existing round, continuing its row indexes", async () => {
    saveFlowSummary(RECORD);
    extraction.request.mockResolvedValue([{ claim: "New claim" }, { claim: "Second claim" }]);
    view = await mount(<FlowSummariesPanel />);
    await fill("round-1", "1NC", "Two arguments here");
    await click(btn("Extract with AI"));

    const rows = getFlowSummary("round-1")!.summaries;
    expect(rows.map((r) => r.rowIndex)).toEqual([4, 5, 6]);
    expect(text()).toContain("Extracted 1 speech successfully.");
  });

  it("adds and removes speech entries, keeping at least one", async () => {
    extraction.request.mockResolvedValue([{ claim: "C" }]);
    view = await mount(<FlowSummariesPanel />);
    expect(root().querySelectorAll("button")).not.toContain(btn("Remove"));
    await click(btn("+ Add another speech"));
    expect(btn("Extract 2 speeches with AI")).toBeTruthy();
    expect(text()).toContain("Speech 1");
    expect(text()).toContain("Speech 2");

    await type(speechInput(1), "2AC");
    await type(transcript(1), "second speech");
    await click(btn("Remove"));
    expect(root().querySelectorAll("#flow-summaries-extract-speech-1")).toHaveLength(0);
    expect(btn("Extract with AI")).toBeTruthy();
    expect(speechInput(0).value).toBe("2AC");
  });

  it("reports partial failures and total failures per speech", async () => {
    extraction.request
      .mockResolvedValueOnce([{ claim: "Ok claim" }])
      .mockRejectedValueOnce(new Error("rate limited"));
    view = await mount(<FlowSummariesPanel />);
    await type(roundInput(), "round-2");
    await click(btn("+ Add another speech"));
    await type(speechInput(0), "1AC");
    await type(transcript(0), "first");
    await type(speechInput(1), "1NC");
    await type(transcript(1), "second");
    await click(btn("Extract 2 speeches with AI"));
    expect(text()).toContain("1 of 2 speeches failed to extract; 1 succeeded.");
    expect(getFlowSummary("round-2")?.summaries).toHaveLength(1);

    extraction.request.mockRejectedValue(new Error("down"));
    await fill("round-3", "1AC", "only one");
    await click(btn("Extract with AI"));
    expect(text()).toContain("1 of 1 speech failed to extract.");
    expect(getFlowSummary("round-3")).toBeUndefined();
  });

  it("shows the error when persisting the extraction throws", async () => {
    extraction.request.mockResolvedValue([{ claim: "C" }]);
    view = await mount(<FlowSummariesPanel />);
    await fill("round-4", "1AC", "text");
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage is full");
    });
    await click(btn("Extract with AI"));
    setItem.mockRestore();
    expect(text()).toContain("Storage is full");
    expect(btn("Extract with AI").disabled).toBe(false);
  });

  it("falls back to a generic message for a non-Error failure", async () => {
    extraction.request.mockResolvedValue([{ claim: "C" }]);
    view = await mount(<FlowSummariesPanel />);
    await fill("round-5", "1AC", "text");
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw "boom";
    });
    await click(btn("Extract with AI"));
    setItem.mockRestore();
    expect(text()).toContain("Transcript extraction failed.");
  });
});

describe("FlowSummariesPanel dictation", () => {
  it("dictates into the entry whose mic was started, and stops on a second press", async () => {
    uninstall = installSpeechRecognition();
    view = await mount(<FlowSummariesPanel />);
    await click(btn("+ Add another speech"));
    const mics = Array.from(root().querySelectorAll("button")).filter((b) => b.textContent === "🎤 Record");
    expect(mics).toHaveLength(2);

    await click(mics[1]);
    expect(text()).toContain("Listening… speak now.");
    await act(async () => FakeRecognition.emit("hello judge"));
    expect(transcript(1).value).toBe("hello judge");
    expect(transcript(0).value).toBe("");

    await click(btn("Stop recording"));
    expect(text()).not.toContain("Listening… speak now.");
  });

  it("surfaces a blocked microphone against the targeted entry", async () => {
    uninstall = installSpeechRecognition();
    view = await mount(<FlowSummariesPanel />);
    await click(btn("🎤 Record"));
    await act(async () => FakeRecognition.fail("not-allowed"));
    expect(root().querySelector("p.text-destructive")?.textContent?.length).toBeGreaterThan(0);
  });

  it("says dictation is unsupported without a SpeechRecognition API", async () => {
    view = await mount(<FlowSummariesPanel />);
    expect(text()).toContain("Microphone dictation isn't supported in this browser.");
  });
});

describe("FlowSummariesPanel saved rounds", () => {
  beforeEach(() => saveFlowSummary(RECORD));

  it("clears one round's summary", async () => {
    view = await mount(<FlowSummariesPanel />);
    expect(text()).toContain("Solvency deficit");
    await click(btn("Clear"));
    expect(getFlowSummary("round-1")).toBeUndefined();
    expect(text()).toContain("No flow summaries yet.");
  });

  it("shows cross-examination questions and extension ideas with the evidence status", async () => {
    view = await mount(<FlowSummariesPanel />);
    expect(text()).toContain("Cross-Examination Questions");
    expect(text()).toContain("Extension Ideas");
    expect(text()).toContain("Q1");
    expect(text()).toContain("Ext1");
    expect(root().querySelectorAll("li")[0].textContent).toContain("cited");
  });

  it("refreshes when another tab changes the stored summaries, ignoring unrelated keys", async () => {
    view = await mount(<FlowSummariesPanel />);
    localStorage.clear();
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(text()).toContain("Solvency deficit");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(text()).toContain("No flow summaries yet.");
  });

  it("toggles the Send to Prep Notes form and ignores a blank author", async () => {
    const sent = vi.fn();
    view = await mount(<FlowSummariesPanel onSendToPrepNotes={sent} />);
    await click(btn("Send to Prep Notes"));
    expect(text()).toContain("Send this round's summary above to Prep Notes");
    expect(btn("Send").disabled).toBe(true);
    await click(btn("Send to Prep Notes"));
    expect(text()).not.toContain("Send this round's summary above to Prep Notes");

    await click(btn("Send to Prep Notes"));
    await type(q<HTMLInputElement>("#flow-summaries-send-author-round-1"), "  maya ");
    await click(btn("Send"));
    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ roundId: "round-1", authorId: "maya", text: expect.stringContaining("Solvency deficit") }),
    );
    expect(text()).toContain("✓ Sent to Prep Notes");
    expect(btn("Send to Prep Notes")).toBeUndefined();
  });
});
