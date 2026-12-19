// @vitest-environment jsdom
/**
 * @fileoverview `?versusRound=` deep links into `AiVersusRoundPanel` — the
 * link Settings → Saved data → Debate Versus AI → Manage puts on each round
 * (`buildAiVersusRoundOpenHref`). The named round becomes the active round
 * once, and its list card is outlined, marked `aria-current` and scrolled into
 * view; an id that isn't on this device shows a note that waits for the shared
 * tool-record sync to pull `aiVersusRounds`, and goes away when the merge
 * brings the round in.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AiVersusRoundRecord } from "@debate-ai/round/src/state/aiVersusRounds";
import {
  AI_VERSUS_ROUND_LINK_PARAM,
  AI_VERSUS_ROUNDS_PAGE_HREF,
  AI_VERSUS_ROUNDS_PANEL_ANCHOR,
  buildAiVersusRoundOpenHref,
} from "../src/state/aiVersusRoundLinks";
import { button } from "./helpers/dom";
import { click, flush, mount, type Mounted } from "./helpers/mount";
import { installSpeechRecognition } from "./helpers/speech-recognition";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: vi.fn() }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({ requestAiVersusSpeechWithPersona: vi.fn() }));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
let uninstall: () => void;
const scrolled: Element[] = [];

const round = (roundId: string): AiVersusRoundRecord => ({
  roundId,
  styleKey: "publicForum",
  userSide: "primary",
  submittedSpeeches: [],
});

const note = (container: HTMLElement) => container.querySelector('[role="status"]')?.textContent ?? null;
const linkedCards = (container: HTMLElement) => container.querySelectorAll('[data-linked="true"]');
/** The round-list card for one round (its header reads `Round <id> (…)`), last match wins over the active-round card. */
const roundCard = (container: HTMLElement, roundId: string) =>
  [...container.querySelectorAll("h2")]
    .filter((h) => h.textContent?.startsWith(`Round ${roundId} `))
    .map((h) => h.closest("div.p-4"))
    .at(-1) ?? null;

async function open(search: string, local: AiVersusRoundRecord[], before?: (state: PullState) => void) {
  localStorage.setItem("aiVersusRounds", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  const { AiVersusRoundPanel } = await import("../src/panels/AiVersusRoundPanel");
  view = await mount(createElement(AiVersusRoundPanel));
  await flush(async () => {});
  return view.container;
}

/** Writes rounds the way the shared account merge does (with its same-tab `storage` event). */
async function mergeFromAccount(records: readonly unknown[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  const collection = findToolRecordCollection("aiVersusRounds");
  if (!collection) throw new Error("aiVersusRounds is not a synced tool collection");
  await flush(async () => {
    writeLocalToolRecords(collection, records);
  });
}

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  pull = await import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");
  uninstall = installSpeechRecognition();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  pull.resetToolRecordPull();
  uninstall();
});

describe("buildAiVersusRoundOpenHref", () => {
  it("opens the Coach Workspace's Practice stage at the panel, naming the round", () => {
    expect(buildAiVersusRoundOpenHref("r-1")).toBe(
      "/research?section=workspace&stage=practice&versusRound=r-1#panel-practice-vs-ai",
    );
    expect(buildAiVersusRoundOpenHref("Semis & #2")).toBe(
      `${AI_VERSUS_ROUNDS_PAGE_HREF}&${AI_VERSUS_ROUND_LINK_PARAM}=Semis%20%26%20%232#${AI_VERSUS_ROUNDS_PANEL_ANCHOR}`,
    );
  });

  it("round-trips the id through the query string", () => {
    const url = new URL(buildAiVersusRoundOpenHref("Semis & #2 ?x=1"), "https://debate-ai.com");
    expect(url.searchParams.get(AI_VERSUS_ROUND_LINK_PARAM)).toBe("Semis & #2 ?x=1");
    expect(url.searchParams.get("stage")).toBe("practice");
    expect(url.hash).toBe(`#${AI_VERSUS_ROUNDS_PANEL_ANCHOR}`);
  });

  it("doesn't use ?round=, which the Word Count panel on the same stage reads", () => {
    expect(AI_VERSUS_ROUND_LINK_PARAM).not.toBe("round");
  });
});

describe("AiVersusRoundPanel ?versusRound=", () => {
  it("makes the linked round active and outlines and scrolls to its card once", async () => {
    const container = await open("versusRound=r2", [round("r1"), round("r2")]);

    expect(note(container)).toBeNull();
    const linked = linkedCards(container);
    expect(linked).toHaveLength(1);
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(linked[0].querySelector("h2")?.textContent).toContain("Round r2");
    expect(scrolled).toEqual([linked[0]]);
    // It is the active round: its list button reads "Active" and the round card is open.
    expect(linked[0].querySelector("button[disabled]")?.textContent).toBe("Active");
    expect(button(container, "Close")).toBeTruthy();
  });

  it("leaves the user free to switch rounds afterwards", async () => {
    const container = await open("versusRound=r2", [round("r1"), round("r2")]);
    await click(button(roundCard(container, "r1") as HTMLElement, "Continue"));

    const active = [...container.querySelectorAll("button[disabled]")].map((b) => b.textContent);
    expect(active).toEqual(["Active"]);
    expect(roundCard(container, "r1")?.querySelector("button[disabled]")?.textContent).toBe("Active");
    // The link still outlines its own round, and is not re-applied.
    expect(linkedCards(container)[0].querySelector("h2")?.textContent).toContain("Round r2");
    expect(scrolled).toHaveLength(1);
  });

  it("opens nothing and outlines nothing without the param", async () => {
    const container = await open("", [round("r1")]);
    expect(note(container)).toBeNull();
    expect(linkedCards(container)).toHaveLength(0);
    expect(container.querySelector("button[disabled]")).toBeNull();
  });

  it("ignores the Word Count panel's ?round= param", async () => {
    const container = await open("round=r1", [round("r1")]);
    expect(linkedCards(container)).toHaveLength(0);
    expect(note(container)).toBeNull();
  });

  it("says it is looking while the account pull runs, then opens the round once the merge brings it in", async () => {
    const container = await open("versusRound=r2", [round("r1")], (s) => s.beginToolRecordPull());
    expect(note(container)).toBe("Looking for the linked AI-versus round in your account…");
    expect(container.querySelector("button[disabled]")).toBeNull();

    await mergeFromAccount([round("r1"), round("r2")]);
    await flush(async () => {
      pull.markToolRecordCollectionPulled("aiVersusRounds", true);
    });

    expect(note(container)).toBeNull();
    const linked = linkedCards(container);
    expect(linked).toHaveLength(1);
    expect(linked[0].querySelector("h2")?.textContent).toContain("Round r2");
    expect(linked[0].querySelector("button[disabled]")?.textContent).toBe("Active");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("waits on its own collection, not another one", async () => {
    const container = await open("versusRound=r2", [], (s) => s.beginToolRecordPull());
    await flush(async () => {
      pull.markToolRecordCollectionPulled("flowSummaries", true);
    });
    expect(note(container)).toBe("Looking for the linked AI-versus round in your account…");
  });

  it("says the account was checked once the pull finds nothing", async () => {
    const container = await open("versusRound=gone", [round("r1")], (s) => s.beginToolRecordPull());
    await flush(async () => {
      pull.markToolRecordCollectionPulled("aiVersusRounds", true);
    });
    expect(note(container)).toBe(
      "The linked AI-versus round isn't on this device or in your account. It may have been cleared.",
    );
    expect(linkedCards(container)).toHaveLength(0);
  });

  it("says the account couldn't be checked when signed out (nobody pulling)", async () => {
    const container = await open("versusRound=gone", []);
    expect(note(container)).toBe(
      "The linked AI-versus round isn't on this device, and your account couldn't be checked (signed out or offline).",
    );
  });
});
