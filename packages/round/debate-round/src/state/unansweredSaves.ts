/**
 * @fileoverview Which saves of a flow or round this browser sent to the
 * account without hearing back, as content hashes in localStorage.
 *
 * A save can land with its answer lost: the connection drops, or the page
 * closes first. The account then holds a version this browser has no
 * `updatedAt` for, which looks exactly like one saved on another device. A
 * hash noted here before the request went out tells the two apart, also after
 * a reload (`adoptUnansweredFlowSave`, `createAccountAutoSaver`).
 *
 * Entries need no account id: one only counts when the account's own copy has
 * that same content, which is true or false whoever is signed in.
 *
 * @module state/unansweredSaves
 */

export type AccountItemKind = "flows" | "rounds";

type StoredSaves = Record<AccountItemKind, Record<string, string[]>>;

const STORAGE_KEY = "debate:account-unanswered-saves";
/** Most hashes kept per item; the oldest go first. An offline round tries a new one after every edit. */
export const MAX_UNANSWERED_PER_ITEM = 20;

function readKind(value: unknown): Record<string, string[]> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, string[]> = {};
  for (const [id, hashes] of Object.entries(value)) {
    const valid = Array.isArray(hashes) ? hashes.filter((hash): hash is string => typeof hash === "string") : [];
    if (valid.length > 0) out[id] = valid;
  }
  return out;
}

function read(): StoredSaves {
  if (typeof localStorage === "undefined") return { flows: {}, rounds: {} };
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<StoredSaves> | null;
    return { flows: readKind(parsed?.flows), rounds: readKind(parsed?.rounds) };
  } catch {
    return { flows: {}, rounds: {} };
  }
}

/** Replaces one item's hashes; an empty list removes the item. */
function writeItem(kind: AccountItemKind, id: number, change: (hashes: string[]) => string[]): void {
  if (typeof localStorage === "undefined") return;
  const stored = read();
  const before = stored[kind][String(id)] ?? [];
  const after = change(before);
  if (after.length === 0 && before.length === 0) return;
  if (after.length > 0) stored[kind][String(id)] = after;
  else delete stored[kind][String(id)];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Quota or privacy mode: the saver still remembers it for this session.
  }
}

/** Notes a save about to be sent. Called before the request, so closing the page can't lose it. */
export function noteUnansweredSave(kind: AccountItemKind, id: number, hash: string): void {
  writeItem(kind, id, (hashes) => [...hashes.filter((other) => other !== hash), hash].slice(-MAX_UNANSWERED_PER_ITEM));
}

/** Forgets saves the account answered: the given hashes, or all of the item's when it now has a known version. */
export function forgetUnansweredSaves(kind: AccountItemKind, id: number, answered?: Iterable<string>): void {
  const gone = answered && new Set(answered);
  writeItem(kind, id, (hashes) => (gone ? hashes.filter((hash) => !gone.has(hash)) : []));
}

/** The content hashes of the item's saves that were never answered. */
export function getUnansweredSaves(kind: AccountItemKind, id: number): string[] {
  return read()[kind][String(id)] ?? [];
}

/** Every item with unanswered saves, by id. */
export function listUnansweredSaves(kind: AccountItemKind): Map<number, string[]> {
  return new Map(Object.entries(read()[kind]).map(([id, hashes]) => [Number(id), hashes]));
}

/** Forgets every unanswered save. */
export function resetUnansweredSaves(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}
