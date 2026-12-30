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
 * Account sync (web only): on `init()`, the library is merged with
 * `/api/quick-cards` (`saved_quick_cards` in the web app's D1 schema). The
 * copy edited last wins, a card only one side holds is copied to the other,
 * and a card deleted on either side stays deleted (`quick-cards-merge.ts`).
 * Every later web-branch mutation (`upsert`/`importMany`/`remove`/`clear`)
 * mirrors itself to the account when signed in (`remoteAvailable`). A failed
 * remote call never blocks or rolls back the local change, which is already
 * the source of truth for this browser; the next page load's merge sends it
 * again. Electron keeps its existing main-process-file backend untouched —
 * this sync layer only runs in the web branch.
 *
 * Two records make deletes stick, both kept per account in `localStorage`:
 *   - `pendingDeletes`: cards deleted here that the account hasn't confirmed.
 *   - `accountBaseline`: which version of each card the account last held, so
 *     a card another device deleted isn't taken for one never uploaded.
 *
 * A per-record push (`pushToAccount`, below) can also hit a stale-write
 * conflict (`hasQuickCardSaveConflict`) when another device already saved a
 * newer edit of the same card: the account rejects the write (409) instead
 * of silently losing that newer edit, and this browser adopts the returned
 * newer version into its own local library rather than leaving the two out
 * of sync.
 */

import { createPendingAccountDeletes } from '@debate-ai/research-evidence/src/account-sync/pending-account-deletes';
import { lastSyncedAccountId } from '@debate-ai/research-evidence/src/account-sync/synced-id-baseline';
import { createSyncedRecordBaseline } from '@debate-ai/research-evidence/src/account-sync/synced-record-baseline';
import { getElectronHost } from './host/index.js';
import { WebSharedStore } from './web-shared-store.js';
import {
  clearSavedQuickCardsFromAccount,
  deleteSavedQuickCardFromAccount,
  listSavedQuickCards,
  saveQuickCardToAccount,
} from './quick-cards-client.js';
import { planQuickCardMerge, type QuickCardMergePlan } from './quick-cards-merge.js';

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

/** Cards deleted here that the account hasn't confirmed removing yet. */
const pendingDeletes = createPendingAccountDeletes('quickCards:pendingAccountDeletes');
/** Which version of each card the account held at the last merge. */
const accountBaseline = createSyncedRecordBaseline('quickCards');
/** Stands for the whole library in {@link QuickCardsStore}'s account write order. */
const EVERY_CARD = Symbol('every quick card');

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
  /** The account answered that nobody is signed in. */
  private signedOut = false;
  /** The account the merge ran against, when its answer said. */
  private accountId: string | null = null;
  /** Account writes still under way, by card, so two for one card can't land out of order. */
  private accountWrites = new Map<string | typeof EVERY_CARD, Promise<void>>();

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
    const merge = accountBaseline.startMerge();
    const heldAtStart = new Set(this.cards.map((c) => c.id));
    const answer = await listSavedQuickCards().catch(() => undefined);
    if (!answer) {
      this.signedOut = answer === null;
      return;
    }
    const { records: remote, accountId } = answer;
    this.remoteAvailable = true;
    this.accountId = accountId;

    let plan: QuickCardMergePlan | undefined;
    await this.webMutate((local) => {
      const owner = this.deleteOwner();
      const mine = pendingDeletes.entries().filter((entry) => entry.accountId === owner);
      plan = planQuickCardMerge({
        local,
        remote,
        heldAtStart,
        pendingDeletes: new Map(mine.map(({ id, deletedAt }) => [id, deletedAt])),
        deletedElsewhere: merge.settle(accountId, local, remote),
      });
      return plan.cards;
    });
    if (!plan) return;

    for (const card of plan.push) this.pushInBackground(card);
    // An answer that doesn't name its account may be incomplete or someone
    // else's, so its deletes wait for one that does.
    if (!accountId) return;
    for (const id of plan.settledDeletes) pendingDeletes.delete(id, accountId);
    for (const id of plan.resendDeletes) this.deleteInBackground(id);
  }

  /** Whose account a delete made now is for: the one merged with, else the one this browser last synced with. */
  private deleteOwner(): string | null {
    return this.accountId ?? lastSyncedAccountId();
  }

  /** Remembers deletes until the account confirms them, and drops the cards from the baseline so
   *  one added back under the same id isn't taken for deleted elsewhere. */
  private noteDeletes(ids: readonly string[]): void {
    const owner = this.deleteOwner();
    if (this.signedOut || !owner) return;
    pendingDeletes.add(ids, Date.now(), owner);
    accountBaseline.forget(ids);
  }

  /** Sends an account write once earlier ones for the same card, or the whole library, are done. */
  private inOrder<T>(key: string | typeof EVERY_CARD, send: () => Promise<T>): Promise<T> {
    const earlier =
      key === EVERY_CARD
        ? [...this.accountWrites.values()]
        : [this.accountWrites.get(key), this.accountWrites.get(EVERY_CARD)].filter((w) => w !== undefined);
    const sent = earlier.length > 0 ? Promise.all(earlier).then(send) : send();
    const finish = (): void => {
      if (this.accountWrites.get(key) === settled) this.accountWrites.delete(key);
    };
    const settled: Promise<void> = sent.then(finish, finish);
    this.accountWrites.set(key, settled);
    return sent;
  }

  /** Pushes a card without waiting. Best-effort: it is saved locally either
   *  way, and the next page load's merge pushes it again. */
  private pushInBackground(card: QuickCard): void {
    void this.inOrder(card.id, () => this.pushToAccount(card)).catch(() => {});
  }

  /** Deletes a card from the account without waiting. A failed delete stays
   *  in `pendingDeletes`, and the next page load's merge sends it again. */
  private deleteInBackground(id: string): void {
    const owner = this.deleteOwner();
    void this.inOrder(id, () => deleteSavedQuickCardFromAccount(id))
      .then(() => {
        pendingDeletes.delete(id, owner);
        // Again: a save still under way when the card was deleted has listed it since.
        accountBaseline.forget([id]);
      })
      .catch(() => {});
  }

  /** Pushes a card to the account; on a stale-write conflict (409 — the
   *  account already has a newer edit of this card from another device),
   *  adopts that newer version into the local store instead of silently
   *  losing it. A card deleted or edited again here meanwhile is left alone. */
  private async pushToAccount(card: QuickCard): Promise<void> {
    const confirm = accountBaseline.trackSave(card);
    const result = await saveQuickCardToAccount(card);
    if (!result.conflict) {
      confirm();
      return;
    }
    const { current } = result;
    accountBaseline.trackSave(current)();
    await this.webMutate((cards) =>
      cards.map((c) => (c.id === current.id && current.updatedAt > c.updatedAt ? current : c)),
    );
    this.fire();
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
        this.pushInBackground(card);
      }
    }
    this.fire();
  }

  /** Web write: read-apply-write under a Web Lock, so two tabs mutating
   *  back to back can't clobber each other's whole-library writes (the
   *  BroadcastChannel resync alone left a millisecond race, audit 15).
   *  The in-memory list adopts the merged result. With no stored library to
   *  read (IndexedDB unavailable), the one in memory stands in for it. An
   *  `apply` that returns its input writes nothing. */
  private async webMutate(apply: (current: QuickCard[]) => QuickCard[]): Promise<void> {
    const run = async (): Promise<void> => {
      const stored = await webLibrary.load();
      const current = stored === null ? this.cards : sanitizeCards(stored);
      this.cards = apply(current);
      if (this.cards !== current) await webLibrary.save(this.cards);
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
          this.pushInBackground(card);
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
      this.noteDeletes([id]);
      await this.webMutate((cur) => cur.filter((c) => c.id !== id));
      if (this.remoteAvailable) {
        this.deleteInBackground(id);
      }
    }
    this.fire();
  }

  async clear(): Promise<void> {
    const ids = this.cards.map((c) => c.id);
    this.cards = [];
    const electron = getElectronHost();
    if (electron) {
      await electron.quickCardsClear();
    } else {
      this.noteDeletes(ids);
      await this.webMutate(() => []);
      if (this.remoteAvailable) {
        const owner = this.deleteOwner();
        void this.inOrder(EVERY_CARD, () => clearSavedQuickCardsFromAccount())
          .then(() => {
            for (const id of ids) pendingDeletes.delete(id, owner);
            accountBaseline.forget(ids);
          })
          .catch(() => {
            // Kept in `pendingDeletes`, same as remove above.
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
