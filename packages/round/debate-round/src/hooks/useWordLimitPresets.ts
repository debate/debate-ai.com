"use client";

/**
 * @fileoverview Shared custom word-limit-preset state — TODO.md idea #2
 * ("Word-Count-Only Speech Format"), "a per-style word-limit preset manager
 * (add/edit/remove custom limits instead of only the built-in registry)"
 * follow-up. Local-first (works fully signed out, like
 * `lib/hooks/useFavoriteTools.ts`'s app-level counterpart), best-effort
 * synced to the account via the same `/api/settings` `wordLimitPresets`
 * field `WordLimitPresetsPanel` writes.
 *
 * Every consumer — `WordLimitPresetsPanel`'s manager UI, the standalone
 * `/word-count` form (`WordCountRoundsPanel`), and the live in-round meter
 * (`useWordCountSpeechMode`) — mounts this hook independently. A change in
 * one instance writes `localStorage` and dispatches a same-tab
 * `word-limit-presets-changed` window event so every other mounted instance
 * re-reads it and stays in sync, the same trick `useFavoriteTools` already
 * uses. The one-time account fetch on mount is deduped across instances via
 * a module-level `remoteLoadPromise`, mirroring `useFavoriteTools`'s dedup
 * for the same reason: several consumers can mount on one page.
 *
 * Also subscribes to the browser's `storage` event (via
 * `isWordLimitPresetsLiveUpdateStorageEvent`) so a *different* browser tab
 * adding, editing, or removing a preset refreshes this one too — the
 * `word-limit-presets-changed` event above never fires in the tab that made
 * the change, only same-tab listeners, so a second open tab previously
 * needed a manual reload to see it. This closed the "every other
 * `use*Presets` hook sharing `useOutlineFilterPresets.ts`'s `CHANGE_EVENT`
 * pattern has no cross-tab `storage` listener yet" gap
 * `packages/platform/debate-help-docs/content/docs/internals/argument-tree-outline.mdx` and this hook's own
 * `state/live-update.ts` doc comment both named.
 *
 * `addPreset`/`updatePreset`/`removePreset` sync a single
 * `addWordLimitPreset`/`updateWordLimitPreset`/`removeWordLimitPreset` op
 * (`saveWordLimitPresetOp`) rather than ever PUTting a whole-list
 * `wordLimitPresets` replace — so two tabs/devices editing presets at once
 * both land instead of the second PUT silently dropping the first tab's
 * change. See `state/wordLimitPresets.ts#applyWordLimitPresetOp`'s
 * docstring and `packages/platform/debate-help-docs/content/docs/features/app-ui#user-settings.mdx`'s
 * Known gaps.
 *
 * @module hooks/useWordLimitPresets
 */

import { useCallback, useEffect, useState } from "react";
import { fetchUserSettings, saveWordLimitPresetOp } from "../round/user-settings-client";
import {
  isValidWordLimitPresetsList,
  MAX_WORD_LIMIT_PRESETS,
  normalizePresetName,
  type WordLimitPreset,
  type WordLimitPresetOp,
} from "../state/wordLimitPresets";

const STORAGE_KEY = "word-limit-presets";
const CHANGE_EVENT = "word-limit-presets-changed";

function readLocal(): WordLimitPreset[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return isValidWordLimitPresetsList(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(list: WordLimitPreset[]) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

/**
 * Whether a `storage` event should trigger `useWordLimitPresets` to refresh
 * its preset list. A `null` key (e.g. from `localStorage.clear()`, per the
 * `StorageEvent` spec) counts too — the safest response to "everything
 * changed" is refreshing. Any other key (an unrelated store elsewhere in the
 * app) is ignored so an unrelated cross-tab write doesn't force a needless
 * refresh.
 */
export function isWordLimitPresetsLiveUpdateStorageEvent(event: { key: string | null }): boolean {
  return event.key === null || event.key === STORAGE_KEY;
}

// Module-level (not per-hook-instance) so every mounted instance shares one
// in-flight account fetch and one "is this browser signed in" flag, rather
// than each firing its own GET /api/settings on mount.
let remoteAvailable = false;
let remoteLoadPromise: Promise<void> | null = null;

function ensureRemoteLoaded(): Promise<void> {
  if (!remoteLoadPromise) {
    remoteLoadPromise = fetchUserSettings()
      .then((remote) => {
        if (!remote) return;
        remoteAvailable = true;
        if (Array.isArray(remote.wordLimitPresets)) {
          writeLocal(remote.wordLimitPresets);
          window.dispatchEvent(new Event(CHANGE_EVENT));
        }
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep the
        // local presets already set above rather than blocking. Left as a
        // resolved (not rejected) promise so a later mount doesn't retry
        // within the same page load; a full reload tries again.
      });
  }
  return remoteLoadPromise;
}

export type UseWordLimitPresetsResult = {
  presets: WordLimitPreset[];
  loaded: boolean;
  /** Adds a preset. Fails (returns `false`) if the name is a duplicate or the list is already at capacity. */
  addPreset: (name: string, wordLimit: number) => boolean;
  /** Replaces one preset's word limit. No-op if `name` doesn't match an existing preset. */
  updatePreset: (name: string, wordLimit: number) => void;
  removePreset: (name: string) => void;
};

/**
 * Binds the current user's custom word-limit presets: local-first state,
 * synced to the account when signed in.
 */
export function useWordLimitPresets(): UseWordLimitPresetsResult {
  const [presets, setPresets] = useState<WordLimitPreset[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setPresets(readLocal());
    setLoaded(true);

    ensureRemoteLoaded().then(() => setPresets(readLocal()));

    const onExternalChange = () => setPresets(readLocal());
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
      if (!isWordLimitPresetsLiveUpdateStorageEvent(event)) return;
      setPresets(readLocal());
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Applies a change to local state/storage; `syncOp` below decides how that
  // change reaches the account.
  const persistLocal = useCallback((next: WordLimitPreset[]) => {
    setPresets(next);
    writeLocal(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const syncOp = useCallback((op: WordLimitPresetOp) => {
    if (!remoteAvailable) return;
    saveWordLimitPresetOp(op).catch(() => {
      // Best-effort — the change already applied locally above, matching
      // useFavoriteTools's/UserSettingsPanel's "local apply is never
      // blocked by a sync failure" convention.
    });
  }, []);

  const addPreset = useCallback(
    (name: string, wordLimit: number) => {
      const normalized = normalizePresetName(name);
      if (presets.some((preset) => normalizePresetName(preset.name) === normalized)) return false;
      if (presets.length >= MAX_WORD_LIMIT_PRESETS) return false;
      const trimmedName = name.trim();
      persistLocal([...presets, { name: trimmedName, wordLimit }]);
      syncOp({ addWordLimitPreset: { name: trimmedName, wordLimit } });
      return true;
    },
    [presets, persistLocal, syncOp],
  );

  const updatePreset = useCallback(
    (name: string, wordLimit: number) => {
      const normalized = normalizePresetName(name);
      if (!presets.some((preset) => normalizePresetName(preset.name) === normalized)) return;
      persistLocal(
        presets.map((preset) =>
          normalizePresetName(preset.name) === normalized ? { ...preset, wordLimit } : preset,
        ),
      );
      syncOp({ updateWordLimitPreset: { name, wordLimit } });
    },
    [presets, persistLocal, syncOp],
  );

  const removePreset = useCallback(
    (name: string) => {
      const normalized = normalizePresetName(name);
      persistLocal(presets.filter((preset) => normalizePresetName(preset.name) !== normalized));
      syncOp({ removeWordLimitPreset: name });
    },
    [presets, persistLocal, syncOp],
  );

  return { presets, loaded, addPreset, updatePreset, removePreset };
}
