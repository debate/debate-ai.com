/**
 * @fileoverview The Topic Sign-ups browser client: query strings, the
 * signed-out null, POST bodies and error messages.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { TOPIC_SIGNUPS_API, fetchActiveTopics, fetchTopicBoard, postTopicAction } from "../../src/topic-signups/client";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const stub = (response: Response) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response);

describe("fetchTopicBoard", () => {
  it("queries by topic, format and source, uncached", async () => {
    const fetchImpl = stub(json({ topic: { key: "k" } }));
    await expect(fetchTopicBoard({ text: "Resolved: X & Y", format: "LD", source: "2024-25 LD" }, fetchImpl)).resolves.toEqual({
      topic: { key: "k" },
    });
    const [url, init] = fetchImpl.mock.calls[0]!;
    const parsed = new URL(String(url), "http://x");
    expect(parsed.pathname).toBe(TOPIC_SIGNUPS_API);
    expect(parsed.searchParams.get("topic")).toBe("Resolved: X & Y");
    expect(parsed.searchParams.get("format")).toBe("LD");
    expect(parsed.searchParams.get("source")).toBe("2024-25 LD");
    expect(init).toEqual({ cache: "no-store" });
  });

  it("omits format and source when absent", async () => {
    const fetchImpl = stub(json({}));
    await fetchTopicBoard({ text: "T" }, fetchImpl);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe(`${TOPIC_SIGNUPS_API}?topic=T`);
  });

  it("defaults to the global fetch", async () => {
    const original = globalThis.fetch;
    const spy = vi.fn(async () => json({ ok: true }));
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      await expect(fetchTopicBoard({ text: "T" })).resolves.toEqual({ ok: true });
      await expect(fetchActiveTopics()).resolves.toEqual({ ok: true });
      await expect(postTopicAction({ text: "T" }, { action: "withdraw" })).resolves.toEqual({ ok: true });
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("is null when signed out, and throws otherwise", async () => {
    await expect(fetchTopicBoard({ text: "T" }, stub(json({}, 401)))).resolves.toBeNull();
    await expect(fetchTopicBoard({ text: "T" }, stub(json({ error: "Name a resolution." }, 400)))).rejects.toThrow(
      "Name a resolution.",
    );
    await expect(fetchTopicBoard({ text: "T" }, stub(new Response("nope", { status: 500 })))).rejects.toThrow(
      "Couldn't load this topic.",
    );
    await expect(fetchTopicBoard({ text: "T" }, stub(json({ error: "" }, 500)))).rejects.toThrow("Couldn't load this topic.");
  });
});

describe("fetchActiveTopics", () => {
  it("reads the public list", async () => {
    const fetchImpl = stub(json({ topics: [] }));
    await expect(fetchActiveTopics(fetchImpl)).resolves.toEqual({ topics: [] });
    expect(fetchImpl.mock.calls[0]).toEqual([TOPIC_SIGNUPS_API, { cache: "no-store" }]);
  });

  it("throws on failure", async () => {
    await expect(fetchActiveTopics(stub(json({ error: "Busy." }, 503)))).rejects.toThrow("Busy.");
    await expect(fetchActiveTopics(stub(new Response("", { status: 500 })))).rejects.toThrow("Couldn't load active topics.");
  });
});

describe("postTopicAction", () => {
  it("posts the topic fields merged with the action and returns the refreshed board", async () => {
    const fetchImpl = stub(json({ squads: [] }));
    await expect(
      postTopicAction({ text: "T", format: "PF" }, { action: "signup", role: "debate", side: "aff", note: "n" }, fetchImpl),
    ).resolves.toEqual({ squads: [] });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(TOPIC_SIGNUPS_API);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init?.body as string)).toEqual({
      topic: "T",
      format: "PF",
      action: "signup",
      role: "debate",
      side: "aff",
      note: "n",
    });
  });

  it("throws the server's message, or a generic one", async () => {
    await expect(
      postTopicAction({ text: "T" }, { action: "withdraw" }, stub(json({ error: "Squad is full." }, 409))),
    ).rejects.toThrow("Squad is full.");
    await expect(
      postTopicAction({ text: "T" }, { action: "withdraw" }, stub(new Response("<html>", { status: 500 }))),
    ).rejects.toThrow("That didn't save. Try again.");
  });
});
