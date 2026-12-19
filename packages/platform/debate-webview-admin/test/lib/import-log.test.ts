import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  buildImportLogPayload,
  IMPORT_LOG_TAG,
  logImportEvent,
  newImportId,
  serializeError,
  type ImportStage,
} from "../../src/lib/import-log"

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("serializeError", () => {
  it("returns nothing for null and undefined", () => {
    expect(serializeError(undefined)).toBeUndefined()
    expect(serializeError(null)).toBeUndefined()
  })

  it("keeps the name, message and stack of an Error", () => {
    const error = new TypeError("bad input")
    expect(serializeError(error)).toEqual({ name: "TypeError", message: "bad input", stack: error.stack })
  })

  it("describes a thrown non-Error by type", () => {
    expect(serializeError("boom")).toEqual({ name: "string", message: "boom" })
    expect(serializeError(42)).toEqual({ name: "number", message: "42" })
  })
})

describe("buildImportLogPayload", () => {
  it("stamps the time, serializes the error and drops undefined fields", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"))
    const payload = buildImportLogPayload({
      importId: "imp_1",
      stage: "crashed",
      fileName: undefined,
      counts: { found: 2, imported: 1, failed: 1 },
      error: new Error("kaput"),
    })
    expect(payload).toMatchObject({
      importId: "imp_1",
      stage: "crashed",
      at: "2026-01-02T03:04:05.000Z",
      counts: { found: 2, imported: 1, failed: 1 },
      error: { name: "Error", message: "kaput" },
    })
    expect("fileName" in payload).toBe(false)
  })

  it("omits the error key when none was thrown", () => {
    const payload = buildImportLogPayload({ importId: "imp_2", stage: "received", admin: null })
    expect("error" in payload).toBe(false)
    expect(payload.admin).toBeNull()
  })
})

describe("logImportEvent", () => {
  it.each<[ImportStage, "error" | "info"]>([
    ["rejected", "error"],
    ["file-failed", "error"],
    ["failed", "error"],
    ["crashed", "error"],
    ["received", "info"],
    ["succeeded", "info"],
    ["partial", "info"],
  ])("logs %s through console.%s", (stage, level) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const info = vi.spyOn(console, "info").mockImplementation(() => {})
    logImportEvent({ importId: "imp_3", stage })
    const [used, other] = level === "error" ? [error, info] : [info, error]
    expect(used).toHaveBeenCalledOnce()
    expect(other).not.toHaveBeenCalled()
    const line = used.mock.calls[0]![0] as string
    expect(line.startsWith(`${IMPORT_LOG_TAG} `)).toBe(true)
    expect(JSON.parse(line.slice(IMPORT_LOG_TAG.length + 1))).toMatchObject({ importId: "imp_3", stage })
  })
})

describe("newImportId", () => {
  it("mints distinct prefixed ids", () => {
    const first = newImportId()
    expect(first).toMatch(/^imp_[a-z0-9]+$/)
    expect(newImportId()).not.toBe(first)
  })
})
