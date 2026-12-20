// @vitest-environment jsdom
/**
 * @fileoverview `?annotation=` deep links on the Flow-in-Speech Annotations
 * page — the link Settings → Saved data → Flow Annotations → Manage puts on
 * each saved annotation. The named annotation is outlined, marked
 * `aria-current` and scrolled into view once. The store is synced by the
 * shared tool-record sync, so an annotation not here yet is looked for until
 * that pull reaches `flowAnnotations`, and only then reported missing.
 */
import { createElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { FlowAnnotation } from "@debate-ai/round/src/flow/flow-annotations";
import {
  FLOW_ANNOTATION_LINK_ID_MAX,
  FLOW_ANNOTATION_LINK_PARAM,
  FLOW_ANNOTATIONS_PAGE_HREF,
  buildFlowAnnotationOpenHref,
  parseFlowAnnotationLinkId,
} from "../src/state/flowAnnotationLinks";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));

type PullState = typeof import("@debate-ai/research-evidence/src/account-sync/tool-record-pull-state");

let view: Mounted | null = null;
let pull: PullState;
const scrolled: Element[] = [];

function annotation(id: string, createdAt = 1): FlowAnnotation {
  return { id, flowId: 1, boxPath: [0], speechId: "1AC", timestampMs: 5_000, createdAt, note: `Note ${id}` };
}

const panel = async () =>
  createElement((await import("../src/panels/FlowAnnotationsPanel")).FlowAnnotationsPanel);

/** Seeds annotations into storage, then mounts the panel with `search` as the URL query. */
async function open(search: string, ids: string[], before?: (state: PullState) => void) {
  localStorage.setItem("flowAnnotations", JSON.stringify(ids.map((id, i) => annotation(id, i + 1))));
  nav.params = new URLSearchParams(search);
  before?.(pull);
  view = await mount(await panel());
  await flush(async () => {});
  return view.container;
}

/** Writes annotations into the store the way the account merge does (it fires the `storage` event). */
async function mergeFromAccount(ids: string[]) {
  const { findToolRecordCollection } = await import(
    "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"
  );
  const { writeLocalToolRecords } = await import("@debate-ai/research-evidence/src/account-sync/tool-record-mirror");
  await flush(async () => {
    writeLocalToolRecords(findToolRecordCollection("flowAnnotations")!, ids.map((id, i) => annotation(id, i + 1)));
  });
}

async function step(change: (state: PullState) => void) {
  await flush(async () => {
    change(pull);
  });
}

const note = () =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) => /linked annotation/i.test(el.textContent ?? ""))
    ?.textContent ?? null;
const linkedRows = () => view!.container.querySelectorAll('[data-linked="true"]');

// The panel pulls in the video player and flow modules; transform them once
// up front so the first test isn't charged for a cold import under a busy run.
beforeAll(async () => {
  await import("../src/panels/FlowAnnotationsPanel");
}, 60_000);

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

describe("flow annotation links", () => {
  it("link to the annotations page with the id encoded", () => {
    expect(FLOW_ANNOTATIONS_PAGE_HREF).toBe("/annotations");
    expect(FLOW_ANNOTATION_LINK_PARAM).toBe("annotation");
    expect(buildFlowAnnotationOpenHref("anno-1-abc")).toBe("/annotations?annotation=anno-1-abc");
    expect(buildFlowAnnotationOpenHref("a & #2")).toBe("/annotations?annotation=a%20%26%20%232");
  });

  it("accept only a trimmed, non-blank, short id without control characters", () => {
    expect(parseFlowAnnotationLinkId("  anno-1 ")).toBe("anno-1");
    expect(parseFlowAnnotationLinkId("x".repeat(FLOW_ANNOTATION_LINK_ID_MAX))).toHaveLength(FLOW_ANNOTATION_LINK_ID_MAX);
    for (const bad of [undefined, null, 42, {}, "", "   ", "x".repeat(FLOW_ANNOTATION_LINK_ID_MAX + 1), "a\u0000b", "a\u007fb"]) {
      expect(parseFlowAnnotationLinkId(bad)).toBeNull();
    }
  });
});

describe("FlowAnnotationsPanel ?annotation=", () => {
  it("outlines and scrolls to the linked annotation only", async () => {
    const container = await open("annotation=anno-2", ["anno-1", "anno-2", "anno-3"]);
    const linked = linkedRows();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Note anno-2");
    expect(linked[0].getAttribute("aria-current")).toBe("true");
    expect(container.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(scrolled).toEqual([linked[0]]);
    expect(note()).toBeNull();
  });

  it("trims the id from the URL", async () => {
    await open("annotation=%20anno-1%20", ["anno-1"]);
    expect(linkedRows()[0]?.textContent).toContain("Note anno-1");
  });

  it("looks in the account while the pull runs, then outlines an annotation that arrives with it", async () => {
    await open("annotation=anno-9", ["anno-1"], (s) => s.beginToolRecordPull());
    expect(note()).toBe("Looking for the linked annotation in your account…");

    await mergeFromAccount(["anno-1", "anno-9"]);
    await step((s) => s.markToolRecordCollectionPulled("flowAnnotations", true));

    expect(note()).toBeNull();
    const linked = linkedRows();
    expect(linked).toHaveLength(1);
    expect(linked[0].textContent).toContain("Note anno-9");
    expect(scrolled).toEqual([linked[0]]);
  });

  it("waits on its own collection, not another one", async () => {
    await open("annotation=anno-9", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("argumentTrees", true));
    expect(note()).toBe("Looking for the linked annotation in your account…");
  });

  it("says the account was checked once the pull finds nothing, even with no saved annotations", async () => {
    await open("annotation=gone", [], (s) => s.beginToolRecordPull());
    await step((s) => s.markToolRecordCollectionPulled("flowAnnotations", true));
    expect(note()).toContain("The linked annotation isn't on this device or in your account");
    expect(view!.container.textContent).toContain("No flow annotations yet.");
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked outside the app shell or when signed out", async () => {
    await open("annotation=gone", ["anno-1"]);
    expect(note()).toContain("The linked annotation isn't on this device, and your account couldn't be checked");
    expect(linkedRows()).toHaveLength(0);
  });

  it("changes nothing without the param or with a blank one", async () => {
    for (const search of ["", "annotation=%20%20"]) {
      const container = await open(search, ["anno-1"]);
      expect(container.textContent).toContain("Note anno-1");
      expect(container.querySelector('[data-linked="true"]')).toBeNull();
      expect(note()).toBeNull();
      expect(scrolled).toEqual([]);
      await view!.unmount();
      view = null;
      vi.resetModules();
    }
  });
});
