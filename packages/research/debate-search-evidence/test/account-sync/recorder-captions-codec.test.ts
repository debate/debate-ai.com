/**
 * @fileoverview Pins the adapter that lets the speech recorder's captions
 * toggle — `{ on, chosenAt }` (or a legacy `"1"` / `"0"`) under
 * `debate-recording-captions` — join the account sync as a single record,
 * that the choice made most recently wins a merge, and that it never pushes
 * or writes a value the recorder can't read.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  RECORDER_CAPTIONS_RECORD_ID,
  decodeRecorderCaptions,
  encodeRecorderCaptions,
  preferRecorderCaptions,
} from "../../src/account-sync/recorder-captions-codec";
import {
  findToolRecordCollection,
  isSyncableToolRecord,
  mergeToolRecords,
  toolRecordsMissingRemotely,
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

  it("keeps when the choice was made", () => {
    expect(decodeRecorderCaptions({ on: true, chosenAt: 1_700_000_000_000 })).toEqual([
      { id: RECORDER_CAPTIONS_RECORD_ID, on: true, chosenAt: 1_700_000_000_000 },
    ]);
  });

  it.each([0, -5, 1.5, "1700000000000", Number.NaN, null])(
    "drops a malformed chosen-at time (%j) but keeps the choice",
    (chosenAt) => {
      expect(decodeRecorderCaptions({ on: false, chosenAt })).toEqual([
        { id: RECORDER_CAPTIONS_RECORD_ID, on: false },
      ]);
    },
  );

  it.each([null, undefined, 2, -1, "yes", "", [1], { on: "yes" }, { on: 1 }, { chosenAt: 5 }])(
    "syncs nothing for a missing or malformed store (%j)",
    (raw) => {
      expect(decodeRecorderCaptions(raw)).toEqual([]);
    },
  );

  it("round-trips through encode", () => {
    expect(encodeRecorderCaptions(decodeRecorderCaptions(1))).toBe(1);
    expect(encodeRecorderCaptions(decodeRecorderCaptions(0))).toBe(0);
    expect(encodeRecorderCaptions(decodeRecorderCaptions({ on: true, chosenAt: 42 }))).toEqual({
      on: true,
      chosenAt: 42,
    });
  });

  it("encodes no valid record to null (the recorder's default, off)", () => {
    expect(encodeRecorderCaptions([])).toBeNull();
    expect(
      encodeRecorderCaptions([null, [1], { id: "other", on: true }, { id: "captions", on: "yes" }]),
    ).toBeNull();
  });
});

describe("preferRecorderCaptions", () => {
  const at = (on: boolean, chosenAt?: number) =>
    chosenAt === undefined
      ? { id: RECORDER_CAPTIONS_RECORD_ID, on }
      : { id: RECORDER_CAPTIONS_RECORD_ID, on, chosenAt };

  it("keeps this browser's choice when it was made later", () => {
    expect(preferRecorderCaptions(at(true, 200), at(false, 100))).toBe("local");
  });

  it("keeps the account's choice when it was made later, or at the same time", () => {
    expect(preferRecorderCaptions(at(true, 100), at(false, 200))).toBe("remote");
    expect(preferRecorderCaptions(at(true, 100), at(false, 100))).toBe("remote");
  });

  it("keeps the account's choice when this browser's has no time", () => {
    expect(preferRecorderCaptions(at(true), at(false, 100))).toBe("remote");
    expect(preferRecorderCaptions(at(true), at(false))).toBe("remote");
  });

  it("keeps this browser's timed choice over an account copy with no time or an unreadable one", () => {
    expect(preferRecorderCaptions(at(true, 100), at(false))).toBe("local");
    expect(preferRecorderCaptions(at(true, 100), { id: RECORDER_CAPTIONS_RECORD_ID })).toBe("local");
  });
});

describe("account merge of the captions toggle", () => {
  it("adopts the account's choice when neither copy has a time", () => {
    const merged = mergeToolRecords(collection, decodeRecorderCaptions(0), [
      { id: RECORDER_CAPTIONS_RECORD_ID, on: true },
    ]);

    expect(encodeRecorderCaptions(merged)).toBe(1);
  });

  it("keeps this browser's newer choice and pushes it to the account", () => {
    const local = decodeRecorderCaptions({ on: false, chosenAt: 2_000 });
    const remote = [{ id: RECORDER_CAPTIONS_RECORD_ID, on: true, chosenAt: 1_000 }];

    expect(encodeRecorderCaptions(mergeToolRecords(collection, local, remote))).toEqual({
      on: false,
      chosenAt: 2_000,
    });
    expect(toolRecordsMissingRemotely(collection, local, remote)).toEqual(local);
  });

  it("adopts the account's newer choice and pushes nothing", () => {
    const local = decodeRecorderCaptions({ on: false, chosenAt: 1_000 });
    const remote = [{ id: RECORDER_CAPTIONS_RECORD_ID, on: true, chosenAt: 2_000 }];

    expect(encodeRecorderCaptions(mergeToolRecords(collection, local, remote))).toEqual({
      on: true,
      chosenAt: 2_000,
    });
    expect(toolRecordsMissingRemotely(collection, local, remote)).toEqual([]);
  });

  it("lets a timed choice beat an account copy stored before times existed", () => {
    const local = decodeRecorderCaptions({ on: true, chosenAt: 1_000 });

    expect(
      encodeRecorderCaptions(
        mergeToolRecords(collection, local, [{ id: RECORDER_CAPTIONS_RECORD_ID, on: false }]),
      ),
    ).toEqual({ on: true, chosenAt: 1_000 });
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

  it("reads the { on, chosenAt } the recorder writes now", () => {
    backing.set("debate-recording-captions", '{"on":true,"chosenAt":1700000000000}');

    expect(readLocalToolRecords(collection)).toEqual([
      { id: "captions", on: true, chosenAt: 1_700_000_000_000 },
    ]);
  });

  it("writes a merged record with a time back as { on, chosenAt }", () => {
    writeLocalToolRecords(collection, [{ id: "captions", on: false, chosenAt: 9 }]);

    expect(JSON.parse(backing.get("debate-recording-captions") ?? "null")).toEqual({
      on: false,
      chosenAt: 9,
    });
  });

  it("writes a merged record with no time back as the 1 / 0 the recorder reads", () => {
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
