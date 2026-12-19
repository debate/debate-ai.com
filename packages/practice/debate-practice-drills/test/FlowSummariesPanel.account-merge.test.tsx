// @vitest-environment jsdom
/**
 * @fileoverview A flow summary the account merge brings in while
 * `/summaries` is open shows up without a reload.
 *
 * The merge writes through `writeLocalToolRecords` (in
 * `@debate-ai/research-evidence`'s `account-sync/tool-record-mirror.ts`),
 * which dispatches a same-tab `storage` event keyed `flowSummaries`.
 * `FlowSummariesPanel` re-reads on that event, so a `?round=` link that
 * opened before the summary arrived drops its "no saved summary" note and
 * outlines and scrolls to the card once it renders. These tests drive the
 * real write path, not a hand-built event, so they break if either side of
 * that contract changes.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { findToolRecordCollection } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import { writeLocalToolRecords } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";
import type { FlowSummaryRecord } from "../src/state/flowSummaries";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));

const summary = (roundId: string): FlowSummaryRecord => ({
  roundId,
  summaries: [
    {
      rowIndex: 0,
      isHeading: false,
      argument: `Argument for ${roundId}`,
      originSpeech: "1AC",
      entries: [{ speech: "1AC", content: `Argument for ${roundId}` }],
      lastSpeech: "1AC",
      isUnanswered: true,
    },
  ],
});

let view: Mounted | null = null;
const scrolled: Element[] = [];

async function open(search: string, local: FlowSummaryRecord[]) {
  localStorage.setItem("flowSummaries", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  const { FlowSummariesPanel } = await import("../src/panels/FlowSummariesPanel");
  view = await mount(createElement(FlowSummariesPanel));
  await flush(async () => {});
  return view.container;
}

/** Writes summaries the way the account merge does. */
async function mergeFromAccount(records: FlowSummaryRecord[]) {
  const collection = findToolRecordCollection("flowSummaries");
  if (!collection) throw new Error("flowSummaries is not a synced tool collection");
  await flush(async () => {
    writeLocalToolRecords(collection, records);
  });
}

function note(container: HTMLElement) {
  return container.querySelector('[role="status"]');
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("FlowSummariesPanel and the account merge", () => {
  it("writes to the store the panel reads", () => {
    expect(findToolRecordCollection("flowSummaries")?.storageKey).toBe("flowSummaries");
  });

  it("shows a merged summary without a reload", async () => {
    const container = await open("", [summary("r1")]);
    expect(container.textContent).not.toContain("Round r2");

    await mergeFromAccount([summary("r1"), summary("r2")]);

    expect(container.textContent).toContain("Round r1");
    expect(container.textContent).toContain("Round r2");
  });

  it("clears the missing-round note and scrolls to the linked card once it arrives", async () => {
    const container = await open("round=r2", [summary("r1")]);
    expect(note(container)?.textContent).toContain("round r2");
    expect(container.querySelector('[data-linked="true"]')).toBeNull();
    expect(scrolled).toEqual([]);

    await mergeFromAccount([summary("r1"), summary("r2")]);

    expect(note(container)).toBeNull();
    const linked = container.querySelectorAll('[data-linked="true"]');
    expect(linked).toHaveLength(1);
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(linked[0].textContent).toContain("Round r2");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("keeps the Round ID the missing link started the form on", async () => {
    const container = await open("round=r2", []);
    const input = container.querySelector<HTMLInputElement>("#flow-summaries-extract-round-id")!;
    expect(input.value).toBe("r2");

    await mergeFromAccount([summary("r2")]);

    expect(input.value).toBe("r2");
  });

  it("scrolls only once when later merges re-render the linked card", async () => {
    await open("round=r2", [summary("r1")]);
    await mergeFromAccount([summary("r1"), summary("r2")]);
    await mergeFromAccount([summary("r1"), summary("r2"), summary("r3")]);

    expect(scrolled).toHaveLength(1);
  });

  it("ignores a merge into another tool's store", async () => {
    const container = await open("round=r2", [summary("r1")]);
    const other = findToolRecordCollection("argumentTrees");
    if (!other) throw new Error("argumentTrees is not a synced tool collection");
    // Change the summaries store behind the panel's back, then fire an
    // unrelated collection's event: the panel must not re-read for it.
    localStorage.setItem("flowSummaries", JSON.stringify([summary("r1"), summary("r2")]));
    await flush(async () => {
      writeLocalToolRecords(other, []);
    });

    expect(note(container)?.textContent).toContain("round r2");
    expect(container.textContent).not.toContain("Round r2");
  });
});
