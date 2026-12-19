import { afterEach, describe, expect, it } from "vite-plus/test";
import { readEdgeJson, resetEdgeJsonCache, writeEdgeJson } from "../edge-json-cache";

afterEach(() => {
  resetEdgeJsonCache();
});

describe("edge JSON cache", () => {
  it("returns a fresh write and a stale copy after the TTL", async () => {
    const url = "https://debate-ai.com/api/videos?source=all&limit=60";
    await writeEdgeJson(url, { videos: [1], total: 1 });
    const fresh = await readEdgeJson(url, 60_000);
    expect(fresh).toBeDefined();
    expect(await fresh!.json()).toEqual({ videos: [1], total: 1 });

    const expired = await readEdgeJson(url, 0);
    expect(expired).toBeUndefined();
    const stale = await readEdgeJson(url, 0, true);
    expect(stale).toBeDefined();
    expect(await stale!.json()).toEqual({ videos: [1], total: 1 });
  });
});
