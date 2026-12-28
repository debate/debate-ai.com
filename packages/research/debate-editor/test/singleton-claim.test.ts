import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import {
  claim,
  ensureBooted,
  flushPendingChange,
  getBridgeModule,
  getContainer,
  getEngineModule,
  isLiveKey,
  release,
} from "../src/react/singleton";
import { docToHtml } from "../src/react/html-bridge";
import { makeBlankDoc } from "../src/editor/blank-doc";
import { noticeCount } from "../src/editor/status-notices";

class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver;
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  }) as MediaQueryList) as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};
document.elementFromPoint ??= () => null;
localStorage.setItem("pmd-settings", JSON.stringify({ hasSeenUiTour: true, hasSeenTipsOffer: true, hasSeenVerbatimNudge: true }));

function liveView(): EditorView {
  const view = getEngineModule()?.getActiveView();
  if (!view) throw new Error("no active view");
  return view;
}

function type(text: string): void {
  const view = liveView();
  view.dispatch(view.state.tr.insertText(text, 1));
}

describe("singleton claim and change reporting", () => {
  beforeAll(async () => {
    await ensureBooted();
    const { settings } = await import("../src/editor/settings");
    expect(settings.get("hasSeenTipsOffer")).toBe(true);
  }, 30_000);

  it("exposes the loaded modules and the container", () => {
    expect(getEngineModule()).not.toBeNull();
    expect(getBridgeModule()).not.toBeNull();
    expect(getContainer()).toBeInstanceOf(HTMLElement);
  });

  it("reports debounced edits to the live binding, and flushes them on release and visibility changes", async () => {
    const onChange = vi.fn();
    await claim({ key: "report-a", onChange }, "<p>alpha</p>");
    expect(isLiveKey("report-a")).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    type("one ");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(onChange.mock.calls[0]![0]).toContain("one alpha");

    type("two ");
    flushPendingChange();
    expect(onChange).toHaveBeenCalledTimes(2);
    flushPendingChange();
    expect(onChange).toHaveBeenCalledTimes(2);

    type("three ");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onChange).toHaveBeenCalledTimes(3);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    type("four ");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onChange).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event("pagehide"));
    expect(onChange).toHaveBeenCalledTimes(4);

    type("five ");
    release("someone-else");
    expect(isLiveKey("report-a")).toBe(true);
    release("report-a");
    expect(onChange).toHaveBeenCalledTimes(5);
    expect(isLiveKey("report-a")).toBe(false);
  }, 30_000);

  it("drops a pending edit when the binding is gone and ignores one with no onChange", async () => {
    await claim({ key: "report-b" }, "<p>beta</p>");
    type("x ");
    flushPendingChange();
    type("y ");
    release("report-b");
    flushPendingChange();
    expect(isLiveKey("report-b")).toBe(false);
  }, 30_000);

  it("applies an external change to the live key, once, and skips echoes and no-ops", async () => {
    const onChange = vi.fn();
    await claim({ key: "ext-a", onChange }, "<p>start</p>");
    await claim({ key: "ext-a", onChange }, "<p>start</p>");
    expect(docToHtml(liveView().state.doc)).toContain("start");

    await claim({ key: "ext-a", onChange }, "<p>changed outside</p>");
    expect(docToHtml(liveView().state.doc)).toContain("changed outside");
    expect(onChange).not.toHaveBeenCalled();

    await claim({ key: "ext-a", onChange }, "<p>changed outside</p>");
    expect(onChange).not.toHaveBeenCalled();

    const current = docToHtml(liveView().state.doc);
    await claim({ key: "ext-a", onChange }, current);
    expect(onChange).not.toHaveBeenCalled();

    await claim({ key: "ext-a", onChange }, "<p>reported change</p>", { report: true });
    expect(docToHtml(liveView().state.doc)).toContain("reported change");
    expect(onChange).toHaveBeenCalledTimes(1);

    await claim({ key: "ext-a", onChange }, "<p>reported change</p>");
    expect(onChange).toHaveBeenCalledTimes(1);
  }, 30_000);

  it("reports a freshly mounted document when asked, and not for an unreadable one", async () => {
    const onChange = vi.fn();
    await claim({ key: "fresh-a", onChange }, "<p>fresh</p>", { report: true });
    expect(onChange).toHaveBeenCalledTimes(1);

    const onBad = vi.fn();
    await claim({ key: "bad-a", onChange: onBad }, "<hr>", { report: true });
    expect(onBad).not.toHaveBeenCalled();
    expect(noticeCount()).toBeGreaterThan(0);
    type("zz");
    flushPendingChange();
    expect(onBad).not.toHaveBeenCalled();
    await claim({ key: "bad-a", onChange: onBad }, "<hr>", { report: true });
    await claim({ key: "bad-a", onChange: onBad }, "<img src=x>");
    expect(onBad).not.toHaveBeenCalled();

    await claim({ key: "bad-a", onChange: onBad }, "<p>readable again</p>", { report: true });
    expect(docToHtml(liveView().state.doc)).toContain("readable again");
    expect(onBad).toHaveBeenCalledTimes(1);
  }, 30_000);

  it("keeps what is on screen when an external update for the live key is unreadable", async () => {
    const onChange = vi.fn();
    await claim({ key: "ext-bad", onChange }, "<p>good copy</p>");
    await claim({ key: "ext-bad", onChange }, "<hr>");
    expect(docToHtml(liveView().state.doc)).toContain("good copy");
    type("edit ");
    flushPendingChange();
    expect(onChange).not.toHaveBeenCalled();
    await claim({ key: "ext-bad", onChange }, "<img src=x>");
    await claim({ key: "ext-bad", onChange }, "<p>good again</p>", { report: true });
    expect(docToHtml(liveView().state.doc)).toContain("good again");
    expect(onChange).toHaveBeenCalledTimes(1);
  }, 30_000);

  it("puts the host's document back when the engine blanks it, but leaves real replacements and later changes alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onChange = vi.fn();
    await claim({ key: "blank-a", onChange }, "<p>precious words</p>");
    type("kept ");
    const view = liveView();
    const doc = makeBlankDoc();
    view.updateState(EditorState.create({ schema: doc.type.schema, doc, plugins: view.state.plugins }));
    expect(docToHtml(liveView().state.doc)).not.toContain("precious");
    await vi.waitFor(() => expect(docToHtml(liveView().state.doc)).toContain("precious words"));
    expect(warn).toHaveBeenCalled();

    const again = liveView();
    again.updateState(EditorState.create({ schema: doc.type.schema, doc, plugins: again.state.plugins }));
    type("typed over blank ");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(docToHtml(liveView().state.doc)).toContain("typed over blank");

    await claim({ key: "blank-a", onChange }, "<p>precious words</p>");
    liveView().updateState(EditorState.create({ schema: doc.type.schema, doc, plugins: liveView().state.plugins }));
    release("blank-a");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isLiveKey("blank-a")).toBe(false);

    await claim({ key: "blank-b" }, "");
    liveView().updateState(EditorState.create({ schema: doc.type.schema, doc, plugins: liveView().state.plugins }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    warn.mockRestore();
  }, 30_000);

  it("turns read mode on for a claimed key and re-applies it when the read-mode doc is re-mounted", async () => {
    await claim({ key: "rm-a" }, "<p>read me</p>", { readMode: true });
    await claim({ key: "rm-b" }, "<p>other</p>");
    await claim({ key: "rm-a" }, "<p>read me</p>", { readMode: true });
    expect(docToHtml(liveView().state.doc)).toContain("read me");
    await claim({ key: "rm-a" }, "<p>read me again</p>");
    const { settings } = await import("../src/editor/settings");
    settings.set("readMode", false);
  }, 30_000);
});
