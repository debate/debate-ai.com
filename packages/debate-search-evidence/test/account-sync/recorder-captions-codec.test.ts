/**
 * @fileoverview Pins the adapter that lets the speech recorder's captions
 * toggle — `"1"` / `"0"` under `debate-recording-captions` — join the account
 * sync as a single record, and that it never pushes or writes a value the
 * recorder can't read.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RECORDER_CAPTIONS_RECORD_ID,
  decodeRecorderCaptions,
  encodeRecorderCaptions,
} from "../../src/account-sync/recorder-captions-codec";
import {
  findToolRecordCollection,
  isSyncableToolRecord,
  mergeToolRecords,
  type ToolRecordCollection,
} from "../../src/account-sync/toolRecordCollections";
import { readLocalToolRecords, writeLocalToolRecords } from "../../src/account-sync/tool-record-mirror";

const collection = findToolRecordCollection("recorderCaptions") as ToolRecordCollection;

describe("recorder captions codec", () => {
  it("is in the catalog under the recorder's storage key, with the Practice tools", () => {
    expect(collection).toMatchObject({
      storageKey: "debate-recording-captions",
      idField: "id",
      href: "/debate",
      section: "Practice",
    });
  });

  it.each([
    [1, true],
    [0, false],
    ["1", true],
    ["0", false],
    [true, true],
    [false, false],
  ])("wraps the stored value %j as one record (on: %s)", (raw, on) => {
    const records = decodeRecorderCaptions(raw);

    expect(records).toEqual([{ id: RECORDER_CAPTIONS_RECORD_ID, on }]);
    expect(isSyncableToolRecord(collection, records[0])).toBe(true);
  });

  it.each([null, undefined, 2, -1, "yes", "", [1], { on: true }])(
    "syncs nothing for a missing or malformed store (%j)",
    (raw) => {
      expect(decodeRecorderCaptions(raw)).toEqual([]);
    },
  );

  it("round-trips through encode", () => {
    expect(encodeRecorderCaptions(decodeRecorderCaptions(1))).toBe(1);
    expect(encodeRecorderCaptions(decodeRecorderCaptions(0))).toBe(0);
  });

  it("encodes no valid record to null (the recorder's default, off)", () => {
    expect(encodeRecorderCaptions([])).toBeNull();
    expect(
      encodeRecorderCaptions([null, [1], { id: "other", on: true }, { id: "captions", on: "yes" }]),
    ).toBeNull();
  });
});

describe("account merge of the captions toggle", () => {
  it("adopts the account's choice over this browser's", () => {
    const merged = mergeToolRecords(collection, decodeRecorderCaptions(0), [
      { id: RECORDER_CAPTIONS_RECORD_ID, on: true },
    ]);

    expect(encodeRecorderCaptions(merged)).toBe(1);
  });

  it("keeps this browser's choice when the account has none", () => {
    const merged = mergeToolRecords(collection, decodeRecorderCaptions(1), []);

    expect(encodeRecorderCaptions(merged)).toBe(1);
  });
});

describe("localStorage round trip", () => {
  const backing = new Map<string, string>();

  beforeEach(() => {
    backing.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => void backing.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["1", true],
    ["0", false],
  ])("reads the %j the recorder wrote", (stored, on) => {
    backing.set("debate-recording-captions", stored);

    expect(readLocalToolRecords(collection)).toEqual([{ id: "captions", on }]);
  });

  it("writes a merged record back as the 1 / 0 the recorder reads", () => {
    writeLocalToolRecords(collection, [{ id: "captions", on: true }]);
    expect(backing.get("debate-recording-captions")).toBe("1");

    writeLocalToolRecords(collection, [{ id: "captions", on: false }]);
    expect(backing.get("debate-recording-captions")).toBe("0");
  });

  it("writes an empty merge as null, which the recorder reads as off", () => {
    writeLocalToolRecords(collection, []);

    expect(backing.get("debate-recording-captions")).toBe("null");
  });
});
