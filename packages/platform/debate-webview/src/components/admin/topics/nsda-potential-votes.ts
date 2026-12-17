/**
 * @fileoverview Admin-only thumbs on NSDA potential topics. Stored in
 * localStorage (same pattern as other admin panel cursors) — no D1 table.
 */

export type NsdaPotentialVote = "up" | "down";

const STORAGE_KEY = "debate-ai.admin.nsda-potential-votes";

export function readNsdaPotentialVotes(): Record<string, NsdaPotentialVote> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, NsdaPotentialVote> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value === "up" || value === "down") out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeNsdaPotentialVotes(votes: Record<string, NsdaPotentialVote>): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(votes));
}

/** Toggle up/down; clicking the active vote clears it. */
export function setNsdaPotentialVote(
  votes: Record<string, NsdaPotentialVote>,
  id: string,
  next: NsdaPotentialVote,
): Record<string, NsdaPotentialVote> {
  const out = { ...votes };
  if (out[id] === next) delete out[id];
  else out[id] = next;
  return out;
}
