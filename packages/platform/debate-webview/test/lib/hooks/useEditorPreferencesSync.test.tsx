/** @vitest-environment jsdom */
/**
 * @fileoverview `useEditorPreferencesSync`: the account's editor preferences
 * hydrate the local settings store before the rows render, and only the
 * rendered, account-syncable keys are pushed back — debounced, only when
 * signed in, and only the keys whose value differs from what the account holds.
 */

import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { flush, renderHook, type RenderedHook } from "../../helpers/render-hook"

const store = vi.hoisted(() => {
  const values = new Map<string, unknown>()
  const listeners = new Set<() => void>()
  return {
    values,
    listeners,
    settings: {
      get: (key: string) => values.get(key),
      set: (key: string, value: unknown) => {
        values.set(key, value)
        for (const listener of listeners) listener()
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    },
  }
})
vi.mock("@debate-ai/editor/settings", () => ({ settings: store.settings }))
vi.mock("../../../src/lib/editor-preferences", () => ({
  EDITOR_PREFERENCE_KEYS: new Set(["fontSize", "autocorrect"]),
}))

import {
  changedEditorPreferences,
  LOAD_MAX_RETRY_MS,
  LOAD_RETRY_MS,
  useEditorPreferencesSync,
} from "../../../src/lib/hooks/useEditorPreferencesSync"

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
let rendered: RenderedHook<ReturnType<typeof useEditorPreferencesSync>, undefined> | null = null

beforeEach(() => {
  store.values.clear()
  store.listeners.clear()
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(async () => {
  await rendered?.unmount()
  rendered = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function render() {
  rendered = await renderHook(() => useEditorPreferencesSync())
  // The settings module is imported dynamically, then the account is read.
  for (let i = 0; i < 5; i++) await flush()
  return rendered.result
}

const signedIn = (editorPreferences: Record<string, unknown> = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ editorPreferences }), { status: 200 }))

describe("useEditorPreferencesSync", () => {
  it("hydrates the local store from the account before reporting ready", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    expect(result.current.ready).toBe(true)
    expect(store.values.get("fontSize")).toBe(14)
    expect(fetchMock).toHaveBeenCalledWith("/api/settings")
  })

  it("is ready with local values when signed out or offline", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }))
    expect((await render()).current.ready).toBe(true)
    await rendered!.unmount()

    fetchMock.mockRejectedValueOnce(new TypeError("offline"))
    expect((await render()).current.ready).toBe(true)
    expect(store.values.size).toBe(0)
  })

  it("pushes only rendered, syncable keys, debounced into one PUT", async () => {
    signedIn()
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize", "notSyncable"])
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))

    store.settings.set("fontSize", 16)
    store.settings.set("fontSize", 18)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(600)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[1]!
    expect(url).toBe("/api/settings")
    expect(init?.method).toBe("PUT")
    expect(JSON.parse(String(init?.body))).toEqual({ editorPreferences: { fontSize: 18 } })
  })

  it("sends nothing when no syncable row has rendered", async () => {
    signedIn()
    await render()
    vi.useFakeTimers()
    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("never pushes while signed out", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }))
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize"])
    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(store.listeners.size).toBe(0)
  })

  it("pushes only the keys that changed, not a stale copy of every other key", async () => {
    // Another tab already saved autocorrect=false; this tab hydrated before
    // that, so it still holds the account's older value — but it only changes fontSize.
    signedIn({ fontSize: 14, autocorrect: true })
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize", "autocorrect"])
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))

    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toEqual({ editorPreferences: { fontSize: 16 } })
  })

  it("sends a key the account doesn't hold yet once, then only what changes", async () => {
    signedIn({ fontSize: 14 })
    store.values.set("autocorrect", true)
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize", "autocorrect"])
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))

    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toEqual({
      editorPreferences: { fontSize: 16, autocorrect: true },
    })

    store.settings.set("fontSize", 18)
    await vi.advanceTimersByTimeAsync(600)
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]?.body))).toEqual({ editorPreferences: { fontSize: 18 } })
  })

  it("retries a change whose PUT failed or was refused with the next push", async () => {
    signedIn({ fontSize: 14, autocorrect: true })
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize", "autocorrect"])

    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }))
    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)

    fetchMock.mockRejectedValueOnce(new TypeError("offline"))
    store.settings.set("autocorrect", false)
    await vi.advanceTimersByTimeAsync(600)

    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))
    store.settings.set("autocorrect", false)
    await vi.advanceTimersByTimeAsync(600)

    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(JSON.parse(String(fetchMock.mock.calls[3]![1]?.body))).toEqual({
      editorPreferences: { fontSize: 16, autocorrect: false },
    })
  })

  it("saves a change made just before leaving the page", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    result.current.noteRenderedKeys(["fontSize"])
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))
    store.settings.set("fontSize", 16)
    await rendered!.unmount()
    rendered = null
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]![1]?.keepalive).toBe(true)
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body))).toEqual({ editorPreferences: { fontSize: 16 } })
  })

  it("sends nothing on the way out when nothing changed", async () => {
    signedIn({ fontSize: 14 })
    store.values.set("autocorrect", true)
    const result = await render()
    // The account doesn't hold autocorrect, but visiting the page isn't a change.
    result.current.noteRenderedKeys(["fontSize", "autocorrect"])
    window.dispatchEvent(new Event("pagehide"))
    await rendered!.unmount()
    rendered = null
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("sends a waiting change once when the page is hidden", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    result.current.noteRenderedKeys(["fontSize"])
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))
    store.settings.set("fontSize", 16)
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    window.dispatchEvent(new Event("pagehide"))
    visibility.mockRestore()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("sends a failed change again when the browser is back online", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize"])
    fetchMock.mockRejectedValueOnce(new TypeError("offline"))
    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }))
    window.dispatchEvent(new Event("online"))
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event("online"))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]?.body))).toEqual({ editorPreferences: { fontSize: 16 } })
  })

  it("sends a value put back while the first save is still in flight", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize"])
    const answers: ((res: Response) => void)[] = []
    fetchMock.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    store.settings.set("fontSize", 16)
    await vi.advanceTimersByTimeAsync(600)
    store.settings.set("fontSize", 14)
    await vi.advanceTimersByTimeAsync(600)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]?.body))).toEqual({ editorPreferences: { fontSize: 14 } })

    // The older save failing doesn't make the newer one unsent.
    answers[1]!(new Response("{}", { status: 200 }))
    answers[0]!(new Response("{}", { status: 503 }))
    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event("online"))
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("sends nothing when a change is set back to the account's value", async () => {
    signedIn({ fontSize: 14 })
    const result = await render()
    vi.useFakeTimers()
    result.current.noteRenderedKeys(["fontSize"])
    store.settings.set("fontSize", 16)
    store.settings.set("fontSize", 14)
    await vi.advanceTimersByTimeAsync(600)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("useEditorPreferencesSync when the account can't be read at first", () => {
  /** An account whose reads fail with `status` (0: no answer, 200: unreadable body) while `down`. */
  const flakyAccount = (saved: Record<string, unknown>, status: number) => {
    const server = { down: true, saved }
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "PUT") {
        Object.assign(server.saved, JSON.parse(String(init.body)).editorPreferences)
        return new Response("{}", { status: 200 })
      }
      if (!server.down) return new Response(JSON.stringify({ editorPreferences: server.saved }), { status: 200 })
      if (status === 0) throw new TypeError("offline")
      return new Response("<html>", { status })
    })
    return server
  }
  const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")
  const sent = (i: number) => JSON.parse(String(puts()[i]![1]?.body)).editorPreferences
  const gets = () => fetchMock.mock.calls.length - puts().length
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
  const open = async () => {
    store.values.set("fontSize", 12)
    store.values.set("autocorrect", true)
    // Only the retry timer is faked, so the dynamic import still settles.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    rendered = await renderHook(() => useEditorPreferencesSync())
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await wait(0)
    rendered.result.current.noteRenderedKeys(["fontSize", "autocorrect"])
    return rendered.result
  }

  it.each([0, 200, 408, 429, 503])("reads it again (%s), keeping and saving what changed meanwhile", async (status) => {
    const server = flakyAccount({ fontSize: 14, autocorrect: false }, status)
    const result = await open()
    expect(result.current).toMatchObject({ ready: true, revision: 0 })
    store.settings.set("fontSize", 18)
    expect(puts()).toHaveLength(0)

    server.down = false
    await wait(LOAD_RETRY_MS)
    expect(store.values.get("fontSize")).toBe(18)
    expect(store.values.get("autocorrect")).toBe(false)
    expect(result.current.revision).toBe(1)
    expect(sent(0)).toEqual({ fontSize: 18 })

    // Later changes are saved as usual.
    store.settings.set("autocorrect", true)
    await wait(600)
    expect(sent(1)).toEqual({ autocorrect: true })
    expect(gets()).toBe(2)
  })

  it("leaves the rows alone and saves nothing when the late read changes nothing", async () => {
    const server = flakyAccount({ fontSize: 12 }, 503)
    const result = await open()
    server.down = false
    await act(async () => void window.dispatchEvent(new Event("online")))
    await wait(LOAD_MAX_RETRY_MS)
    expect(gets()).toBe(2)
    expect(result.current.revision).toBe(0)
    expect(puts()).toHaveLength(0)
  })

  it("waits longer after each failed read", async () => {
    flakyAccount({}, 503)
    await open()
    await wait(LOAD_RETRY_MS)
    expect(gets()).toBe(2)
    await wait(LOAD_RETRY_MS)
    expect(gets()).toBe(2)
    await wait(LOAD_RETRY_MS)
    expect(gets()).toBe(3)
  })

  it("saves only what changed, once, on the way out when it was never read", async () => {
    const server = flakyAccount({ fontSize: 14, autocorrect: false }, 503)
    await open()
    window.dispatchEvent(new Event("pagehide"))
    expect(puts()).toHaveLength(0)
    store.settings.set("fontSize", 18)
    window.dispatchEvent(new Event("pagehide"))
    await rendered!.unmount()
    rendered = null
    expect(puts()).toHaveLength(1)
    expect(puts()[0]![1]?.keepalive).toBe(true)
    expect(server.saved).toEqual({ fontSize: 18, autocorrect: false })
    await wait(LOAD_MAX_RETRY_MS)
    expect(gets()).toBe(1)
  })

  it("keeps a value put back after it was sent on hiding the page", async () => {
    const server = flakyAccount({ fontSize: 12 }, 503)
    await open()
    store.settings.set("fontSize", 18)
    window.dispatchEvent(new Event("pagehide"))
    store.settings.set("fontSize", 12)
    server.down = false
    await wait(LOAD_RETRY_MS)
    expect(store.values.get("fontSize")).toBe(12)
    expect(server.saved.fontSize).toBe(12)
  })

  it("doesn't ask again, or save anything, when signed out", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401 }))
    await open()
    store.settings.set("fontSize", 18)
    await wait(LOAD_MAX_RETRY_MS)
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("pagehide"))
    await rendered!.unmount()
    rendered = null
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("changedEditorPreferences", () => {
  it("keeps keys that differ from or are missing in the baseline, compared as JSON", () => {
    const baseline = new Map([
      ["fontSize", "14"],
      ["fonts", JSON.stringify(["Calibri"])],
      ["autocorrect", "true"],
    ])
    expect(
      changedEditorPreferences(baseline, { fontSize: 16, fonts: ["Calibri"], autocorrect: true, newKey: "x" }),
    ).toEqual({ fontSize: 16, newKey: "x" })
    expect(changedEditorPreferences(new Map(), {})).toEqual({})
  })
})
