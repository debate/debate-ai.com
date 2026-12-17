/**
 * @fileoverview The network half of Decider's second opinion on the
 * Alternatives view — see `speech-decider.ts` for the payload and the route.
 *
 * Decider is an extra: this never throws. Any failure (signed out, Decider
 * unreachable or out of balance, a reply it cannot read) is `null`, and the
 * page keeps the numbers it already has.
 * @module lib/speech-decider-client
 */

import type { DeciderRedoInput, DeciderRedoJudgement, DeciderRedoReply } from "./speech-decider";

export interface RequestDeciderRedoOptions {
  endpoint?: string;
  signal?: AbortSignal;
}

export async function requestDeciderRedoJudgement(
  input: DeciderRedoInput,
  { endpoint = "/api/speech-decider", signal }: RequestDeciderRedoOptions = {},
): Promise<DeciderRedoJudgement | null> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    if (!res.ok) return null;
    const reply = (await res.json()) as Partial<DeciderRedoReply> | null;
    return reply?.available === true && reply.judgement ? reply.judgement : null;
  } catch {
    return null;
  }
}
