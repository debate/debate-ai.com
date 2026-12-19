// @vitest-environment jsdom
/**
 * @fileoverview `WordCountRoundsPanel` beyond the basics: saving mid-dictation,
 * one speech at a time being dictated, the per-speech word-count trend filter
 * and trend labels once a round with several speeches is saved.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { listWordCountRounds } from "@debate-ai/round/src/state/wordCountRounds";
import { WordCountRoundsPanel } from "../src/panels/WordCountRoundsPanel";
import { button, buttons } from "./helpers/dom";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";
import { selectOption } from "./helpers/panel-dom";
import { FakeRecognition, installSpeechRecognition } from "./helpers/speech-recognition";

vi.mock("../src/round/word-count-rounds-client", () => ({
  listSavedWordCountRounds: async () => null,
  saveWordCountRoundToAccount: async () => {},
  deleteSavedWordCountRoundFromAccount: async () => {},
}));

let view: Mounted;
let uninstall: () => void;
const text = () => view.container.textContent ?? "";
const textareas = () => Array.from(view.container.querySelectorAll("textarea")) as HTMLTextAreaElement[];
const roundIdInput = () => view.container.querySelector("#word-count-round-id") as HTMLInputElement;

beforeEach(async () => {
  localStorage.clear();
  window.confirm = vi.fn(() => true);
  uninstall = installSpeechRecognition();
  view = await mount(createElement(WordCountRoundsPanel));
});

afterEach(async () => {
  await view.unmount();
  uninstall();
});

describe("WordCountRoundsPanel dictation", () => {
  it("only lets one speech be dictated at a time", async () => {
    await click(buttons(view.container, "🎤 Record")[0]);
    const others = buttons(view.container, "🎤 Record");
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((b) => b.disabled)).toBe(true);
    expect(text()).toContain("Listening… speak now.");
  });

  it("dictates into the second speech when that one is recording", async () => {
    await click(buttons(view.container, "🎤 Record")[1]);
    await flush(() => FakeRecognition.emit("Second speech words"));
    expect(textareas()[0].value).toBe("");
    expect(textareas()[1].value).toContain("Second speech words");
  });

  it("stops listening when the round is saved and ignores later segments", async () => {
    await type(roundIdInput(), "dictated");
    await click(buttons(view.container, "🎤 Record")[0]);
    await flush(() => FakeRecognition.emit("Spoken opening"));
    await click(button(view.container, "Save round"));

    expect(buttons(view.container, "Stop recording")).toHaveLength(0);
    expect(listWordCountRounds()[0].submittedSpeeches[0].text).toContain("Spoken opening");
    await flush(() => FakeRecognition.emit("Late segment"));
    expect(textareas().every((t) => t.value === "")).toBe(true);
  });

  it("stops the same speech's dictation when its button is pressed again", async () => {
    await click(buttons(view.container, "🎤 Record")[0]);
    await click(button(view.container, "Stop recording"));
    expect(buttons(view.container, "🎤 Record").every((b) => !b.disabled)).toBe(true);
    expect(text()).not.toContain("Listening… speak now.");
  });
});

describe("WordCountRoundsPanel word-count trend", () => {
  async function saveRoundWithTwoSpeeches() {
    await type(roundIdInput(), "trend-1");
    await type(textareas()[0], "one two three");
    await type(textareas()[1], "four five six seven eight");
    await click(button(view.container, "Save round"));
  }

  it("has no speech filter until rounds with several speeches are saved", () => {
    expect(view.container.querySelector("#word-count-style")).not.toBeNull();
    expect(text()).toContain("No dated submissions yet");
    expect(view.container.querySelectorAll('[role="combobox"]')).toHaveLength(1);
  });

  it("charts each saved speech and filters the trend by speech name", async () => {
    await saveRoundWithTwoSpeeches();
    const saved = listWordCountRounds()[0].submittedSpeeches;
    expect(saved).toHaveLength(2);
    expect(text()).toContain(`Round trend-1 (${saved[0].name})`);
    expect(text()).toContain(`Round trend-1 (${saved[1].name})`);
    expect(text()).toContain("3 / ");
    expect(text()).toContain("5 / ");

    const filter = view.container.querySelectorAll('[role="combobox"]')[1] as HTMLElement;
    selectOption(filter, saved[1].name);
    await flush(() => {});
    expect(text()).not.toContain(`Round trend-1 (${saved[0].name})`);
    expect(text()).toContain(`Round trend-1 (${saved[1].name})`);

    selectOption(view.container.querySelectorAll('[role="combobox"]')[1], "All speeches");
    await flush(() => {});
    expect(text()).toContain(`Round trend-1 (${saved[0].name})`);
  });
});
