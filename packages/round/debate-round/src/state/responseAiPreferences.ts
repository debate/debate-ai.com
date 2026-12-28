/**
 * @fileoverview The prompt and settings a debater chose in the Response AI
 * modal, remembered across speeches, rounds and devices.
 *
 * A JSON array under {@link RESPONSE_AI_PREFERENCES_STORAGE_KEY} holding at
 * most two records, `prompt` and `settings`. That is the shape
 * `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS` syncs, and its
 * `responseAiPreferences` entry carries the store to a signed-in user's
 * account (`saved_tool_records`). They are separate records so that editing
 * the prompt on one device and the settings on another keeps both. Between two
 * copies of one record the newer `updatedAt` wins.
 *
 * Only a choice that differs from the default is stored: resetting removes the
 * record, so the user gets later improvements to the default prompt.
 *
 * Before they synced, the two had keys of their own. {@link migrateLegacyResponseAiPreferences}
 * moves those in with `updatedAt: 0`, so they lose to anything the account has.
 *
 * SSR- and corrupt-storage-safe: reads fall back to the defaults and never throw.
 *
 * @module state/responseAiPreferences
 */

import {
  DEFAULT_RESPONSE_AI_PROMPT,
  DEFAULT_RESPONSE_AI_SETTINGS,
  type ResponseAiSettings,
} from "../round/response-ai";

/** The `localStorage` key; matches the `responseAiPreferences` catalog entry's `storageKey`. */
export const RESPONSE_AI_PREFERENCES_STORAGE_KEY = "responseAiPreferences";

/** Pre-sync keys. The older prompt key is from when the tool was the speech-fallacy check. */
export const LEGACY_PROMPT_KEY = "debate-ai:response-ai:prompt";
export const LEGACY_SETTINGS_KEY = "debate-ai:response-ai:settings";
export const LEGACY_FALLACY_PROMPT_KEY = "debate-ai:speech-fallacy:prompt";

/** The "Top options per argument" choices the modal offers. */
export const RESPONSE_AI_TOP_N_CHOICES: readonly number[] = [3, 5, 7, 10];

/** `title` is what Settings → Saved data lists the record as. */
type StoredRecord = { id: "prompt" | "settings"; title: string; updatedAt: number; [field: string]: unknown };

/** Every stored record, raw, so one written by a newer client survives a save. */
function readRaw(): unknown[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RESPONSE_AI_PREFERENCES_STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function hasId(record: unknown, id: string): record is Record<string, unknown> {
  return typeof record === "object" && record !== null && (record as { id?: unknown }).id === id;
}

/** Replaces the record under `id`, or removes it when `next` is `null`. Returns whether storage took it. */
function writeRecord(id: StoredRecord["id"], next: StoredRecord | null): boolean {
  const records = readRaw();
  const kept = records.filter((record) => !hasId(record, id));
  if (next === null && kept.length === records.length) return true;
  try {
    localStorage.setItem(RESPONSE_AI_PREFERENCES_STORAGE_KEY, JSON.stringify(next ? [...kept, next] : kept));
    return true;
  } catch {
    // Blocked or full storage: the choice lasts until the modal closes.
    return false;
  }
}

/** The valid settings of an untrusted value, over the defaults. */
function toSettings(value: unknown): ResponseAiSettings {
  const settings = { ...DEFAULT_RESPONSE_AI_SETTINGS };
  if (typeof value !== "object" || value === null) return settings;
  const source = value as Record<string, unknown>;
  for (const field of ["useCaselist", "includeOffcases", "includeCards", "thisSeasonOnly"] as const) {
    const choice = source[field];
    if (typeof choice === "boolean") settings[field] = choice;
  }
  if (typeof source.topN === "number" && RESPONSE_AI_TOP_N_CHOICES.includes(source.topN)) settings.topN = source.topN;
  return settings;
}

function sameSettings(a: ResponseAiSettings, b: ResponseAiSettings): boolean {
  return (Object.keys(DEFAULT_RESPONSE_AI_SETTINGS) as (keyof ResponseAiSettings)[]).every((key) => a[key] === b[key]);
}

/** The saved prompt, or the default when none is saved. */
export function getResponseAiPrompt(): string {
  const text = readRaw().find((record) => hasId(record, "prompt"))?.text;
  return typeof text === "string" && text.trim() ? text : DEFAULT_RESPONSE_AI_PROMPT;
}

/** The saved settings, with the default for any that is missing or invalid. */
export function getResponseAiSettings(): ResponseAiSettings {
  return toSettings(readRaw().find((record) => hasId(record, "settings")));
}

/**
 * Saves the prompt. A blank or default one removes the saved record, and an
 * unchanged one writes nothing. Returns whether storage took it.
 */
export function saveResponseAiPrompt(text: string, now: number = Date.now()): boolean {
  if (!text.trim() || text === DEFAULT_RESPONSE_AI_PROMPT) return writeRecord("prompt", null);
  if (text === getResponseAiPrompt()) return true;
  return writeRecord("prompt", { id: "prompt", title: "Response AI prompt", text, updatedAt: now });
}

/** Saves the settings, by the same rules as {@link saveResponseAiPrompt}. */
export function saveResponseAiSettings(settings: ResponseAiSettings, now: number = Date.now()): boolean {
  const clean = toSettings(settings);
  if (sameSettings(clean, DEFAULT_RESPONSE_AI_SETTINGS)) return writeRecord("settings", null);
  if (sameSettings(clean, getResponseAiSettings())) return true;
  return writeRecord("settings", { id: "settings", title: "Response AI settings", ...clean, updatedAt: now });
}

/**
 * Moves the pre-sync keys into the store, once. A record already in the store
 * is newer and is kept. An old key is removed only when its value was saved.
 */
export function migrateLegacyResponseAiPreferences(): void {
  try {
    const prompt = [localStorage.getItem(LEGACY_PROMPT_KEY), localStorage.getItem(LEGACY_FALLACY_PROMPT_KEY)].find(
      (text) => text?.trim(),
    );
    const records = readRaw();
    if (!prompt || records.some((r) => hasId(r, "prompt")) || saveResponseAiPrompt(prompt, 0)) {
      localStorage.removeItem(LEGACY_PROMPT_KEY);
      localStorage.removeItem(LEGACY_FALLACY_PROMPT_KEY);
    }

    const rawSettings = localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (rawSettings === null) return;
    let settings: unknown = null;
    try {
      settings = JSON.parse(rawSettings);
    } catch {
      // Unreadable: nothing to carry over.
    }
    if (records.some((r) => hasId(r, "settings")) || saveResponseAiSettings(toSettings(settings), 0)) {
      localStorage.removeItem(LEGACY_SETTINGS_KEY);
    }
  } catch {
    // Blocked storage: there is nothing to move.
  }
}

/** Whether a `storage` event may have changed the store (a `null` key is `localStorage.clear()`). */
export function isResponseAiPreferencesStorageEvent(event: Pick<StorageEvent, "key">): boolean {
  return event.key === null || event.key === RESPONSE_AI_PREFERENCES_STORAGE_KEY;
}
