// @vitest-environment jsdom
/**
 * @fileoverview `?round=` deep links on the Speech Transcript Summaries page
 * (`/summaries`). The named round's card is outlined, marked `aria-current`
 * and scrolled into view; a round with no summary on this device shows a note
 * and starts the extraction form's Round ID on that round.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { FlowSummaryRecord } from "../src/state/flowSummaries";
import { buildFlowSummaryOpenHref } from "../src/state/flowSummaries";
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

function roundIdInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector<HTMLInputElement>("#flow-summaries-extract-round-id")!;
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

describe("buildFlowSummaryOpenHref", () => {
  it("links to the summaries page with the round id encoded", () => {
    expect(buildFlowSummaryOpenHref("round-1")).toBe("/summaries?round=round-1");
    expect(buildFlowSummaryOpenHref("Quarters / Aff #2")).toBe("/summaries?round=Quarters%20%2F%20Aff%20%232");
  });

  it("round-trips through URLSearchParams", () => {
    const id = "a&b=c ?d";
    const href = buildFlowSummaryOpenHref(id);
    expect(new URLSearchParams(href.split("?")[1]).get("round")).toBe(id);
  });
});

describe("FlowSummariesPanel ?round=", () => {
  it("outlines and scrolls to the linked round only", async () => {
    const container = await open("round=r2", [summary("r1"), summary("r2"), summary("r3")]);
    const linked = container.querySelectorAll('[data-linked="true"]');
    expect(linked).toHaveLength(1);
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(linked[0].textContent).toContain("Round r2");
    expect(scrolled).toEqual([linked[0]]);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(roundIdInput(container).value).toBe("");
  });

  it("trims the linked id", async () => {
    const container = await open("round=%20r1%20", [summary("r1")]);
    expect(container.querySelector('[data-linked="true"]')?.textContent).toContain("Round r1");
  });

  it("notes a round with no summary here and starts the extraction form on it", async () => {
    const container = await open("round=missing-round", [summary("r1")]);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "There's no saved summary for round missing-round on this device yet",
    );
    expect(container.querySelector('[data-linked="true"]')).toBeNull();
    expect(scrolled).toEqual([]);
    expect(roundIdInput(container).value).toBe("missing-round");
  });

  it("notes a linked round when nothing is saved at all", async () => {
    const container = await open("round=r9", []);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("round r9");
    expect(container.textContent).toContain("No flow summaries yet.");
    expect(roundIdInput(container).value).toBe("r9");
  });

  it("renders the linked id as text, not markup", async () => {
    const container = await open(`round=${encodeURIComponent("<img src=x onerror=alert(1)>")}`, []);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("does nothing special without the param", async () => {
    const container = await open("", [summary("r1")]);
    expect(container.querySelector('[data-linked="true"]')).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(scrolled).toEqual([]);
    expect(roundIdInput(container).value).toBe("");
  });

  it("ignores a blank param", async () => {
    const container = await open("round=%20%20", [summary("r1")]);
    expect(container.querySelector('[data-linked="true"]')).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});
