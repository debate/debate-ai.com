"use client"

/**
 * @fileoverview Settings → Privacy → Your saved round recordings: every round
 * recording the user uploaded with **Save to cloud** (their voice, and any
 * webcam clips), with its size, an MP3 download and Delete.
 *
 * Reads and deletes through `/api/round-recordings` with the timer package's
 * client. Deleting removes the cloud copy only: the device that recorded the
 * round keeps its own.
 *
 * @module components/settings/sections/SavedRecordingsBox
 */

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { deleteCloudRecording, listCloudRecordings, roundFileUrl, type SavedRoundRecording } from "@debate-ai/timer"
import { Button } from "../../../ui/primitives/button"
import { HighlightedSettingText } from "../HighlightedSettingText"

/** The folder `@debate-ai/round` files a recording under when no round is open. */
const SOLO_PRACTICE_ID = "practice"

/** What to call a recording: its saved round's title, or why it has none. */
export function recordingTitle({ roundId, title }: Pick<SavedRoundRecording, "roundId" | "title">): string {
  if (title) return title
  return roundId === SOLO_PRACTICE_ID ? "Solo practice" : "A round that isn't saved to your account"
}

/** A file size in the largest unit that reads well: "820 KB", "31 MB", "1.2 GB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`
  if (bytes < 1e9) return `${Math.round(bytes / 1e6)} MB`
  return `${(bytes / 1e9).toFixed(1)} GB`
}

function recordingDetails({ savedAt, size, clips, complete }: SavedRoundRecording): string {
  return [
    `Saved ${new Date(savedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}`,
    formatFileSize(size),
    clips > 0 ? `${clips} webcam ${clips === 1 ? "clip" : "clips"}` : "",
    complete ? "" : "Upload didn't finish",
  ]
    .filter(Boolean)
    .join(" · ")
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function SavedRecordingsBox({ signedIn }: { signedIn: boolean }) {
  const [recordings, setRecordings] = useState<SavedRoundRecording[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  // Only the newest read may fill the list: an older one can predate a delete.
  const latestLoad = useRef(0)
  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current
    setLoadError(null)
    try {
      const found = await listCloudRecordings()
      if (thisLoad === latestLoad.current) setRecordings(found)
    } catch (error) {
      if (thisLoad === latestLoad.current) setLoadError(messageOf(error))
    }
  }, [])

  useEffect(() => {
    if (signedIn) void load()
  }, [signedIn, load])

  const remove = async (recording: SavedRoundRecording) => {
    const name = recordingTitle(recording)
    const question = `Delete the cloud copy of “${name}” (${formatFileSize(recording.size)})? Its audio, captions and webcam clips can't be brought back. A copy on the device that recorded it stays there.`
    if (!window.confirm(question)) return
    setDeleting(recording.roundId)
    setDeleteError(null)
    try {
      await deleteCloudRecording(recording.roundId)
      setRecordings((current) => current?.filter((other) => other.roundId !== recording.roundId) ?? null)
    } catch (error) {
      setDeleteError(`Couldn't confirm “${name}” was deleted. ${messageOf(error)} Delete it again if it's still listed.`)
    }
    // Also after a failure: some or all of its files may be gone.
    await load()
    setDeleting(null)
  }

  return (
    <section aria-labelledby="saved-recordings-heading" className="mb-4 rounded-[10px] border border-border p-3.5 text-[13px]">
      <h4 id="saved-recordings-heading" className="mb-2 text-sm font-semibold">
        Your saved round recordings
      </h4>
      {!signedIn ? (
        <p>
          <Link href="/login" className="underline">
            Sign in
          </Link>{" "}
          to see and delete the round recordings you saved to the cloud.
        </p>
      ) : (
        <>
          <HighlightedSettingText
            text="Recordings you uploaded with Save to cloud. Only you can play them."
            as="p"
            className="mb-2 text-xs text-muted-foreground"
          />
          {loadError && (
            <p role="alert" className="mb-2 text-red-600 dark:text-red-400">
              Couldn't load your saved recordings. {loadError}{" "}
              <button type="button" className="underline" onClick={() => void load()}>
                Try again
              </button>
            </p>
          )}
          {deleteError && (
            <p role="alert" className="mb-2 text-red-600 dark:text-red-400">
              {deleteError}
            </p>
          )}
          {!recordings && !loadError && <p className="text-muted-foreground">Loading…</p>}
          {recordings?.length === 0 && !loadError && <p className="text-muted-foreground">You have no recordings in the cloud.</p>}
          {recordings && recordings.length > 0 && (
            <ul className="divide-y divide-border">
              {recordings.map((recording) => {
                const name = recordingTitle(recording)
                return (
                  <li key={recording.roundId} className="flex flex-wrap items-center gap-2 py-2">
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="break-words font-medium">
                        {recording.title ? (
                          <Link href={`/debate?roundId=${recording.roundId}` /* mirrors buildRoundOpenHref in @debate-ai/round */} className="underline">
                            {name}
                          </Link>
                        ) : (
                          name
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{recordingDetails(recording)}</p>
                    </div>
                    {recording.audioKey && (
                      <Button asChild variant="outline" size="sm" className="max-md:min-h-11">
                        <a href={roundFileUrl(recording.audioKey)} download={`round-${recording.roundId}.mp3`} aria-label={`Download the MP3 of ${name}`}>
                          Download MP3
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deleting !== null}
                      aria-label={`Delete the cloud copy of ${name}`}
                      onClick={() => void remove(recording)}
                    >
                      {deleting === recording.roundId ? "Deleting…" : "Delete"}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
