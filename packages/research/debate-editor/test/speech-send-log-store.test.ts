import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const backing = vi.hoisted(() => ({
  stored: null as unknown,
  saved: [] as unknown[],
  external: null as null | (() => void),
}));

vi.mock("../src/editor/web-shared-store", () => ({
  WebSharedStore: class {
    async load() {
      return backing.stored;
    }
    async save(value: unknown) {
      backing.saved.push(value);
    }
    onExternalChange(fn: () => void) {
      backing.external = fn;
      return () => {};
    }
  },
}));

import { speechSendLogStore, type SpeechSendLogEntry } from "../src/editor/speech-send-log";

const entry = (id: string, sentAt: number): SpeechSendLogEntry => ({ id, text: id, preview: id, atEnd: false, sentAt });

describe("speechSendLogStore", () => {
  beforeEach(() => {
    backing.saved.length = 0;
  });

  it("loads the persisted log once, tolerating malformed items, and notifies subscribers", async () => {
    backing.stored = [entry("a", 1), { id: 5 }];
    const seen: SpeechSendLogEntry[][] = [];
    const unsubscribe = speechSendLogStore.subscribe((items) => seen.push(items));
    const first = speechSendLogStore.init();
    expect(speechSendLogStore.init()).toBe(first);
    await first;
    expect(speechSendLogStore.list().map((e) => e.id)).toEqual(["a"]);
    expect(seen).toHaveLength(1);
    unsubscribe();
    unsubscribe();
  });

  it("adds, merges, removes and clears entries, saving each change", async () => {
    await speechSendLogStore.clear();
    await speechSendLogStore.add(entry("b", 20));
    await speechSendLogStore.mergeRemote([]);
    const before = backing.saved.length;
    await speechSendLogStore.mergeRemote([entry("c", 10)]);
    expect(backing.saved.length).toBe(before + 1);
    expect(speechSendLogStore.list().map((e) => e.id)).toEqual(["c", "b"]);
    await speechSendLogStore.remove("c");
    expect(speechSendLogStore.list().map((e) => e.id)).toEqual(["b"]);
    await speechSendLogStore.clear();
    expect(speechSendLogStore.list()).toEqual([]);
  });

  it("reloads and notifies when another tab changes the log", async () => {
    await speechSendLogStore.init();
    const fired = vi.fn();
    const unsubscribe = speechSendLogStore.subscribe(fired);
    backing.stored = [entry("remote", 99)];
    backing.external!();
    await vi.waitFor(() => expect(fired).toHaveBeenCalled());
    expect(speechSendLogStore.list().map((e) => e.id)).toEqual(["remote"]);
    unsubscribe();
  });
});
