/**
 * The `updatedAt` for a save of a row whose clients send it back as the version
 * they last saw (`baseUpdatedAt`).
 *
 * The timestamp columns hold whole seconds, so a stamp with milliseconds would
 * read back as a different version and the client's next save would be refused
 * as a conflict. It is also always later than `previous`, so two saves within
 * one second are still two versions.
 */
export function nextSaveStamp(previous: Date | null | undefined, nowMs: number = Date.now()): Date {
  const second = Math.floor(nowMs / 1000) * 1000
  return new Date(previous ? Math.max(second, previous.getTime() + 1000) : second)
}
