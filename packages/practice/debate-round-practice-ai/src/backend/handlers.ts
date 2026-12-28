/**
 * @fileoverview The four vs-bot endpoints — the port of Go
 * `backend/controllers/debatevsbot_controller.go` and the route group in
 * `backend/routes/debatevsbot.go` (`/vsbot/create`, `/vsbot/debate`,
 * `/vsbot/judge`, `/vsbot/concede`), plus routes the port added: history,
 * prep, `/vsbot/debrief` and `/vsbot/transcript`.
 *
 * Gin handlers took a `*gin.Context`, pulled a bearer token off the header
 * and wrote JSON straight to the socket. These take plain parsed bodies plus
 * an already-resolved `DebateActor` and return `{ status, body }`, so the
 * host app owns auth and transport — a Next.js route handler is then four
 * lines, and the same backend runs under any other server.
 *
 * @module backend/handlers
 */

import { resolveCoachPersona } from "@debate-ai/speech-writer/src/coach/coach-personas"
import { prepareCaseBrief, type CaseBrief, type PrepareCaseInput } from "./case-prep"
import {
  isDebriefWrittenAt,
  isSavedDocId,
  MAX_ROUND_DEBRIEF_CHARS,
  MAX_ROUND_DEBRIEF_PERSONA_CHARS,
  shouldReplaceDebrief,
  transcriptToStore,
} from "./record-validation"
import { sanitizeRoundPlan, savedRoundPlan } from "./round-plan"
import type { GamificationAward } from "./gamification"
import type { ModelClient } from "./model-client"
import { reviewDeciderReading, type DeciderJudge } from "./decider-judge"
import { generateBotResponse, judgeDebate, resolveResultStatus } from "./service"
import { InvalidDebateCursorError, type DebateStore } from "./store"
import { DEBATE_HISTORY_PAGE_SIZE } from "./types"
import type {
  ConcedeRequestBody,
  ConcedeResponse,
  CreateDebateResponse,
  DebateActor,
  DebateHistoryItem,
  DebateHistoryPage,
  DebateMessage,
  DebateMessageResponse,
  DebateRequestBody,
  DebateVsBotRecord,
  DeleteDebateResponse,
  HandlerResult,
  JudgeRequestBody,
  LinkDebateDocRequestBody,
  LinkDebateDocResponse,
  JudgeResponse,
  PhaseTiming,
  RoundDebriefRecord,
  SaveDebriefRequestBody,
  SaveDebriefResponse,
  SaveTranscriptRequestBody,
  SaveTranscriptResponse,
  StoredPhaseTiming,
} from "./types"

/** A round id `GET /vsbot/history?id=` will look up — the same shape `?debate=` links accept. */
const HISTORY_DEBATE_ID = /^[A-Za-z0-9_-]{1,64}$/

export interface PracticeVsAiBackendOptions {
  /** Where debates live. Defaults to a process-local store. */
  store: DebateStore
  /**
   * Text generation. `null` keeps the round playable with the personas'
   * in-character "my systems are offline" fallbacks, exactly as the Go
   * server behaved with an unset Gemini key.
   */
  model: ModelClient | null
  /** Word cap on a bot turn. The Go controller passed 150. */
  maxBotWords?: number
  /**
   * A second opinion on who won, asked alongside the scorecard (see
   * `decider-judge.ts`). It only adds `decider` to the judge response: the
   * scorecard, the stored outcome and the rewards come from the model above
   * whatever it answers, and one that throws or answers `null` is left out.
   */
  decider?: DeciderJudge
}

/**
 * Split one client-supplied phase duration into the user/bot pair the
 * storage model holds. Ported from the Go controller's conversion loop.
 */
export function toStoredPhaseTimings(timings: PhaseTiming[] | undefined): StoredPhaseTiming[] {
  return (timings ?? []).map((pt) => ({ name: pt.name, userTime: pt.time, botTime: pt.time }))
}

/** The inverse: collapse a stored pair back to the client's single duration. */
export function toClientPhaseTimings(timings: StoredPhaseTiming[] | undefined): PhaseTiming[] {
  return (timings ?? []).map((pt) => ({ name: pt.name, time: pt.userTime }))
}

function missingFields(body: DebateRequestBody): string[] {
  // Go used gin's `binding:"required"` on these four fields.
  return (["botName", "botLevel", "topic", "stance"] as const).filter((field) => !body?.[field])
}

/**
 * Build the four handlers over one store and one model client.
 *
 * @example
 * ```ts
 * const backend = createPracticeVsAiBackend({ store, model })
 * const { status, body } = await backend.createDebate(actor, await req.json())
 * ```
 */
export function createPracticeVsAiBackend(options: PracticeVsAiBackendOptions) {
  const { store, model, maxBotWords = 150, decider } = options

  /**
   * POST /vsbot/create — persist a new debate and echo it back with its id.
   * Ported from Go `controllers.CreateDebate`.
   */
  async function createDebate(
    actor: DebateActor,
    body: DebateRequestBody,
  ): Promise<HandlerResult<CreateDebateResponse>> {
    const missing = missingFields(body)
    if (missing.length > 0) {
      return { status: 400, body: { error: `Invalid request payload: missing ${missing.join(", ")}` } }
    }

    const phaseTimings = toStoredPhaseTimings(body.phaseTimings)
    // The setup wizard's chosen arguments, kept with the round (without the
    // evidence cards) so Debate History can show what each side ran.
    const plan = savedRoundPlan(body.plan)
    const debate: Omit<DebateVsBotRecord, "id"> = {
      email: actor.email,
      botName: body.botName,
      botLevel: body.botLevel,
      topic: body.topic,
      stance: body.stance,
      history: body.history ?? [],
      phaseTimings,
      ...(plan ? { plan } : {}),
      createdAt: Math.floor(Date.now() / 1000),
    }

    let debateId: string
    try {
      debateId = await store.createDebate(debate)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to create debate: ${message}` } }
    }

    return {
      status: 200,
      body: {
        debateId,
        botName: body.botName,
        botLevel: body.botLevel,
        topic: body.topic,
        stance: body.stance,
        phaseTimings,
      },
    }
  }

  /**
   * POST /vsbot/debate — generate the bot's next turn and store the
   * transcript with it. Ported from Go `controllers.SendDebateMessage`, which,
   * like this, treated a failed history write as non-fatal: the user still
   * gets the bot's reply. Unlike Go, which appended only the bot's turn, this
   * stores the client's whole transcript, the only place the user's own
   * speeches come from.
   */
  async function sendDebateMessage(
    actor: DebateActor,
    body: DebateRequestBody & { debateId?: string },
  ): Promise<HandlerResult<DebateMessageResponse>> {
    const missing = missingFields(body)
    if (missing.length > 0) {
      return { status: 400, body: { error: `Invalid request payload: missing ${missing.join(", ")}` } }
    }

    const history = body.history ?? []
    const plan = sanitizeRoundPlan(body.plan)
    const response = await generateBotResponse(model, {
      botName: body.botName,
      botLevel: body.botLevel,
      topic: body.topic,
      history,
      stance: body.stance,
      context: body.context,
      maxWords: maxBotWords,
      plan,
    })

    const botMessage: DebateMessage = { sender: "Bot", text: response }

    let debateId = body.debateId ?? ""
    try {
      const transcript = history.length > 0 ? transcriptToStore([...history, botMessage]) : null
      if (debateId && transcript && store.saveHistory) {
        await store.saveHistory(debateId, transcript)
      } else if (debateId && store.appendMessage) {
        await store.appendMessage(debateId, botMessage)
      } else if (!debateId) {
        const keptPlan = savedRoundPlan(body.plan)
        debateId = await store.createDebate({
          email: actor.email,
          botName: body.botName,
          botLevel: body.botLevel,
          topic: body.topic,
          stance: body.stance,
          history: [...history, botMessage],
          phaseTimings: toStoredPhaseTimings(body.phaseTimings),
          ...(keptPlan ? { plan: keptPlan } : {}),
          createdAt: Math.floor(Date.now() / 1000),
        })
      }
    } catch (error) {
      console.error("[practice-vs-ai] failed to persist bot turn:", error)
    }

    return {
      status: 200,
      body: {
        debateId,
        botName: body.botName,
        botLevel: body.botLevel,
        topic: body.topic,
        stance: body.stance,
        response,
      },
    }
  }

  /**
   * POST /vsbot/transcript — keep a round's transcript as the user speaks. Not
   * a Go-ported route. The other handlers only store a speech once the model
   * has answered, so one given just before the user left was lost. Never
   * replaces a longer stored transcript. A store without `saveHistory` (a
   * signed-out player's) answers `{ saved: false }`.
   */
  async function saveTranscript(
    _actor: DebateActor,
    body: SaveTranscriptRequestBody,
  ): Promise<HandlerResult<SaveTranscriptResponse>> {
    if (typeof body?.debateId !== "string" || !body.debateId) {
      return { status: 400, body: { error: "Invalid request payload: debateId is required" } }
    }
    const transcript = transcriptToStore(body.history)
    if (!transcript) {
      return { status: 400, body: { error: "Invalid request payload: history is empty, malformed or too long" } }
    }
    if (!store.saveHistory) return { status: 200, body: { saved: false } }
    try {
      return { status: 200, body: { saved: (await store.saveHistory(body.debateId, transcript)) !== false } }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to save the transcript: ${message}` } }
    }
  }

  /**
   * Record a finished round: transcript, then the gamification award.
   * Ported from the Go controller's post-judge tail, which wrapped both in a
   * recover so a scoring failure never failed the request. Returns the award
   * so callers can hand it back to the client for the scorecard; `null` when
   * the round was already finished once (`alreadyFinished`), the store doesn't
   * implement the gamification hooks or the write failed.
   */
  async function recordCompletedRound(
    actor: DebateActor,
    input: {
      topic: string
      opponentName: string
      result: ReturnType<typeof resolveResultStatus>
      history: DebateMessage[]
      /** The saved round had an outcome before this request, so its points were already given. */
      alreadyFinished: boolean
    },
  ): Promise<GamificationAward | null> {
    try {
      await store.saveTranscript?.({
        userId: actor.userId,
        email: actor.email,
        debateType: "user_vs_bot",
        topic: input.topic,
        opponentName: input.opponentName,
        result: input.result,
        history: input.history,
      })
    } catch (error) {
      console.error("[practice-vs-ai] failed to save transcript:", error)
    }

    if (input.alreadyFinished) return null

    try {
      if (!store.getGamificationProfile || !store.applyGamificationAward) return null
      // `applyGamificationAward` reads the profile itself and only writes
      // while it hasn't changed, rather than trusting a profile fetched
      // earlier in this request — two rounds finishing together each keep
      // their points.
      return await store.applyGamificationAward(actor.userId, {
        debateType: "user_vs_bot",
        topic: input.topic,
        result: input.result,
      })
    } catch (error) {
      console.error("[practice-vs-ai] failed to apply gamification award:", error)
      return null
    }
  }

  /**
   * POST /vsbot/judge — score the transcript, store the outcome, and record
   * the round. Ported from Go `controllers.JudgeDebate`, including its
   * fallback debate record ("Debate vs Bot" / "AI Bot") when the user's
   * latest debate can't be read.
   */
  async function judge(
    actor: DebateActor,
    body: JudgeRequestBody & { debateId?: string },
  ): Promise<HandlerResult<JudgeResponse>> {
    if (!Array.isArray(body?.history)) {
      return { status: 400, body: { error: "Invalid request payload: history is required" } }
    }

    const [result, reading] = await Promise.all([
      judgeDebate(model, body.history, body.feedbackStyle),
      askDecider(body.history),
    ])

    let latest = null
    try {
      latest = body.debateId
        ? await store.getDebate(body.debateId)
        : await store.getLatestDebate(actor.email)
    } catch (error) {
      console.error("[practice-vs-ai] failed to read latest debate:", error)
    }

    let alreadyFinished = false
    try {
      // Store the style the judge actually used (an unknown request id falls
      // back to Standard in the prompt too), so Debate History and an export
      // can say which voice wrote the reasons.
      const feedbackStyle = resolveCoachPersona(body.feedbackStyle).id
      // Only a round named by id gets the judged transcript: without one,
      // `latest` is a guess, and could be a different round.
      const transcript = body.debateId ? transcriptToStore(body.history) : null
      if (latest) {
        const details = { feedbackStyle, ...(transcript ? { history: transcript } : {}) }
        alreadyFinished = (await store.setOutcome(latest.id, result, details)) === false
      }
    } catch (error) {
      console.error("[practice-vs-ai] failed to store outcome:", error)
    }

    const resultStatus = resolveResultStatus(result)
    const gamification = await recordCompletedRound(actor, {
      topic: latest?.topic ?? "Debate vs Bot",
      opponentName: latest?.botName ?? "AI Bot",
      result: resultStatus,
      history: body.history,
      alreadyFinished,
    })

    const opinion = reading ? reviewDeciderReading(reading, resultStatus) : undefined
    return {
      status: 200,
      body: { result, ...(opinion ? { decider: opinion } : {}), ...(gamification ? { gamification } : {}) },
    }
  }

  /** Decider's reading of the round; never fails the judging it rides along with. */
  async function askDecider(history: DebateMessage[]) {
    if (!decider) return null
    try {
      return await decider(history)
    } catch (error) {
      console.error("[practice-vs-ai] decider failed:", error)
      return null
    }
  }

  /**
   * POST /vsbot/concede — mark the debate conceded and score it as a loss.
   * Ported from Go `controllers.ConcedeDebate`, which preferred the
   * client-supplied transcript over the stored one when both were present.
   */
  async function concedeDebate(
    actor: DebateActor,
    body: ConcedeRequestBody,
  ): Promise<HandlerResult<ConcedeResponse>> {
    if (!body?.debateId) {
      return { status: 400, body: { error: "Invalid request payload: debateId is required" } }
    }

    let debate
    try {
      debate = await store.getDebate(body.debateId)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to load debate: ${message}` } }
    }
    if (!debate) return { status: 404, body: { error: "Debate not found" } }

    let alreadyFinished = false
    try {
      const transcript = transcriptToStore(body.history)
      alreadyFinished =
        (await store.setOutcome(debate.id, "User conceded", transcript ? { history: transcript } : undefined)) === false
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to update debate: ${message}` } }
    }

    const history = body.history && body.history.length > 0 ? body.history : debate.history
    const gamification = await recordCompletedRound(actor, {
      topic: debate.topic,
      opponentName: debate.botName,
      result: "loss",
      history,
      alreadyFinished,
    })

    return {
      status: 200,
      body: gamification
        ? { message: "Debate conceded successfully", gamification }
        : { message: "Debate conceded successfully" },
    }
  }

  /**
   * List the caller's past debates, newest first, one page of
   * `DEBATE_HISTORY_PAGE_SIZE` at a time (`?cursor=` from the last page's
   * `nextCursor`; a cursor the store can't read answers 400). Not a Go-ported route —
   * added alongside `DebateStore.listDebates` so a host can offer a debate
   * history view over rounds that were already being persisted in full.
   * Returns an empty list rather than an error when the store doesn't
   * implement `listDebates`, the same "optional hook, harmless absence"
   * treatment `recordCompletedRound` gives the gamification hooks.
   */
  async function listDebates(
    actor: DebateActor,
    options: { cursor?: unknown } = {},
  ): Promise<HandlerResult<DebateHistoryPage>> {
    const cursor = typeof options.cursor === "string" && options.cursor.trim() ? options.cursor.trim() : undefined
    // Paged when the store can page (debate-ai.com's D1 store); otherwise
    // the store's whole list is one page, and there is nothing older.
    if (store.listDebatePage) {
      try {
        const page = await store.listDebatePage(actor.email, { cursor, limit: DEBATE_HISTORY_PAGE_SIZE })
        return { status: 200, body: page.nextCursor ? page : { debates: page.debates } }
      } catch (error) {
        // Matched by name too, in case the host's store was bundled with
        // its own copy of this package.
        if (error instanceof InvalidDebateCursorError || (error instanceof Error && error.name === "InvalidDebateCursorError")) {
          return { status: 400, body: { error: error.message } }
        }
        throw error
      }
    }
    if (cursor) return { status: 200, body: { debates: [] } }
    const debates = (await store.listDebates?.(actor.email)) ?? []
    return { status: 200, body: { debates } }
  }

  /**
   * GET /vsbot/history?id= — one of the caller's saved debates by id, so a
   * `?debate=` link to a round older than the pages Debate History loads on
   * its own still opens. Not a Go-ported route. 400 for a missing or
   * malformed id; 404 when the caller has no round with that id — and for a
   * store without `getOwnDebate` (a signed-out player's, which keeps
   * nothing).
   */
  async function getHistoryDebate(
    actor: DebateActor,
    debateId: unknown,
  ): Promise<HandlerResult<DebateHistoryItem>> {
    const id = typeof debateId === "string" ? debateId.trim() : ""
    if (!id || !HISTORY_DEBATE_ID.test(id)) return { status: 400, body: { error: "Invalid request: id is required" } }
    const debate = store.getOwnDebate ? await store.getOwnDebate(id, actor.email) : null
    if (!debate) return { status: 404, body: { error: "This round isn't in your account." } }
    return { status: 200, body: { debate } }
  }

  /**
   * DELETE /vsbot/history — remove one of the caller's saved debates for
   * good. Not a Go-ported route; added so Debate History can clear rounds the
   * user no longer wants kept. 404 when the caller has no debate with that
   * id; `{ deleted: false }` for a store without `deleteDebate` (a signed-out
   * player's, which keeps nothing). Points and badges already earned stay.
   */
  async function deleteDebate(
    actor: DebateActor,
    debateId: unknown,
  ): Promise<HandlerResult<DeleteDebateResponse>> {
    const id = typeof debateId === "string" ? debateId.trim() : ""
    if (!id) return { status: 400, body: { error: "Invalid request: id is required" } }
    if (!store.deleteDebate) return { status: 200, body: { deleted: false } }

    let deleted: boolean
    try {
      deleted = await store.deleteDebate(id, actor.email)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to remove the debate: ${message}` } }
    }
    if (!deleted) return { status: 404, body: { error: "This round is no longer in your account." } }
    return { status: 200, body: { deleted: true } }
  }

  /**
   * PATCH /vsbot/history — remember the REASON doc a round was saved as, so
   * Debate History's **Open as doc** reopens that file next time instead of
   * making another. Not a Go-ported route. 400 for a missing round id or a
   * doc id that isn't a positive integer; 404 when the caller has no such
   * round (or, for a host store that checks, no such file); `{ linked: false }`
   * for a store without `setSavedDoc` (a signed-out player's).
   */
  async function linkDebateDoc(
    actor: DebateActor,
    body: Partial<LinkDebateDocRequestBody> | null | undefined,
  ): Promise<HandlerResult<LinkDebateDocResponse>> {
    const id = typeof body?.debateId === "string" ? body.debateId.trim() : ""
    if (!id) return { status: 400, body: { error: "Invalid request: debateId is required" } }
    const docId = body?.docId
    if (!isSavedDocId(docId)) {
      return { status: 400, body: { error: "Invalid request: docId must be a positive integer" } }
    }
    if (!store.setSavedDoc) return { status: 200, body: { linked: false } }

    let linked: boolean
    try {
      linked = await store.setSavedDoc(id, docId, actor.email)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to link the doc: ${message}` } }
    }
    if (!linked) return { status: 404, body: { error: "This round or file is no longer in your account." } }
    return { status: 200, body: { linked: true, docId } }
  }

  /**
   * POST /vsbot/prep — the opponent's pre-round prep: turn the cards and
   * caselist outlines the page found into a case brief for both sides. Not a
   * Go-ported route; see `case-prep.ts`. Always 200 with a brief once the
   * required fields are present — the brief falls back to the cards alone
   * when the model is missing or unhelpful.
   */
  async function prepareCase(
    _actor: DebateActor,
    body: PrepareCaseInput,
  ): Promise<HandlerResult<{ brief: CaseBrief }>> {
    const missing = (["botName", "topic", "stance"] as const).filter((field) => !body?.[field])
    if (missing.length > 0) {
      return { status: 400, body: { error: `Invalid request payload: missing ${missing.join(", ")}` } }
    }
    const brief = await prepareCaseBrief(model, body)
    return { status: 200, body: { brief } }
  }

  /**
   * POST /vsbot/debrief — keep the scorecard's Coach debrief with its round,
   * so Debate History (and an export) can show it again. Not a Go-ported
   * route. A newer debrief replaces the older one; "newer" goes by the
   * client's `writtenAt` when both saves carry one, so a save that arrives
   * late with an older debrief answers `{ saved: false, superseded: true }`
   * and changes nothing. A store without
   * `setDebrief` (a signed-out player's) answers `{ saved: false }` rather
   * than an error, so the scorecard can say it wasn't kept.
   */
  async function saveDebrief(
    _actor: DebateActor,
    body: SaveDebriefRequestBody,
  ): Promise<HandlerResult<SaveDebriefResponse>> {
    if (typeof body?.debateId !== "string" || !body.debateId) {
      return { status: 400, body: { error: "Invalid request payload: debateId is required" } }
    }
    const personaId = typeof body.personaId === "string" ? body.personaId.trim() : ""
    if (!personaId || personaId.length > MAX_ROUND_DEBRIEF_PERSONA_CHARS) {
      return { status: 400, body: { error: "Invalid request payload: personaId is required" } }
    }
    const text = typeof body.text === "string" ? body.text.trim() : ""
    if (!text) return { status: 400, body: { error: "Invalid request payload: text is required" } }
    if (text.length > MAX_ROUND_DEBRIEF_CHARS) {
      return { status: 413, body: { error: `The debrief is longer than ${MAX_ROUND_DEBRIEF_CHARS} characters.` } }
    }
    if (body.writtenAt !== undefined && !isDebriefWrittenAt(body.writtenAt)) {
      return {
        status: 400,
        body: { error: "Invalid request payload: writtenAt must be a positive integer of Unix milliseconds" },
      }
    }

    if (!store.setDebrief) return { status: 200, body: { saved: false } }

    let debate
    try {
      debate = await store.getDebate(body.debateId)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to load debate: ${message}` } }
    }
    if (!debate) return { status: 404, body: { error: "Debate not found" } }

    const debrief: RoundDebriefRecord = {
      personaId,
      text,
      savedAt: Math.floor(Date.now() / 1000),
      ...(body.writtenAt !== undefined ? { writtenAt: body.writtenAt } : {}),
    }
    if (!shouldReplaceDebrief(debate.debrief, debrief)) {
      return { status: 200, body: { saved: false, superseded: true } }
    }
    let stored: boolean | void
    try {
      stored = await store.setDebrief(debate.id, debrief)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { status: 500, body: { error: `Failed to save the debrief: ${message}` } }
    }
    // The store re-checks against the row it read; a newer save may have
    // landed between our read and its write.
    if (stored === false) return { status: 200, body: { saved: false, superseded: true } }
    return { status: 200, body: { saved: true, debrief } }
  }

  return { createDebate, sendDebateMessage, saveTranscript, judgeDebate: judge, concedeDebate, listDebates, getHistoryDebate, deleteDebate, linkDebateDoc, prepareCase, saveDebrief }
}

export type PracticeVsAiBackend = ReturnType<typeof createPracticeVsAiBackend>
