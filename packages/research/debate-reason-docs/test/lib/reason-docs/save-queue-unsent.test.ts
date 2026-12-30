/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { contentVersion } from "../../../src/lib/reason-docs/content-version";
import { DocumentSaveQueue, type SendResult } from "../../../src/lib/reason-docs/save-queue";

type Send = (id: number, patch: object, init: RequestInit, bases?: readonly string[]) => Promise<SendResult>;

function setup(send: Send) {
  const onUnsent = vi.fn();
  const sent = vi.fn(send);
  return { queue: new DocumentSaveQueue({ send: sent, onUnsent }), sent, onUnsent };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("DocumentSaveQueue unsent edits", () => {
  it("reports a body edit whose save failed, with what it was based on", async () => {
    const { queue, onUnsent } = setup(async () => ({ ok: false, status: 503 }));
    queue.startFrom(1, "old");
    queue.queue(1, { content: "new" });
    await queue.flush(1);
    expect(onUnsent).toHaveBeenCalledExactlyOnceWith(1, "new", [contentVersion("old"), contentVersion("new")], false);
  });

  it("reports nothing for a save that went through, was refused, or only renamed", async () => {
    const ok = setup(async () => ({ ok: true }));
    ok.queue.startFrom(1, "old");
    ok.queue.queue(1, { content: "new" });
    await ok.queue.flushAll({ keepalive: true });
    expect(ok.onUnsent).not.toHaveBeenCalled();

    const refused = setup(async () => ({ ok: false, status: 404 }));
    refused.queue.startFrom(1, "old");
    refused.queue.queue(1, { content: "new" });
    await refused.queue.flush(1);
    expect(refused.onUnsent).not.toHaveBeenCalled();

    const renamed = setup(async () => ({ ok: false, status: 503 }));
    renamed.queue.startFrom(1, "old");
    renamed.queue.queue(1, { title: "Name" });
    await renamed.queue.flush(1);
    expect(renamed.onUnsent).not.toHaveBeenCalled();
  });

  it.each([
    ["the text is too large for a closing page to send", "é".repeat(33 * 1024), true],
    ["the browser is offline", "new", false],
  ])("reports it before sending when %s", (_name, content, onLine) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(onLine);
    const { queue, onUnsent } = setup(() => new Promise(() => {}));
    queue.startFrom(1, "old");
    queue.queue(1, { content });
    void queue.flushAll({ keepalive: true });
    expect(onUnsent).toHaveBeenCalledExactlyOnceWith(1, content, [contentVersion("old"), contentVersion(content)], true);
  });

  it("reports an edit made during a save when the page closes, and sends it if the page stays", async () => {
    let answer: (result: SendResult) => void = () => {};
    const { queue, sent, onUnsent } = setup(() => new Promise((resolve) => (answer = resolve)));
    queue.startFrom(1, "old");
    queue.queue(1, { content: "first" });
    void queue.flush(1);
    queue.queue(1, { content: "second" });
    void queue.flushAll({ keepalive: true });
    expect(onUnsent).toHaveBeenLastCalledWith(1, "second", [contentVersion("old"), contentVersion("first")], true);

    answer({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(sent.mock.calls.map((call) => call[1])).toEqual([{ content: "first" }, { content: "second" }]);
  });

  it("replaces an older reported text when the page closes, since that save's answer may never be seen", async () => {
    const { queue, onUnsent } = setup(async () => ({ ok: false, status: 503 }));
    queue.startFrom(1, "old");
    queue.queue(1, { content: "first" });
    await queue.flush(1);
    queue.queue(1, { content: "second" });
    void queue.flushAll({ keepalive: true });
    expect(onUnsent.mock.calls.map((call) => call[1])).toEqual(["first", "second"]);
  });

  it("resumes an earlier visit's edit with the versions it was based on", async () => {
    const { queue, sent } = setup(async () => ({ ok: true }));
    queue.startFromVersions(1, ["1:a"]);
    queue.startFrom(1, "unsent");
    await queue.resume(1, "unsent");
    expect(sent).toHaveBeenCalledExactlyOnceWith(1, { content: "unsent" }, {}, ["1:a", contentVersion("unsent")]);
  });

  it("sends a newer waiting edit instead of the earlier visit's", async () => {
    const { queue, sent } = setup(async () => ({ ok: true }));
    queue.startFromVersions(1, ["1:a"]);
    queue.queue(1, { content: "newer" });
    await queue.resume(1, "unsent");
    expect(sent.mock.calls.map((call) => call[1])).toEqual([{ content: "newer" }]);
  });
});

describe("DocumentSaveQueue waiting fields", () => {
  it("names each write's fields as it goes out, and knows which are still waiting", async () => {
    const onSending = vi.fn();
    let answer: (result: SendResult) => void = () => {};
    const queue = new DocumentSaveQueue({
      send: () => new Promise<SendResult>((resolve) => (answer = resolve)),
      onSending,
    });
    expect(queue.isWaiting(1, "title")).toBe(false);
    queue.queue(1, { parentId: null });
    expect(queue.isWaiting(1, "parentId")).toBe(true);
    expect(queue.isWaiting(1, "title")).toBe(false);
    const sent = queue.flush(1);
    expect(onSending).toHaveBeenCalledExactlyOnceWith(1, { parentId: null });
    expect(queue.isWaiting(1, "parentId")).toBe(true);
    answer({ ok: true });
    await sent;
    expect(queue.isWaiting(1, "parentId")).toBe(false);
  });
});
