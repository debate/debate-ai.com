/**
 * @fileoverview Drizzle-backed `DebateStore` for the ported Practice vs AI
 * backend — the D1/libSQL replacement for the Go server's Mongo
 * `debatevsbot` collection.
 *
 * `debate-practice-vs-ai` defines the interface and ships only an in-memory
 * implementation, so persistence is the host app's to supply. This one keeps
 * the full `DebateVsBotRecord` in the row's `data` JSON blob — the same
 * pattern `saved_flows`/`saved_rounds` use — and lifts owner, bot, topic,
 * outcome and result into columns so the round list can be queried.
 *
 * Gamification is persisted on the `user_settings` row's `practiceVsAiScore`/
 * `practiceVsAiBadges` columns, plus `practiceVsAiLastPlayedDayKey`/
 * `practiceVsAiCurrentStreak` for the day-over-day streak (see schema.ts's
 * comments on those and `debate-practice-vs-ai`'s `advanceDailyStreak`).
 * There is no persisted transcript beyond the debate row itself:
 * `saveTranscript` stays unset, since `createDebate`/`saveHistory`/
 * `setOutcome` already keep the full history in `practiceVsAiDebates.data`
 * and a second copy would just be a redundant write.
 */

import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm"
import type {
  DebateMessage,
  DebateStore,
  DebateVsBotRecord,
  GamificationProfile,
} from "@debate-ai/practice-vs-ai"
import {
  advanceDailyStreak,
  computeGamificationAward,
  currentDisplayStreak,
  DEBATE_HISTORY_PAGE_SIZE,
  InvalidDebateCursorError,
  isSavedDocId,
  isValidJudgeFeedbackStyle,
  isValidRoundDebrief,
  isValidSavedRoundPlan,
  shouldReplaceDebrief,
  resolveResultStatus,
  utcDayKey,
} from "@debate-ai/practice-vs-ai"
import { getDBFromContext } from "@/lib/database/context"
import { documents, practiceVsAiDebates, userSettings } from "@/lib/database/schema"

/** Badge ids earned so far, tolerating a corrupt or missing blob. */
function parseBadges(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((badge): badge is string => typeof badge === "string") : []
  } catch {
    return []
  }
}

/** How many times an award is tried in all when other awards keep landing first. */
const MAX_AWARD_WRITE_ATTEMPTS = 8

/** Rebuild a record from a row, tolerating a `data` blob that fails to parse. */
function rowToRecord(row: {
  id: number
  email: string
  botName: string
  topic: string
  outcome: string
  data: string
  createdAt: Date
}): DebateVsBotRecord {
  let parsed: Partial<DebateVsBotRecord> = {}
  try {
    parsed = JSON.parse(row.data) as Partial<DebateVsBotRecord>
  } catch {
    // A corrupt blob still yields a usable record from the columns.
  }
  return {
    id: String(row.id),
    email: row.email,
    botName: row.botName,
    botLevel: parsed.botLevel ?? "",
    topic: row.topic,
    stance: parsed.stance ?? "",
    history: parsed.history ?? [],
    phaseTimings: parsed.phaseTimings ?? [],
    outcome: row.outcome || undefined,
    // A malformed debrief is dropped rather than failing the whole record.
    ...(isValidRoundDebrief(parsed.debrief) ? { debrief: parsed.debrief } : {}),
    ...(isValidJudgeFeedbackStyle(parsed.judgeFeedbackStyle) ? { judgeFeedbackStyle: parsed.judgeFeedbackStyle } : {}),
    // The setup wizard's chosen arguments; a malformed plan is dropped too.
    ...(isValidSavedRoundPlan(parsed.plan) ? { plan: parsed.plan } : {}),
    // The REASON doc it was last opened as; anything but a row id is dropped.
    ...(isSavedDocId(parsed.savedDocId) ? { savedDocId: parsed.savedDocId } : {}),
    createdAt: parsed.createdAt ?? Math.floor(row.createdAt.getTime() / 1000),
  }
}

/**
 * Debate History's page cursor: the last round shown, as
 * `<created_at in ms>.<id>`. Opaque to the client; only this store reads it.
 */
export function formatDebateCursor(row: { id: number; createdAt: Date }): string {
  return `${row.createdAt.getTime()}.${row.id}`
}

/** The round a cursor names, or `null` for one this store didn't issue. */
export function parseDebateCursor(cursor: string): { createdAtMs: number; id: number } | null {
  const match = /^(\d{1,16})\.(\d{1,16})$/.exec(cursor)
  if (!match) return null
  const createdAtMs = Number(match[1])
  const id = Number(match[2])
  return Number.isSafeInteger(createdAtMs) && Number.isSafeInteger(id) ? { createdAtMs, id } : null
}

const SELECTED = {
  id: practiceVsAiDebates.id,
  email: practiceVsAiDebates.email,
  botName: practiceVsAiDebates.botName,
  topic: practiceVsAiDebates.topic,
  outcome: practiceVsAiDebates.outcome,
  data: practiceVsAiDebates.data,
  createdAt: practiceVsAiDebates.createdAt,
}

/**
 * Forget the saved doc of every round whose linked file is gone — deleted,
 * moved to a folder row, or no longer the user's — so Debate History offers
 * **Save as doc** again instead of an **Open saved doc** that can't open.
 * One `IN (…)` lookup per page, skipped when no round on it has a link. Only
 * the returned records change; the stored blob is left alone, so a lookup that
 * fails keeps every link rather than failing the list.
 */
export async function dropMissingSavedDocs(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  userId: string,
  records: DebateVsBotRecord[],
): Promise<DebateVsBotRecord[]> {
  const linked = [...new Set(records.flatMap((record) => (record.savedDocId === undefined ? [] : [record.savedDocId])))]
  if (linked.length === 0) return records
  let found: Set<number>
  try {
    const rows = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(inArray(documents.id, linked), eq(documents.userId, userId), eq(documents.isFolder, false)))
    found = new Set(rows.map((row: { id: number }) => row.id))
  } catch {
    return records
  }
  return records.map((record) => {
    if (record.savedDocId === undefined || found.has(record.savedDocId)) return record
    const { savedDocId: _gone, ...rest } = record
    return rest
  })
}

/** How many times a round's write is tried in all when other writes keep beating it. */
const MAX_DEBATE_WRITE_ATTEMPTS = 8

/**
 * Change one of the user's rounds without losing a write that lands at the
 * same time. The record is a single `data` blob, so a plain read-then-write
 * puts back whatever another request saved in between (a debrief and a doc
 * link, say). Here the write only applies while `data` is still what was read;
 * otherwise the round is read again and `change` runs on the fresh record, so
 * its own checks (transcript length, debrief age) see the other write too.
 *
 * `change` edits the record in place and returns any columns to set with it,
 * or `false` to leave the round as it is. It can run more than once.
 */
async function updateOwnDebate(
  db: Awaited<ReturnType<typeof getDBFromContext>>,
  userId: string,
  numericId: number,
  change: (record: DebateVsBotRecord) => { outcome?: string; result?: string } | false,
): Promise<"saved" | "kept" | "missing"> {
  const mine = and(eq(practiceVsAiDebates.id, numericId), eq(practiceVsAiDebates.userId, userId))
  for (let attempt = 0; attempt < MAX_DEBATE_WRITE_ATTEMPTS; attempt++) {
    const [row] = await db.select(SELECTED).from(practiceVsAiDebates).where(mine).limit(1)
    if (!row) return "missing"
    const record = rowToRecord(row)
    const columns = change(record)
    if (columns === false) return "kept"
    const written = await db
      .update(practiceVsAiDebates)
      .set({ ...columns, data: JSON.stringify(record), updatedAt: new Date() })
      .where(and(mine, eq(practiceVsAiDebates.data, row.data)))
      .returning({ id: practiceVsAiDebates.id })
    if (written.length > 0) return "saved"
  }
  throw new Error("The round kept changing while it was being saved")
}

/**
 * Build a store scoped to one signed-in user. Scoping at construction is what
 * keeps every read and write in the handlers from reaching another account's
 * rows — the Go server relied on the same thing via the token's email.
 */
export function createPracticeVsAiStore(userId: string): DebateStore {
  return {
    async createDebate(debate) {
      const db = await getDBFromContext()
      const [inserted] = await db
        .insert(practiceVsAiDebates)
        .values({
          userId,
          email: debate.email,
          botName: debate.botName,
          topic: debate.topic,
          outcome: debate.outcome ?? "",
          result: "pending",
          data: JSON.stringify(debate),
        })
        .returning({ id: practiceVsAiDebates.id })
      return String(inserted.id)
    },

    async getDebate(id) {
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return null
      const db = await getDBFromContext()
      const [row] = await db
        .select(SELECTED)
        .from(practiceVsAiDebates)
        .where(
          and(eq(practiceVsAiDebates.id, numericId), eq(practiceVsAiDebates.userId, userId)),
        )
        .limit(1)
      return row ? rowToRecord(row) : null
    },

    async getLatestDebate() {
      const db = await getDBFromContext()
      const [row] = await db
        .select(SELECTED)
        .from(practiceVsAiDebates)
        .where(eq(practiceVsAiDebates.userId, userId))
        .orderBy(desc(practiceVsAiDebates.createdAt), desc(practiceVsAiDebates.id))
        .limit(1)
      return row ? rowToRecord(row) : null
    },

    async listDebates() {
      const db = await getDBFromContext()
      const rows = await db
        .select(SELECTED)
        .from(practiceVsAiDebates)
        .where(eq(practiceVsAiDebates.userId, userId))
        .orderBy(desc(practiceVsAiDebates.createdAt), desc(practiceVsAiDebates.id))
        .limit(DEBATE_HISTORY_PAGE_SIZE)
      return dropMissingSavedDocs(db, userId, rows.map(rowToRecord))
    },

    async listDebatePage(_email, { cursor, limit }) {
      // Keyset paging on (created_at, id), the list's own order: the cursor
      // names the last round shown, so a round removed between pages
      // neither skips nor repeats one, and it never needs an OFFSET scan.
      const mine = eq(practiceVsAiDebates.userId, userId)
      let where = mine
      if (cursor !== undefined) {
        const after = parseDebateCursor(cursor)
        if (!after) throw new InvalidDebateCursorError()
        const at = new Date(after.createdAtMs)
        where = and(
          mine,
          or(
            lt(practiceVsAiDebates.createdAt, at),
            and(eq(practiceVsAiDebates.createdAt, at), lt(practiceVsAiDebates.id, after.id)),
          ),
        )!
      }
      const pageSize = Math.max(0, Math.floor(limit))
      const db = await getDBFromContext()
      // One extra row says whether an older page exists without a COUNT.
      const rows = await db
        .select(SELECTED)
        .from(practiceVsAiDebates)
        .where(where)
        .orderBy(desc(practiceVsAiDebates.createdAt), desc(practiceVsAiDebates.id))
        .limit(pageSize + 1)
      const page = rows.slice(0, pageSize)
      const last = page[page.length - 1]
      const debates = await dropMissingSavedDocs(db, userId, page.map(rowToRecord))
      return rows.length > pageSize && last
        ? { debates, nextCursor: formatDebateCursor(last) }
        : { debates }
    },

    async getOwnDebate(id) {
      // Scoped to this store's user, like `deleteDebate`, not the passed
      // email; a linked doc that has since been deleted is dropped, as in
      // the list.
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return null
      const db = await getDBFromContext()
      const [row] = await db
        .select(SELECTED)
        .from(practiceVsAiDebates)
        .where(and(eq(practiceVsAiDebates.id, numericId), eq(practiceVsAiDebates.userId, userId)))
        .limit(1)
      if (!row) return null
      const [debate] = await dropMissingSavedDocs(db, userId, [rowToRecord(row)])
      return debate ?? null
    },

    async deleteDebate(id) {
      // Scoped to this store's user, not the passed email: the account's
      // email can change after a round was saved, the owner can't.
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return false
      const db = await getDBFromContext()
      const removed = await db
        .delete(practiceVsAiDebates)
        .where(and(eq(practiceVsAiDebates.id, numericId), eq(practiceVsAiDebates.userId, userId)))
        .returning({ id: practiceVsAiDebates.id })
      return removed.length > 0
    },

    async setSavedDoc(id, docId) {
      // Scoped to this store's user on both sides: the round must be theirs
      // and the doc a file (not a folder) in their own files, so a forged
      // request can't point a round at someone else's document.
      const numericId = Number(id)
      if (!Number.isInteger(numericId) || !isSavedDocId(docId)) return false
      const db = await getDBFromContext()
      const [doc] = await db
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.id, docId), eq(documents.userId, userId), eq(documents.isFolder, false)))
        .limit(1)
      if (!doc) return false

      // Kept in the `data` blob like the debrief, so no schema change.
      const written = await updateOwnDebate(db, userId, numericId, (record) => {
        record.savedDocId = docId
        return {}
      })
      return written === "saved"
    },

    async appendMessage(id: string, message: DebateMessage) {
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return
      const db = await getDBFromContext()
      await updateOwnDebate(db, userId, numericId, (record) => {
        record.history = [...record.history, message]
        return {}
      })
    },

    async saveHistory(id, history) {
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return false
      const db = await getDBFromContext()
      const written = await updateOwnDebate(db, userId, numericId, (record) => {
        if (history.length < record.history.length) return false
        record.history = history
        return {}
      })
      return written === "saved"
    },

    async setDebrief(id, debrief) {
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return
      const db = await getDBFromContext()
      // Kept in the `data` blob with the rest of the record, so Debate
      // History, Export and Restore carry it without a schema change.
      const written = await updateOwnDebate(db, userId, numericId, (record) => {
        // Re-checked against the row just read: a debrief written later that
        // landed first is not overwritten by this older one.
        if (!shouldReplaceDebrief(record.debrief, debrief)) return false
        record.debrief = debrief
        return {}
      })
      return written === "missing" ? undefined : written === "saved"
    },

    async setOutcome(id: string, outcome: string, details) {
      const numericId = Number(id)
      if (!Number.isInteger(numericId)) return
      const db = await getDBFromContext()
      // The Judge feedback style lives in the `data` blob beside the rest of
      // the record (no schema change), and is replaced with the outcome so a
      // concede never keeps the style of an earlier verdict.
      let firstFinish = true
      const written = await updateOwnDebate(db, userId, numericId, (record) => {
        // Read from the row this write is conditional on, so when two requests
        // finish one round together only one of them is the first.
        firstFinish = !record.outcome
        record.outcome = outcome
        if (details?.history) record.history = details.history
        if (details?.feedbackStyle) record.judgeFeedbackStyle = details.feedbackStyle
        else delete record.judgeFeedbackStyle
        return {
          outcome,
          // The Go controller derived the same status from the judge reply to
          // decide the round's gamification award; storing it here makes a
          // finished round's win/loss readable without re-parsing the verdict.
          result: outcome === "User conceded" ? "loss" : resolveResultStatus(outcome),
        }
      })
      return written === "saved" ? firstFinish : undefined
    },

    async getGamificationProfile(): Promise<GamificationProfile> {
      const db = await getDBFromContext()
      const [row] = await db
        .select({
          score: userSettings.practiceVsAiScore,
          badges: userSettings.practiceVsAiBadges,
          lastPlayedDayKey: userSettings.practiceVsAiLastPlayedDayKey,
          streak: userSettings.practiceVsAiCurrentStreak,
        })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1)
      return {
        score: row?.score ?? 0,
        badges: parseBadges(row?.badges),
        currentStreak: currentDisplayStreak(row?.lastPlayedDayKey, utcDayKey(Date.now()), row?.streak ?? 0),
      }
    },

    async applyGamificationAward(_userId, context) {
      const db = await getDBFromContext()
      // The award depends on the score, badges and streak already stored, so
      // it is only written while those are still what was read. If another
      // round's award landed in between, read again and recompute: a plain
      // read-then-write would put back the older score and lose that round.
      for (let attempt = 0; attempt < MAX_AWARD_WRITE_ATTEMPTS; attempt++) {
        const [existing] = await db
          .select({
            score: userSettings.practiceVsAiScore,
            badges: userSettings.practiceVsAiBadges,
            lastPlayedDayKey: userSettings.practiceVsAiLastPlayedDayKey,
            streak: userSettings.practiceVsAiCurrentStreak,
          })
          .from(userSettings)
          .where(eq(userSettings.userId, userId))
          .limit(1)
        const now = new Date()
        const today = utcDayKey(now.getTime())
        const currentStreak = advanceDailyStreak(existing?.lastPlayedDayKey, today, existing?.streak ?? 0)
        const profile: GamificationProfile = {
          score: existing?.score ?? 0,
          badges: parseBadges(existing?.badges),
          currentStreak,
        }
        const award = computeGamificationAward(profile, context.result)
        const values = {
          practiceVsAiScore: award.newScore,
          practiceVsAiBadges: JSON.stringify([...new Set([...profile.badges, ...award.badgesAwarded])]),
          practiceVsAiLastPlayedDayKey: today,
          practiceVsAiCurrentStreak: currentStreak,
          updatedAt: now,
        }
        const written = existing
          ? await db
              .update(userSettings)
              .set(values)
              .where(
                and(
                  eq(userSettings.userId, userId),
                  // `IS`, not `=`: the columns are NULL until the first award.
                  sql`${userSettings.practiceVsAiScore} is ${existing.score}`,
                  sql`${userSettings.practiceVsAiBadges} is ${existing.badges}`,
                  sql`${userSettings.practiceVsAiLastPlayedDayKey} is ${existing.lastPlayedDayKey}`,
                  sql`${userSettings.practiceVsAiCurrentStreak} is ${existing.streak}`,
                ),
              )
              .returning({ userId: userSettings.userId })
          : await db
              .insert(userSettings)
              .values({ userId, ...values, createdAt: now })
              .onConflictDoNothing({ target: userSettings.userId })
              .returning({ userId: userSettings.userId })
        if (written.length > 0) return award
      }
      throw new Error("The account's points kept changing while an award was being saved")
    },
  }
}

/** Prefix of the throwaway debate ids handed to signed-out players. */
export const GUEST_DEBATE_ID_PREFIX = "guest_"

/**
 * The store for a signed-out player: nothing is written to D1, so a guest can
 * prep and debate a full round without an account. `createDebate` hands back
 * a throwaway id and `getDebate` answers any such id with a placeholder
 * record, so concede and judge still score the round from the transcript the
 * client sends. There's no history and no score/badge award (the gamification
 * hooks are left unset), which is what signing in adds.
 */
export function createGuestPracticeVsAiStore(): DebateStore {
  return {
    async createDebate() {
      return `${GUEST_DEBATE_ID_PREFIX}${crypto.randomUUID()}`
    },
    async getDebate(id) {
      if (!id.startsWith(GUEST_DEBATE_ID_PREFIX)) return null
      return {
        id,
        email: "",
        botName: "AI Bot",
        botLevel: "",
        topic: "Debate vs Bot",
        stance: "",
        history: [],
        phaseTimings: [],
        createdAt: Math.floor(Date.now() / 1000),
      }
    },
    async getLatestDebate() {
      return null
    },
    async listDebates() {
      return []
    },
    async appendMessage() {},
    async setOutcome() {},
  }
}
