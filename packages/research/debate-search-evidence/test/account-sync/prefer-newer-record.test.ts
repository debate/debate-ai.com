/**
 * @fileoverview Tests for `account-sync/prefer-newer-record.ts` and the
 * `responseAiPreferences` collection that merges with it.
 */

import { describe, expect, it } from "vite-plus/test";

import { preferNewerRecord } from "../../src/account-sync/prefer-newer-record";
import {
  findToolRecordCollection,
  mergeToolRecords,
  toolRecordsMissingRemotely,
} from "../../src/account-sync/toolRecordCollections";

describe("preferNewerRecord", () => {
  it("keeps this browser's copy only when it is strictly newer", () => {
    expect(preferNewerRecord({ updatedAt: 2 }, { updatedAt: 1 })).toBe("local");
    expect(preferNewerRecord({ updatedAt: 1 }, { updatedAt: 1 })).toBe("remote");
    expect(preferNewerRecord({ updatedAt: 1 }, { updatedAt: 2 })).toBe("remote");
  });

  it("reads a missing or malformed time as the oldest", () => {
    for (const bad of [null, "x", {}, { updatedAt: "9" }, { updatedAt: Number.NaN }]) {
      expect(preferNewerRecord(bad, { updatedAt: 1 })).toBe("remote");
      expect(preferNewerRecord({ updatedAt: 1 }, bad)).toBe("local");
      expect(preferNewerRecord(bad, bad)).toBe("remote");
    }
  });
});

describe("responseAiPreferences", () => {
  it("keeps the newer copy of each record and pushes only what the account lacks", () => {
    const collection = findToolRecordCollection("responseAiPreferences")!;
    expect(collection.propagateRemoteDeletes).toBe(true);
    const localPrompt = { id: "prompt", text: "here", updatedAt: 5 };
    const localSettings = { id: "settings", topN: 3, updatedAt: 1 };
    const remotePrompt = { id: "prompt", text: "there", updatedAt: 4 };
    const remoteSettings = { id: "settings", topN: 7, updatedAt: 2 };
    const local = [localPrompt, localSettings];
    const remote = [remotePrompt, remoteSettings];
    expect(mergeToolRecords(collection, local, remote)).toEqual([localPrompt, remoteSettings]);
    expect(toolRecordsMissingRemotely(collection, local, remote)).toEqual([localPrompt]);
  });
});
