/**
 * @fileoverview Persistence seam — the port of what Go
 * `backend/db`/`backend/services/CreateDebateService` did against MongoDB
 * (`DebateVsBotCollection`, `SaveDebateVsBot`, `UpdateDebateVsBotOutcome`,
 * `GetLatestDebateVsBot`) plus the transcript and gamification writes the
 * controller made.
 *
 * The Go server hard-wired Mongo. This package instead defines the interface
 * and ships an in-memory implementation; debate-ai.com supplies a
 * Drizzle/D1-backed one, so the same handlers run against either.
 *
 * @module backend/store
 */

import { computeGamificationAward } from "./gamification"
import type { GamificationAward, GamificationProfile } from "./gamification"
import { shouldReplaceDebrief } from "./record-validation"
import type {
  DebateHistoryPage,
  DebateMessage,
  DebateResultStatus,
  DebateVsBotRecord,
  OutcomeDetails,
  RoundDebriefRecord,
} from "./types"

/**
 * Thrown by `DebateStore.listDebatePage` for a cursor it didn't issue (or
 * can't read); `GET /vsbot/history` answers it with a 400.
 */
export class InvalidDebateCursorError extends Error {
  constructor() {
    super("This page of your debate history is out of date. Reload Debate History.")
    this.name = "InvalidDebateCursorError"
  }
}

/** A finished round, handed to the store so it can record history. */
export interface DebateTranscriptInput {
  userId: string
  email: string
  /** Always "user_vs_bot" here, matching the Go call site. */
  debateType: string
  topic: string
  opponentName: string
  result: DebateResultStatus
  history: DebateMessage[]
}

/**
 * Everything the vs-bot handlers need from storage. Every method is
 * optional except `createDebate` and `getLatestDebate`, so a host can start
 * with bare persistence and add transcripts or scoring later.
 */
export interface DebateStore {
  /** Insert a new debate and return its id. Go: `CreateDebateService`. */
  createDebate(debate: Omit<DebateVsBotRecord, "id">): Promise<string>
  /** Fetch one debate by id. Go: the concede handler's `FindOne`. */
  getDebate(id: string): Promise<DebateVsBotRecord | null>
  /** The user's most recent debate. Go: `GetLatestDebateVsBot`. */
  getLatestDebate(email: string): Promise<DebateVsBotRecord | null>
  /**
   * The user's past debates, newest first. Not part of the Go port — added
   * so a host can offer a debate-history view now that every round is
   * already persisted in full. Optional so a bare store (like the "omits
   * gamification" test double) still satisfies the interface.
   */
  listDebates?(email: string): Promise<DebateVsBotRecord[]>
  /**
   * One page of the user's debates, newest first: at most `limit` rounds
   * older than `cursor` (from the first round when it is absent), and a
   * `nextCursor` when older rounds remain. The cursor is opaque and this
   * store's own; one it can't read rejects with `InvalidDebateCursorError`.
   * Optional: without it, `GET /vsbot/history` falls back to `listDebates`
   * as a single page. Not part of the Go port.
   */
  listDebatePage?(email: string, page: { cursor?: string; limit: number }): Promise<DebateHistoryPage>
  /**
   * One of the user's saved debates by id, or `null` when the user has no
   * debate with that id (never saved, removed, or someone else's). Same
   * ownership rule as `deleteDebate`: the in-memory store checks `email`, a
   * host store scoped to one user checks its own owner. Lets
   * `GET /vsbot/history?id=` open a `?debate=` link to a round older than the
   * pages Debate History loads on its own. Not part of the Go port, and
   * optional: without it (the guest store) the lookup answers 404.
   */
  getOwnDebate?(id: string, email: string): Promise<DebateVsBotRecord | null>
  /**
   * Remove one of the user's saved debates for good. Resolves `true` when a
   * debate was removed, `false` when the user has no debate with that id
   * (never saved, already removed, or someone else's). Implementations must
   * only ever remove the caller's own debate — the in-memory store checks
   * `email`; a host store scoped to one user at construction (debate-ai.com's
   * D1 store) checks its own owner instead. Not part of the Go port, and
   * optional: without it (the guest store) `DELETE /vsbot/history` answers
   * `{ deleted: false }`. Points and badges a round already earned stay.
   */
  deleteDebate?(id: string, email: string): Promise<boolean>
  /**
   * Remember the REASON doc a round was saved as (`DebateVsBotRecord.savedDocId`),
   * replacing any earlier one. Resolves `true` when it was linked, `false`
   * when the user has no round with that id — and, for a host that can
   * check, when `docId` isn't a file in the user's own files. Same ownership
   * rule as `deleteDebate`. Not part of the Go port, and optional: without it
   * (the guest store) `PATCH /vsbot/history` answers `{ linked: false }`.
   */
  setSavedDoc?(id: string, docId: number, email: string): Promise<boolean>
  /** Append the bot's turn to a debate's history. Go: `SaveDebateVsBot`. */
  appendMessage?(id: string, message: DebateMessage): Promise<void>
  /**
   * Replace a debate's transcript with the client's, which holds both sides:
   * the user's speeches only ever reach the server that way. Keeps the stored
   * one when it is longer, so a late or restarted request can't cut a round
   * short. Not part of the Go port. Optional: without it, only the bot's
   * turns are stored (`appendMessage`) until the round finishes. Resolves
   * `false` when it wrote nothing (no such round, or a longer transcript is
   * already stored); `true` or nothing otherwise.
   */
  saveHistory?(id: string, history: DebateMessage[]): Promise<boolean | void>
  /**
   * Record a debate's outcome. Go: `UpdateDebateVsBotOutcome`. `details`
   * (not part of the Go port) carries the Judge feedback style the verdict
   * was written in; implementations store it as
   * `DebateVsBotRecord.judgeFeedbackStyle` and clear it when `details` has
   * none, so a style never outlives the outcome it described. When `details`
   * has a `history`, it replaces the stored transcript in the same write.
   *
   * Resolves `false` when the round already had an outcome, which this one
   * replaced; the handlers then give no second award. `true` or nothing
   * otherwise. Implementations must decide it in the same write that stores
   * the outcome, so of two requests finishing one round only one gets `true`.
   */
  setOutcome(id: string, outcome: string, details?: OutcomeDetails): Promise<boolean | void>
  /**
   * Keep the scorecard's Coach debrief with its round, replacing any earlier
   * one unless that one was written later (`shouldReplaceDebrief`) —
   * implementations re-check against the row they read, so a save racing
   * the handler's own check still can't overwrite a newer debrief. Resolves
   * `false` when it kept the existing debrief; `true` or nothing otherwise.
   * Not part of the Go port. Optional: a store without it (the guest store)
   * keeps no debriefs, and `POST /vsbot/debrief` answers `{ saved: false }`.
   */
  setDebrief?(id: string, debrief: RoundDebriefRecord): Promise<boolean | void>
  /** Store a finished round's transcript. Go: `SaveDebateTranscript`. */
  saveTranscript?(input: DebateTranscriptInput): Promise<void>
  /**
   * Read the user's score/badges/streak. Not used by `applyGamificationAward`
   * itself (which reads the row itself, so two rounds finishing
   * concurrently can't clobber each other's points) — kept as a
   * separate capability probe and for hosts that want to display a profile.
   */
  getGamificationProfile?(userId: string): Promise<GamificationProfile | null>
  /**
   * Compute and persist a round's award. Implementations must write only
   * while the score/badges/streak are still what the award was computed from
   * (mirroring the Go `$inc`/`$addToSet` writes' atomicity), and otherwise
   * read again and recompute, so that two rounds finishing together each
   * keep their points. Reading just before writing isn't enough: another
   * request can land between the two. Throws when it can't save the award.
   */
  applyGamificationAward?(
    userId: string,
    context: { debateType: string; topic: string; result: DebateResultStatus },
  ): Promise<GamificationAward>
}

/**
 * A process-local store. Useful for tests and for running the round without
 * a database; nothing survives a restart, so hosts that care about history
 * should supply their own implementation.
 */
export function createInMemoryDebateStore(): DebateStore {
  const debates = new Map<string, DebateVsBotRecord>()
  const profiles = new Map<string, GamificationProfile>()
  let counter = 0

  return {
    async createDebate(debate) {
      const id = `mem_${Date.now().toString(36)}_${(counter++).toString(36)}`
      debates.set(id, { ...debate, id })
      return id
    },
    async getDebate(id) {
      return debates.get(id) ?? null
    },
    async getLatestDebate(email) {
      let latest: DebateVsBotRecord | null = null
      for (const debate of debates.values()) {
        if (debate.email !== email) continue
        if (!latest || debate.createdAt >= latest.createdAt) latest = debate
      }
      return latest
    },
    async listDebates(email) {
      return [...debates.values()]
        .filter((debate) => debate.email === email)
        .sort((a, b) => b.createdAt - a.createdAt)
    },
    async listDebatePage(email, { cursor, limit }) {
      // Newest first, ties broken by id, so a page boundary is always exact.
      const newerFirst = (a: { createdAt: number; id: string }, b: { createdAt: number; id: string }) =>
        b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
      const mine = [...debates.values()].filter((debate) => debate.email === email).sort(newerFirst)
      let older = mine
      if (cursor !== undefined) {
        const split = cursor.indexOf("|")
        const createdAt = Number(cursor.slice(0, split))
        if (split < 1 || !Number.isFinite(createdAt)) throw new InvalidDebateCursorError()
        const after = { createdAt, id: cursor.slice(split + 1) }
        // Keyed on the last round shown, not its position, so removing a
        // round between pages neither skips nor repeats one.
        older = mine.filter((debate) => newerFirst(after, debate) < 0)
      }
      const page = older.slice(0, Math.max(0, limit))
      const last = page[page.length - 1]
      return older.length > page.length && last
        ? { debates: page, nextCursor: `${last.createdAt}|${last.id}` }
        : { debates: page }
    },
    async getOwnDebate(id, email) {
      const debate = debates.get(id)
      return debate && debate.email === email ? debate : null
    },
    async deleteDebate(id, email) {
      const debate = debates.get(id)
      if (!debate || debate.email !== email) return false
      return debates.delete(id)
    },
    async setSavedDoc(id, docId, email) {
      const debate = debates.get(id)
      if (!debate || debate.email !== email) return false
      debate.savedDocId = docId
      return true
    },
    async appendMessage(id, message) {
      const debate = debates.get(id)
      if (debate) debate.history = [...debate.history, message]
    },
    async saveHistory(id, history) {
      const debate = debates.get(id)
      if (!debate || history.length < debate.history.length) return false
      debate.history = [...history]
      return true
    },
    async setOutcome(id, outcome, details) {
      const debate = debates.get(id)
      if (!debate) return
      const firstFinish = !debate.outcome
      debate.outcome = outcome
      if (details?.history) debate.history = [...details.history]
      if (details?.feedbackStyle) debate.judgeFeedbackStyle = details.feedbackStyle
      else delete debate.judgeFeedbackStyle
      return firstFinish
    },
    async setDebrief(id, debrief) {
      const debate = debates.get(id)
      if (!debate) return
      if (!shouldReplaceDebrief(debate.debrief, debrief)) return false
      debate.debrief = debrief
      return true
    },
    async getGamificationProfile(userId) {
      return profiles.get(userId) ?? { score: 0, badges: [], currentStreak: 0 }
    },
    async applyGamificationAward(userId, context) {
      // Re-read the profile right before writing rather than trusting a
      // caller-supplied award, so two concurrent awards for the same user
      // each get computed against the other's write instead of racing.
      const profile = profiles.get(userId) ?? { score: 0, badges: [], currentStreak: 0 }
      const award = computeGamificationAward(profile, context.result)
      profiles.set(userId, {
        score: award.newScore,
        badges: [...new Set([...profile.badges, ...award.badgesAwarded])],
        currentStreak: profile.currentStreak,
      })
      return award
    },
  }
}
