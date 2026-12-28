/** @fileoverview A saved row must never claim an account copy that isn't there. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { getAccountCopyStatuses } from "../../src/account-sync/account-copy-status";
import {
  flushToolRecordCollection,
  markToolRecordsSynced,
  resetToolRecordAutoSync,
} from "../../src/account-sync/tool-record-auto-sync";
import { setToolRecordSyncEnabled } from "../../src/account-sync/tool-record-mirror";
import { markToolRecordCollectionPulled, resetToolRecordPull } from "../../src/account-sync/tool-record-pull-state";
import { resetToolRecordWriteBackoff } from "../../src/account-sync/tool-records-client";
import { MAX_TOOL_RECORD_BYTES } from "../../src/account-sync/toolRecordCollections";

const KEY = "flow2SavedRounds";
let httpStatus = 200;

const round = (id: string, updatedAt = 1, title = id) => ({ id, title, updatedAt, round: {} });
const store = (...records: unknown[]) => localStorage.setItem(KEY, JSON.stringify(records));
const statuses = () => Object.fromEntries(getAccountCopyStatuses(KEY));
const merged = (accountRead: boolean) => {
  markToolRecordCollectionPulled(KEY, accountRead);
  markToolRecordsSynced(KEY);
};

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  httpStatus = 200;
  vi.stubGlobal("fetch", async () => new Response("{}", { status: httpStatus }));
  resetToolRecordWriteBackoff();
  resetToolRecordAutoSync();
  resetToolRecordPull();
  setToolRecordSyncEnabled(true);
});

afterEach(() => {
  setToolRecordSyncEnabled(false);
  resetToolRecordAutoSync();
  resetToolRecordPull();
  resetToolRecordWriteBackoff();
  vi.unstubAllGlobals();
});

describe("getAccountCopyStatuses", () => {
  it("says nothing before the account merge, or for an unknown collection", () => {
    store(round("a"));
    expect(statuses()).toEqual({});
    expect(getAccountCopyStatuses("notATool").size).toBe(0);
  });

  it("follows a record from edited to saved", async () => {
    store(round("a"));
    merged(true);
    expect(statuses()).toEqual({ a: "saved" });
    store(round("a", 2), round("b"));
    expect(statuses()).toEqual({ a: "unsent", b: "unsent" });
    await flushToolRecordCollection(KEY);
    expect(statuses()).toEqual({ a: "saved", b: "saved" });
  });

  it("keeps a record unsent when the account refused it", async () => {
    merged(true);
    store(round("a"));
    httpStatus = 500;
    await flushToolRecordCollection(KEY);
    expect(statuses()).toEqual({ a: "unsent" });
  });

  it("doesn't call records saved when the account couldn't be read", () => {
    store(round("a"));
    merged(false);
    expect(statuses()).toEqual({});
    store(round("a"), round("b"));
    expect(statuses()).toEqual({ b: "unsent" });
  });

  it("reports a record over the size limit, even once the watcher has passed it by", async () => {
    merged(true);
    store(round("big", 1, "x".repeat(MAX_TOOL_RECORD_BYTES)), round("small"));
    await flushToolRecordCollection(KEY);
    expect(statuses()).toEqual({ big: "too-large", small: "saved" });
  });
});
