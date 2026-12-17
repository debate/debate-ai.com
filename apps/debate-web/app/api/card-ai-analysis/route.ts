import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import {
  FIND_FLAWS_AND_EXTENSIONS_PROMPT,
  MAX_ANALYSIS_CONTENT_CHARS,
  normalizeForHash,
  sha256Hex,
} from "@debate-ai/research-evidence"
import { getCorpusDBFromContext } from "@/lib/database/context"
import { cardAiAnalyses } from "@/lib/database/schema"
import { getSession } from "@/lib/auth/session"
import { OPENROUTER_FREE_MODEL, keyExhaustedResponse, resolveProviderKey } from "@/lib/ai/provider-key"
import { isMissingTableError } from "@/lib/contacts/server"
import { limitsFor } from "@debate-ai/webview/lib/stripe/limits"
import {
  consumeDailyUsage,
  getUserTier,
  limitMessage,
  planLimitHeaders,
  refundDailyUsage,
  usageSubject,
} from "@/lib/stripe/usage"

/**
 * Saved AI analyses for the evidence search's "AI Analysis" sidebar
 * (packages/research/debate-search-evidence, `useAiAnalysis`).
 *
 * POST { content, prompt, tag? } → `{ result, cached }`. Answers from
 * `card_ai_analyses` when this card text has already been analyzed with this
 * prompt; otherwise asks the model once, saves the answer, and returns it, so
 * every card ends up with a saved analysis that later readers reuse.
 *
 * Anyone may read a saved analysis and anyone may generate the default
 * find-flaws-and-extensions one (it is generated at most once per card and
 * then shared by everyone). A custom prompt costs a model call per new
 * prompt, so generating one requires a session.
 *
 * Only new generations are metered: each counts toward the caller's
 * `cardAiAnalysesPerDay` plan limit (`@debate-ai/webview/src/lib/stripe/limits.ts`, per IP when
 * signed out); reading a saved analysis is free. A generation that fails
 * (provider error, network error, empty answer) is refunded, so only a
 * delivered analysis counts.
 *
 * A caller who sends their own OpenRouter or Anthropic key (`x-user-ai-key`,
 * `lib/ai/provider-key.ts`) is billed on it, under the spending limit they set
 * with their provider, so their generations skip the plan limit.
 *
 * `savedOnly: true` returns the saved analysis or `{ result: null }` and never
 * generates — the sidebar uses it to preload a card's analysis on selection
 * without spending the user's allowance.
 */

const ANTHROPIC_MODEL = "claude-sonnet-4-6"
const ANTHROPIC_VERSION = "2023-06-01"
const MAX_TOKENS = 1500
const MAX_PROMPT_CHARS = 4_000

interface AnalysisRequestBody {
  content?: unknown
  prompt?: unknown
  tag?: unknown
  savedOnly?: unknown
}

const error = (message: string, status: number) => NextResponse.json({ error: message }, { status })

export async function POST(request: Request) {
  let body: AnalysisRequestBody
  try {
    body = await request.json()
  } catch {
    return error("Invalid JSON body.", 400)
  }

  const content = typeof body.content === "string" ? body.content.slice(0, MAX_ANALYSIS_CONTENT_CHARS).trim() : ""
  const prompt =
    typeof body.prompt === "string" && body.prompt.trim() ? body.prompt.trim() : FIND_FLAWS_AND_EXTENSIONS_PROMPT
  const tag = typeof body.tag === "string" ? body.tag.slice(0, 500) : null
  if (!content) return error("`content` must be the card text.", 400)
  if (prompt.length > MAX_PROMPT_CHARS) return error("Prompt is too long.", 413)

  const [cardHash, promptHash] = await Promise.all([sha256Hex(content), sha256Hex(prompt)])
  const db = await getCorpusDBFromContext()

  try {
    const [saved] = await db
      .select({ result: cardAiAnalyses.result })
      .from(cardAiAnalyses)
      .where(and(eq(cardAiAnalyses.cardHash, cardHash), eq(cardAiAnalyses.promptHash, promptHash)))
      .limit(1)
    if (saved) return NextResponse.json({ result: saved.result, cached: true })
  } catch (e) {
    // Before the migration lands, fall through to generating without saving.
    if (!isMissingTableError(e)) throw e
  }
  if (body.savedOnly === true) return NextResponse.json({ result: null, cached: false })

  const isDefaultPrompt = normalizeForHash(prompt) === normalizeForHash(FIND_FLAWS_AND_EXTENSIONS_PROMPT)
  const session = await getSession()
  if (!isDefaultPrompt && !session) {
    return error("Sign in to run a custom AI prompt.", 401)
  }

  const providerKey = resolveProviderKey(request)
  if (!providerKey) return error("AI features are not configured on this server.", 503)
  const openrouterKey = providerKey.provider === "openrouter" ? providerKey.key : null

  const subject = usageSubject(session?.user.id, request)
  if (!providerKey.own) {
    const tier = await getUserTier(db, session?.user.id)
    const usage = await consumeDailyUsage(db, subject, "cardAiAnalyses", limitsFor(tier))
    if (!usage.allowed) {
      return NextResponse.json(
        { error: limitMessage("cardAiAnalyses", usage, tier) },
        { status: 429, headers: planLimitHeaders("cardAiAnalyses") },
      )
    }
  }
  // Only a generation the plan limit counted is refunded on failure.
  const refund = () => (providerKey.own ? Promise.resolve() : refundDailyUsage(db, subject, "cardAiAnalyses"))

  let res: Response
  try {
    if (openrouterKey) {
      res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openrouterKey}`,
          "HTTP-Referer": "https://debate-ai.com",
          "X-Title": "Debate AI",
        },
        body: JSON.stringify({
          model: OPENROUTER_FREE_MODEL,
          max_tokens: MAX_TOKENS,
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: `Evidence card:\n\n${content}` },
          ],
        }),
      })
    } else {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": providerKey.key,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: ANTHROPIC_MODEL,
          max_tokens: MAX_TOKENS,
          system: prompt,
          messages: [{ role: "user", content: `Evidence card:\n\n${content}` }],
        }),
      })
    }
  } catch (e) {
    await refund()
    return error(`Network error contacting AI provider: ${e instanceof Error ? e.message : String(e)}`, 502)
  }
  if (!res.ok) {
    // Log the provider's body: the status alone can't tell a bad key, exhausted
    // credits, a rate limit, or a retired model apart in Workers Logs.
    const detail = (await res.text().catch(() => "")).slice(0, 1000)
    console.error(
      `card-ai-analysis: ${openrouterKey ? "OpenRouter" : "Anthropic"}${providerKey.own ? " (caller's own key)" : ""} returned ${res.status}`,
      detail,
    )
    await refund()
    const exhausted = keyExhaustedResponse(providerKey, res.status, detail)
    if (exhausted) return exhausted
    return error(`AI API returned ${res.status}.`, 502)
  }

  const json = (await res.json().catch(() => ({}))) as {
    content?: Array<{ type?: string; text?: string }>
    choices?: Array<{ message?: { content?: string } }>
  }
  let result: string
  if (json.choices?.[0]?.message?.content) {
    result = json.choices[0].message.content
  } else {
    result = (json.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("")
  }
  result = result.trim()
  if (!result) {
    await refund()
    return error("AI API returned an empty response.", 502)
  }

  try {
    await db
      .insert(cardAiAnalyses)
      .values({ cardHash, promptHash, cardTag: tag, result, model: ANTHROPIC_MODEL, userId: session?.user.id ?? null })
      .onConflictDoNothing()
  } catch (e) {
    if (!isMissingTableError(e)) console.error("card-ai-analysis: failed to save analysis", e)
  }

  return NextResponse.json({ result, cached: false })
}
