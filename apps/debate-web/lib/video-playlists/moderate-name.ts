/**
 * @fileoverview LLM gate for making a video playlist public: the name must
 * be school-appropriate. A clean name auto-publishes; a rejected name keeps
 * the playlist private with a clear error. AI outage fails closed (no publish).
 *
 * Uses the same key + `chatUntilAnswered` stack as Online Challenges
 * (`lib/debate-challenges/ai.ts`).
 *
 * @module lib/video-playlists/moderate-name
 */

import { chatUntilAnswered } from "@/lib/ai/free-chat";
import { tryKeysInTurn } from "@/lib/ai/key-fallback";
import { logAIFailure } from "@/lib/ai/write-language-chat";
import {
  OPENROUTER_FREE_MODEL,
  parseOwnKeyHeader,
  sharedProviderKeys,
  type ProviderKey,
} from "@/lib/ai/provider-key";

const ANTHROPIC_MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 80;

/** One model call for a moderation prompt, or `null` when no key answered. */
export type PlaylistNameModerator = (prompt: string) => Promise<string | null>;

export type PlaylistNameModeration =
  | { ok: true }
  | { ok: false; reason: string }
  | { ok: false; unavailable: true; reason: string };

const SYSTEM = `You moderate playlist titles on Debate AI, a school debate video site.
Decide if a playlist name is appropriate to show publicly to students, coaches, and parents.

REJECT names that include: hate or slurs; sexual or pornographic content; severe profanity; harassment or threats; spam, scams, or phishing bait; or anything clearly unsafe for a school audience.
ALLOW ordinary debate jargon, tournament names, team names, seasons, and mild informal tone.

Reply with exactly one line:
PASS
or
FAIL: <short reason for the user, one sentence, no lecture>`;

/** Builds the user prompt for a playlist name. */
export function playlistNameModerationPrompt(name: string): string {
  return `Playlist name to check:\n"""${name}"""`;
}

/**
 * Parses a model reply into pass / fail. Anything that is not a clear PASS is
 * treated as a fail (fail closed on ambiguous output).
 */
export function parsePlaylistNameModeration(reply: string): { ok: true } | { ok: false; reason: string } {
  const text = reply.trim();
  const firstLine = (text.split(/\r?\n/)[0] ?? "").trim();
  if (/^PASS\b/i.test(firstLine) || /^PASS\b/i.test(text)) return { ok: true };
  const fail = firstLine.match(/^FAIL\s*:\s*(.+)$/i) ?? text.match(/^FAIL\s*:\s*(.+)$/im);
  const reason = (fail?.[1] ?? "").trim() || "This playlist name can’t be made public.";
  return { ok: false, reason };
}

/** The moderator for one request: own key first (if any), then shared keys. */
export function playlistNameModerator(request: Request | null): PlaylistNameModerator {
  const own = request ? parseOwnKeyHeader(request) : null;
  const keys: ProviderKey[] = [...(own ? [own] : []), ...sharedProviderKeys()];
  return async (prompt) => {
    if (keys.length === 0) return null;
    const result = await tryKeysInTurn(
      keys,
      (key) =>
        chatUntilAnswered({
          key,
          model: key.provider === "openrouter" ? OPENROUTER_FREE_MODEL : ANTHROPIC_MODEL,
          system: SYSTEM,
          messages: [{ role: "user", content: prompt }],
          maxTokens: MAX_TOKENS,
          temperature: 0,
        }),
      { ownFallsThrough: true },
    );
    if (result.kind !== "reply") {
      if (result.kind === "failed") logAIFailure("[video-playlists] name moderation failed", result.failure);
      else console.error("[video-playlists] name moderation failed:", result.kind);
      return null;
    }
    const text = result.reply.text.trim();
    return text || null;
  };
}

/**
 * Checks whether a playlist name may be published publicly.
 *
 * @param name - Already-normalized display name.
 * @param moderate - Injectable model call (defaults to the request's keys).
 */
export async function moderatePlaylistName(
  name: string,
  moderate: PlaylistNameModerator,
): Promise<PlaylistNameModeration> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, reason: "Enter a name for the playlist before making it public." };
  }
  const reply = await moderate(playlistNameModerationPrompt(trimmed));
  if (!reply) {
    return {
      ok: false,
      unavailable: true,
      reason: "Couldn’t check the playlist name right now. Try again in a moment.",
    };
  }
  return parsePlaylistNameModeration(reply);
}
