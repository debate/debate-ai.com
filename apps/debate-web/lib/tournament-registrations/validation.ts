/**
 * @fileoverview Wire validation for Debate AI site-side tournament
 * registrations (`POST /api/tournament-registrations`).
 *
 * @module lib/tournament-registrations/validation
 */

export type TournamentSource = "hosted" | "tabroom";

export interface RegisterTournamentInput {
  tournId: number;
  tournName: string;
  tournSource: TournamentSource;
  school: string;
  note: string;
}

const MAX_NAME = 200;
const MAX_SCHOOL = 200;
const MAX_NOTE = 2000;

function trimString(value: unknown, max: number): string {
  if (value == null) return "";
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function parseTournId(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function parseSource(value: unknown): TournamentSource {
  return value === "hosted" ? "hosted" : "tabroom";
}

/** Parses a registration POST body. */
export function parseRegisterBody(payload: unknown): { ok: true; value: RegisterTournamentInput } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Expected a JSON object." };
  }
  const body = payload as Record<string, unknown>;
  const tournId = parseTournId(body.tournId);
  if (tournId == null) return { ok: false, error: "tournId must be a positive integer." };

  return {
    ok: true,
    value: {
      tournId,
      tournName: trimString(body.tournName, MAX_NAME) || `Tournament ${tournId}`,
      tournSource: parseSource(body.tournSource),
      school: trimString(body.school, MAX_SCHOOL),
      note: trimString(body.note, MAX_NOTE),
    },
  };
}
