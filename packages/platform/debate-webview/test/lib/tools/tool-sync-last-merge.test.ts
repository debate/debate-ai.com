/** @vitest-environment jsdom */
/**
 * @fileoverview The hydrated-at key stays stable so `useToolRecordSync`'s
 * 10-minute reconcile check keeps finding the same mark.
 */
import { describe, expect, it } from "vite-plus/test"
import { TOOL_SYNC_HYDRATED_KEY } from "../../../src/lib/tools/tool-sync-last-merge"

describe("TOOL_SYNC_HYDRATED_KEY", () => {
  it("is the sessionStorage key useToolRecordSync already writes", () => {
    expect(TOOL_SYNC_HYDRATED_KEY).toBe("toolRecordSyncHydratedAt")
  })
})
