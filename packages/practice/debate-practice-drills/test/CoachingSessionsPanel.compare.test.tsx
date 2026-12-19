// @vitest-environment jsdom
/**
 * @fileoverview `CoachingSessionsPanel`'s two-session comparison (selection
 * validation, stale selection, side-by-side prompts, download) and its
 * history/clear interplay between different sessions.
 */
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { CoachingSessionsPanel } from "../src/panels/CoachingSessionsPanel";
import { deleteCoachingSession, listCoachingSessions } from "../src/state/coachingSessions";
import { captureDownloads } from "./helpers/dom";
import { sampleFlow, selectFlow } from "./helpers/flow";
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

vi.mock("../src/round/coach-feedback-client", () => ({ requestCoachFeedback: vi.fn() }));

installDomShims();

let view: Mounted;
const root = () => view.container;

async function generate(side: string) {
  change(root().querySelector("#coaching-session-generate-side")!, side);
  click(button("Generate coaching session", root()));
  await flush();
}

async function pick(id: "coaching-session-compare-a" | "coaching-session-compare-b", label: string) {
  selectOption(root().querySelector(`#${id}`)!, label);
  await flush();
}

beforeEach(async () => {
  localStorage.clear();
  selectFlow(sampleFlow());
  view = mount(createElement(CoachingSessionsPanel));
  await flush();
  await generate("aff");
  await generate("neg");
});

afterEach(() => {
  cleanup();
  selectFlow(null);
});

describe("CoachingSessionsPanel comparison", () => {
  it("rejects comparing a session with itself", async () => {
    await pick("coaching-session-compare-a", "Round 7 (aff)");
    await pick("coaching-session-compare-b", "Round 7 (aff)");
    click(button("Compare", root()));
    await flush();
    expect(bodyText()).toContain("Choose two different sessions to compare.");
    expect(bodyText()).not.toContain("Download comparison");
  });

  it("shows the two sessions' prompts side by side and downloads the comparison", async () => {
    await pick("coaching-session-compare-a", "Round 7 (aff)");
    await pick("coaching-session-compare-b", "Round 7 (neg)");
    click(button("Compare", root()));
    await flush();
    expect(bodyText()).not.toContain("Choose two");
    expect(bodyText()).toContain("Round 7 (aff)Round 7 (neg)");
    const sessions = listCoachingSessions();
    const firstPrompt = sessions.find((s) => s.sideKey === "aff")!.prompts[0].prompt;
    expect(bodyText()).toContain(firstPrompt);

    const downloads = captureDownloads();
    click(button("Download comparison", root()));
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toContain("aff");
    expect(downloads[0]).toContain("neg");
  });

  it("clears an earlier comparison when the next attempt is invalid", async () => {
    await pick("coaching-session-compare-a", "Round 7 (aff)");
    await pick("coaching-session-compare-b", "Round 7 (neg)");
    click(button("Compare", root()));
    await flush();
    expect(bodyText()).toContain("Download comparison");
    await pick("coaching-session-compare-b", "Round 7 (aff)");
    click(button("Compare", root()));
    await flush();
    expect(bodyText()).not.toContain("Download comparison");
    expect(bodyText()).toContain("Choose two different sessions to compare.");
  });

  it("reports a picked session that another tab has since deleted", async () => {
    await generate("judge");
    await pick("coaching-session-compare-a", "Round 7 (aff)");
    await pick("coaching-session-compare-b", "Round 7 (neg)");
    deleteCoachingSession("7", "neg");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "coachingSessions" }));
    });
    click(button("Compare", root()));
    await flush();
    expect(bodyText()).toContain("One of the selected sessions is no longer available.");
    expect(bodyText()).not.toContain("Download comparison");
  });
});

describe("CoachingSessionsPanel history across sessions", () => {
  it("keeps one session's history open while another session is cleared", async () => {
    const cards = () =>
      Array.from(root().querySelectorAll("h2"))
        .map((h) => h.closest("div.rounded-lg") as HTMLElement | null)
        .filter((card): card is HTMLElement => card !== null);
    const affCard = () => cards().find((c) => c.textContent?.includes("(aff)"))!;
    const negCard = () => cards().find((c) => c.textContent?.includes("(neg)"))!;

    click(button("History", affCard()));
    await flush();
    expect(bodyText()).toContain("No prior versions");

    click(button("Clear", negCard()));
    await flush();
    expect(listCoachingSessions().map((s) => s.sideKey)).toEqual(["aff"]);
    expect(button("Hide history", affCard())).toBeTruthy();
    expect(bodyText()).toContain("No prior versions");
  });
});
