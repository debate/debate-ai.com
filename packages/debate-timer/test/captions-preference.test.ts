// @vitest-environment jsdom
/**
 * @fileoverview The speech recorder's captions toggle as stored: `"1"` is on,
 * anything else (missing, `"0"`, the `null` an empty account merge writes,
 * garbage) is off, and a blocked storage never throws.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
    CAPTIONS_STORAGE_KEY,
    parseCaptionsOn,
    readCaptionsOn,
    writeCaptionsOn,
} from "../src/recorder/captions-preference"

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe("captions preference", () => {
    it("uses the key the account sync's recorderCaptions collection reads", () => {
        expect(CAPTIONS_STORAGE_KEY).toBe("debate-recording-captions")
    })

    it.each([
        ["1", true],
        ["0", false],
        [null, false],
        ["null", false],
        ["true", false],
        ["", false],
    ])("reads %j as %s", (raw, on) => {
        expect(parseCaptionsOn(raw)).toBe(on)
    })

    it("writes 1 / 0 and reads them back", () => {
        expect(readCaptionsOn()).toBe(false)
        writeCaptionsOn(true)
        expect(localStorage.getItem(CAPTIONS_STORAGE_KEY)).toBe("1")
        expect(readCaptionsOn()).toBe(true)
        writeCaptionsOn(false)
        expect(localStorage.getItem(CAPTIONS_STORAGE_KEY)).toBe("0")
        expect(readCaptionsOn()).toBe(false)
    })

    it("treats blocked storage as off and ignores a failed write", () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("blocked")
        })
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("blocked")
        })
        expect(readCaptionsOn()).toBe(false)
        expect(() => writeCaptionsOn(true)).not.toThrow()
    })
})
