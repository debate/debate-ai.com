import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { debugLog, isDebugLoggingEnabled } from "../../src/lib/debug-log"

afterEach(() => vi.restoreAllMocks())

describe("debug logging in a dev build", () => {
  it("is enabled and forwards its arguments to the console", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    expect(isDebugLoggingEnabled()).toBe(true)
    debugLog("loud", 1)
    expect(log).toHaveBeenCalledWith("loud", 1)
  })
})
