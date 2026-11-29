/**
 * @fileoverview Whether the speech recorder's captions ticker is on — one
 * preference, remembered across speeches like the playback speed.
 *
 * Stored as `"1"` (on) or `"0"` (off) under {@link CAPTIONS_STORAGE_KEY}.
 * The key is the `recorderCaptions` collection in `debate-search-evidence`'s
 * `TOOL_RECORD_COLLECTIONS`, so a signed-in user's choice syncs to their
 * account and follows them to another device. {@link useCaptionsOn} listens
 * for `storage` events on the key, so a choice made in another tab, or
 * adopted from the account by a merge, applies to an open player without a
 * reload.
 *
 * @module recorder/captions-preference
 */

import { useCallback, useEffect, useState } from "react"

/** The `localStorage` key; matches the `recorderCaptions` catalog entry's `storageKey`. */
export const CAPTIONS_STORAGE_KEY = "debate-recording-captions"

/** Whether a stored value means "on". Anything but `"1"` (including `null`) is off. */
export function parseCaptionsOn(raw: string | null): boolean {
    return raw === "1"
}

/** Whether captions were left on; off when nothing is stored or storage is blocked. */
export function readCaptionsOn(): boolean {
    try {
        return parseCaptionsOn(localStorage.getItem(CAPTIONS_STORAGE_KEY))
    } catch {
        return false
    }
}

/** Remembers the choice; a blocked storage just keeps it for this page. */
export function writeCaptionsOn(on: boolean): void {
    try {
        localStorage.setItem(CAPTIONS_STORAGE_KEY, on ? "1" : "0")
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
