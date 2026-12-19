/**
 * @fileoverview The Judge Pool browser client: paths, bodies, the signed-out
 * null and the messages a reader sees on failure.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { actOnHireRequest, fetchJudgePool, saveJudgeListing, sendHireRequest } from "../../src/judge-pool/client";
import { DEFAULT_JUDGE_LISTING } from "../../src/judge-pool/types";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const stub = (response: Response) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => response);

describe("fetchJudgePool", () => {
  it("reads the pool from the default path", async () => {
    const fetchImpl = stub(json({ pool: [] }));
    await expect(fetchJudgePool({ fetchImpl })).resolves.toEqual({ pool: [] });
    expect(fetchImpl.mock.calls[0]![0]).toBe("/api/judge-pool");
    expect(fetchImpl.mock.calls[0]![1]?.headers).toEqual({});
  });

  it("honours a base path and falls back to the global fetch", async () => {
    const fetchImpl = stub(json({}));
    await fetchJudgePool({ basePath: "/x", fetchImpl });
    expect(fetchImpl.mock.calls[0]![0]).toBe("/x");

    const original = globalThis.fetch;
    const spy = vi.fn(async () => json({ pool: [1] }));
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      await expect(fetchJudgePool()).resolves.toEqual({ pool: [1] });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("is null when signed out; throws the server message or the fallback", async () => {
    await expect(fetchJudgePool({ fetchImpl: stub(json({}, 401)) })).resolves.toBeNull();
    await expect(fetchJudgePool({ fetchImpl: stub(json({ error: "Pool offline." }, 503)) })).rejects.toThrow("Pool offline.");
    await expect(fetchJudgePool({ fetchImpl: stub(new Response("<html>", { status: 500 })) })).rejects.toThrow(
      "Could not load the judge pool.",
    );
    await expect(fetchJudgePool({ fetchImpl: stub(json({ error: "" }, 500)) })).rejects.toThrow("Could not load the judge pool.");
  });
});

describe("saveJudgeListing", () => {
  it("PUTs the listing", async () => {
    const fetchImpl = stub(json(DEFAULT_JUDGE_LISTING));
    await expect(saveJudgeListing(DEFAULT_JUDGE_LISTING, { fetchImpl })).resolves.toEqual(DEFAULT_JUDGE_LISTING);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/judge-pool/listing");
    expect(init?.method).toBe("PUT");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init?.body as string)).toEqual(DEFAULT_JUDGE_LISTING);
  });

  it("throws on 401 and on rejection", async () => {
    await expect(saveJudgeListing(DEFAULT_JUDGE_LISTING, { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to volunteer as a judge.",
    );
    await expect(
      saveJudgeListing(DEFAULT_JUDGE_LISTING, { fetchImpl: stub(json({ error: "Pick the state you're in." }, 400)) }),
    ).rejects.toThrow("Pick the state you're in.");
    await expect(saveJudgeListing(DEFAULT_JUDGE_LISTING, { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not save your judge listing.",
    );
  });
});

describe("sendHireRequest", () => {
  const request = { judgeId: "j", weekend: "2026-10-17", tournamentName: "Bay", offer: "$1", message: "" };

  it("POSTs the request", async () => {
    const fetchImpl = stub(json({ id: "h1" }, 201));
    await expect(sendHireRequest(request, { fetchImpl })).resolves.toEqual({ id: "h1" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/judge-pool/hires");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual(request);
  });

  it("throws on 401 and on rejection", async () => {
    await expect(sendHireRequest(request, { fetchImpl: stub(json({}, 401)) })).rejects.toThrow("Sign in to hire a judge.");
    await expect(sendHireRequest(request, { fetchImpl: stub(json({ error: "Too many requests." }, 429)) })).rejects.toThrow(
      "Too many requests.",
    );
    await expect(sendHireRequest(request, { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not send your hire request.",
    );
  });
});

describe("actOnHireRequest", () => {
  it("PATCHes the action to the encoded id", async () => {
    const fetchImpl = stub(json({ id: "a b" }));
    await expect(actOnHireRequest("a b/c", "accept", { fetchImpl })).resolves.toEqual({ id: "a b" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/judge-pool/hires/a%20b%2Fc");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ action: "accept" });
  });

  it("throws on 401 and on rejection", async () => {
    await expect(actOnHireRequest("h", "cancel", { fetchImpl: stub(json({}, 401)) })).rejects.toThrow(
      "Sign in to answer hire requests.",
    );
    await expect(
      actOnHireRequest("h", "cancel", { fetchImpl: stub(json({ error: "That request is already closed." }, 409)) }),
    ).rejects.toThrow("That request is already closed.");
    await expect(actOnHireRequest("h", "cancel", { fetchImpl: stub(new Response("", { status: 500 })) })).rejects.toThrow(
      "Could not update that hire request.",
    );
  });
});
