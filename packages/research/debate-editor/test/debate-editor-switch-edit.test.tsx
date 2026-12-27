// @vitest-environment jsdom
/**
 * Switching documents while the last edit is still inside the change debounce,
 * with the real engine behind `DebateEditor`. The edit has to reach the
 * document it was typed in: reported to the next one, it replaces that
 * document's whole text with this one's.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DebateEditor } from "../src/react/DebateEditor";
import { ensureBooted, flushPendingChange, getEngineModule, isLiveKey } from "../src/react/singleton";
import { cleanup, installDomShims, mount, waitFor } from "./cov-react-dom";

class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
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
document.elementFromPoint ??= () => null;
// Boot polls for each of these on a fresh profile, past the end of the test page.
localStorage.setItem("pmd-settings", JSON.stringify({ hasSeenUiTour: true, hasSeenTipsOffer: true, hasSeenVerbatimNudge: true }));

/** Every report, as the host files it: under the id its handler was made for. */
const saved: Array<{ id: string; html: string }> = [];
const doc = (id: string, content: string, { readOnly = false } = {}) => (
  <DebateEditor
    contentKey={id}
    content={content}
    showToolbar={false}
    onChange={readOnly ? undefined : (html) => saved.push({ id, html })}
  />
);

function type(text: string): void {
  const view = getEngineModule()!.getActiveView()!;
  view.dispatch(view.state.tr.insertText(text, 1));
}

/** Resolves once `id` is the live document and its loading note is gone. */
async function opened(id: string): Promise<void> {
  await waitFor(() => isLiveKey(id) && !document.body.textContent!.includes("Loading editor…"));
}

describe("switching documents with an edit still waiting to be reported", () => {
  beforeAll(async () => {
    installDomShims();
    await ensureBooted();
    // The seed above took: boot saw a profile with nothing left to offer.
    const { settings } = await import("../src/editor/settings");
    expect(settings.get("hasSeenTipsOffer")).toBe(true);
  }, 30_000);
  beforeEach(() => {
    saved.length = 0;
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("reports the edit to the document it was typed in, not the one opened next", async () => {
    const view = mount(doc("switch-a", "<p>alpha</p>"));
    await opened("switch-a");
    type("late ");
    view.rerender(doc("switch-b", "<p>beta</p>"));
    await opened("switch-b");

    expect(saved.map((report) => report.id)).toEqual(["switch-a"]);
    expect(saved[0]!.html).toContain("late alpha");
  }, 30_000);

  it("still reports it when the next document is read-only", async () => {
    const view = mount(doc("to-topic", "<p>mine</p>"));
    await opened("to-topic");
    type("late ");
    view.rerender(doc("topic-1", "<p>public</p>", { readOnly: true }));
    await opened("topic-1");

    expect(saved.map((report) => report.id)).toEqual(["to-topic"]);
    expect(saved[0]!.html).toContain("late mine");
  }, 30_000);

  it("reports through the newest handler while the document stays the same", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    const view = mount(<DebateEditor contentKey="same" content="<p>one</p>" showToolbar={false} onChange={older} />);
    await opened("same");
    view.rerender(<DebateEditor contentKey="same" content="<p>one</p>" showToolbar={false} onChange={newer} />);
    type("late ");
    flushPendingChange();

    expect(older).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledTimes(1);
  }, 30_000);
});
