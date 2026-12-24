// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { button, cleanup, flush, mount } from "../../helpers/dom";

type Entry = { id: string; text: string; preview: string; atEnd: boolean; sentAt: number };

const state = vi.hoisted(() => ({
  entries: [] as Entry[],
  params: new URLSearchParams(),
  initResolvers: [] as Array<() => void>,
  listeners: [] as Array<(next: Entry[]) => void>,
  synced: true,
  removeEntry: vi.fn(),
  clearAll: vi.fn(),
  failedDeleteCount: 0,
  retryFailedDeletes: vi.fn(),
  dismissFailedDeletes: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => state.params }));
vi.mock("@debate-ai/editor/engine", () => ({
  speechSendLogStore: {
    init: () => new Promise<void>((resolve) => state.initResolvers.push(resolve)),
    list: () => state.entries,
    subscribe: (listener: (next: Entry[]) => void) => {
      state.listeners.push(listener);
      return () => {
        state.listeners = state.listeners.filter((l) => l !== listener);
      };
    },
  },
}));
vi.mock("../../../src/lib/hooks/useSpeechSendLogSync", () => ({
  useSpeechSendLogSync: () => ({
    synced: state.synced,
    settled: true,
    removeEntry: state.removeEntry,
    clearAll: state.clearAll,
    failedDeleteCount: state.failedDeleteCount,
    retryFailedDeletes: state.retryFailedDeletes,
    dismissFailedDeletes: state.dismissFailedDeletes,
  }),
}));

const { SpeechSendLogPanel } = await import("../../../src/routes/speech-documents/SpeechSendLogPanel");

const entry = (id: string, text: string, atEnd = false): Entry => ({ id, text, preview: text, atEnd, sentAt: 1 });

beforeEach(() => {
  state.entries = [];
  state.params = new URLSearchParams();
  state.initResolvers = [];
  state.listeners = [];
  state.synced = true;
  state.failedDeleteCount = 0;
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function resolveInit() {
  await act(async () => {
    state.initResolvers.forEach((resolve) => resolve());
  });
  await flush();
}

describe("SpeechSendLogPanel branches", () => {
  it("removes an entry, clears history, and labels the send position", async () => {
    state.entries = [entry("a", "Alpha", true), entry("b", "Beta")];
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    expect(view.container.textContent).toContain("sent to end");
    expect(view.container.textContent).toContain("sent at cursor");
    act(() => view.container.querySelector<HTMLButtonElement>('[aria-label="Remove entry"]')!.click());
    expect(state.removeEntry).toHaveBeenCalledTimes(1);
    act(() => button("Clear history").click());
    expect(state.clearAll).toHaveBeenCalled();
  });

  it("shows Remove without needing a hover", async () => {
    state.entries = [entry("a", "Alpha")];
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    const remove = view.container.querySelector('[aria-label="Remove entry"]')!;
    expect(remove.className).not.toMatch(/(^|\s)opacity-0(\s|$)/);
    expect(remove.className).toContain("focus-visible:ring-2");
  });

  it("reports failed account deletes, even with an empty list, and offers a retry", async () => {
    state.failedDeleteCount = 2;
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    const alert = view.container.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("2 removed speeches couldn't be deleted from your account.");
    expect(view.container.textContent).toContain("Nothing sent yet.");
    act(() => button("Try again").click());
    expect(state.retryFailedDeletes).toHaveBeenCalledTimes(1);
    act(() => button("Dismiss").click());
    expect(state.dismissFailedDeletes).toHaveBeenCalledTimes(1);
  });

  it("shows no alert when nothing failed, and words one failure in the singular", async () => {
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    expect(view.container.querySelector('[role="alert"]')).toBeNull();
    state.failedDeleteCount = 1;
    view.rerender(createElement(SpeechSendLogPanel));
    expect(view.container.querySelector('[role="alert"]')?.textContent).toContain("1 removed speech couldn't");
  });

  it("shows the signed-out sync hint and a loading state before init", async () => {
    state.synced = false;
    const view = mount(createElement(SpeechSendLogPanel));
    expect(view.container.textContent).toContain("Loading…");
    expect(view.container.textContent).toContain("Sign in to sync");
    await resolveInit();
    expect(view.container.textContent).toContain("Nothing sent yet.");
  });

  it("follows store updates and ignores them after unmount", async () => {
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    state.entries = [entry("a", "Alpha")];
    const listener = state.listeners[0]!;
    act(() => listener([entry("a", "Alpha")]));
    expect(view.container.textContent).toContain("Alpha");
    view.unmount();
    act(() => listener([]));
  });

  it("does not set state when init resolves after unmount", async () => {
    const view = mount(createElement(SpeechSendLogPanel));
    view.unmount();
    await resolveInit();
    expect(document.body.textContent).toBe("");
  });

  it("skips scrolling when the linked entry exists but nothing is rendered yet", async () => {
    state.params = new URLSearchParams("entry=a");
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    mount(createElement(SpeechSendLogPanel));
    act(() => state.listeners[0]!([entry("a", "Alpha")]));
    expect(scroll).not.toHaveBeenCalled();
  });

  it("falls back to an empty time when formatting throws", async () => {
    vi.spyOn(Date.prototype, "toLocaleString").mockImplementation(() => {
      throw new RangeError("bad");
    });
    state.entries = [entry("a", "Alpha")];
    const view = mount(createElement(SpeechSendLogPanel));
    await resolveInit();
    expect(view.container.textContent).toContain("Alpha");
  });
});
