// @vitest-environment jsdom
/**
 * @fileoverview The account can't be reached when the app opens: the baseline
 * read is repeated until it answers, and flow auto-save then sends the edits
 * made in the meantime. The stores, the saver and the hooks are real; only
 * `fetch` is stubbed.
 */

import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { AUTO_SAVE_DELAY_MS, AUTO_SAVE_MAX_RETRY_MS, AUTO_SAVE_RETRY_MS } from "../src/state/accountAutoSave"
import { getFlowAccountStatus, recordFlowSavedToAccount, resetFlowAccountStatus } from "../src/state/flowAccountStatus"
import { resetRestoreAccountBaselines } from "../src/state/restoreAccountBaselines"
import { useFlowAutoSave } from "../src/state/useFlowAutoSave"
import { useRestoreAccountBaselines } from "../src/state/useRestoreAccountBaselines"
import type { Flow } from "../src/types/flow"
import { cleanup, renderHook } from "./dom-helpers"

const BASELINES_KEY = "debate:account-save-baselines"
const T1 = "2026-01-01T00:00:00Z"
const T2 = "2026-01-02T00:00:00Z"

const makeFlow = (content: string): Flow => ({
  content,
  level: 0,
  columns: ["1AC", "1NC"],
  invert: false,
  focus: false,
  index: 0,
  lastFocus: [0],
  children: [],
  id: 1,
})

/** What `GET /api/flows` and `GET /api/rounds` answer; `null` is no connection. */
let listStatus: number | null
let accountUpdatedAt: string
let lists: string[]
let puts: { flow: Flow; baseUpdatedAt: string | null; requireExisting?: boolean }[]

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "X-Account-Id": "alex" } })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  listStatus = null
  accountUpdatedAt = T1
  lists = []
  puts = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        puts.push(JSON.parse(String(init.body)))
        return json({ clientId: 1, updatedAt: T2 })
      }
      lists.push(url)
      if (listStatus === null) throw new TypeError("Failed to fetch")
      if (listStatus !== 200) return json({ error: "no" }, listStatus)
      return json(url === "/api/flows" ? [{ clientId: 1, updatedAt: accountUpdatedAt }] : [])
    }),
  )
  // Saved before, then the page was reloaded: memory gone, localStorage kept.
  recordFlowSavedToAccount(makeFlow("1AC"), T1)
  const stored = localStorage.getItem(BASELINES_KEY) ?? ""
  resetFlowAccountStatus()
  localStorage.setItem(BASELINES_KEY, stored)
  resetRestoreAccountBaselines()
})

afterEach(() => {
  cleanup()
  resetFlowAccountStatus()
  resetRestoreAccountBaselines()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

const openApp = (flows: Flow[]) =>
  renderHook((current: Flow[]) => {
    useRestoreAccountBaselines()
    useFlowAutoSave(current)
  }, flows)

describe("when the account can't be reached as the app opens", () => {
  it("saves edits already made once a later attempt gets through", async () => {
    const edited = makeFlow("1AC edited")
    await openApp([edited])
    await advance(AUTO_SAVE_DELAY_MS)
    expect(getFlowAccountStatus(edited)).toBe("unknown")
    expect(puts).toHaveLength(0)

    listStatus = 200
    await advance(AUTO_SAVE_RETRY_MS - AUTO_SAVE_DELAY_MS)
    expect(getFlowAccountStatus(edited)).toBe("unsaved")
    // No further edit is needed.
    await advance(AUTO_SAVE_DELAY_MS)
    expect(puts).toEqual([{ flow: edited, baseUpdatedAt: T1, force: false, requireExisting: true }])
    expect(getFlowAccountStatus(edited)).toBe("saved")
  })

  it("tries at once when the browser is back online", async () => {
    const edited = makeFlow("1AC edited")
    await openApp([edited])
    await advance(0)
    listStatus = 200
    window.dispatchEvent(new Event("online"))
    await advance(0)
    expect(getFlowAccountStatus(edited)).toBe("unsaved")
    expect(lists).toHaveLength(4)
    // Answered, so nothing asks again.
    window.dispatchEvent(new Event("online"))
    await advance(AUTO_SAVE_MAX_RETRY_MS)
    expect(lists).toHaveLength(4)
  })

  it("waits longer after each failure", async () => {
    listStatus = 503
    await openApp([])
    await advance(0)
    expect(lists).toHaveLength(2)
    await advance(AUTO_SAVE_RETRY_MS)
    expect(lists).toHaveLength(4)
    await advance(AUTO_SAVE_RETRY_MS)
    expect(lists).toHaveLength(4)
    await advance(AUTO_SAVE_RETRY_MS)
    expect(lists).toHaveLength(6)
  })

  it("leaves a copy another device has changed alone", async () => {
    const edited = makeFlow("1AC edited")
    await openApp([edited])
    await advance(0)
    listStatus = 200
    accountUpdatedAt = T2
    await advance(AUTO_SAVE_RETRY_MS + AUTO_SAVE_DELAY_MS)
    expect(lists).toHaveLength(4)
    expect(puts).toHaveLength(0)
  })

  it("stops trying once unmounted", async () => {
    const h = await openApp([])
    await advance(0)
    h.unmount()
    window.dispatchEvent(new Event("online"))
    await advance(AUTO_SAVE_MAX_RETRY_MS)
    expect(lists).toHaveLength(2)
  })

  it.each([401, 403])("doesn't try again after a %i", async (status) => {
    listStatus = status
    await openApp([])
    window.dispatchEvent(new Event("online"))
    await advance(AUTO_SAVE_MAX_RETRY_MS)
    expect(lists).toHaveLength(2)
  })
})
