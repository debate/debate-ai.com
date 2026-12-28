import { formatFlowForAi } from "./model";
import type { AiFeedbackResult, RoundData, Side } from "./types";

export const SESSION_KEY_OR_API_KEY = "flow2-openrouter-key";
export const SESSION_KEY_OR_VERIFIER = "flow2-openrouter-verifier";
export const SESSION_KEY_OR_STATE = "flow2-openrouter-state";

const OPENROUTER_AUTH_URL = "https://openrouter.ai/auth";
const OPENROUTER_KEYS_URL = "https://openrouter.ai/api/v1/auth/keys";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_OPENROUTER_MODEL = "openai/gpt-4o-mini";

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getStoredOpenRouterKey(): string | null {
  const ss = getSessionStorage();
  if (!ss) return null;
  try {
    return ss.getItem(SESSION_KEY_OR_API_KEY);
  } catch {
    return null;
  }
}

export function clearOpenRouterKey(): void {
  const ss = getSessionStorage();
  if (!ss) return;
  try {
    ss.removeItem(SESSION_KEY_OR_API_KEY);
    ss.removeItem(SESSION_KEY_OR_VERIFIER);
    ss.removeItem(SESSION_KEY_OR_STATE);
  } catch {
    // ignore
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomBase64Url(lengthBytes: number): string {
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") {
    throw new Error("browser refused to generate random values");
  }
  const buf = new Uint8Array(lengthBytes);
  crypto.getRandomValues(buf);
  return base64UrlEncode(buf);
}

async function sha256Base64Url(input: string): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("browser refused SHA-256");
  }
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(hash));
}

export async function startOpenRouterOAuth(): Promise<void> {
  const ss = getSessionStorage();
  if (!ss) throw new Error("this browser blocked session storage");
  if (typeof window === "undefined") throw new Error("page URL unavailable");

  const verifier = randomBase64Url(32);
  const state = randomBase64Url(16);
  const challenge = await sha256Base64Url(verifier);

  ss.setItem(SESSION_KEY_OR_VERIFIER, verifier);
  ss.setItem(SESSION_KEY_OR_STATE, state);

  const callbackUrl = `${window.location.origin}${window.location.pathname}`;
  const authUrl =
    `${OPENROUTER_AUTH_URL}?callback_url=${encodeURIComponent(callbackUrl)}` +
    `&code_challenge=${encodeURIComponent(challenge)}` +
    `&code_challenge_method=S256` +
    `&state=${encodeURIComponent(state)}` +
    `&key_label=${encodeURIComponent("flow2")}`;

  window.location.assign(authUrl);
}

/**
 * Completes an OpenRouter PKCE callback if `?code=` is present in the URL.
 * Returns `{ status, key }` if a callback was processed, or `null` otherwise.
 */
export async function completeOpenRouterCallback(): Promise<{
  connected: boolean;
  message: string;
  key?: string;
} | null> {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  if (!code) return null;

  const returnedState = params.get("state");
  const cleanUrl = `${window.location.pathname}${window.location.hash}`;
  try {
    window.history.replaceState({}, "", cleanUrl);
  } catch {
    // ignore
  }

  const ss = getSessionStorage();
  if (!ss) {
    return { connected: false, message: "this browser blocked session storage" };
  }

  const verifier = ss.getItem(SESSION_KEY_OR_VERIFIER);
  const expectedState = ss.getItem(SESSION_KEY_OR_STATE);
  ss.removeItem(SESSION_KEY_OR_VERIFIER);
  ss.removeItem(SESSION_KEY_OR_STATE);

  if (!verifier || !expectedState) {
    return { connected: false, message: "sign-in attempt expired — try connecting again." };
  }
  if (returnedState && returnedState !== expectedState) {
    return {
      connected: false,
      message: "OpenRouter sign-in didn't match the attempt started here — try connecting again.",
    };
  }

  try {
    const res = await fetch(OPENROUTER_KEYS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        code_verifier: verifier,
        code_challenge_method: "S256",
      }),
    });
    if (!res.ok) {
      return {
        connected: false,
        message: `OpenRouter said no (HTTP ${res.status}) — try again`,
      };
    }
    const data = (await res.json()) as { key?: string };
    if (!data?.key) {
      return { connected: false, message: "OpenRouter didn't return a key — try connecting again." };
    }
    ss.setItem(SESSION_KEY_OR_API_KEY, data.key);
    return {
      connected: true,
      key: data.key,
      message: "✓ Connected to OpenRouter — the AI summary button is ready in section 3.",
    };
  } catch {
    return {
      connected: false,
      message: "OpenRouter sent an unreadable reply — try connecting again.",
    };
  }
}

export function buildRfdPrompt(flowTranscript: string): string {
  return [
    "You're an experienced high school Public Forum debate judge. Draft the Reason for Decision for this round: the short justification the judge records for the ballot, instead of feedback addressed to either team.",
    "Write in the judge's voice, in plain words a debater can learn from. Name the winner if the notes record one, and say why: which arguments were dropped or weakly answered, which were extended, and who weighed better in the closing speeches. Ground every claim in the flow and notes below — invent nothing, and do not contradict a decision already recorded. Avoid mdashes and other LLM tell tale signs.",
    "Keep it to a few sentences in a single paragraph, ready to paste into the Reason for Decision box on the ballot. No headings, no bullet lists.",
    "",
    flowTranscript,
  ].join("\n");
}

export function buildTeamFeedbackPrompt(side: Side, flowTranscript: string): string {
  return [
    `You're an experienced high school Public Forum debate judge. Give helpful, constructive feedback to the ${side} team based on the flow and judge's notes below.`,
    "Speak directly to the debaters as you would after the round. Focus on the exchanges that mattered most. Explain what worked, how they handled their opponents' arguments, and what they could have done differently to be more persuasive. Avoid obvious LLM tell tale signs like mdashes and the like.",
    "Use only what's in the notes. Follow the speech labels, not the sheet, to tell who said what. Respect the judge's decision if one is recorded.",
    "",
    flowTranscript,
  ].join("\n");
}

async function callOpenRouter(
  apiKey: string,
  prompt: string,
  model: string = DEFAULT_OPENROUTER_MODEL,
  timeoutMs = 45000,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(OPENROUTER_CHAT_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Openrouter-Title": "flow2",
        "HTTP-Referer":
          typeof window !== "undefined" ? window.location.origin : "https://debate-ai.com",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenRouter said no (HTTP ${res.status}) — try again`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (data.error?.message) {
      throw new Error(`OpenRouter: ${data.error.message}`);
    }
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error("OpenRouter returned empty feedback — try again.");
    }
    return text;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("OpenRouter took too long — request timed out, try again");
    }
    if (err instanceof Error) throw err;
    throw new Error("couldn't reach OpenRouter — check your connection");
  } finally {
    clearTimeout(timer);
  }
}

export async function requestRoundAiFeedback(
  apiKey: string,
  round: RoundData,
): Promise<AiFeedbackResult> {
  const transcript = formatFlowForAi(round);
  const [rfd, proFeedback, conFeedback] = await Promise.all([
    callOpenRouter(apiKey, buildRfdPrompt(transcript)),
    callOpenRouter(apiKey, buildTeamFeedbackPrompt("Pro", transcript)),
    callOpenRouter(apiKey, buildTeamFeedbackPrompt("Con", transcript)),
  ]);
  return { rfd, proFeedback, conFeedback };
}
