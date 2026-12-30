"use client";

/**
 * @fileoverview Shared named Argument-Library-collection state — the "saved
 * custom collections per user" follow-up named under the "📚 Common
 * Argument Library" bullet (Research Crowdsourcing Organizer Features) in
 * `TODO.md`. Local-first (works fully signed out), synced to the
 * account via the `/api/settings` `savedArgumentCollections` field, like
 * `debate-practice-drills`' `hooks/useOutlineFilterPresets.ts`.
 *
 * `ArgumentLibraryPanel` mounts this hook to render a "Saved collections"
 * bar: applying a collection sets that panel's own `activeTags` state to the
 * saved tag list (behaving exactly like clicking each tag chip by hand), and
 * "Save current selection" reads `activeTags` back out and stores it here
 * under a new name.
 *
 * Every add/remove/rename/tags-update syncs a single op
 * (`sendSavedArgumentCollectionOp`) rather than ever PUTting a whole-list
 * `savedArgumentCollections` replace — so two tabs/devices editing saved
 * collections at once both land instead of the second PUT silently dropping
 * the first tab's change. See
 * `lib/argument-library-collections.ts#applySavedArgumentCollectionOp`'s
 * docstring.
 *
 * A change the account hasn't confirmed is kept and sent again, on this page
 * or the next load; see `state/savedArgumentCollectionsSync.ts`. `accountStatus`
 * says when one is waiting or was refused, for `SavedCollectionsAccountNotice`.
 *
 * Also subscribes to the browser's `storage` event (via
 * `isSavedArgumentCollectionsLiveUpdateStorageEvent`) so a *different*
 * browser tab saving, renaming, updating, or removing a collection refreshes
 * this one too — the same-tab change-event listener below never fires for
 * another tab's write. This closes the same "every `use*Presets`-shaped hook
 * has no cross-tab `storage` listener yet" gap
 * `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx` named for this hook's
 * `useOutlineFilterPresets.ts` sibling.
 *
 * @module hooks/useSavedArgumentCollections
 */

import { useCallback, useEffect, useState } from "react";
import { fetchSavedArgumentCollections, sendSavedArgumentCollectionOp } from "../lib/argument-library-collections-client";
import {
  normalizeSavedArgumentCollectionName,
  validateNewSavedArgumentCollection,
  validateSavedArgumentCollectionRename,
  validateSavedArgumentCollectionTagsUpdate,
  type SavedArgumentCollection,
  type SavedArgumentCollectionOp,
  type SavedArgumentCollectionSaveFailure,
} from "../lib/argument-library-collections";
import {
  createSavedArgumentCollectionsSync,
  INITIAL_SAVED_COLLECTIONS_STATUS,
  SAVED_COLLECTIONS_CHANGE_EVENT,
  SAVED_COLLECTIONS_STORAGE_KEY,
  type SavedArgumentCollectionsStatus,
} from "../state/savedArgumentCollectionsSync";

/**
 * Whether a `storage` event should trigger `useSavedArgumentCollections` to
 * refresh its collection list. A `null` key (e.g. from
 * `localStorage.clear()`, per the `StorageEvent` spec) counts too — the
 * safest response to "everything changed" is refreshing. Any other key (an
 * unrelated store elsewhere in the app) is ignored so an unrelated cross-tab
 * write doesn't force a needless refresh.
 */
export function isSavedArgumentCollectionsLiveUpdateStorageEvent(event: { key: string | null }): boolean {
  return event.key === null || event.key === SAVED_COLLECTIONS_STORAGE_KEY;
}

// Module-level (not per-hook-instance) so every mounted instance shares one
// account read and one log of unsent changes, rather than each firing its own
// GET /api/settings on mount.
const store = createSavedArgumentCollectionsSync({
  fetchAccount: () => fetchSavedArgumentCollections(),
  sendOp: (op) => sendSavedArgumentCollectionOp(op),
});

export type UseSavedArgumentCollectionsResult = {
  collections: SavedArgumentCollection[];
  loaded: boolean;
  /** Adds a collection. Returns `null` on success, or the reason the save was refused (duplicate name, empty/over-limit tags, at capacity, …). */
  addCollection: (name: string, tags: string[]) => SavedArgumentCollectionSaveFailure | null;
  removeCollection: (name: string) => void;
  /** Renames an existing collection (case-insensitive identity). Returns `null` on success. */
  renameCollection: (oldName: string, newName: string) => SavedArgumentCollectionSaveFailure | null;
  /** Replaces an existing collection's tag list in place. Returns `null` on success. */
  updateCollection: (name: string, tags: string[]) => SavedArgumentCollectionSaveFailure | null;
  /** Changes the account refused, and whether any are still waiting to reach it. */
  accountStatus: SavedArgumentCollectionsStatus;
  retryAccountSave: () => void;
  dismissRefusals: () => void;
};

/**
 * Binds the current user's named Argument Library collections: local-first
 * state, synced to the account when signed in.
 */
export function useSavedArgumentCollections(): UseSavedArgumentCollectionsResult {
  const [collections, setCollections] = useState<SavedArgumentCollection[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [accountStatus, setAccountStatus] = useState(INITIAL_SAVED_COLLECTIONS_STATUS);

  useEffect(() => {
    setCollections(store.read());
    setAccountStatus(store.status());
    setLoaded(true);

    store.load().then(() => setCollections(store.read()));

    const onExternalChange = () => {
      setCollections(store.read());
      setAccountStatus(store.status());
    };
    window.addEventListener(SAVED_COLLECTIONS_CHANGE_EVENT, onExternalChange);
    return () => {
      window.removeEventListener(SAVED_COLLECTIONS_CHANGE_EVENT, onExternalChange);
    };
  }, []);

  // A `storage` event never fires in the tab that made the write, only in
  // other same-origin tabs — the change-event listener above only covers
  // this tab's own instances.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isSavedArgumentCollectionsLiveUpdateStorageEvent(event)) return;
      setCollections(store.read());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Applies a locally-validated change to local state/storage immediately,
  // then sends it to the account as a single op resolved server-side against
  // the row's *current* stored value — never a whole-list replace of `next`,
  // which is this browser's own snapshot and may already be stale by the time
  // the PUT lands.
  const persist = useCallback((next: SavedArgumentCollection[], op: SavedArgumentCollectionOp) => {
    setCollections(next);
    store.write(next);
    store.sync(op);
  }, []);

  const addCollection = useCallback(
    (name: string, tags: string[]) => {
      const failure = validateNewSavedArgumentCollection(collections, name, tags);
      if (failure) return failure;
      const trimmedName = name.trim();
      persist([...collections, { name: trimmedName, tags }], { addSavedArgumentCollection: { name: trimmedName, tags } });
      return null;
    },
    [collections, persist],
  );

  const removeCollection = useCallback(
    (name: string) => {
      const normalized = normalizeSavedArgumentCollectionName(name);
      persist(
        collections.filter((collection) => normalizeSavedArgumentCollectionName(collection.name) !== normalized),
        { removeSavedArgumentCollection: name },
      );
    },
    [collections, persist],
  );

  const renameCollection = useCallback(
    (oldName: string, newName: string) => {
      const failure = validateSavedArgumentCollectionRename(collections, oldName, newName);
      if (failure) return failure;
      const oldNormalized = normalizeSavedArgumentCollectionName(oldName);
      persist(
        collections.map((collection) =>
          normalizeSavedArgumentCollectionName(collection.name) === oldNormalized
            ? { ...collection, name: newName.trim() }
            : collection,
        ),
        { renameSavedArgumentCollection: { oldName, newName } },
      );
      return null;
    },
    [collections, persist],
  );

  const updateCollection = useCallback(
    (name: string, tags: string[]) => {
      const failure = validateSavedArgumentCollectionTagsUpdate(collections, name, tags);
      if (failure) return failure;
      const normalized = normalizeSavedArgumentCollectionName(name);
      persist(
        collections.map((collection) =>
          normalizeSavedArgumentCollectionName(collection.name) === normalized ? { ...collection, tags } : collection,
        ),
        { updateSavedArgumentCollectionTags: { name, tags } },
      );
      return null;
    },
    [collections, persist],
  );

  const retryAccountSave = useCallback(() => void store.retry(), []);

  return {
    collections,
    loaded,
    addCollection,
    removeCollection,
    renameCollection,
    updateCollection,
    accountStatus,
    retryAccountSave,
    dismissRefusals: store.dismissRefusals,
  };
}
