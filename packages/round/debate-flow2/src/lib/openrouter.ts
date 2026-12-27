/**
 * @fileoverview The judge's own OpenRouter connection for flow2's optional AI
 * round summary: OAuth PKCE sign-in (or a pasted key), the key kept only in
 * this browser, and one chat call on `openrouter/free`.
 *
 * @module debate-flow2/lib/openrouter
 */

/** Every OpenRouter call in this app uses the free router (project rule). */
export const OPENROUTER_FREE_MODEL = "openrouter/free"

/** localStorage key for the judge's OpenRouter key. */
export const OPENROUTER_KEY_STORAGE = "debate-ai:flow2:openrouter-key"
/** sessionStorage key for the PKCE verifier while OpenRouter's sign-in page is open. */
export const PKCE_VERIFIER_STORAGE = "debate-ai:flow2:openrouter-verifier"

const AUTH_URL = "https://openrouter.ai/auth"
const KEY_EXCHANGE_URL = "https://openrouter.ai/api/v1/auth/keys"
const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"

function base64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** A random PKCE code verifier (43+ URL-safe chars). */
export function createVerifier(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return base64Url(bytes)
}

/** The S256 challenge for `verifier`. */
export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

/** OpenRouter's sign-in page, which sends the judge back to `callbackUrl` with `?code=`. */
export function authorizeUrl(callbackUrl: string, challenge: string): string {
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: challenge,
    code_challenge_method: "S256",
  })
  return `${AUTH_URL}?${params.toString()}`
}

/** Trades the sign-in `code` for a key on the judge's account. */
export async function exchangeCode(code: string, verifier: string, fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(KEY_EXCHANGE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
  })
  if (!res.ok) throw new Error(`OpenRouter sign-in failed (${res.status}). Try connecting again.`)
  const data = (await res.json()) as { key?: unknown }
  if (typeof data.key !== "string" || !data.key) throw new Error("OpenRouter didn't send a key. Try connecting again.")
  return data.key
}

/** The prompt sent for a round summary. */
export function summaryPrompt(flowText: string, topic: string, decision: string): string {
  return [
    "You are helping a new (lay) Public Forum debate judge write feedback.",
    `Resolution: ${topic || "(not given)"}`,
    `The judge's decision and reasons:\n${decision}`,
    "The judge's flow (one argument per block, speech by speech):",
    flowText || "(the flow is empty)",
    "",
    "Write three short sections in plain words, no jargon, kind but honest:",
    "1. Reason for decision: 2-4 sentences explaining the judge's vote from the flow. Don't change the vote.",
    "2. Feedback for Pro: two things that worked and one thing to improve.",
    "3. Feedback for Con: two things that worked and one thing to improve.",
  ].join("\n")
}

/** Asks OpenRouter (free router, judge's key) for the round summary text. */
export async function requestSummary(
  key: string,
  prompt: string,
  options: { fetcher?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string> {
  const fetcher = options.fetcher ?? fetch
  const res = await fetcher(CHAT_URL, {
    method: "POST",
    signal: options.signal,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-Title": "debate-ai flow2",
    },
    body: JSON.stringify({ model: OPENROUTER_FREE_MODEL, messages: [{ role: "user", content: prompt }] }),
  })
  if (res.status === 401 || res.status === 403) throw new Error("OpenRouter didn't accept your key. Connect again.")
  if (!res.ok) throw new Error(`OpenRouter is busy (${res.status}). Try again in a minute.`)
  const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
  const text = data.choices?.[0]?.message?.content
  if (typeof text !== "string" || !text.trim()) throw new Error("OpenRouter sent an empty reply. Try again.")
  return text.trim()
}
