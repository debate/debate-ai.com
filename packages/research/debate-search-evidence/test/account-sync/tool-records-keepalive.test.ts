import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearToolRecordsInAccount,
  deleteToolRecordFromAccount,
  resetToolRecordWriteBackoff,
  saveToolRecordToAccount,
  saveToolRecordsToAccount,
} from "../../src/account-sync/tool-records-client";

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const keepalives = () => fetchMock.mock.calls.map(([, init]) => init.keepalive === true);
const ok = () => new Response("{}", { status: 200 });
const record = (length: number, letter = "a") => ({ id: "r", text: letter.repeat(length) });

beforeEach(() => {
  resetToolRecordWriteBackoff();
  fetchMock.mockReset().mockImplementation(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("tool record writes when the page closes", () => {
  it("lets every kind of small write finish after the page is gone", async () => {
    await saveToolRecordToAccount("flow2SavedRounds", "r", record(10));
    await saveToolRecordsToAccount("flow2SavedRounds", [record(10)]);
    await deleteToolRecordFromAccount("flow2SavedRounds", "r");
    await clearToolRecordsInAccount("flow2SavedRounds");
    expect(keepalives()).toEqual([true, true, true, true]);
  });

  it("sends a body too big for that as an ordinary request, counting bytes rather than letters", async () => {
    await saveToolRecordsToAccount("flow2SavedRounds", [record(33_000)]);
    await saveToolRecordsToAccount("flow2SavedRounds", [record(11_000, "語")]);
    await saveToolRecordsToAccount("flow2SavedRounds", [record(11_000)]);
    expect(keepalives()).toEqual([false, false, true]);
  });

  it("shares the limit between writes in flight, and frees it when they end, even by failing", async () => {
    let fail!: (reason: Error) => void;
    fetchMock.mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
    const first = saveToolRecordsToAccount("flow2SavedRounds", [record(20_000)]);
    await saveToolRecordsToAccount("flow2SavedRounds", [record(20_000)]);
    fail(new TypeError("Failed to fetch"));
    await expect(first).rejects.toThrow("Failed to fetch");
    await saveToolRecordsToAccount("flow2SavedRounds", [record(20_000)]);
    expect(keepalives()).toEqual([true, false, true]);
  });
});
