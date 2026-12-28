/**
 * @fileoverview Where joined round recordings live in R2: the MP3 of every
 * speech joined, its captions, each debater's webcam clips, and the manifest
 * tying them together (built in the browser by `@debate-ai/timer`'s
 * `RoundRecordingDialog`).
 *
 * Bound as `ROUND_RECORDINGS` in wrangler.jsonc. Keys are
 * `round-recordings/<userId>/<roundId>/<file>`: a recording is a student's
 * voice and face, so it is readable only by the account that uploaded it
 * (see `app/api/round-recordings`).
 *
 * @module lib/round-recordings/storage
 */

import { getCloudflareContext } from "@/lib/database/context"

export const ROUND_RECORDINGS_PREFIX = "round-recordings/"

/**
 * The largest file accepted. Workers take request bodies up to 100 MB on the
 * Free and Pro plans; an hour of joined MP3 is ~30 MB and an 8-minute webcam
 * clip ~30 MB at the recorder's bitrate.
 */
export const MAX_UPLOAD_BYTES = 95 * 1024 * 1024

/** Content types a round file may have. */
const ALLOWED_TYPES = /^(audio\/(mpeg|webm|ogg|mp4)|video\/(webm|mp4)|text\/vtt|application\/json)(;.*)?$/i

/** The slice of the R2 binding this feature uses. */
export interface RoundRecordingsBucket {
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>
  get(key: string): Promise<{ body: ReadableStream; size: number; httpMetadata?: { contentType?: string } } | null>
  list(options: { prefix: string; cursor?: string }): Promise<{
    objects: Array<{ key: string; size: number; uploaded: Date }>
    truncated: boolean
    cursor?: string
  }>
  delete(keys: string | string[]): Promise<unknown>
}

/** The `ROUND_RECORDINGS` binding of the current request, or null when it is not bound. */
export function getRoundRecordingsBucket(): RoundRecordingsBucket | null {
  const bucket = getCloudflareContext()?.env?.ROUND_RECORDINGS as RoundRecordingsBucket | undefined
  return bucket && typeof bucket.put === "function" ? bucket : null
}

/** A round id the client may use: the round's local id, or "practice". */
export function isRoundId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(value)
}

/** A file name inside a round's folder. */
export function isRoundFileName(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(value) && !value.includes("..")
}

export function isAllowedContentType(value: string | null): boolean {
  return !!value && ALLOWED_TYPES.test(value)
}

/** The folder holding one user's files for one round. */
export function roundFolder(userId: string, roundId: string): string {
  return `${ROUND_RECORDINGS_PREFIX}${userId}/${roundId}/`
}

/** The key of one file, or null when the round id or name isn't acceptable. */
export function roundFileKey(userId: string, roundId: string, name: string): string | null {
  if (!isRoundId(roundId) || !isRoundFileName(name)) return null
  return `${roundFolder(userId, roundId)}${name}`
}

/** Whether `key` is a round file belonging to `userId` — the only keys the file route serves. */
export function isOwnRoundFileKey(key: string, userId: string): boolean {
  const prefix = `${ROUND_RECORDINGS_PREFIX}${userId}/`
  if (!key.startsWith(prefix)) return false
  const [roundId, name, ...rest] = key.slice(prefix.length).split("/")
  return rest.length === 0 && isRoundId(roundId ?? "") && isRoundFileName(name ?? "")
}

/** One stored file: its key, its path below the listed folder, and when it was saved. */
export interface RoundFile {
  key: string
  name: string
  size: number
  uploaded: Date
}

/** Every file under `prefix`, following R2's pagination. */
export async function listFolder(bucket: RoundRecordingsBucket, prefix: string): Promise<RoundFile[]> {
  const files: RoundFile[] = []
  let cursor: string | undefined
  do {
    const page = await bucket.list({ prefix, cursor })
    for (const { key, size, uploaded } of page.objects) files.push({ key, name: key.slice(prefix.length), size, uploaded })
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  return files
}

/** What one round's folder holds. */
export interface RoundRecordingSummary {
  roundId: string
  /** When a file was last saved to it (ISO). */
  savedAt: string
  /** Bytes, all files together. */
  size: number
  /** How many webcam clips it holds. */
  clips: number
  /** The joined MP3, when it was uploaded. */
  audioKey: string | null
  /** False when the save never finished: the manifest is uploaded last. */
  complete: boolean
}

/** All of a user's saved round recordings, the most recently saved first. */
export async function listUserRecordings(bucket: RoundRecordingsBucket, userId: string): Promise<RoundRecordingSummary[]> {
  const rounds = new Map<string, RoundRecordingSummary>()
  for (const file of await listFolder(bucket, `${ROUND_RECORDINGS_PREFIX}${userId}/`)) {
    const slash = file.name.indexOf("/")
    const roundId = file.name.slice(0, slash)
    const name = file.name.slice(slash + 1)
    if (slash < 0 || !isRoundId(roundId)) continue
    const savedAt = file.uploaded.toISOString()
    const round = rounds.get(roundId) ?? { roundId, savedAt, size: 0, clips: 0, audioKey: null, complete: false }
    round.size += file.size
    if (savedAt > round.savedAt) round.savedAt = savedAt
    if (name.startsWith("video-")) round.clips++
    if (name === "round.mp3") round.audioKey = file.key
    if (name === "manifest.json") round.complete = true
    rounds.set(roundId, round)
  }
  return [...rounds.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

/** R2 deletes at most this many keys per call. */
const DELETE_BATCH = 1000

/**
 * Deletes everything a user saved for one round and returns how many files
 * that was. The manifest goes first, so if a later delete fails the rest
 * reads as an unfinished save instead of a recording with missing files.
 */
export async function deleteUserRecording(bucket: RoundRecordingsBucket, userId: string, roundId: string): Promise<number> {
  const folder = roundFolder(userId, roundId)
  const keys = (await listFolder(bucket, folder)).map((file) => file.key)
  const manifest = `${folder}manifest.json`
  if (keys.includes(manifest)) await bucket.delete(manifest)
  const rest = keys.filter((key) => key !== manifest)
  for (let at = 0; at < rest.length; at += DELETE_BATCH) await bucket.delete(rest.slice(at, at + DELETE_BATCH))
  return keys.length
}
