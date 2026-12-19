import { describe, expect, it, vi } from "vite-plus/test";
import {
  fetchChallengeBoard,
  fetchDebateChallenge,
  searchChallengeOpponents,
  sendDebateChallenge,
  updateDebateChallenge,
} from "../../src/debate-challenges/client";

function reply(status: number, body?: unknown, jsonThrows = false): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (jsonThrows) throw new SyntaxError("not json");
      return body;
    },
  } as unknown as Response;
}

const fetchOf = (response: Response) => vi.fn(async (..._args: unknown[]) => response);
const as = (mock: ReturnType<typeof fetchOf>) => mock as unknown as typeof fetch;
const challenge = { opponentId: "bob", format: "pf" as const, topic: "T", side: "neg" as const };

describe("challenges client", () => {
  it("reads the board, treats 401 as signed out, and explains other failures", async () => {
    const board = { viewer: {}, challenges: [] };
    const f = fetchOf(reply(200, board));
    expect(await fetchChallengeBoard({ fetchImpl: as(f) })).toBe(board);
    expect(f.mock.calls[0]?.[0]).toBe("/api/debate-challenges");
    expect(await fetchChallengeBoard({ fetchImpl: as(fetchOf(reply(401))) })).toBeNull();
    await expect(fetchChallengeBoard({ fetchImpl: as(fetchOf(reply(500, { error: "Nope" }))) })).rejects.toThrow("Nope");
    await expect(fetchChallengeBoard({ fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not load your challenges.");
    await expect(fetchChallengeBoard({ fetchImpl: as(fetchOf(reply(500, { error: "" }))) })).rejects.toThrow("Could not load your challenges.");
    await expect(fetchChallengeBoard({ fetchImpl: as(fetchOf(reply(500, null))) })).rejects.toThrow("Could not load your challenges.");
  });

  it("uses a custom base path and the global fetch by default", async () => {
    const custom = fetchOf(reply(200, {}));
    await fetchChallengeBoard({ fetchImpl: as(custom), basePath: "/c" });
    expect(custom.mock.calls[0]?.[0]).toBe("/c");
    const global = fetchOf(reply(200, { ok: true }));
    vi.stubGlobal("fetch", global);
    try {
      expect(await fetchChallengeBoard()).toEqual({ ok: true });
      expect(await sendDebateChallenge(challenge)).toEqual(undefined);
      expect(await updateDebateChallenge("1", { action: "claim" })).toEqual(undefined);
      expect(await searchChallengeOpponents("ann")).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(global).toHaveBeenCalledTimes(4);
  });

  it("sends a challenge and returns the stored one", async () => {
    const f = fetchOf(reply(200, { challenge: { id: "c1" } }));
    expect(await sendDebateChallenge(challenge, { fetchImpl: as(f) })).toEqual({ id: "c1" });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/debate-challenges");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual(challenge);
    await expect(sendDebateChallenge(challenge, { fetchImpl: as(fetchOf(reply(429, { error: "Too many pending." }))) })).rejects.toThrow("Too many pending.");
    await expect(sendDebateChallenge(challenge, { fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not send the challenge.");
  });

  it("updates a challenge by encoded id", async () => {
    const f = fetchOf(reply(200, { challenge: { id: "a/b" } }));
    expect(await updateDebateChallenge("a/b", { action: "speak", text: "hi" }, { fetchImpl: as(f), basePath: "/c" })).toEqual({ id: "a/b" });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/c/a%2Fb");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ action: "speak", text: "hi" });
    await expect(updateDebateChallenge("1", { action: "claim" }, { fetchImpl: as(fetchOf(reply(409, { error: "Already claimed." }))) })).rejects.toThrow("Already claimed.");
    await expect(updateDebateChallenge("1", { action: "claim" }, { fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not update the challenge.");
  });

  describe("searchChallengeOpponents", () => {
    it("doesn't call the server for a blank query", async () => {
      const f = fetchOf(reply(200, { users: [] }));
      expect(await searchChallengeOpponents("   ", { fetchImpl: as(f) })).toEqual([]);
      expect(f).not.toHaveBeenCalled();
    });

    it("searches by trimmed, encoded name and maps people without exposing anything else", async () => {
      const f = fetchOf(
        reply(200, {
          users: [
            { id: "1", name: "Ann", image: "http://img", email: "ann@x.com" },
            { id: "2", name: null, image: null },
            { id: "3", name: "", image: undefined },
          ],
        }),
      );
      const people = await searchChallengeOpponents("  a&n  ", { fetchImpl: as(f) });
      expect(f.mock.calls[0]?.[0]).toBe("/api/users/search?q=a%26n");
      expect(people).toEqual([
        { id: "1", name: "Ann", imageUrl: "http://img" },
        { id: "2", name: "Debater", imageUrl: null },
        { id: "3", name: "Debater", imageUrl: null },
      ]);
    });

    it("returns nothing when the search fails or the reply has no users", async () => {
      expect(await searchChallengeOpponents("ann", { fetchImpl: as(fetchOf(reply(500))) })).toEqual([]);
      expect(await searchChallengeOpponents("ann", { fetchImpl: as(fetchOf(reply(200, {}))) })).toEqual([]);
    });
  });

  it("looks up one challenge by id, null when it isn't the viewer's, and throws on other failures", async () => {
    const one = { id: "a b" };
    const f = fetchOf(reply(200, { challenge: one }));
    expect(await fetchDebateChallenge("a b", { fetchImpl: as(f) })).toBe(one);
    expect(f.mock.calls[0]?.[0]).toBe("/api/debate-challenges/a%20b");
    for (const code of [400, 401, 404]) {
      expect(await fetchDebateChallenge("x", { fetchImpl: as(fetchOf(reply(code))) })).toBeNull();
    }
    await expect(fetchDebateChallenge("x", { fetchImpl: as(fetchOf(reply(500, { error: "Down" }))) })).rejects.toThrow("Down");
    await expect(fetchDebateChallenge("x", { fetchImpl: as(fetchOf(reply(200, {}))) })).rejects.toThrow(
      "Could not look up the challenge.",
    );
    await expect(fetchDebateChallenge("x", { fetchImpl: as(fetchOf(reply(200, null))) })).rejects.toThrow(
      "Could not look up the challenge.",
    );
  });
});
