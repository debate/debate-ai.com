// @vitest-environment jsdom
/**
 * @fileoverview `?verdict=` deep links on the "Judge pasted speeches" Saved
 * verdicts — the link Settings → Saved data → Pasted-speech verdicts → Manage
 * puts on each row. The named verdict is outlined, marked `aria-current`,
 * shown in full and scrolled into view once. The store is synced by the shared
 * tool-record sync, so a verdict not here yet is looked for until that pull
 * reaches `speechJudgeDecisions`, and only then reported missing.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SpeechJudgeDecisionRecord } from "../src/state/speechJudgeDecisions";
import {
  SPEECH_JUDGE_VERDICTS_PAGE_HREF,
  SPEECH_JUDGE_VERDICT_LINK_ID_MAX,
  SPEECH_JUDGE_VERDICT_LINK_PARAM,
  buildSpeechJudgeVerdictOpenHref,
  parseSpeechJudgeVerdictLinkId,
} from "../src/state/speechJudgeVerdictLinks";
import { JUDGE_DECISION_LINK_PARAM, JUDGE_DECISION_PAGE_PATH } from "../src/state/judgeDecisions";
import { button } from "./helpers/dom";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/round/speech-judge-ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requestSpeechJudgeDecision: vi.fn(),
}));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
const scrolled: Element[] = [];

function verdict(id: string, judgedAt: number, decision = `Verdict ${id}`): SpeechJudgeDecisionRecord {
  return {
    id,
    speeches: [{ id: `${id}-1ac`, name: "1AC", side: "aff", text: "Case." }],
    decision: `${decision}\nFull reasoning for ${id}.`,
    judgeName: "Standard Judge",
    judgedAt,
  };
}

/** Seeds verdicts into storage, then mounts the section with `search` as the page's query string. */
async function open(search: string, ids: string[], before?: (state: PullState) => void) {
  localStorage.setItem("speechJudgeDecisions", JSON.stringify(ids.map((id, i) => verdict(id, 100 - i))));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  const { SpeechJudgeSection } = await import("../src/panels/SpeechJudgeSection");
  view = await mount(createElement(SpeechJudgeSection));
  await flush(async () => {});
  return view.container;
}

/** Writes verdicts into the store the way the account merge does (it fires the `storage` event). */
async function mergeFromAccount(ids: string[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  await flush(async () => {
    writeLocalToolRecords(
      findToolRecordCollection("speechJudgeDecisions")!,
      ids.map((id, i) => verdict(id, 100 - i)),
    );
  });
}

async function step(change: (state: PullState) => void) {
  await flush(async () => {
    change(pull);
  });
}

const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => /linked verdict/i.test(el.textContent ?? ""))
    ?.textContent ?? null;
const linkedItems = () => view!.container.querySelectorAll('[data-linked="true"]');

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

describe("speech-judge verdict links", () => {
  it("link to the AI Judge Decision page with the id encoded, on a param of their own", () => {
    expect(SPEECH_JUDGE_VERDICTS_PAGE_HREF).toBe(JUDGE_DECISION_PAGE_PATH);
    expect(SPEECH_JUDGE_VERDICT_LINK_PARAM).toBe("verdict");
    expect(SPEECH_JUDGE_VERDICT_LINK_PARAM).not.toBe(JUDGE_DECISION_LINK_PARAM);
    expect(SPEECH_JUDGE_VERDICT_LINK_PARAM).not.toBe("roundId");
    expect(buildSpeechJudgeVerdictOpenHref("speech-judge-1-ab")).toBe("/practice/judge-decision?verdict=speech-judge-1-ab");
    expect(buildSpeechJudgeVerdictOpenHref("a&b #2")).toBe("/practice/judge-decision?verdict=a%26b%20%232");
  });

  it("accept only a trimmed, non-blank, short id without control characters", () => {
    expect(parseSpeechJudgeVerdictLinkId("  v-1 ")).toBe("v-1");
    expect(parseSpeechJudgeVerdictLinkId("x".repeat(SPEECH_JUDGE_VERDICT_LINK_ID_MAX))).toHaveLength(
      SPEECH_JUDGE_VERDICT_LINK_ID_MAX,
    );
    for (const bad of [undefined, null, 12, {}, "", "   ", "x".repeat(SPEECH_JUDGE_VERDICT_LINK_ID_MAX + 1), "a\u0000b", "a\u007fb"]) {
      expect(parseSpeechJudgeVerdictLinkId(bad)).toBeNull();
    }
  });
});

describe("SpeechJudgeSection ?verdict=", () => {
  it("outlines, expands and scrolls to the linked verdict only", async () => {
    const container = await open("verdict=v-2", ["v-1", "v-2", "v-3"]);
    const linked = linkedItems();
    expect(linked).toHaveLength(1);
    expect(linked[0].tagName).toBe("LI");
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(linked[0].textContent).toContain("Full reasoning for v-2.");
    expect(container.textContent).not.toContain("Full reasoning for v-1.");
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeNull();
  });

  it("lets the user hide the linked verdict without re-expanding it", async () => {
    await open("verdict=v-1", ["v-1"]);
    expect(linkedItems()[0].textContent).toContain("Full reasoning for v-1.");
    await click(button(view!.container, "Hide"));
    expect(linkedItems()[0].textContent).not.toContain("Full reasoning for v-1.");
    await flush(async () => {});
    expect(linkedItems()[0].textContent).not.toContain("Full reasoning for v-1.");
  });

  it("ignores the page without a link", async () => {
    const container = await open("", ["v-1"]);
    expect(linkedItems()).toHaveLength(0);
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
    expect(scrolled).toEqual([]);
    expect(note()).toBeNull();
  });

  it("reads a blank param as no link", async () => {
    await open("verdict=%20%20", ["v-1"]);
    expect(linkedItems()).toHaveLength(0);
    expect(note()).toBeNull();
  });

  it("waits for the account pull, then outlines the verdict it brings", async () => {
    await open("verdict=v-9", ["v-1"], (state) => state.beginToolRecordPull());
    expect(note()).toContain("Looking for the linked verdict in your account");
    expect(linkedItems()).toHaveLength(0);

    await mergeFromAccount(["v-1", "v-9"]);
    await step((state) => state.markToolRecordCollectionPulled("speechJudgeDecisions", true));
    const linked = linkedItems();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Full reasoning for v-9.");
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeNull();
  });

  it("says the verdict is gone once the account was checked", async () => {
    await open("verdict=v-9", ["v-1"], (state) => state.beginToolRecordPull());
    await step((state) => state.markToolRecordCollectionPulled("speechJudgeDecisions", true));
    expect(note()).toContain("isn't on this device or in your account");
    expect(linkedItems()).toHaveLength(0);
  });

  it("says the account couldn't be checked when signed out", async () => {
    await open("verdict=v-9", []);
    expect(note()).toContain("your account couldn't be checked");
  });
});
