/**
 * Quick Cards store — a reactive, persistent, cross-window library of
 * reusable rich-text snippets ("quick cards"). See
 * `reference-docs/SPEC-quick-cards.md`.
 *
 * Two backends, same surface (mirrors `dropzone-store.ts`, but this
 * library PERSISTS across sessions):
 *   - **Electron**: the canonical list lives in main, persisted to
 *     `{userData}/quick-cards.json`. Mutations flow through IPC;
 *     `quick-cards:changed` broadcasts keep every window's cache in
 *     sync. Survives app restarts (disk) and renderer reloads (main
 *     stays alive).
 *   - **Web**: the list lives in IndexedDB (large disk-fraction quota — a card
 *     library grows unbounded, past localStorage's ~5 MB) with a
 *     BroadcastChannel that live-syncs other same-origin tabs. Migrated once
 *     from the old `localStorage` backend on first load.
 *
 * The card DEFINITION is the durable, shareable unit; per-user
 * scheduling/retrieval state isn't part of a quick card. Content is a
 * serialized ProseMirror `Slice` (`Slice.toJSON()`), stored opaquely —
 * only the insert path parses it.
 *
 * Account sync (web only, closes the same standing "docs" gap
 * `speech-send-log.ts` closed): on `init()`, a best-effort merge against
 * `/api/quick-cards` (`saved_quick_cards` in `apps/debate-ai.com`'s D1
 * schema) adopts any remote card missing locally and best-effort pushes any
 * local-only card up — mirrors `useCoachMaterialsSync`'s "fills gaps, never
 * resolves conflicts" merge rule. Every subsequent web-branch mutation
 * (`upsert`/`importMany`/`remove`/`clear`) mirrors itself to the account
 * when signed in (`remoteAvailable`); a failed remote call never blocks or
 * rolls back the local change, which is already the source of truth for
 * this browser. Electron keeps its existing main-process-file backend
 * untouched — this sync layer only runs in the web branch.
 *
 * A per-record push (`pushToAccount`, below) can also hit a stale-write
 * conflict (`hasQuickCardSaveConflict`) when another device already saved a
 * newer edit of the same card: the account rejects the write (409) instead
 * of silently losing that newer edit, and this browser adopts the returned
 * newer version into its own local library rather than leaving the two out
 * of sync.
 */

import { getElectronHost } from './host/index.js';
import { WebSharedStore } from './web-shared-store.js';
import {
  clearSavedQuickCardsFromAccount,
  deleteSavedQuickCardFromAccount,
  listSavedQuickCards,
  saveQuickCardToAccount,
} from './quick-cards-client.js';

export interface QuickCard {
  /** UUID minted at creation — stable identity. */
  id: string;
  /** Shortcut/label (default: the smallest enclosing heading text). */
  name: string;
  /** Organizing tags (display casing; may be empty). */
  tags: string[];
  /** `Slice.toJSON()` of the captured content. */
  contentJson: unknown;
  /** The user's own note about the card (Manage Quick Cards). Not part
   *  of what is inserted, and not searched. */
  note?: string;
  /** A quick card FROM A FILE: instead of holding its own content, the
   *  card points at a header in a file, and inserting it inserts
   *  whatever is under that header NOW (quick-card-link.ts). The card
   *  is then a name and tags for a block you keep editing in its file.
   *  `contentJson` is the last copy read — what search and the manager
   *  show, and the fallback when the file cannot be read. */
  link?: QuickCardLink;
  // ── Denormalized search keys (rebuilt whenever name/tags/content
  //    change). Kept on the record so the matcher never has to walk
  //    the slice JSON per keystroke. ──
  nameLower: string;
  tagsLower: string[];
  textLower: string;
  /** Filename of the doc it was captured from at creation; '' if the
   *  source was unsaved. Provenance, not a live link. */
  sourceName: string;
  /** Epoch ms. */
  createdAt: number;
  updatedAt: number;
}

/** Longest note kept on a quick card. */
export const QUICK_CARD_NOTE_MAX_LENGTH = 4000;
/** A note as stored: trailing whitespace dropped, capped (the same rule
 *  as a note on a received item). */
export function cleanQuickCardNote(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+$/, '').slice(0, QUICK_CARD_NOTE_MAX_LENGTH) : '';
}

/** Where a quick card from a file gets its content. */
export interface QuickCardLink {
  /** The file's absolute path. */
  path: string;
  /** The file's name, for display. */
  fileName: string;
  /** The header's stable id in the file (.cmir; a raw Word file's ids
   *  change on every read, so those are found by text and type). */
  headingId: string;
  /** The header's own text when the link was made (the fallback way to
   *  find it, and what the manager shows). */
  headingText: string;
  /** Its kind: pocket / hat / block / tag / analytic. */
  headingType: string;
  /** The file as it was when `contentJson` was last read from it: its
   *  last-edited time and size, and when the read happened. While the
   *  file still has this time and size the stored copy IS the file's
   *  content and is used as-is; any difference means read the file
   *  first (quick-card-link.ts `storedCopyIsCurrent`). Absent = never
   *  trust the copy. */
  fileStamp?: { mtimeMs: number; size: number; readAt: number };
}

type Listener = (cards: QuickCard[]) => void;

const STORAGE_KEY = 'pmd-quick-cards';

/** Canonical tag form for matching / equality (display keeps original
 *  casing). */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

/** Order-independent equality key for a set of normalized tags — used
 *  by the duplicate-name check (a name may repeat only if its tag-set
 *  differs). JSON-encodes the sorted set so distinct tag-sets can't collide:
 *  a plain separator would, because normalized tags keep their internal spaces
 *  (e.g. `["a b"]` and `["a", "b"]` must stay distinct). */
export function tagSetKey(tagsLower: string[]): string {
  return JSON.stringify([...new Set(tagsLower)].sort());
}

/** Distinct tags across a card list (display casing kept from first
 *  occurrence), sorted for stable suggestion order. */
export function distinctTags(cards: QuickCard[]): string[] {
  const seen = new Map<string, string>(); // normalized -> display
  for (const c of cards) {
    for (const t of c.tags) {
      const n = normalizeTag(t);
      if (n && !seen.has(n)) seen.set(n, t);
    }
  }
  return [...seen.values()].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()),
  );
}

/** Find an existing card with the same name AND identical tag-set —
 *  the duplicate the (name, tag-set) uniqueness rule forbids.
 *  `excludeId` skips a card being edited in place. */
export function findDuplicate(
  cards: QuickCard[],
  name: string,
  tags: string[],
  excludeId?: string,
): QuickCard | undefined {
  const nameLower = name.trim().toLowerCase();
  const key = tagSetKey(tags.map(normalizeTag));
  return cards.find(
    (c) =>
      c.id !== excludeId &&
      c.nameLower === nameLower &&
      tagSetKey(c.tagsLower) === key,
  );
}

/** Assemble a QuickCard, computing denormalized search keys +
 *  timestamps. Pass `id` + `createdAt` to update a card in place
 *  (manage edit); omit them for a brand-new card. */
export function buildQuickCard(input: {
  id?: string;
  name: string;
  tags: string[];
  contentJson: unknown;
  /** Plain-text of the content (for the search key). */
  plainText: string;
  sourceName: string;
  createdAt?: number;
  /** The user's note; blank means none. */
  note?: string;
  /** For a quick card from a file. */
  link?: QuickCardLink;
}): QuickCard {
  const now = Date.now();
  // De-dup tags by normalized form, keeping first display casing.
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const t of input.tags) {
    const n = normalizeTag(t);
    if (n && !seen.has(n)) {
      seen.add(n);
      tags.push(t.trim());
    }
  }
  const name = input.name.trim();
  const note = cleanQuickCardNote(input.note);
  return {
    ...(note ? { note } : {}),
    ...(input.link ? { link: { ...input.link } } : {}),
    id: input.id ?? crypto.randomUUID(),
    name,
    tags,
    contentJson: input.contentJson,
    nameLower: name.toLowerCase(),
    tagsLower: tags.map(normalizeTag),
    textLower: input.plainText.toLowerCase(),
    sourceName: input.sourceName,
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  };
}

/** Exported (not just the `quickCardsStore` singleton below) so tests can construct isolated instances instead of sharing one module-level singleton's state. */
export class QuickCardsStore {
  private cards: QuickCard[] = [];
  private listeners: Set<Listener> = new Set();
  private hostUnsubscribe: (() => void) | null = null;
  private initialized = false;
  private remoteAvailable = false;

  /** The first `init()`'s promise, which `ready()` hands to later callers. */
  private initPromise: Promise<void> | null = null;

  /** Eagerly load from whichever backend is active. Idempotent.
   *  Call once during renderer boot — every surface (add / search /
   *  manage / home) reads through this single cache. */
  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.load();
    return this.initPromise;
  }

  /** Resolves once the first load — and, on the web, the account merge —
   *  has finished, starting it if nothing has yet. A deep link to one card
   *  (`?quickCard=`) waits on this so a card that only arrives with the
   *  merge is still found. */
  ready(): Promise<void> {
    return this.init();
  }

  private async load(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const electron = getElectronHost();
    if (electron) {
      try {
        this.cards = await electron.quickCardsList();
      } catch {
        this.cards = [];
      }
      this.hostUnsubscribe = electron.onQuickCardsChanged((cards) => {
        this.cards = cards;
        this.fire();
      });
    } else {
      this.cards = await loadWebCards();
      webLibrary.onExternalChange(async () => {
        this.cards = sanitizeCards(await webLibrary.load());
        this.fire();
      });
      await this.mergeRemote();
    }
    this.fire();
  }

  /** Web-only best-effort merge with this account's synced library — see
   *  the module doc's "Account sync" section. No-op (`remoteAvailable`
   *  stays `false`) when signed out or the request fails. */
  private async mergeRemote(): Promise<void> {
    const remote = await listSavedQuickCards().catch(() => null);
    if (!remote) return;
    this.remoteAvailable = true;

    const localIds = new Set(this.cards.map((c) => c.id));
    const missingLocally = remote.filter((c) => !localIds.has(c.id));
    if (missingLocally.length > 0) {
      this.cards = [...this.cards, ...missingLocally];
      void webLibrary.save(this.cards);
    }

    const remoteIds = new Set(remote.map((c) => c.id));
    for (const local of this.cards) {
      if (!remoteIds.has(local.id)) {
        void this.pushToAccount(local).catch(() => {
          // Best-effort — this card stays local-only until a later
          // successful sync (e.g. the next mutation or app load).
        });
      }
    }
  }

  /** Pushes a card to the account; on a stale-write conflict (409 — the
   *  account already has a newer edit of this card from another device),
   *  adopts that newer version into the local store instead of silently
   *  losing it, extending `mergeRemote`'s "remote can fill gaps" rule to
   *  "remote wins when it's genuinely newer." Otherwise best-effort: a
   *  failed push (network error, any other failure) never blocks or rolls
   *  back the local change the caller already applied. */
  private async pushToAccount(card: QuickCard): Promise<void> {
    const result = await saveQuickCardToAccount(card);
    if (result.conflict) {
      this.cards = [...this.cards.filter((c) => c.id !== result.current.id), result.current];
      void webLibrary.save(this.cards);
      this.fire();
    }
  }

  /** Whether this browser is signed in and syncing the quick-card library to the account (web only — always `false` under Electron). */
  isSynced(): boolean {
    return this.remoteAvailable;
  }

  /** Snapshot of the full library (unfiltered, unsorted — insertion
   *  order on web; main's order on Electron). Consumers sort/scope. */
  list(): QuickCard[] {
    return this.cards;
  }

  byId(id: string): QuickCard | undefined {
    return this.cards.find((c) => c.id === id);
  }

  /** Add-or-replace by id. Used by both Add (new card) and the manage
   *  surface's edit (existing card). */
  async upsert(card: QuickCard): Promise<void> {
    this.cards = [...this.cards.filter((c) => c.id !== card.id), card];
    const electron = getElectronHost();
    if (electron) {
      await electron.quickCardsUpsert(card);
    } else {
      await this.webMutate((cur) => [...cur.filter((c) => c.id !== card.id), card]);
      if (this.remoteAvailable) {
        void this.pushToAccount(card).catch(() => {
          // Best-effort — already saved locally above.
        });
      }
    }
    this.fire();
  }

  /** Web write: read-apply-write under a Web Lock, so two tabs mutating
   *  back to back can't clobber each other's whole-library writes (the
   *  BroadcastChannel resync alone left a millisecond race, audit 15).
   *  The in-memory list adopts the merged result. */
  private async webMutate(apply: (current: QuickCard[]) => QuickCard[]): Promise<void> {
    const run = async (): Promise<void> => {
      const current = sanitizeCards(await webLibrary.load());
      this.cards = apply(current);
      await webLibrary.save(this.cards);
    };
    if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
      await navigator.locks.request('pmd-quick-cards', run);
    } else {
      await run();
    }
  }

  /** Bulk add-or-replace (import). One write / one broadcast. */
  async importMany(cards: QuickCard[]): Promise<void> {
    const incoming = new Map(cards.map((c) => [c.id, c]));
    this.cards = [...this.cards.filter((c) => !incoming.has(c.id)), ...cards];
    const electron = getElectronHost();
    if (electron) {
      await electron.quickCardsBulkUpsert(cards);
    } else {
      await this.webMutate((cur) => [...cur.filter((c) => !incoming.has(c.id)), ...cards]);
      if (this.remoteAvailable) {
        for (const card of cards) {
          void this.pushToAccount(card).catch(() => {
            // Best-effort, same as upsert above.
          });
        }
      }
    }
    this.fire();
  }

  async remove(id: string): Promise<void> {
    this.cards = this.cards.filter((c) => c.id !== id);
    const electron = getElectronHost();
    if (electron) {
      await electron.quickCardsRemove(id);
    } else {
      await this.webMutate((cur) => cur.filter((c) => c.id !== id));
      if (this.remoteAvailable) {
        void deleteSavedQuickCardFromAccount(id).catch(() => {
          // Best-effort — the card is already gone locally either way.
        });
      }
    }
    this.fire();
  }

  async clear(): Promise<void> {
    this.cards = [];
    const electron = getElectronHost();
    if (electron) {
      await electron.quickCardsClear();
    } else {
      await this.webMutate(() => []);
      if (this.remoteAvailable) {
        void clearSavedQuickCardsFromAccount().catch(() => {
          // Best-effort, same as remove above.
        });
      }
    }
    this.fire();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private fire(): void {
    const snapshot = this.cards;
    for (const fn of this.listeners) fn(snapshot);
  }
}

const webLibrary = new WebSharedStore<QuickCard[]>(
  'quick-cards',
  'pmd-quick-cards-channel',
  'quick-cards library',
);

/** Hard cap on a single card's JSON size when synced to an account —
 *  generous for a rich-text snippet, well short of D1's row-size limits. */
export const MAX_SAVED_QUICK_CARD_BYTES = 500_000;

function sanitizeCards(raw: QuickCard[] | null): QuickCard[] {
  return Array.isArray(raw) ? raw.filter(isValidQuickCardRecord) : [];
}

/** Web load: IndexedDB, migrating once from the old localStorage backend while
 *  IndexedDB is still empty, so existing libraries carry over on the upgrade. */
async function loadWebCards(): Promise<QuickCard[]> {
  const stored = sanitizeCards(await webLibrary.load());
  if (stored.length > 0) return stored;
  // Migrate from localStorage ONCE. Without the marker an emptied library
  // (every card deleted) looked like "never migrated" and the old cards
  // came back on the next load (audit item 28).
  if (legacyMigrated()) return [];
  const legacy = readLegacyLocalCards();
  if (legacy.length > 0) {
    void webLibrary.save(legacy); // persist into IndexedDB from here on
    // localStorage is left intact as a safe fallback.
  }
  markLegacyMigrated();
  return legacy;
}

const MIGRATED_KEY = `${STORAGE_KEY}:migrated-to-idb`;
function legacyMigrated(): boolean {
  try { return localStorage.getItem(MIGRATED_KEY) === '1'; } catch { return false; }
}
function markLegacyMigrated(): void {
  try { localStorage.setItem(MIGRATED_KEY, '1'); } catch { /* storage unavailable: re-check next load */ }
}

/** Legacy localStorage backend — read only for migration, never written. */
function readLegacyLocalCards(): QuickCard[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidQuickCardRecord) : [];
  } catch {
    return [];
  }
}

/**
 * Optimistic-concurrency check for `PUT /api/quick-cards/[cardId]`: is an
 * incoming background sync about to clobber a genuinely newer edit made
 * from another signed-in device? Compares each side's own `updatedAt`
 * (already carried on every `QuickCard`) rather than requiring a separate
 * baseline/force round-trip like `savedFlows.ts#hasFlowSaveConflict` —
 * quick-card sync is an automatic per-mutation push (see the module doc's
 * "Account sync" section), not an explicit save action with a "last loaded
 * version" for the caller to track.
 */
export function hasQuickCardSaveConflict(current: QuickCard, incoming: QuickCard): boolean {
  return current.updatedAt > incoming.updatedAt;
}

/**
 * Structural guard for an untrusted value claiming to be a `QuickCard` —
 * tolerates malformed persisted entries locally, and doubles as the
 * `/api/quick-cards` account-sync routes' request-body validator, mirroring
 * `speech-send-log.ts#isValidSpeechSendLogEntry`'s convention.
 */
export function isValidQuickCardRecord(e: unknown): e is QuickCard {
  if (!e || typeof e !== 'object') return false;
  const c = e as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    Array.isArray(c.tags) &&
    typeof c.nameLower === 'string' &&
    Array.isArray(c.tagsLower) &&
    typeof c.textLower === 'string' &&
    typeof c.sourceName === 'string' &&
    typeof c.createdAt === 'number' &&
    typeof c.updatedAt === 'number'
  );
}

export const quickCardsStore = new QuickCardsStore();
