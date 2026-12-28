// @vitest-environment jsdom
/**
 * @fileoverview `?entry=` deep links on Speech Documents while
 * `useSpeechSendLogSync`'s one-time account merge is still running. An entry
 * that isn't on this device yet says it is being looked for in the account —
 * never "isn't here" — and is outlined once the merge adopts it. After the
 * merge the note says whether the account was checked.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

type Entry = { id: string; text: string; preview: string; atEnd: boolean; sentAt: number };

const state = vi.hoisted(() => {
  let entries: Entry[] = [];
  const listeners = new Set<(entries: Entry[]) => void>();
  return {
    params: new URLSearchParams(),
    resolve: null as null | ((entries: Entry[] | null) => void),
    reject: null as null | ((error: Error) => void),
    reset(next: Entry[]) {
      entries = next;
      listeners.clear();
    },
    store: {
      init: async () => {},
      list: () => entries,
      mergeRemote: async (incoming: Entry[]) => {
        entries = [...entries, ...incoming];
        for (const listener of listeners) listener(entries);
      },
      subscribe: (listener: (entries: Entry[]) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      remove: async () => {},
      clear: async () => {},
    },
  };
});
vi.mock("next/navigation", () => ({ useSearchParams: () => state.params }));
vi.mock("@debate-ai/editor/engine", () => ({ speechSendLogStore: state.store }));
vi.mock("../../../src/lib/speech-send-log-client", () => ({
  SPEECH_SEND_LINK_PARAM: "entry",
  listSavedSpeechSendLog: () =>
    new Promise<{ entries: Entry[]; accountId: string } | null>((resolve, reject) => {
      state.resolve = (entries) => resolve(entries && { entries, accountId: "alex" });
      state.reject = reject;
    }),
  saveSpeechSendLogEntryToAccount: async () => {},
  deleteSavedSpeechSendLogEntryFromAccount: async () => {},
}));

type Dom = typeof import("../../helpers/dom");
let dom: Dom;
const scrolled: Element[] = [];
const entry = (id: string, text: string): Entry => ({ id, text, preview: text, atEnd: false, sentAt: 1 });

async function open(search: string, local: Entry[]) {
  state.reset(local);
  state.params = new URLSearchParams(search);
  // The merge promise is module-level: a fresh module per test starts a fresh merge.
  const { SpeechSendLogPanel } = await import("../../../src/routes/speech-documents/SpeechSendLogPanel");
  const view = dom.mount(createElement(SpeechSendLogPanel));
  await dom.flush();
  return view.container;
}

async function settle(remote: Entry[] | null | Error) {
  if (remote instanceof Error) state.reject?.(remote);
  else state.resolve?.(remote);
  await dom.flush();
}

const status = (container: HTMLElement) => container.querySelector('[role="status"]')?.textContent ?? "";

beforeEach(async () => {
  state.resolve = null;
  state.reject = null;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  vi.resetModules();
  dom = await import("../../helpers/dom");
});

afterEach(() => dom.cleanup());

describe("SpeechSendLogPanel ?entry= while the account merge runs", () => {
  it("says it is looking in the account, then outlines the entry the merge brings in", async () => {
    const container = await open("entry=s2", [entry("s1", "First card")]);
    expect(status(container)).toContain("Looking for the linked sent speech in your account");
    expect(container.textContent).not.toContain("isn't on this device");

    await settle([entry("s2", "Second card")]);
    const linked = container.querySelector('[data-linked="true"]');
    expect(linked?.textContent).toContain("Second card");
    expect(scrolled).toEqual([linked]);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("says the entry isn't on this device or in the account once the account was read", async () => {
    const container = await open("entry=gone", [entry("s1", "First card")]);
    await settle([]);
    expect(status(container)).toContain("isn't on this device or in your account");
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked when signed out", async () => {
    const container = await open("entry=gone", [entry("s1", "First card")]);
    await settle(null);
    expect(status(container)).toContain("your account couldn't be checked");
  });

  it("says the account couldn't be checked when the merge fails", async () => {
    const container = await open("entry=gone", [entry("s1", "First card")]);
    await settle(new Error("offline"));
    expect(status(container)).toContain("your account couldn't be checked");
  });

  it("outlines an entry already on this device without waiting for the merge", async () => {
    const container = await open("entry=s1", [entry("s1", "First card")]);
    const linked = container.querySelector('[data-linked="true"]');
    expect(linked?.textContent).toContain("First card");
    expect(scrolled).toEqual([linked]);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});
