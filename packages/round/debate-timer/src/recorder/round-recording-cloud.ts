/**
 * @fileoverview Saves a joined round recording to the site's R2 bucket
 * through `/api/round-recordings` (apps/debate-ai.com), and opens it again
 * on any device the same account uses: the MP3, its captions, every webcam
 * clip, and the manifest that ties them together. Only called from the Join
 * dialog's explicit save and open — the recorder itself never uploads.
 *
 * @module recorder/round-recording-cloud
 */

import { clipKey, getMedia, listClips, putMedia } from "./media-store"
import {
  isRoundRecordingManifest,
  recordingClips,
  type RecordingClip,
  type RoundRecordingManifest,
  type RoundVideoClip,
} from "./round-recording"

export const ROUND_RECORDINGS_ENDPOINT = "/api/round-recordings"

/** A file name the API accepts: letters, digits, dot, dash and underscore. */
export function safeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "file"
}

/** Uploads one file of a round; returns its R2 key. */
export async function uploadRoundFile(
  roundId: string,
  name: string,
  body: Blob | string,
  contentType: string,
  endpoint = ROUND_RECORDINGS_ENDPOINT,
): Promise<string> {
  const url = `${endpoint}?roundId=${encodeURIComponent(roundId)}&name=${encodeURIComponent(safeFileName(name))}`
  const res = await fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body })
  const data = (await res.json().catch(() => ({}))) as { key?: string; error?: string }
  if (!res.ok || !data.key) throw new Error(data.error ?? `Upload failed (${res.status}).`)
  return data.key
}

/** The link that streams a stored file back (signed-in owner only). */
export function roundFileUrl(key: string, endpoint = ROUND_RECORDINGS_ENDPOINT): string {
  return `${endpoint}/file?key=${encodeURIComponent(key)}`
}

/**
 * Uploads the MP3, captions and this browser's webcam clips for the round's
 * speeches, then the manifest naming them all. Returns the manifest with
 * every remote key filled in. Clips only the cloud holds stay named in the
 * manifest, so saving from a second device doesn't drop them. One that has
 * since been deleted from the cloud is uploaded again if this browser has it,
 * else left out.
 */
export async function uploadRoundRecording(
  manifest: RoundRecordingManifest,
  mp3: Blob,
  vtt: string | null,
  onProgress?: (fraction: number) => void,
): Promise<RoundRecordingManifest> {
  const { roundId } = manifest
  const clips = recordingClips(manifest, listClips())
  const stored = clips.some((clip) => clip.remoteKey)
    ? new Set((await listRoundFiles(roundId)).map((file) => file.key))
    : new Set<string>()
  const steps = 2 + (vtt ? 1 : 0) + clips.length
  let done = 0
  const tick = () => onProgress?.(++done / steps)

  const audio = await uploadRoundFile(roundId, "round.mp3", mp3, "audio/mpeg")
  tick()
  const captions = vtt ? await uploadRoundFile(roundId, "captions.vtt", vtt, "text/vtt") : undefined
  if (vtt) tick()

  const videos: RoundVideoClip[] = []
  for (const clip of clips) {
    if (clip.remoteKey && stored.has(clip.remoteKey)) {
      videos.push({ id: clip.id, speechKey: clip.speechKey, participant: clip.participant, remoteKey: clip.remoteKey })
      tick()
      continue
    }
    const blob = await getMedia<Blob>(clipKey(clip.id))
    if (blob) {
      const remoteKey = await uploadRoundFile(
        roundId,
        `video-${clip.speechKey}-${clip.participant}.webm`,
        blob,
        blob.type || "video/webm",
      )
      videos.push({ id: clip.id, speechKey: clip.speechKey, participant: clip.participant, remoteKey })
    }
    tick()
  }

  const { cloudCopy, ...own } = manifest
  const withRemote: RoundRecordingManifest = { ...own, videos, remote: { audio, captions } }
  const manifestKey = await uploadRoundFile(roundId, "manifest.json", JSON.stringify(withRemote), "application/json")
  tick()
  return {
    ...withRemote,
    remote: { ...withRemote.remote, manifest: manifestKey },
    ...(cloudCopy ? { cloudCopy } : {}),
  }
}

/** A round's recording as the cloud holds it. */
export interface CloudRecording {
  audioKey: string
  manifestKey: string
  /** When it was last saved (ISO). */
  savedAt: string
}

async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => null)
}

async function failure(res: Response, fallback: string): Promise<Error> {
  const data = (await readJson(res)) as { error?: unknown } | null
  return new Error(typeof data?.error === "string" && data.error ? data.error : fallback)
}

interface RoundFile {
  key: string
  name: string
  uploaded: string
}

async function roundFilesFrom(res: Response): Promise<RoundFile[]> {
  if (!res.ok) throw await failure(res, `Could not check the cloud (${res.status}).`)
  const files = ((await readJson(res)) as { files?: RoundFile[] } | null)?.files
  if (!Array.isArray(files)) throw new Error("Could not check the cloud.")
  return files
}

function requestRoundFiles(roundId: string, endpoint: string): Promise<Response> {
  return fetch(`${endpoint}?roundId=${encodeURIComponent(roundId)}`, { cache: "no-store" })
}

/** The files the cloud holds for a round. Throws when it couldn't say. */
async function listRoundFiles(roundId: string, endpoint = ROUND_RECORDINGS_ENDPOINT): Promise<RoundFile[]> {
  return roundFilesFrom(await requestRoundFiles(roundId, endpoint))
}

/**
 * The signed-in user's cloud copy of a round's recording, or null when there
 * is none to offer: signed out (401), or never fully saved (the manifest is
 * uploaded last, so without one the save didn't finish). Throws when the
 * server couldn't say, which is not the same as "none".
 */
export async function findCloudRecording(
  roundId: string,
  endpoint = ROUND_RECORDINGS_ENDPOINT,
): Promise<CloudRecording | null> {
  const res = await requestRoundFiles(roundId, endpoint)
  // 400: an id the cloud doesn't accept, so nothing can be saved under it either.
  if (res.status === 401 || res.status === 400) return null
  const files = await roundFilesFrom(res)
  const audio = files.find((file) => file.name === "round.mp3")
  const manifest = files.find((file) => file.name === "manifest.json")
  return audio && manifest ? { audioKey: audio.key, manifestKey: manifest.key, savedAt: manifest.uploaded } : null
}

async function fetchRoundFile(key: string, what: string, endpoint: string): Promise<Response> {
  const res = await fetch(roundFileUrl(key, endpoint), { cache: "no-store" })
  if (!res.ok) throw await failure(res, `Could not open the ${what} (${res.status}).`)
  return res
}

/**
 * Downloads a round's MP3, captions and manifest from the cloud. Nothing is
 * stored here, so a failed download leaves this device's recording alone.
 * Webcam clips are large and fetched one at a time as they play
 * ({@link loadClipBlob}).
 */
export async function openCloudRecording(
  roundId: string,
  cloud: CloudRecording,
  onProgress?: (fraction: number) => void,
  endpoint = ROUND_RECORDINGS_ENDPOINT,
): Promise<{ manifest: RoundRecordingManifest; mp3: Blob; vtt: string | null }> {
  onProgress?.(0)
  const saved = await readJson(await fetchRoundFile(cloud.manifestKey, "recording", endpoint))
  if (!isRoundRecordingManifest(saved)) throw new Error("The cloud copy of this recording can't be read.")
  onProgress?.(0.1)
  // Named by the manifest, not the listing: an earlier save's captions file
  // stays in the folder when the round is saved again without captions.
  const captionsKey = saved.remote?.captions
  const vtt = captionsKey ? await (await fetchRoundFile(captionsKey, "captions", endpoint)).text() : null
  onProgress?.(0.2)
  const mp3 = await (await fetchRoundFile(cloud.audioKey, "recording", endpoint)).blob()
  if (mp3.size === 0) throw new Error("The cloud copy of this recording is empty.")
  onProgress?.(1)
  return {
    manifest: {
      ...saved,
      roundId,
      remote: { audio: cloud.audioKey, captions: captionsKey, manifest: cloud.manifestKey },
      cloudCopy: true,
    },
    mp3,
    vtt,
  }
}

/**
 * A webcam clip's video: from this browser, else downloaded from the cloud
 * and kept here for next time. Null when neither has it.
 */
export async function loadClipBlob(clip: RecordingClip, endpoint = ROUND_RECORDINGS_ENDPOINT): Promise<Blob | null> {
  const own = await getMedia<Blob>(clipKey(clip.id))
  if (own || !clip.remoteKey) return own
  try {
    const blob = await (await fetchRoundFile(clip.remoteKey, "webcam clip", endpoint)).blob()
    await putMedia(clipKey(clip.id), blob)
    return blob
  } catch {
    return null
  }
}

/** One round's cloud copy, as Settings lists it. */
export interface SavedRoundRecording {
  roundId: string
  /** The saved round's title; null when that round isn't in the account. */
  title: string | null
  /** When it was last saved (ISO). */
  savedAt: string
  /** Bytes, all files together. */
  size: number
  /** How many webcam clips it holds. */
  clips: number
  /** The joined MP3 ({@link roundFileUrl}), when it was uploaded. */
  audioKey: string | null
  /** False when the save never finished, so it can't be opened from a round. */
  complete: boolean
}

/** Every round recording the signed-in user has in the cloud, newest first. */
export async function listCloudRecordings(endpoint = ROUND_RECORDINGS_ENDPOINT): Promise<SavedRoundRecording[]> {
  const res = await fetch(endpoint, { cache: "no-store" })
  if (!res.ok) throw await failure(res, `Could not load your recordings (${res.status}).`)
  const recordings = ((await readJson(res)) as { recordings?: SavedRoundRecording[] } | null)?.recordings
  if (!Array.isArray(recordings)) throw new Error("Could not load your recordings.")
  return recordings
}

/** Deletes a round's audio, captions, clips and manifest from the cloud. This browser's copy stays. */
export async function deleteCloudRecording(roundId: string, endpoint = ROUND_RECORDINGS_ENDPOINT): Promise<void> {
  const res = await fetch(`${endpoint}?roundId=${encodeURIComponent(roundId)}`, { method: "DELETE" })
  if (!res.ok) throw await failure(res, `Could not delete the recording (${res.status}).`)
}
