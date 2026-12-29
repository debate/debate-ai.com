/**
 * @fileoverview Keeps each speech's recording with the round it was recorded
 * in, so a joined round recording never picks up another round's "1AC".
 *
 * The recorder still keeps one recording per speech name in localStorage
 * (`debate-recording-{speech}`, with its live transcript in
 * `debate-spoken-{speech}`): that slot is what the timer bar, the recording
 * menu and the player read. Each slot now names its round (`roundId`, `null`
 * when no round was attached). When the same speech is recorded, uploaded or
 * opened in another round, the slot's audio and transcript move to IndexedDB
 * (`media-store.ts`) instead of being added to, and the new round's own
 * earlier audio, if any, moves back into the slot. Joining a round reads its
 * speeches from the slot or from IndexedDB, whichever holds that round's.
 *
 * Recordings saved before rounds were kept carry no `roundId` at all; they
 * can't be placed, so they count for any round, as they always did.
 *
 * At most {@link MAX_ARCHIVED_ROUNDS} rounds stay in IndexedDB; moving a
 * speech out for a newer round drops the oldest round's audio past that.
 *
 * @module recorder/speech-recording-store
 */

import { deleteMedia, getMedia, putMedia } from "./media-store"

/**
 * Round id used for recordings with no round attached (the practice timer).
 * `debate-round`'s round recording items use it for the join dialog.
 */
export const UNATTACHED_ROUND_ID = "practice"

/** Fired on `window` when a speech's saved recording changes. */
export const RECORDING_SAVED_EVENT = "debate-recording-saved"

/** Rounds whose moved-out audio is kept in IndexedDB; older ones are dropped. */
export const MAX_ARCHIVED_ROUNDS = 20

/** localStorage list of the speeches moved to IndexedDB. */
export const ARCHIVE_INDEX_KEY = "debate-recordings-archive"

export const speechRecordingKey = (speechName: string) => `debate-recording-${speechName}`
const spokenKey = (speechName: string) => `debate-spoken-${speechName}`

/** A speech's recording as the recorder saves it. */
export interface StoredSpeechRecording {
  speechName: string
  speechLabel: string
  recordedAt: string
  /** Audio as a data URL. */
  audio: string
  durationSeconds?: number
  /** The round it was recorded in, `null` for none; missing on recordings saved before rounds were kept. */
  roundId?: string | null
}

/** A speech moved out of the slot to IndexedDB. */
interface ArchivedSpeech {
  roundId: string | null
  speechName: string
  archivedAt: string
}

/** The round a recording belongs to: `null` for none (no id, or the practice timer). */
export function recordingOwner(roundId?: string | null): string | null {
  return !roundId || roundId === UNATTACHED_ROUND_ID ? null : roundId
}

/** Whether a saved recording or transcript belongs to `roundId`. One that names no round at all belongs to every round. */
export function belongsToRound(entry: { roundId?: string | null }, roundId?: string | null): boolean {
  if (entry.roundId === undefined) return true
  return (entry.roundId ?? null) === recordingOwner(roundId)
}

function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** The recording in a speech's slot, whatever round it is from. */
export function readSpeechRecording(speechName: string): StoredSpeechRecording | null {
  const rec = parse<StoredSpeechRecording>(storage()?.getItem(speechRecordingKey(speechName)))
  return rec && typeof rec === "object" ? rec : null
}

const hasAudio = (rec: StoredSpeechRecording | null): rec is StoredSpeechRecording => typeof rec?.audio === "string"

/** The recording in a speech's slot, when it is `roundId`'s. */
export function loadRoundSpeechRecording(speechName: string, roundId?: string | null): StoredSpeechRecording | null {
  const rec = readSpeechRecording(speechName)
  return rec && belongsToRound(rec, roundId) ? rec : null
}

function readArchiveIndex(): ArchivedSpeech[] {
  const list = parse<ArchivedSpeech[]>(storage()?.getItem(ARCHIVE_INDEX_KEY))
  return Array.isArray(list) ? list.filter((e) => e && typeof e.speechName === "string") : []
}

function writeArchiveIndex(list: ArchivedSpeech[]) {
  try {
    if (list.length) storage()?.setItem(ARCHIVE_INDEX_KEY, JSON.stringify(list))
    else storage()?.removeItem(ARCHIVE_INDEX_KEY)
  } catch {
    // The index is a few hundred bytes; if even that can't be saved, the audio stays in IndexedDB unlisted.
  }
}

const archiveId = (owner: string | null, speechName: string) =>
  `${encodeURIComponent(owner ?? UNATTACHED_ROUND_ID)}:${encodeURIComponent(speechName)}`
const archivedAudioKey = (owner: string | null, speechName: string) => `speech-audio:${archiveId(owner, speechName)}`
const archivedSpokenKey = (owner: string | null, speechName: string) => `speech-spoken:${archiveId(owner, speechName)}`

const sameEntry = (e: ArchivedSpeech, owner: string | null, speechName: string) =>
  (e.roundId ?? null) === owner && e.speechName === speechName

/** Whether `roundId`'s recording of a speech was moved to IndexedDB. */
export function hasArchivedSpeech(speechName: string, roundId?: string | null): boolean {
  const owner = recordingOwner(roundId)
  return readArchiveIndex().some((e) => sameEntry(e, owner, speechName))
}

/** Whether `roundId` has a recording of the speech, in its slot or moved out. */
export function hasRoundSpeechRecording(speechName: string, roundId?: string | null): boolean {
  return hasAudio(loadRoundSpeechRecording(speechName, roundId)) || hasArchivedSpeech(speechName, roundId)
}

/** `roundId`'s saved recording of a speech, from its slot or IndexedDB. */
export async function loadRoundSpeechRecordingAsync(
  speechName: string,
  roundId?: string | null,
): Promise<StoredSpeechRecording | null> {
  const inSlot = loadRoundSpeechRecording(speechName, roundId)
  if (hasAudio(inSlot)) return inSlot
  if (!hasArchivedSpeech(speechName, roundId)) return null
  const rec = parse<StoredSpeechRecording>(await getMedia<string>(archivedAudioKey(recordingOwner(roundId), speechName)))
  return hasAudio(rec) ? rec : null
}

/** The raw transcript JSON `roundId` saved for a speech that was moved to IndexedDB, or null. */
export async function loadArchivedSpokenRaw(speechName: string, roundId?: string | null): Promise<string | null> {
  if (!hasArchivedSpeech(speechName, roundId)) return null
  return getMedia<string>(archivedSpokenKey(recordingOwner(roundId), speechName))
}

/** Drops archived rounds past {@link MAX_ARCHIVED_ROUNDS}, oldest first. */
async function pruneArchive() {
  const list = readArchiveIndex()
  const latest = new Map<string, string>()
  for (const e of list) {
    const owner = e.roundId ?? ""
    if ((latest.get(owner) ?? "") < e.archivedAt) latest.set(owner, e.archivedAt)
  }
  if (latest.size <= MAX_ARCHIVED_ROUNDS) return
  const keep = new Set(
    [...latest.entries()]
      .sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0))
      .slice(0, MAX_ARCHIVED_ROUNDS)
      .map(([owner]) => owner),
  )
  const dropped = list.filter((e) => !keep.has(e.roundId ?? ""))
  writeArchiveIndex(list.filter((e) => keep.has(e.roundId ?? "")))
  for (const e of dropped) {
    await deleteMedia(archivedAudioKey(e.roundId ?? null, e.speechName))
    await deleteMedia(archivedSpokenKey(e.roundId ?? null, e.speechName))
  }
}

/** One claim at a time per speech, so two views of a speech don't move it twice. */
const claims = new Map<string, Promise<boolean>>()

/**
 * Makes a speech's slot `roundId`'s: another round's recording (and its
 * transcript) moves to IndexedDB, and `roundId`'s own recording moves back
 * from IndexedDB if it was there. Call before recording or saving into the
 * slot, and when a round's speech is shown.
 *
 * @returns false when the slot still holds another round's recording
 *   because IndexedDB couldn't take it.
 */
export function claimSpeechSlot(speechName: string, roundId?: string | null): Promise<boolean> {
  const previous = claims.get(speechName) ?? Promise.resolve(true)
  const next = previous.then(() => doClaim(speechName, roundId))
  claims.set(speechName, next)
  void next.finally(() => {
    if (claims.get(speechName) === next) claims.delete(speechName)
  })
  return next
}

/**
 * When `roundId`'s recording of a speech was moved to IndexedDB, moves it
 * back into the slot so the menu and player show it. Does nothing otherwise,
 * so just viewing a round never moves another round's recording.
 */
export function restoreRoundSpeech(speechName: string, roundId?: string | null): Promise<boolean> {
  if (loadRoundSpeechRecording(speechName, roundId) || !hasArchivedSpeech(speechName, roundId)) return Promise.resolve(true)
  return claimSpeechSlot(speechName, roundId)
}

async function doClaim(speechName: string, roundId?: string | null): Promise<boolean> {
  const store = storage()
  if (!store) return true
  const owner = recordingOwner(roundId)
  let changed = false

  const slotRaw = store.getItem(speechRecordingKey(speechName))
  const slot = parse<StoredSpeechRecording>(slotRaw)
  if (slotRaw && slot && typeof slot === "object" && !belongsToRound(slot, roundId)) {
    const slotOwner = slot.roundId ?? null
    const spokenRaw = store.getItem(spokenKey(speechName))
    const saved = await putMedia(archivedAudioKey(slotOwner, speechName), slotRaw)
    if (saved === null) return false
    if (spokenRaw) await putMedia(archivedSpokenKey(slotOwner, speechName), spokenRaw)
    else await deleteMedia(archivedSpokenKey(slotOwner, speechName))
    writeArchiveIndex([
      ...readArchiveIndex().filter((e) => !sameEntry(e, slotOwner, speechName)),
      { roundId: slotOwner, speechName, archivedAt: new Date().toISOString() },
    ])
    store.removeItem(speechRecordingKey(speechName))
    store.removeItem(spokenKey(speechName))
    changed = true
    await pruneArchive()
  }

  if (!store.getItem(speechRecordingKey(speechName)) && hasArchivedSpeech(speechName, roundId)) {
    const [audioRaw, spokenRaw] = await Promise.all([
      getMedia<string>(archivedAudioKey(owner, speechName)),
      getMedia<string>(archivedSpokenKey(owner, speechName)),
    ])
    if (audioRaw) {
      try {
        store.setItem(speechRecordingKey(speechName), audioRaw)
        if (spokenRaw) store.setItem(spokenKey(speechName), spokenRaw)
        else store.removeItem(spokenKey(speechName))
        writeArchiveIndex(readArchiveIndex().filter((e) => !sameEntry(e, owner, speechName)))
        await deleteMedia(archivedAudioKey(owner, speechName))
        await deleteMedia(archivedSpokenKey(owner, speechName))
        changed = true
      } catch {
        // Too big for localStorage now: leave it in IndexedDB, where the join still finds it.
        store.removeItem(speechRecordingKey(speechName))
        store.removeItem(spokenKey(speechName))
      }
    } else {
      // Listed but gone from IndexedDB (cleared by the browser).
      writeArchiveIndex(readArchiveIndex().filter((e) => !sameEntry(e, owner, speechName)))
    }
  }

  if (changed && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(RECORDING_SAVED_EVENT, { detail: { speechName } }))
    window.dispatchEvent(new CustomEvent("debate-spoken-words-updated", { detail: { speechName } }))
  }
  return true
}
