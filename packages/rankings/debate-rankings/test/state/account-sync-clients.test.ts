/**
 * @fileoverview The standings account-sync clients: a 401 means "signed out"
 * (null) for the reads, everything else non-OK throws the server's message or
 * a call-specific fallback, and the writes PUT/DELETE the right URLs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  fetchQualificationCutoff,
  fetchQualificationPointsTable,
  saveQualificationCutoff,
  saveQualificationPointsTable,
} from "../../src/state/qualification-settings-sync-client";
import {
  deleteSavedTournamentResultFromAccount,
  listSavedTournamentResults,
  saveTournamentResultToAccount,
} from "../../src/state/tournament-results-client";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  ["points table", "qualificationPointsTable", fetchQualificationPointsTable, saveQualificationPointsTable, "Failed to save account settings."],
  ["cutoff", "qualificationCutoff", fetchQualificationCutoff, saveQualificationCutoff, "Failed to save account settings."],
] as const)("qualification %s sync", (_label, key, fetchSetting, saveSetting, saveFallback) => {
  it("returns null when signed out", async () => {
    fetchMock.mockResolvedValue(json({}, 401));
    expect(await fetchSetting()).toBeNull();
  });

  it("returns the synced value, or null when nothing is synced", async () => {
    fetchMock.mockResolvedValueOnce(json({ [key]: { a: 1 } }));
    expect(await fetchSetting("/custom")).toMatchObject({ [key]: { a: 1 } });
    expect(fetchMock.mock.calls[0][0]).toBe("/custom");
    fetchMock.mockResolvedValueOnce(json({}));
    expect(await fetchSetting()).toMatchObject({ [key]: null });
  });

  it("throws the server message, or the fallback when there is none or the body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Database down" }, 500));
    await expect(fetchSetting()).rejects.toThrow("Database down");
    fetchMock.mockResolvedValueOnce(json({}, 500));
    await expect(fetchSetting()).rejects.toThrow("Failed to load account settings.");
    fetchMock.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    await expect(fetchSetting()).rejects.toThrow("Failed to load account settings.");
  });

  it("PUTs the value (or null to clear) under its key", async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    await saveSetting({ a: 1 } as never);
    await saveSetting(null, "/custom");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/settings");
    expect(init.method).toBe("PUT");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ [key]: { a: 1 } });
    expect(fetchMock.mock.calls[1][0]).toBe("/custom");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ [key]: null });
  });

  it("throws when saving fails", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Nope" }, 403));
    await expect(saveSetting(null)).rejects.toThrow("Nope");
    fetchMock.mockResolvedValueOnce(json({}, 500));
    await expect(saveSetting(null)).rejects.toThrow(saveFallback);
  });
});

describe("fetchQualificationCutoff", () => {
  it("says whose cutoff it is, when the server does", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { headers: { "X-Account-Id": "alex" } }));
    expect(await fetchQualificationCutoff()).toEqual({ accountId: "alex", qualificationCutoff: null });
    fetchMock.mockResolvedValueOnce(json({}));
    expect(await fetchQualificationCutoff()).toEqual({ accountId: null, qualificationCutoff: null });
  });
});

describe("tournament result sync", () => {
  const record = { id: "a b/1", tournament: "Harvard" } as never;

  it("lists results, or null when signed out", async () => {
    fetchMock.mockResolvedValueOnce(json([{ id: "1" }]));
    expect(await listSavedTournamentResults()).toEqual([{ id: "1" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/tournament-results");
    fetchMock.mockResolvedValueOnce(json({}, 401));
    expect(await listSavedTournamentResults()).toBeNull();
  });

  it("throws on list failure with the server message or a fallback", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "Bad" }, 500));
    await expect(listSavedTournamentResults()).rejects.toThrow("Bad");
    fetchMock.mockResolvedValueOnce(new Response("x", { status: 500 }));
    await expect(listSavedTournamentResults()).rejects.toThrow("Failed to load your synced tournament results.");
  });

  it("PUTs a record to its encoded id", async () => {
    fetchMock.mockResolvedValue(json({}));
    await saveTournamentResultToAccount(record);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/tournament-results/a%20b%2F1");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ record });
  });

  it("throws when a save or delete fails, 401 included", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401));
    await expect(saveTournamentResultToAccount(record)).rejects.toThrow("Failed to sync this result to your account.");
    fetchMock.mockResolvedValueOnce(json({ error: "Gone" }, 404));
    await expect(deleteSavedTournamentResultFromAccount("x")).rejects.toThrow("Gone");
    fetchMock.mockResolvedValueOnce(json({}, 500));
    await expect(deleteSavedTournamentResultFromAccount("x")).rejects.toThrow("Failed to remove this synced result.");
  });

  it("DELETEs the encoded id on a custom endpoint", async () => {
    fetchMock.mockResolvedValue(json({}));
    await deleteSavedTournamentResultFromAccount("a/b", "/e");
    expect(fetchMock).toHaveBeenCalledWith("/e/a%2Fb", { method: "DELETE" });
  });
});
