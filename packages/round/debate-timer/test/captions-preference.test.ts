// @vitest-environment jsdom
/**
 * @fileoverview The speech recorder's captions toggle as stored: written as
 * `{ on, chosenAt }`; `"1"` (the form before `chosenAt`) or `{ "on": true }` is
 * on, anything else (missing, `"0"`, the `null` an empty account merge writes,
 * garbage) is off, and a blocked storage never throws.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
    CAPTIONS_STORAGE_KEY,
    parseCaptionsOn,
    readCaptionsOn,
    serializeCaptionsOn,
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
        ['{"on":true,"chosenAt":1700000000000}', true],
        ['{"on":true}', true],
        ['{"on":false,"chosenAt":1700000000000}', false],
        ['{"on":"yes"}', false],
        ['{"on":1}', false],
        ["{not json", false],
    ])("reads %j as %s", (raw, on) => {
        expect(parseCaptionsOn(raw)).toBe(on)
    })

    it("serializes the choice with when it was made", () => {
        expect(JSON.parse(serializeCaptionsOn(true, 1234))).toEqual({ on: true, chosenAt: 1234 })
    })

    it("writes the choice with the time it was made and reads it back", () => {
        vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000)
        expect(readCaptionsOn()).toBe(false)
        writeCaptionsOn(true)
        expect(JSON.parse(localStorage.getItem(CAPTIONS_STORAGE_KEY)!)).toEqual({
            on: true,
            chosenAt: 1_700_000_000_000,
        })
        expect(readCaptionsOn()).toBe(true)
        writeCaptionsOn(false, 1_700_000_000_500)
        expect(JSON.parse(localStorage.getItem(CAPTIONS_STORAGE_KEY)!)).toEqual({
            on: false,
            chosenAt: 1_700_000_000_500,
        })
        expect(readCaptionsOn()).toBe(false)
    })

    it("still reads the 1 / 0 written before chosenAt existed", () => {
        localStorage.setItem(CAPTIONS_STORAGE_KEY, "1")
        expect(readCaptionsOn()).toBe(true)
        localStorage.setItem(CAPTIONS_STORAGE_KEY, "0")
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
