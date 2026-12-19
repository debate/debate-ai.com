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
})
