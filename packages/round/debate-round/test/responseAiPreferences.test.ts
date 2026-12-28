// @vitest-environment jsdom
/**
 * @fileoverview Tests for `state/responseAiPreferences.ts`: the Response AI
 * prompt and settings, stored in the synced `responseAiPreferences` collection.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  findToolRecordCollection,
  isSyncableToolRecord,
} from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections"

import { DEFAULT_RESPONSE_AI_PROMPT, DEFAULT_RESPONSE_AI_SETTINGS } from "../src/round/response-ai"
import {
  LEGACY_FALLACY_PROMPT_KEY,
  LEGACY_PROMPT_KEY,
  LEGACY_SETTINGS_KEY,
  RESPONSE_AI_PREFERENCES_STORAGE_KEY as KEY,
  getResponseAiPrompt,
  getResponseAiSettings,
  isResponseAiPreferencesStorageEvent,
  migrateLegacyResponseAiPreferences,
  saveResponseAiPrompt,
  saveResponseAiSettings,
} from "../src/state/responseAiPreferences"

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null")
const settings = { ...DEFAULT_RESPONSE_AI_SETTINGS, topN: 7, includeCards: false }

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("reading", () => {
  it("falls back to the defaults on missing, corrupt or malformed data", () => {
    for (const raw of [null, "{bad", "{}", '[null,3,{"id":"prompt","text":5},{"id":"settings","topN":"7"}]']) {
      if (raw === null) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, raw)
      expect(getResponseAiPrompt()).toBe(DEFAULT_RESPONSE_AI_PROMPT)
      expect(getResponseAiSettings()).toEqual(DEFAULT_RESPONSE_AI_SETTINGS)
    }
  })

  it("keeps valid settings beside invalid ones", () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: "settings", useCaselist: false, includeCards: "no", topN: 999 }]))
    expect(getResponseAiSettings()).toEqual({ ...DEFAULT_RESPONSE_AI_SETTINGS, useCaselist: false })
  })

  it("returns the defaults without localStorage (SSR)", () => {
    vi.stubGlobal("localStorage", undefined)
    expect(getResponseAiPrompt()).toBe(DEFAULT_RESPONSE_AI_PROMPT)
    expect(saveResponseAiPrompt("Mine", 1)).toBe(false)
    expect(() => migrateLegacyResponseAiPreferences()).not.toThrow()
  })
})

describe("saving", () => {
  it("stores syncable records and reads them back", () => {
    saveResponseAiPrompt("Prefer Politics.", 10)
    saveResponseAiSettings(settings, 20)
    expect(getResponseAiPrompt()).toBe("Prefer Politics.")
    expect(getResponseAiSettings()).toEqual(settings)

    const collection = findToolRecordCollection("responseAiPreferences")!
    expect(collection.storageKey).toBe(KEY)
    expect(stored().map((r: { id: string; updatedAt: number }) => [r.id, r.updatedAt])).toEqual([
      ["prompt", 10],
      ["settings", 20],
    ])
    expect(stored().every((r: unknown) => isSyncableToolRecord(collection, r))).toBe(true)
  })

  it("doesn't restamp an unchanged choice", () => {
    saveResponseAiPrompt("Mine", 10)
    saveResponseAiSettings(settings, 10)
    saveResponseAiPrompt("Mine", 99)
    saveResponseAiSettings(settings, 99)
    expect(stored().map((r: { updatedAt: number }) => r.updatedAt)).toEqual([10, 10])
  })

  it("removes only its own record when set back to the default or blank", () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: "from-a-newer-client" }]))
    saveResponseAiPrompt("Mine", 1)
    saveResponseAiSettings(settings, 1)
    saveResponseAiPrompt("  ")
    expect(stored().map((r: { id: string }) => r.id)).toEqual(["from-a-newer-client", "settings"])
    saveResponseAiSettings(DEFAULT_RESPONSE_AI_SETTINGS)
    expect(stored()).toEqual([{ id: "from-a-newer-client" }])
  })

  it("writes nothing when the default is saved over nothing", () => {
    expect(saveResponseAiPrompt(DEFAULT_RESPONSE_AI_PROMPT)).toBe(true)
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})

describe("migrateLegacyResponseAiPreferences", () => {
  it("moves the old keys in with no time, so the account's copy wins", () => {
    localStorage.setItem(LEGACY_PROMPT_KEY, "Old prompt")
    localStorage.setItem(LEGACY_SETTINGS_KEY, JSON.stringify({ topN: 3 }))
    migrateLegacyResponseAiPreferences()
    expect(stored()).toMatchObject([
      { id: "prompt", text: "Old prompt", updatedAt: 0 },
      { id: "settings", topN: 3, updatedAt: 0 },
    ])
    expect(localStorage.length).toBe(1)
  })

  it("reads the speech-fallacy prompt when it is the only one", () => {
    localStorage.setItem(LEGACY_FALLACY_PROMPT_KEY, "Fallacy prompt")
    migrateLegacyResponseAiPreferences()
    expect(getResponseAiPrompt()).toBe("Fallacy prompt")
  })

  it("keeps a record already in the store, and drops unreadable or default values", () => {
    saveResponseAiPrompt("New", 5)
    localStorage.setItem(LEGACY_PROMPT_KEY, "Old prompt")
    localStorage.setItem(LEGACY_SETTINGS_KEY, "{bad")
    migrateLegacyResponseAiPreferences()
    expect(stored()).toMatchObject([{ id: "prompt", text: "New", updatedAt: 5 }])
    expect(localStorage.length).toBe(1)
  })

  it("leaves the old keys when the new store can't be written", () => {
    localStorage.setItem(LEGACY_PROMPT_KEY, "Old prompt")
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota")
    })
    migrateLegacyResponseAiPreferences()
    expect(localStorage.getItem(LEGACY_PROMPT_KEY)).toBe("Old prompt")
  })
})

it("recognizes its own storage events", () => {
  expect(isResponseAiPreferencesStorageEvent({ key: KEY })).toBe(true)
  expect(isResponseAiPreferencesStorageEvent({ key: null })).toBe(true)
  expect(isResponseAiPreferencesStorageEvent({ key: "other" })).toBe(false)
})
