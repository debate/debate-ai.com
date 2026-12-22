/**
 * @fileoverview The scheduled sprint sessions cancelled in this browser that
 * the account hasn't confirmed removing yet, kept in `localStorage` so they
 * outlive the tab.
 *
 * Without it, a cancel whose `DELETE` failed (offline, a 5xx, an expired
 * login) was forgotten on reload, and `hooks/useSprintSessionsSync.ts`'s next
 * merge adopted the account's row back. Mirrors `debate-practice-drills`'
 * `state/pendingWordCountDeletes.ts`.
 *
 * Every call reads storage, so two tabs share one list. When storage can't be
 * read or written, the list falls back to memory for this page load. It is
 * sync bookkeeping about this browser, so the storage-key coverage guard lists
 * the key as device-local.
 *
 * @module state/pendingSprintSessionDeletes
 */

/** `localStorage` key holding a JSON array of session ids awaiting an account delete. */
export const PENDING_SPRINT_SESSION_DELETES_KEY = "sprintSessions:pendingAccountDeletes";

/** Most ids kept; past this the oldest are dropped, so a long-offline browser can't grow the entry without bound. */
export const MAX_PENDING_SPRINT_SESSION_DELETES = 500;

// Mirrors the last list read or written; the whole list when storage is out of reach.
let memory: string[] = [];
// Set once a write fails: storage then holds a stale list, so memory wins for the rest of this page load.
let memoryOnly = false;

function parse(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const ids = value.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    return [...new Set(ids)].slice(-MAX_PENDING_SPRINT_SESSION_DELETES);
  } catch {
    return [];
  }
}

function write(ids: string[]): void {
  memory = ids.slice(-MAX_PENDING_SPRINT_SESSION_DELETES);
  if (typeof localStorage === "undefined") return;
  try {
    if (memory.length === 0) localStorage.removeItem(PENDING_SPRINT_SESSION_DELETES_KEY);
    else localStorage.setItem(PENDING_SPRINT_SESSION_DELETES_KEY, JSON.stringify(memory));
  } catch {
    memoryOnly = true;
  }
}

/** Every session id awaiting an account delete, oldest first. */
export function listPendingSprintSessionDeletes(): string[] {
  if (!memoryOnly && typeof localStorage !== "undefined") {
    try {
      memory = parse(localStorage.getItem(PENDING_SPRINT_SESSION_DELETES_KEY));
    } catch {
      // Keep the memory copy.
    }
  }
  return [...memory];
}

/** Remembers that `id` still has to be deleted from the account. */
export function addPendingSprintSessionDelete(id: string): void {
  const ids = listPendingSprintSessionDeletes();
  if (!ids.includes(id)) write([...ids, id]);
}

/** Forgets `id`: the account confirmed the delete, or never had the session. */
export function removePendingSprintSessionDelete(id: string): void {
  const ids = listPendingSprintSessionDeletes();
  if (ids.includes(id)) write(ids.filter((pending) => pending !== id));
}
