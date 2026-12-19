/**
 * @fileoverview The registered tournament team name stored on
 * `user_settings.registered_team_name` (Settings → Debate Account → Pairing
 * invites). The pairing watcher matches this string against published
 * pairings; a blank value turns the watcher off for that account.
 */

export const MAX_REGISTERED_TEAM_NAME = 160;

export type RegisteredTeamNamePatch = {
  valid: { registeredTeamName?: string | null };
  errors: string[];
};

/** Fold a team or entry label for comparison: trim, collapse space, lowercase. */
export function foldTeamName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Validates a PUT body field. Absent means "leave unchanged"; `null` or `""`
 * clears it; a string is trimmed and capped.
 */
export function normalizeRegisteredTeamNamePatch(body: unknown): RegisteredTeamNamePatch {
  if (!body || typeof body !== "object" || !("registeredTeamName" in body)) {
    return { valid: {}, errors: [] };
  }
  const raw = (body as { registeredTeamName?: unknown }).registeredTeamName;
  if (raw === null) return { valid: { registeredTeamName: null }, errors: [] };
  if (typeof raw !== "string") {
    return {
      valid: {},
      errors: [`"registeredTeamName" must be a string of at most ${MAX_REGISTERED_TEAM_NAME} characters, or null.`],
    };
  }
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length > MAX_REGISTERED_TEAM_NAME) {
    return {
      valid: {},
      errors: [`"registeredTeamName" must be a string of at most ${MAX_REGISTERED_TEAM_NAME} characters, or null.`],
    };
  }
  return { valid: { registeredTeamName: trimmed.length === 0 ? null : trimmed }, errors: [] };
}

/** Stored column value as GET returns it: the name, or `null` when unset. */
export function parseRegisteredTeamName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  return trimmed.length === 0 ? null : trimmed;
}
