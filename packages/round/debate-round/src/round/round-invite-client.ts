/**
 * @fileoverview Network call for Create New Round invites — a user request:
 * "this should be linked and have autocomplete of registered user.
 * otherwise send an email to that person invited with an invite to join a
 * round" (see TODO.md's "Create New Round — registered-user autocomplete +
 * invite notifications" Completed entry). `useRoundEditorForm.ts` calls
 * `sendRoundInvites` right after a new round is created, passing every
 * non-empty debater/judge/spectator email; `apps/debate-ai.com`'s
 * `/api/rounds/invite` resolves each one to either an in-app notification
 * (registered user) or an email invite (everyone else).
 *
 * Kept separate from `useRoundEditorForm.ts` so the fetch/error-shape logic
 * is unit-testable without mounting the form, mirroring
 * `round/round-pairings-client.ts`'s split. Never throws — a failed invite
 * dispatch shouldn't block or roll back the round, which is already created
 * locally either way — callers get the reason instead, which
 * `describeInviteFailure` words for the host.
 *
 * @module round/round-invite-client
 */

export interface RoundInviteResult {
  notified: string[];
  emailed: string[];
  /** Not invited, and asking again won't change it (opted out of these emails, or no email provider). */
  skipped: string[];
  /** Not invited because storing or sending it failed; asking again may work. */
  failed: string[];
}

/**
 * Why no invite was confirmed: `signed-out` (401), `busy` (503, nobody was
 * invited), `no-answer` (offline, or the answer was lost, so some may have
 * gone out) or `failed` (any other refusal).
 */
export type RoundInviteFailure = "signed-out" | "busy" | "no-answer" | "failed";

export type RoundInviteOutcome =
  | ({ ok: true } & RoundInviteResult)
  | { ok: false; reason: RoundInviteFailure };

/** What to tell the host when a whole invite request failed. */
export function describeInviteFailure(reason: RoundInviteFailure): string {
  switch (reason) {
    case "signed-out":
      return "Invites weren't sent. Sign in to invite people to this round.";
    case "busy":
      return "Invites weren't sent: the server is busy. Try again in a few seconds.";
    case "no-answer":
      return "No answer from the server, so invites may not have been sent. Check your connection.";
    default:
      return "Invites weren't sent: something went wrong on the server.";
  }
}

export interface RoundInviteRequest {
  emails: string[];
  tournamentName: string;
  roundLevel: string;
  slug: string | null;
}

/**
 * Diffs an edited round's debater/judge/spectator emails against the same
 * round's emails before the edit, returning only the ones newly added —
 * so saving an edit to an already-created round invites just-added judges/
 * spectators/debaters without re-notifying everyone already on the round
 * (see `packages/platform/debate-help-docs/content/docs/features/round-invites-and-notifications.mdx`'s Known gaps:
 * "Only round creation sends invites").
 *
 * Comparison is case-insensitive and blank entries are ignored; the
 * returned list is deduped and preserves each email's first-seen casing
 * from `nextEmails`.
 */
export function computeAddedInviteEmails(
  previousEmails: string[],
  nextEmails: string[],
): string[] {
  const previousSet = new Set(
    previousEmails
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );

  const seen = new Set<string>();
  const added: string[] = [];
  for (const email of nextEmails) {
    const trimmed = email.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (!previousSet.has(key)) added.push(trimmed);
  }
  return added;
}

const emailList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/**
 * Posts a Create New Round invite request. Never throws — the caller already
 * created the round locally, so an invite failure is reported, not fatal.
 */
export async function sendRoundInvites(
  request: RoundInviteRequest,
  endpoint = "/api/rounds/invite",
): Promise<RoundInviteOutcome> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    if (!res.ok) {
      return { ok: false, reason: res.status === 401 ? "signed-out" : res.status === 503 ? "busy" : "failed" };
    }
    const data = (await res.json()) as Partial<Record<keyof RoundInviteResult, unknown>>;
    return {
      ok: true,
      notified: emailList(data.notified),
      emailed: emailList(data.emailed),
      skipped: emailList(data.skipped),
      failed: emailList(data.failed),
    };
  } catch (error) {
    console.error("Unable to send round invites:", error);
    return { ok: false, reason: "no-answer" };
  }
}
