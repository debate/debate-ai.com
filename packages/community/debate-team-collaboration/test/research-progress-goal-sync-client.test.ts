/**
 * @fileoverview Tests the `/api/settings` client behind the research-progress
 * goal account sync: signed-out reads resolve `null`, a missing field reads as
 * "no goal yet", failures surface the server's message, and writes PUT only
 * the `researchProgressGoal` field.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  fetchResearchProgressGoal,
  saveResearchProgressGoal,
} from "../src/lib/research-progress-goal-sync-client";

const GOAL = { targetCompletedTaskCount: 12, topic: "Space militarization", targetDate: "2027-02-01" };

function stubFetch(response: { ok: boolean; status: number; json: () => Promise<unknown> }) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchResearchProgressGoal", () => {
  it("returns the synced goal from /api/settings", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, json: async () => ({ researchProgressGoal: GOAL }) });

    expect(await fetchResearchProgressGoal()).toEqual({ goal: GOAL });
    expect(fetchMock).toHaveBeenCalledWith("/api/settings");
  });

  it("reads a missing or null field as signed in with no goal yet", async () => {
    stubFetch({ ok: true, status: 200, json: async () => ({}) });
    expect(await fetchResearchProgressGoal()).toEqual({ goal: null });

    stubFetch({ ok: true, status: 200, json: async () => ({ researchProgressGoal: null }) });
    expect(await fetchResearchProgressGoal()).toEqual({ goal: null });
  });

  it("returns null when signed out", async () => {
    stubFetch({ ok: false, status: 401, json: async () => ({ error: "Unauthorized" }) });
    expect(await fetchResearchProgressGoal()).toBeNull();
  });

  it("throws the server's error, or a fallback when the body isn't JSON", async () => {
    stubFetch({ ok: false, status: 503, json: async () => ({ error: "Database unavailable" }) });
    await expect(fetchResearchProgressGoal()).rejects.toThrow("Database unavailable");

    stubFetch({ ok: false, status: 500, json: async () => { throw new SyntaxError("not json"); } });
    await expect(fetchResearchProgressGoal()).rejects.toThrow("Failed to load account settings.");
  });

  it("uses a custom endpoint", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, json: async () => ({}) });
    await fetchResearchProgressGoal("/api/other");
    expect(fetchMock).toHaveBeenCalledWith("/api/other");
  });
});

describe("saveResearchProgressGoal", () => {
  it("PUTs the goal as the researchProgressGoal field", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, json: async () => ({}) });

    await saveResearchProgressGoal(GOAL);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/settings");
    expect(init?.method).toBe("PUT");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(init?.body))).toEqual({ researchProgressGoal: GOAL });
  });

  it("sends null to clear the goal", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200, json: async () => ({}) });
    await saveResearchProgressGoal(null, "/api/x");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/x");
    expect(JSON.parse(String(init?.body))).toEqual({ researchProgressGoal: null });
  });

  it("throws the server's error on a rejected write, including when signed out", async () => {
    stubFetch({ ok: false, status: 400, json: async () => ({ error: "researchProgressGoal is invalid" }) });
    await expect(saveResearchProgressGoal(GOAL)).rejects.toThrow("researchProgressGoal is invalid");

    stubFetch({ ok: false, status: 401, json: async () => ({}) });
    await expect(saveResearchProgressGoal(GOAL)).rejects.toThrow("Failed to save account settings.");
  });
});
