// @vitest-environment jsdom
/**
 * @fileoverview `?simRound=` deep links on the Practice Round Simulator's saved
 * rounds — the link Settings → Saved data → Practice Round Simulator → Manage
 * puts on each saved round. The practice page wraps the panel in a collapsed
 * `<details>`, which the link opens; the named round's card is outlined,
 * marked `aria-current` and scrolled into view once. The store is synced by
 * the shared tool-record sync, so a round not here yet is looked for until
 * that pull reaches `practiceRounds`, and only then reported missing.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { debateStyleMap } from "@debate-ai/timer/src/formats/debate-format-times";
import type { PracticeRoundRecord } from "@debate-ai/round/src/state/practiceRounds";
import {
  PRACTICE_ROUNDS_PAGE_HREF,
  PRACTICE_ROUNDS_SECTION_ID,
  PRACTICE_ROUND_LINK_ID_MAX,
  PRACTICE_ROUND_LINK_PARAM,
  buildPracticeRoundOpenHref,
  parsePracticeRoundLinkId,
} from "../src/state/practiceRoundLinks";
import { OPPONENT_PERSONAS_PAGE_HREF, OPPONENT_PERSONAS_SECTION_ID } from "../src/state/customOpponentPersonaLibrary";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: vi.fn() }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({ requestAiVersusSpeechWithPersona: vi.fn() }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: vi.fn() }));
vi.mock("../src/round/custom-opponent-persona-library-client", () => ({
  listMyCustomOpponentPersonas: async () => null,
  listSharedCustomOpponentPersonas: async () => null,
  saveCustomOpponentPersonaToAccount: async () => {},
  deleteCustomOpponentPersonaFromAccount: async () => {},
}));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
const scrolled: Element[] = [];

async function round(roundId: string): Promise<PracticeRoundRecord> {
  const { buildPracticeRoundSetup } = await import("@debate-ai/round/src/round/practice-round-simulator");
  const setup = buildPracticeRoundSetup({
    styleKey: debateStyleMap[0],
    userSide: "primary",
    judgeParadigm: "policymaker",
  });
  return { roundId, setup, createdAt: 1 };
}

const panel = async () =>
  createElement(
    "details",
    { id: PRACTICE_ROUNDS_SECTION_ID },
    createElement((await import("../src/panels/PracticeRoundSimulatorPanel")).PracticeRoundSimulatorPanel),
  );

/** Seeds rounds into storage, then mounts the panel inside a closed `<details>`, as the practice page does. */
async function open(search: string, roundIds: string[], before?: (state: PullState) => void) {
  localStorage.setItem("practiceRounds", JSON.stringify(await Promise.all(roundIds.map(round))));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  view = await mount(await panel());
  await flush(async () => {});
  return view.container;
}

/** Writes rounds into the store the way the account merge does (it fires the `storage` event). */
async function mergeFromAccount(roundIds: string[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  const records = await Promise.all(roundIds.map(round));
  await flush(async () => {
    writeLocalToolRecords(findToolRecordCollection("practiceRounds")!, records);
  });
}

async function step(change: (state: PullState) => void) {
  await flush(async () => {
    change(pull);
  });
}

const details = () => view!.container.querySelector("details") as HTMLDetailsElement;
const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => /practice round/i.test(el.textContent ?? ""))
    ?.textContent ?? null;
const linkedCards = () => view!.container.querySelectorAll('[data-linked="true"]');

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  pull = await import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  pull.resetToolRecordPull();
});

describe("practice round links", () => {
  it("link to the practice page's Round simulator section with the round id encoded", () => {
    expect(PRACTICE_ROUNDS_PAGE_HREF).toBe(OPPONENT_PERSONAS_PAGE_HREF);
    expect(PRACTICE_ROUNDS_SECTION_ID).toBe(OPPONENT_PERSONAS_SECTION_ID);
    expect(PRACTICE_ROUND_LINK_PARAM).toBe("simRound");
    expect(buildPracticeRoundOpenHref("r-1")).toBe("/practice/versus-ai?simRound=r-1#round-simulator");
    expect(buildPracticeRoundOpenHref("Semis & #2")).toBe("/practice/versus-ai?simRound=Semis%20%26%20%232#round-simulator");
  });

  it("accept only a trimmed, non-blank, short id without control characters", () => {
    expect(parsePracticeRoundLinkId("  r-1 ")).toBe("r-1");
    expect(parsePracticeRoundLinkId("x".repeat(PRACTICE_ROUND_LINK_ID_MAX))).toHaveLength(PRACTICE_ROUND_LINK_ID_MAX);
    for (const bad of [undefined, null, 12, {}, "", "   ", "x".repeat(PRACTICE_ROUND_LINK_ID_MAX + 1), "a\u0000b", "a\u007fb"]) {
      expect(parsePracticeRoundLinkId(bad)).toBeNull();
    }
  });
});

describe("PracticeRoundSimulatorPanel ?simRound=", () => {
  it("opens the collapsed section, then outlines and scrolls to the linked round only", async () => {
    const container = await open("simRound=r-2", ["r-1", "r-2", "r-3"]);
    expect(details().open).toBe(true);
    const linked = linkedCards();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round r-2");
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeNull();
  });

  it("trims the id from the URL", async () => {
    await open("simRound=%20r-1%20", ["r-1"]);
    expect(linkedCards()[0]?.textContent).toContain("Round r-1");
  });

  it("looks in the account while the pull runs, then outlines a round that arrives with it", async () => {
    await open("simRound=r-9", ["r-1"], (s) => s.beginToolRecordPull());
    expect(details().open).toBe(true);
    expect(note()).toBe("Looking for practice round r-9 in your account…");

    await mergeFromAccount(["r-1", "r-9"]);
    await step((s) => s.markToolRecordCollectionPulled("practiceRounds", true));

    expect(note()).toBeNull();
    const linked = linkedCards();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Round r-9");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("waits on its own collection, not another one", async () => {
    await open("simRound=r-9", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("aiVersusRounds", true));
    expect(note()).toBe("Looking for practice round r-9 in your account…");
  });

  it("says the account was checked once the pull finds nothing, even with no saved rounds", async () => {
    await open("simRound=gone", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("practiceRounds", true));
    expect(note()).toContain("Practice round gone isn't on this device or in your account");
    expect(view!.container.textContent).toContain("No practice rounds yet.");
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked outside the app shell or when signed out", async () => {
    await open("simRound=gone", ["r-1"]);
    expect(note()).toContain("Practice round gone isn't on this device, and your account couldn't be checked");
    expect(linkedCards()).toHaveLength(0);
  });

  it("changes nothing without the param or with a blank one", async () => {
    for (const search of ["", "simRound=%20%20"]) {
      const container = await open(search, ["r-1"]);
      expect(details().open).toBe(false);
      expect(container.querySelector('[data-linked="true"]')).toBeNull();
      expect(note()).toBeNull();
      expect(scrolled).toEqual([]);
      await view!.unmount();
      view = null;
      vi.resetModules();
    }
  });

  it("does not reopen the section after the user closes it", async () => {
    await open("simRound=r-1", ["r-1"]);
    details().open = false;
    await view!.rerender(await panel());
    expect(details().open).toBe(false);
  });
});
