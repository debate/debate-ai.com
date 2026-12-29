"use client";

/**
 * @fileoverview Shared named Outline-filter-preset state — TODO.md idea #10
 * ("Outline Filters and Argument Tree View"), "Save and reuse named filter
 * presets instead of re-picking filters each visit" follow-up. Local-first
 * (works fully signed out), best-effort synced to the account via the same
 * `/api/settings` `outlineFilterPresets` field, mirroring
 * `hooks/useWordLimitPresets.ts` exactly.
 *
 * `ArgumentTreePanel` mounts this hook to render a "Filter presets" bar
 * above each round's per-round filter controls: applying a preset writes
 * that round's existing `state/argumentTreeFilters.ts` selection (so it
 * behaves exactly like picking each dropdown by hand), and "Save current as
 * preset" reads that round's current filter back out and stores it here
 * under a new name.
 *
 * Also subscribes to the browser's `storage` event (via
 * `isOutlineFilterPresetsLiveUpdateStorageEvent`) so a *different* browser
 * tab saving or removing a preset refreshes this one too — the same-tab
 * `CHANGE_EVENT` listener below never fires for another tab's write. This
 * closes `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx`'s "no cross-tab `storage`
 * listener yet" Known gap, and the matching one `state/live-update.ts`'s doc
 * comment named for this hook.
 *
 * `addPreset`/`removePreset` sync a single `addOutlineFilterPreset`/
 * `removeOutlineFilterPreset` op (`saveOutlineFilterPresetOp`) rather than
 * ever PUTting a whole-list `outlineFilterPresets` replace — so two
 * tabs/devices editing presets at once both land instead of the second PUT
 * silently dropping the first tab's change, mirroring
 * `hooks/useWordLimitPresets.ts`'s same fix. See
 * `state/outlineFilterPresets.ts#applyOutlineFilterPresetOp`'s docstring and
 * `packages/platform/debate-help-docs/content/docs/features/app-ui#user-settings.mdx`'s
 * Known gaps.
 *
 * A change the account hasn't confirmed is kept and sent again, on this page
 * or the next load; see `debate-round`'s
 * `state/accountPresetStore.ts`.
 *
 * @module hooks/useOutlineFilterPresets
 */

import { useCallback, useEffect, useState } from "react";
import { fetchUserSettings, saveOutlineFilterPresetOp } from "@debate-ai/round/src/round/user-settings-client";
import { createAccountPresetStore, type PresetRefusal } from "@debate-ai/round/src/state/accountPresetStore";
import {
  isValidOutlineFilterPresetsList,
  MAX_OUTLINE_FILTER_PRESETS,
  normalizeOutlineFilterPresetName,
  type OutlineFilterPreset,
  type OutlineFilterPresetOp,
} from "@debate-ai/round/src/state/outlineFilterPresets";
import type { ArgumentTreeFilter } from "@debate-ai/round/src/flow/argument-tree";

const STORAGE_KEY = "outline-filter-presets";
const PENDING_KEY = "outline-filter-presets:pendingAccountChanges";
const CHANGE_EVENT = "outline-filter-presets-changed";

/**
 * Whether a `storage` event should trigger `useOutlineFilterPresets` to
 * refresh its preset list. A `null` key (e.g. from `localStorage.clear()`,
 * per the `StorageEvent` spec) counts too — the safest response to
 * "everything changed" is refreshing. Any other key (an unrelated store
 * elsewhere in the app) is ignored so an unrelated cross-tab write doesn't
 * force a needless refresh.
 */
export function isOutlineFilterPresetsLiveUpdateStorageEvent(event: { key: string | null }): boolean {
  return event.key === null || event.key === STORAGE_KEY;
}

// Module-level (not per-hook-instance) so every mounted instance shares one
// account read and one queue of unsent changes, rather than each firing its
// own GET /api/settings on mount.
const store = createAccountPresetStore<OutlineFilterPreset, OutlineFilterPresetOp>({
  storageKey: STORAGE_KEY,
  pendingKey: PENDING_KEY,
  changeEvent: CHANGE_EVENT,
  maxPresets: MAX_OUTLINE_FILTER_PRESETS,
  normalizeName: normalizeOutlineFilterPresetName,
  isValidList: isValidOutlineFilterPresetsList,
  fetchAccount: async () => {
    const remote = await fetchUserSettings();
    if (!remote) return null;
    const presets = remote.outlineFilterPresets;
    return { accountId: remote.accountId, presets: Array.isArray(presets) ? presets : undefined };
  },
  saveOp: (op) => saveOutlineFilterPresetOp(op),
  ops: {
    add: (preset) => ({ addOutlineFilterPreset: preset }),
    remove: (name) => ({ removeOutlineFilterPreset: name }),
  },
});

export type UseOutlineFilterPresetsResult = {
  presets: OutlineFilterPreset[];
  loaded: boolean;
  /**
   * Adds a preset. Fails (returns `false`) if the name is a duplicate or the
   * list is already at capacity. `roundId`, when given, records which
   * round's outline the preset was saved from, so it can later be jumped to.
   */
  addPreset: (name: string, filter: ArgumentTreeFilter, roundId?: string) => boolean;
  removePreset: (name: string) => void;
  /** Changes the account turned down, for `PresetRefusalNotice`. */
  refusals: PresetRefusal[];
  dismissRefusals: () => void;
};

/**
 * Binds the current user's named Outline filter presets: local-first
 * state, synced to the account when signed in.
 */
export function useOutlineFilterPresets(): UseOutlineFilterPresetsResult {
  const [presets, setPresets] = useState<OutlineFilterPreset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refusals, setRefusals] = useState<PresetRefusal[]>([]);

  useEffect(() => {
    setPresets(store.read());
    setRefusals(store.refusals());
    setLoaded(true);

    store.load().then(() => setPresets(store.read()));

    const onExternalChange = () => {
      setPresets(store.read());
      setRefusals(store.refusals());
    };
    window.addEventListener(CHANGE_EVENT, onExternalChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onExternalChange);
    };
  }, []);

  // A `storage` event never fires in the tab that made the write, only in
  // other same-origin tabs — the `CHANGE_EVENT` listener above only covers
  // this tab's own instances.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isOutlineFilterPresetsLiveUpdateStorageEvent(event)) return;
      setPresets(store.read());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Applies a change to local state/storage; `store.sync` below sends it to the account.
  const persistLocal = useCallback((next: OutlineFilterPreset[]) => {
    setPresets(next);
    store.write(next);
  }, []);

  const addPreset = useCallback(
    (name: string, filter: ArgumentTreeFilter, roundId?: string) => {
      const normalized = normalizeOutlineFilterPresetName(name);
      if (presets.some((preset) => normalizeOutlineFilterPresetName(preset.name) === normalized)) return false;
      if (presets.length >= MAX_OUTLINE_FILTER_PRESETS) return false;
      const trimmedName = name.trim();
      const preset: OutlineFilterPreset = { name: trimmedName, filter, ...(roundId ? { roundId } : {}) };
      persistLocal([...presets, preset]);
      store.sync({ kind: "add", preset });
      return true;
    },
    [presets, persistLocal],
  );

  const removePreset = useCallback(
    (name: string) => {
      const normalized = normalizeOutlineFilterPresetName(name);
      persistLocal(presets.filter((preset) => normalizeOutlineFilterPresetName(preset.name) !== normalized));
      store.sync({ kind: "remove", name });
    },
    [presets, persistLocal],
  );

  return { presets, loaded, addPreset, removePreset, refusals, dismissRefusals: store.dismissRefusals };
}
