/** @vitest-environment jsdom */
/**
 * @fileoverview `useFavoriteTools`: local-first favorites in `localStorage`,
 * one deduped account read per page load, per-op account syncs, and the
 * same-tab change event that keeps independent hook instances in step.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { MAX_FAVORITE_TOOLS } from "@debate-ai/round"
import { flush, renderHook, type RenderedHook } from "../../helpers/render-hook"

const client = vi.hoisted(() => ({
  fetchUserSettings: vi.fn<() => Promise<Record<string, unknown> | null>>(),
  saveFavoriteToolOp: vi.fn<(op: Record<string, unknown>) => Promise<void>>(),
}))
vi.mock("@debate-ai/round", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/round")>()),
  fetchUserSettings: client.fetchUserSettings,
  saveFavoriteToolOp: client.saveFavoriteToolOp,
}))

type HookModule = typeof import("../../../src/lib/hooks/useFavoriteTools")
let hooks: HookModule
const mounted: Array<RenderedHook<unknown, unknown>> = []

async function mountHook() {
  const rendered = await renderHook(() => hooks.useFavoriteTools())
  mounted.push(rendered as RenderedHook<unknown, unknown>)
  await settle()
  return rendered
}

async function settle() {
  for (let i = 0; i < 4; i++) await flush()
}

function stored(): unknown {
  const raw = localStorage.getItem("favorite-tools")
  return raw === null ? null : JSON.parse(raw)
}

beforeEach(async () => {
  vi.clearAllMocks()
  localStorage.clear()
  client.fetchUserSettings.mockResolvedValue(null)
  client.saveFavoriteToolOp.mockResolvedValue(undefined)
  vi.resetModules()
  hooks = await import("../../../src/lib/hooks/useFavoriteTools")
})

afterEach(async () => {
  while (mounted.length > 0) await mounted.pop()!.unmount()
  // Each test's module copy keeps its own `online` listener; leave it nothing to send.
  hooks.resetFavoriteToolsRemoteForTests()
})

describe("useFavoriteTools", () => {
  it("starts empty, then reports loaded", async () => {
    const { result } = await mountHook()
    expect(result.current.favorites).toEqual([])
    expect(result.current.loaded).toBe(true)
    expect(result.current.isFavorite("/tools/timer")).toBe(false)
  })

  it("reads saved favorites and drops entries that are not valid tool hrefs", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify(["/timer", "https://evil.test/x", 7, "/Bad", "/tools/flow"]))
    const { result } = await mountHook()
    expect(result.current.favorites).toEqual(["/timer", "/tools/flow"])
    expect(result.current.isFavorite("/timer")).toBe(true)
  })

  it("reads stars saved at a tool's old path at its current one, without duplicates", async () => {
    localStorage.setItem(
      "favorite-tools",
      JSON.stringify(["/drills", "/practice/drills", "/team-calendar", "/cards?section=x", "/rank"]),
    )
    const { result } = await mountHook()
    expect(result.current.favorites).toEqual([
      "/practice/drills",
      "/coaching/calendar",
      "/research/cards?section=x",
      "/rank",
    ])
  })

  it("treats corrupt or non-array storage as no favorites", async () => {
    localStorage.setItem("favorite-tools", "{not json")
    const first = await mountHook()
    expect(first.result.current.favorites).toEqual([])
    localStorage.setItem("favorite-tools", JSON.stringify({ a: 1 }))
    const second = await mountHook()
    expect(second.result.current.favorites).toEqual([])
  })

  it("adds and removes a favorite, persisting each change locally without syncing when signed out", async () => {
    const { result } = await mountHook()
    await flush(() => result.current.toggleFavorite("/timer"))
    expect(result.current.favorites).toEqual(["/timer"])
    expect(stored()).toEqual(["/timer"])

    await flush(() => result.current.toggleFavorite("/timer"))
    expect(result.current.favorites).toEqual([])
    expect(stored()).toEqual([])
    expect(client.saveFavoriteToolOp).not.toHaveBeenCalled()
  })

  it("ignores toggling an href that is not a valid tool route", async () => {
    const { result } = await mountHook()
    await flush(() => result.current.toggleFavorite("https://example.com"))
    await flush(() => result.current.toggleFavorite("/UPPER"))
    expect(result.current.favorites).toEqual([])
    expect(stored()).toBeNull()
  })

  it("stops adding at the maximum but still allows removing", async () => {
    const full = Array.from({ length: MAX_FAVORITE_TOOLS }, (_, i) => `/tool-${i}`)
    localStorage.setItem("favorite-tools", JSON.stringify(full))
    const { result } = await mountHook()
    expect(result.current.favorites).toHaveLength(full.length)
    await flush(() => result.current.toggleFavorite("/one-more"))
    expect(result.current.favorites).toHaveLength(full.length)
    expect(result.current.isFavorite("/one-more")).toBe(false)
    await flush(() => result.current.toggleFavorite("/tool-0"))
    expect(result.current.favorites).toHaveLength(full.length - 1)
  })

  it("removeFavorite drops the entry and prunes to the catalog", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify(["/a", "/b", "/c"]))
    const { result } = await mountHook()
    await flush(() => result.current.removeFavorite("/b"))
    expect(result.current.favorites).toEqual(["/a", "/c"])

    await flush(() => result.current.pruneUnknown(["/a"]))
    expect(result.current.favorites).toEqual(["/a"])
    expect(stored()).toEqual(["/a"])
  })

  it("pruneUnknown leaves everything alone when every favorite is still in the catalog", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify(["/a", "/b"]))
    const { result } = await mountHook()
    const events = vi.fn()
    window.addEventListener("favorite-tools-changed", events)
    await flush(() => result.current.pruneUnknown(["/a", "/b", "/c"]))
    window.removeEventListener("favorite-tools-changed", events)
    expect(events).not.toHaveBeenCalled()
    expect(result.current.favorites).toEqual(["/a", "/b"])
  })

  it("keeps a second mounted instance in step through the change event", async () => {
    const one = await mountHook()
    const two = await mountHook()
    await flush(() => one.result.current.toggleFavorite("/timer"))
    expect(two.result.current.favorites).toEqual(["/timer"])
  })

  it("loads the account list once for every instance and mirrors it locally", async () => {
    client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/from-account"] })
    const one = await mountHook()
    const two = await mountHook()
    expect(client.fetchUserSettings).toHaveBeenCalledTimes(1)
    expect(one.result.current.favorites).toEqual(["/from-account"])
    expect(two.result.current.favorites).toEqual(["/from-account"])
    expect(stored()).toEqual(["/from-account"])
  })

  it("keeps local favorites when the account has no favoriteTools list", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify(["/local"]))
    client.fetchUserSettings.mockResolvedValue({ somethingElse: true })
    const { result } = await mountHook()
    expect(result.current.favorites).toEqual(["/local"])
  })

  it("syncs single and batch ops to the account once signed in", async () => {
    client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a", "/b"] })
    const { result } = await mountHook()
    await flush(() => result.current.toggleFavorite("/c"))
    await flush(() => result.current.toggleFavorite("/a"))
    await flush(() => result.current.removeFavorite("/c"))
    await flush(() => result.current.pruneUnknown(["/none"]))
    expect(client.saveFavoriteToolOp.mock.calls.map(([op]) => op)).toEqual([
      { addFavoriteTool: "/c" },
      { removeFavoriteTool: "/a" },
      { removeFavoriteTool: "/c" },
      { removeFavoriteTools: ["/b"] },
    ])
  })

  it("applies changes locally even when the account sync fails", async () => {
    client.fetchUserSettings.mockResolvedValue({ favoriteTools: [] })
    client.saveFavoriteToolOp.mockRejectedValue(new Error("offline"))
    const { result } = await mountHook()
    await flush(() => result.current.toggleFavorite("/timer"))
    await settle()
    expect(result.current.favorites).toEqual(["/timer"])
    expect(stored()).toEqual(["/timer"])
  })

  it("does not retry the account read after a failure and keeps local favorites", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify(["/local"]))
    client.fetchUserSettings.mockRejectedValue(new Error("500"))
    const one = await mountHook()
    const two = await mountHook()
    expect(client.fetchUserSettings).toHaveBeenCalledTimes(1)
    expect(one.result.current.favorites).toEqual(["/local"])
    await flush(() => one.result.current.toggleFavorite("/other"))
    expect(client.saveFavoriteToolOp).not.toHaveBeenCalled()
    expect(two.result.current.favorites).toEqual(["/local", "/other"])
  })

  it("stops listening for changes after unmount", async () => {
    const one = await mountHook()
    const two = await mountHook()
    await two.unmount()
    mounted.splice(mounted.indexOf(two as RenderedHook<unknown, unknown>), 1)
    await flush(() => one.result.current.toggleFavorite("/timer"))
    expect(two.result.current.favorites).toEqual([])
  })

  describe("changes the account hasn't confirmed", () => {
    const PENDING = "favorite-tools:pendingAccountChanges"
    const pending = () => JSON.parse(localStorage.getItem(PENDING) ?? "null") as unknown
    const sentOps = () => client.saveFavoriteToolOp.mock.calls.map(([op]) => op)

    /** A fresh page load in the same browser. */
    async function reload() {
      while (mounted.length > 0) await mounted.pop()!.unmount()
      hooks.resetFavoriteToolsRemoteForTests()
      vi.resetModules()
      client.saveFavoriteToolOp.mockReset().mockResolvedValue(undefined)
      hooks = await import("../../../src/lib/hooks/useFavoriteTools")
      return mountHook()
    }

    it("keeps a star and an unstar whose saves failed, and sends them on the next load", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a", "/b"], accountId: "u1" })
      client.saveFavoriteToolOp.mockRejectedValue(new Error("offline"))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/c"))
      await flush(() => result.current.toggleFavorite("/a"))
      await settle()
      expect(pending()).toEqual({ u1: { "/c": true, "/a": false } })

      const next = await reload()
      expect(next.result.current.favorites).toEqual(["/b", "/c"])
      expect(stored()).toEqual(["/b", "/c"])
      expect(sentOps()).toEqual([{ removeFavoriteTool: "/a" }, { addFavoriteTool: "/c" }])
      expect(pending()).toBeNull()
    })

    it("keeps a star made before the account answered", async () => {
      let answer!: (settings: Record<string, unknown>) => void
      client.fetchUserSettings.mockReturnValue(new Promise((resolve) => (answer = resolve)))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/early"))
      expect(client.saveFavoriteToolOp).not.toHaveBeenCalled()

      await flush(() => answer({ favoriteTools: ["/a"], accountId: "u1" }))
      await settle()
      expect(result.current.favorites).toEqual(["/a", "/early"])
      expect(sentOps()).toEqual([{ addFavoriteTool: "/early" }])
      expect(pending()).toBeNull()
    })

    it("keeps a star made while the account couldn't be read for the next load", async () => {
      client.fetchUserSettings.mockRejectedValueOnce(new Error("500"))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/late"))

      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a"], accountId: "u1" })
      const next = await reload()
      expect(next.result.current.favorites).toEqual(["/a", "/late"])
      expect(sentOps()).toEqual([{ addFavoriteTool: "/late" }])
    })

    it("sends an unsaved star again when the browser is back online", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: [], accountId: "u1" })
      client.saveFavoriteToolOp.mockRejectedValueOnce(new Error("offline"))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/a"))
      await settle()
      expect(pending()).toEqual({ u1: { "/a": true } })

      await flush(() => void window.dispatchEvent(new Event("online")))
      await settle()
      expect(sentOps()).toEqual([{ addFavoriteTool: "/a" }, { addFavoriteTool: "/a" }])
      expect(pending()).toBeNull()
    })

    it("sends an unstar made while the star is still being saved, after it", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: [], accountId: "u1" })
      let finish!: () => void
      client.saveFavoriteToolOp.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/a"))
      await flush(() => result.current.toggleFavorite("/a"))
      expect(sentOps()).toEqual([{ addFavoriteTool: "/a" }])

      await flush(() => finish())
      await settle()
      expect(sentOps()).toEqual([{ addFavoriteTool: "/a" }, { removeFavoriteTool: "/a" }])
      expect(pending()).toBeNull()
    })

    it("does not give one account's unsaved star to another", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: [], accountId: "u1" })
      client.saveFavoriteToolOp.mockRejectedValue(new Error("offline"))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/a"))
      await settle()

      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/theirs"], accountId: "u2" })
      const next = await reload()
      expect(next.result.current.favorites).toEqual(["/theirs"])
      expect(sentOps()).toEqual([])
      expect(pending()).toEqual({ u1: { "/a": true } })
    })

    it("adds stars made while signed out to the account that signs in, once", async () => {
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/mine"))
      await flush(() => result.current.toggleFavorite("/a"))
      expect(pending()).toEqual({ "signed-out": { "/mine": true, "/a": true } })
      expect(sentOps()).toEqual([])

      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a", "/b"], accountId: "u1" })
      const next = await reload()
      expect(next.result.current.favorites).toEqual(["/a", "/b", "/mine"])
      expect(sentOps()).toEqual([{ addFavoriteTool: "/mine" }, { addFavoriteTool: "/a" }])
      expect(pending()).toBeNull()

      client.fetchUserSettings.mockResolvedValue({ favoriteTools: [], accountId: "u2" })
      const other = await reload()
      expect(other.result.current.favorites).toEqual([])
      expect(sentOps()).toEqual([])
    })

    it("keeps a signed-out star for the account when its first save fails", async () => {
      localStorage.setItem(PENDING, JSON.stringify({ "signed-out": { "/mine": true } }))
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: [], accountId: "u1" })
      client.saveFavoriteToolOp.mockRejectedValue(new Error("offline"))
      const { result } = await mountHook()
      expect(result.current.favorites).toEqual(["/mine"])
      expect(pending()).toEqual({ u1: { "/mine": true } })
    })

    it("lets a signed-out unstar take back a star, but never remove one from the account", async () => {
      localStorage.setItem("favorite-tools", JSON.stringify(["/a"]))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/mine"))
      await flush(() => result.current.toggleFavorite("/mine"))
      await flush(() => result.current.toggleFavorite("/a"))
      expect(pending()).toBeNull()

      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a"], accountId: "u1" })
      const next = await reload()
      expect(next.result.current.favorites).toEqual(["/a"])
      expect(sentOps()).toEqual([])
    })

    it("keeps stars made before the browser turned out to be signed out", async () => {
      localStorage.setItem(
        PENDING,
        JSON.stringify({ "": { "/old": true, "/gone": false, "/b": false }, "signed-out": { "/gone": true } }),
      )
      await mountHook()
      expect(pending()).toEqual({ "signed-out": { "/old": true } })
    })

    it("drops a signed-out star whose tool is pruned", async () => {
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/retired"))
      await flush(() => result.current.pruneUnknown(["/b"]))
      expect(pending()).toBeNull()
      expect(sentOps()).toEqual([])
    })

    it("drops an unsaved star whose tool is pruned", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/b"], accountId: "u1" })
      client.saveFavoriteToolOp.mockRejectedValueOnce(new Error("offline"))
      const { result } = await mountHook()
      await flush(() => result.current.toggleFavorite("/retired"))
      await settle()
      await flush(() => result.current.pruneUnknown(["/b"]))
      await settle()
      expect(pending()).toBeNull()
      expect(sentOps()).toEqual([{ addFavoriteTool: "/retired" }, { removeFavoriteTools: ["/retired"] }])
    })

    it("makes room before adding when the account's list is full", async () => {
      const full = Array.from({ length: MAX_FAVORITE_TOOLS }, (_, i) => `/tool-${i}`)
      localStorage.setItem(PENDING, JSON.stringify({ u1: { "/new": true, "/tool-0": false } }))
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: full, accountId: "u1" })
      const { result } = await mountHook()
      expect(result.current.favorites).toEqual([...full.slice(1), "/new"])
      expect(sentOps()).toEqual([{ removeFavoriteTool: "/tool-0" }, { addFavoriteTool: "/new" }])
    })

    it("ignores corrupt pending changes", async () => {
      client.fetchUserSettings.mockResolvedValue({ favoriteTools: ["/a"], accountId: "u1" })
      for (const bad of ["{nope", "[]", '{"u1":[1]}', '{"u1":{"https://x.test":true,"/b":"yes"}}']) {
        localStorage.setItem(PENDING, bad)
        const { result } = await reload()
        expect(result.current.favorites).toEqual(["/a"])
        expect(sentOps()).toEqual([])
      }
    })
  })
})
