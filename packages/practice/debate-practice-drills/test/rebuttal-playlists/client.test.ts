import { describe, expect, it, vi } from "vite-plus/test";
import { fetchRebuttalBoard, fetchRebuttalDrill, startRebuttalDrill, updateRebuttalDrill } from "../../src/rebuttal-playlists/client";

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

describe("rebuttal drills client", () => {
  it("reads the board, treats 401 as signed out, and reports other failures", async () => {
    const board = { viewer: {}, drills: [], openSeats: [] };
    const ok = fetchOf(reply(200, board));
    expect(await fetchRebuttalBoard({ fetchImpl: as(ok) })).toBe(board);
    expect(ok.mock.calls[0]?.[0]).toBe("/api/rebuttal-drills");
    expect(await fetchRebuttalBoard({ fetchImpl: as(fetchOf(reply(401))) })).toBeNull();
    await expect(fetchRebuttalBoard({ fetchImpl: as(fetchOf(reply(500, { error: "Down" }))) })).rejects.toThrow("Down");
    await expect(fetchRebuttalBoard({ fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not load your rebuttal drills.");
    await expect(fetchRebuttalBoard({ fetchImpl: as(fetchOf(reply(500, { error: 7 }))) })).rejects.toThrow("Could not load your rebuttal drills.");
    await expect(fetchRebuttalBoard({ fetchImpl: as(fetchOf(reply(500, null))) })).rejects.toThrow("Could not load your rebuttal drills.");
  });

  it("honours a base path and falls back to the global fetch", async () => {
    const custom = fetchOf(reply(200, {}));
    await fetchRebuttalBoard({ fetchImpl: as(custom), basePath: "/drills" });
    expect(custom.mock.calls[0]?.[0]).toBe("/drills");
    const global = fetchOf(reply(200, { hello: 1 }));
    vi.stubGlobal("fetch", global);
    try {
      expect(await fetchRebuttalBoard()).toEqual({ hello: 1 });
      expect(await startRebuttalDrill({ playlistId: "p", videoId: "v", side: "aff", partner: "ai" })).toEqual({ hello: 1 });
      expect(await updateRebuttalDrill("d", { action: "cancel" })).toEqual({ hello: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(global).toHaveBeenCalledTimes(3);
  });

  it("starts a drill with a JSON POST", async () => {
    const result = { drill: { id: "d" }, joined: true };
    const f = fetchOf(reply(200, result));
    const body = { playlistId: "p", videoId: "v", side: "neg" as const, partner: "partner" as const };
    expect(await startRebuttalDrill(body, { fetchImpl: as(f) })).toBe(result);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/rebuttal-drills");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual(body);
    await expect(startRebuttalDrill(body, { fetchImpl: as(fetchOf(reply(429, { error: "Too many drills." }))) })).rejects.toThrow("Too many drills.");
    await expect(startRebuttalDrill(body, { fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not start the drill.");
  });

  it("patches a drill by encoded id and returns the coach's help", async () => {
    const result = { drill: { id: "a/b" }, coach: { feedback: "Weigh more." } };
    const f = fetchOf(reply(200, result));
    expect(await updateRebuttalDrill("a/b", { action: "coach", text: "draft" }, { fetchImpl: as(f), basePath: "/d" })).toBe(result);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/d/a%2Fb");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ action: "coach", text: "draft" });
    await expect(updateRebuttalDrill("1", { action: "submit" }, { fetchImpl: as(fetchOf(reply(409, { error: "Already in." }))) })).rejects.toThrow("Already in.");
    await expect(updateRebuttalDrill("1", { action: "submit" }, { fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not update the drill.");
  });

  it("looks up one drill by id, null when it isn't the viewer's", async () => {
    const one = { id: "d 1", topic: "Old round" };
    const ok = fetchOf(reply(200, { drill: one }));
    expect(await fetchRebuttalDrill("d 1", { fetchImpl: as(ok) })).toBe(one);
    expect(ok.mock.calls[0]?.[0]).toBe("/api/rebuttal-drills/d%201");
    expect(ok.mock.calls[0]?.[1]).toBeUndefined();
    const custom = fetchOf(reply(200, { drill: one }));
    await fetchRebuttalDrill("d1", { fetchImpl: as(custom), basePath: "/drills" });
    expect(custom.mock.calls[0]?.[0]).toBe("/drills/d1");
    for (const status of [400, 401, 404]) {
      expect(await fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(status, { error: "x" }))) })).toBeNull();
    }
    await expect(fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(500, { error: "Down" }))) })).rejects.toThrow("Down");
    await expect(fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(500, {}, true))) })).rejects.toThrow("Could not look up the drill.");
    await expect(fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(200, {}))) })).rejects.toThrow("Could not look up the drill.");
    await expect(fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(200, null))) })).rejects.toThrow("Could not look up the drill.");
    await expect(fetchRebuttalDrill("d1", { fetchImpl: as(fetchOf(reply(200, { drill: { id: 7 } }))) })).rejects.toThrow("Could not look up the drill.");
  });
});
