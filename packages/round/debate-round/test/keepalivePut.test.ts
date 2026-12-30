import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { MAX_KEEPALIVE_BYTES, putJson } from "../src/round/keepalive-put";
import { saveFlowToAccount } from "../src/round/saved-flows-client";
import { saveRoundToAccount } from "../src/round/saved-rounds-client";

afterEach(() => vi.unstubAllGlobals());

/** A `fetch` that answers only when told to. */
function heldFetch() {
  const answers: (() => void)[] = [];
  const fetch = vi.fn(
    (_url: string, _init: RequestInit) =>
      new Promise<Response>((resolve) => answers.push(() => resolve(Response.json({ clientId: 1, updatedAt: "t2" })))),
  );
  vi.stubGlobal("fetch", fetch);
  return { fetch, answerAll: () => answers.splice(0).forEach((answer) => answer()) };
}

describe("putJson", () => {
  it("shares one keepalive budget, and frees it when a request ends", async () => {
    const { fetch, answerAll } = heldFetch();
    const half = "x".repeat(MAX_KEEPALIVE_BYTES / 2 - 2);
    const sent = [putJson("/a", half, true), putJson("/b", half, true), putJson("/c", "x", true)];
    expect(fetch.mock.calls.map(([, init]) => init.keepalive)).toEqual([true, true, undefined]);
    answerAll();
    await Promise.all(sent);
    void putJson("/d", half, true);
    expect(fetch.mock.lastCall?.[1].keepalive).toBe(true);
    answerAll();
  });

  it("counts bytes, not characters", async () => {
    const { fetch, answerAll } = heldFetch();
    const sent = putJson("/a", "é".repeat(MAX_KEEPALIVE_BYTES / 2), true);
    expect(fetch.mock.lastCall?.[1].keepalive).toBeUndefined();
    answerAll();
    await sent;
  });

  it("is only asked for on the way out by the flow and round clients", async () => {
    const { fetch, answerAll } = heldFetch();
    const sent = [
      saveFlowToAccount({ id: 1 } as never, { keepalive: true }),
      saveRoundToAccount({ id: 1 } as never, { keepalive: true }),
      saveFlowToAccount({ id: 1 } as never),
    ];
    expect(fetch.mock.calls.map(([url, init]) => [url, init.keepalive])).toEqual([
      ["/api/flows/1", true],
      ["/api/rounds/1", true],
      ["/api/flows/1", undefined],
    ]);
    // Never part of what the server is sent.
    expect(String(fetch.mock.calls[0][1].body)).not.toContain("keepalive");
    answerAll();
    await Promise.all(sent);
  });
});
