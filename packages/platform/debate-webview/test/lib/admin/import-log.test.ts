/**
 * @fileoverview The admin import log: every line is a tagged single-line JSON
 * object, errors survive serialization, and failures go to the error stream.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  buildImportLogPayload,
  IMPORT_LOG_TAG,
  logImportEvent,
  newImportId,
  serializeError,
  type ImportStage,
} from "../../../src/lib/admin/import-log";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("serializeError", () => {
  it("returns nothing for null and undefined", () => {
    expect(serializeError(undefined)).toBeUndefined();
    expect(serializeError(null)).toBeUndefined();
  });

  it("keeps an Error's name, message and stack, which JSON.stringify would drop", () => {
    const error = new TypeError("bad docx");
    expect(JSON.stringify(error)).toBe("{}");
    expect(serializeError(error)).toEqual({ name: "TypeError", message: "bad docx", stack: error.stack });
  });

  it("describes a non-Error thrown value by its type and string form", () => {
    expect(serializeError("boom")).toEqual({ name: "string", message: "boom" });
    expect(serializeError(404)).toEqual({ name: "number", message: "404" });
  });
});

describe("buildImportLogPayload", () => {
  it("stamps the event with an ISO timestamp and keeps its fields", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
    const payload = buildImportLogPayload({
      importId: "imp_1",
      stage: "succeeded",
      fileName: "a.docx",
      counts: { found: 2, imported: 2, failed: 0 },
    });
    expect(payload).toEqual({
      importId: "imp_1",
      stage: "succeeded",
      fileName: "a.docx",
      counts: { found: 2, imported: 2, failed: 0 },
      at: "2026-01-02T03:04:05.000Z",
    });
  });

  it("drops undefined fields but keeps explicit nulls", () => {
    const payload = buildImportLogPayload({
      importId: "imp_1",
      stage: "received",
      fileName: undefined,
      admin: null,
    });
    expect(payload).not.toHaveProperty("fileName");
    expect(payload.admin).toBeNull();
  });

  it("replaces the raw error with its serialized form", () => {
    const payload = buildImportLogPayload({ importId: "imp_1", stage: "crashed", error: new Error("nope") });
    expect(payload.error).toMatchObject({ name: "Error", message: "nope" });
  });

  it("omits the error key when there was no error", () => {
    expect(buildImportLogPayload({ importId: "imp_1", stage: "failed", error: null })).not.toHaveProperty("error");
  });
});

describe("logImportEvent", () => {
  const stageStreams: [ImportStage, "info" | "error"][] = [
    ["received", "info"],
    ["succeeded", "info"],
    ["partial", "info"],
    ["rejected", "error"],
    ["file-failed", "error"],
    ["failed", "error"],
    ["crashed", "error"],
  ];

  it.each(stageStreams)("writes a %s event to console.%s only", (stage, stream) => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logImportEvent({ importId: "imp_1", stage });
    expect(stream === "info" ? info : error).toHaveBeenCalledTimes(1);
    expect(stream === "info" ? error : info).not.toHaveBeenCalled();
  });

  it("prefixes the stable tag and writes the payload as one-line JSON", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    logImportEvent({ importId: "imp_9", stage: "received", fileName: "cards.docx", fileSize: 12 });
    const line = info.mock.calls[0][0] as string;
    expect(line.startsWith(`${IMPORT_LOG_TAG} `)).toBe(true);
    expect(line).not.toContain("\n");
    expect(JSON.parse(line.slice(IMPORT_LOG_TAG.length + 1))).toMatchObject({
      importId: "imp_9",
      stage: "received",
      fileName: "cards.docx",
      fileSize: 12,
    });
  });
});

describe("newImportId", () => {
  it("is prefixed, alphanumeric and distinct per call", () => {
    const ids = new Set(Array.from({ length: 50 }, () => newImportId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^imp_[0-9a-z]+$/);
  });

  it("sorts by time because it starts with the base-36 timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
    const earlier = newImportId();
    vi.setSystemTime(1_800_000_060_000);
    const later = newImportId();
    expect(later > earlier).toBe(true);
    expect(earlier.startsWith(`imp_${(1_800_000_000_000).toString(36)}`)).toBe(true);
  });
});
