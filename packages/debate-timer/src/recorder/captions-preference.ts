/**
 * @fileoverview Whether the speech recorder's captions ticker is on — one
 * preference, remembered across speeches like the playback speed.
 *
 * Stored under {@link CAPTIONS_STORAGE_KEY} as `{"on":true,"chosenAt":<Unix ms>}`
 * ({@link serializeCaptionsOn}). Values written before `chosenAt` existed are
 * `"1"` (on) or `"0"` (off), and a merged record with no time is still written
 * that way, so both forms are read ({@link parseCaptionsOn}).
 *
 * The key is the `recorderCaptions` collection in `debate-search-evidence`'s
 * `TOOL_RECORD_COLLECTIONS`, so a signed-in user's choice syncs to their
 * account and follows them to another device; `chosenAt` lets the choice made
 * most recently win a merge between devices. {@link useCaptionsOn} listens
 * for `storage` events on the key, so a choice made in another tab, or
 * adopted from the account by a merge, applies to an open player without a
 * reload.
 *
 * @module recorder/captions-preference
 */

import { useCallback, useEffect, useState } from "react"

/** The `localStorage` key; matches the `recorderCaptions` catalog entry's `storageKey`. */
export const CAPTIONS_STORAGE_KEY = "debate-recording-captions"

/**
 * Whether a stored value means "on": `"1"`, or a `{ "on": true, … }` object.
 * Anything else (including `null`, `"0"`, garbage) is off.
 */
export function parseCaptionsOn(raw: string | null): boolean {
    if (raw === "1") return true
    if (!raw || !raw.trimStart().startsWith("{")) return false
    try {
        return (JSON.parse(raw) as { on?: unknown } | null)?.on === true
    } catch {
        return false
    }
}

/** What {@link writeCaptionsOn} stores: the choice and when it was made. */
export function serializeCaptionsOn(on: boolean, chosenAt: number = Date.now()): string {
    return JSON.stringify({ on, chosenAt })
}

/** Whether captions were left on; off when nothing is stored or storage is blocked. */
export function readCaptionsOn(): boolean {
    try {
        return parseCaptionsOn(localStorage.getItem(CAPTIONS_STORAGE_KEY))
    } catch {
        return false
    }
}

/** Remembers the choice with the time it was made; a blocked storage just keeps it for this page. */
export function writeCaptionsOn(on: boolean, chosenAt: number = Date.now()): void {
    try {
        localStorage.setItem(CAPTIONS_STORAGE_KEY, serializeCaptionsOn(on, chosenAt))
    } catch {
        /* ignore */
    }
}

/**
 * The captions toggle as React state: starts from storage, writes on change,
 * and follows `storage` events on the key (another tab, or the account merge).
 */
export function useCaptionsOn(): [boolean, (on: boolean) => void] {
    const [on, setOn] = useState(readCaptionsOn)

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key !== CAPTIONS_STORAGE_KEY) return
            setOn(parseCaptionsOn(event.newValue))
        }
        window.addEventListener("storage", onStorage)
        return () => window.removeEventListener("storage", onStorage)
    }, [])

    const set = useCallback((next: boolean) => {
        setOn(next)
        writeCaptionsOn(next)
    }, [])

    return [on, set]
}
