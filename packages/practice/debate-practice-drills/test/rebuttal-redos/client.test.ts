import { describe, expect, it, vi } from "vite-plus/test";
import { fetchRedoBoard, generateRoundRedos, redoAudioUrl, updateRedo, uploadRedoAudio } from "../../src/rebuttal-redos/client";
import type { NewRedoRound } from "../../src/rebuttal-redos/types";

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
const round: NewRedoRound = { roundId: "1", roundTitle: "T", format: "policy", winner: null, debaters: [], speeches: {}, judgeNotes: "" };

describe("rebuttal redos client", () => {
  it("reads the board without caching and treats 401 as signed out", async () => {
    const board = { assignments: [] };
    const ok = fetchOf(reply(200, board));
    expect(await fetchRedoBoard({ fetchImpl: ok as unknown as typeof fetch })).toBe(board);
    expect(ok).toHaveBeenCalledWith("/api/rebuttal-redos", { cache: "no-store" });
    expect(await fetchRedoBoard({ fetchImpl: fetchOf(reply(401)) as unknown as typeof fetch })).toBeNull();
  });

  it("uses a custom base path", async () => {
    const f = fetchOf(reply(200, {}));
    await fetchRedoBoard({ fetchImpl: f as unknown as typeof fetch, basePath: "/x" });
    expect(f.mock.calls[0]?.[0]).toBe("/x");
  });

  it("falls back to the global fetch", async () => {
    const f = fetchOf(reply(200, { ok: 1 }));
    vi.stubGlobal("fetch", f);
    try {
      expect(await fetchRedoBoard()).toEqual({ ok: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("surfaces the server message, or a fallback when the body isn't usable", async () => {
    await expect(fetchRedoBoard({ fetchImpl: fetchOf(reply(500, { error: "Boom" })) as unknown as typeof fetch })).rejects.toThrow("Boom");
    await expect(fetchRedoBoard({ fetchImpl: fetchOf(reply(500, {}, true)) as unknown as typeof fetch })).rejects.toThrow("Could not load your rebuttal redos.");
    await expect(fetchRedoBoard({ fetchImpl: fetchOf(reply(500, { error: "" })) as unknown as typeof fetch })).rejects.toThrow("Could not load your rebuttal redos.");
    await expect(fetchRedoBoard({ fetchImpl: fetchOf(reply(500, null)) as unknown as typeof fetch })).rejects.toThrow("Could not load your rebuttal redos.");
  });

  it("posts a round and returns the drafted redos", async () => {
    const f = fetchOf(reply(200, { redos: [], created: true }));
    expect(await generateRoundRedos(round, { fetchImpl: f as unknown as typeof fetch })).toEqual({ redos: [], created: true });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/rebuttal-redos");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(round);
    await expect(generateRoundRedos(round, { fetchImpl: fetchOf(reply(400, {}, true)) as unknown as typeof fetch })).rejects.toThrow(
      "Could not draft rebuttal redos for this round.",
    );
  });

  it("patches a redo by encoded id", async () => {
    const f = fetchOf(reply(200, { redo: { id: "a/b" } }));
    expect(await updateRedo("a/b", { action: "skip" }, { fetchImpl: f as unknown as typeof fetch })).toEqual({ id: "a/b" });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/rebuttal-redos/a%2Fb");
    expect(init.method).toBe("PATCH");
    await expect(updateRedo("1", { action: "assign" }, { fetchImpl: fetchOf(reply(403, { error: "Not yours" })) as unknown as typeof fetch })).rejects.toThrow("Not yours");
    await expect(updateRedo("1", { action: "assign" }, { fetchImpl: fetchOf(reply(500, {}, true)) as unknown as typeof fetch })).rejects.toThrow("Could not update the redo.");
  });

  it("builds the audio URL and uploads with the blob's type or a webm default", async () => {
    expect(redoAudioUrl("a b")).toBe("/api/rebuttal-redos/a%20b/audio");
    expect(redoAudioUrl("1", { basePath: "/z" })).toBe("/z/1/audio");
    const f = fetchOf(reply(200, {}));
    const typed = new Blob(["x"], { type: "audio/mp4" });
    await uploadRedoAudio("1", typed, { fetchImpl: f as unknown as typeof fetch });
    expect(f.mock.calls[0]?.[0]).toBe("/api/rebuttal-redos/1/audio");
    expect((f.mock.calls[0]?.[1] as RequestInit).headers).toEqual({ "Content-Type": "audio/mp4" });
    expect((f.mock.calls[0]?.[1] as RequestInit).method).toBe("PUT");
    await uploadRedoAudio("1", new Blob(["x"]), { fetchImpl: f as unknown as typeof fetch });
    expect((f.mock.calls[1]?.[1] as RequestInit).headers).toEqual({ "Content-Type": "audio/webm" });
    await expect(uploadRedoAudio("1", typed, { fetchImpl: fetchOf(reply(413, { error: "Too big" })) as unknown as typeof fetch })).rejects.toThrow("Too big");
    await expect(uploadRedoAudio("1", typed, { fetchImpl: fetchOf(reply(500, {}, true)) as unknown as typeof fetch })).rejects.toThrow("Could not upload your recording.");
  });
});
