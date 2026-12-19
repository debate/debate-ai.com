/** @vitest-environment jsdom */
/**
 * @fileoverview The command palette prunes starred tools that left the
 * catalog: from this browser's list and, when signed in, from
 * `user_settings.favorite_tools` with one `removeFavoriteTools` op. A list
 * with nothing stale writes nothing.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/tools",
}))

import {
  GlobalCommandPalette,
  openGlobalCommandPalette,
} from "../../../src/components/layout/command-palette/GlobalCommandPalette"
import { resetFavoriteToolsRemoteForTests } from "../../../src/lib/hooks/useFavoriteTools"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  Element.prototype.scrollIntoView ??= () => {}
  globalThis.Audio = class {
    play() {
      return Promise.resolve()
    }
  } as unknown as typeof Audio
})

type FetchCall = { url: string; method: string; body: unknown }
let calls: FetchCall[]
let root: Root | null = null
let host: HTMLDivElement

/** Stubs `/api/settings`: GET answers `account` (or 401 when null); PUT echoes `{}`. */
function stubSettings(account: Record<string, unknown> | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? "GET"
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (method === "GET") {
        return Promise.resolve(
          account === null ? new Response(null, { status: 401 }) : Response.json(account),
        )
      }
      return Promise.resolve(Response.json({}))
    }),
  )
}

async function mountPalette() {
  // Fresh account-load promise only — keep the static import so CI does not
  // re-bundle GlobalCommandPalette on every case (that was blowing the 5s
  // default timeout under load).
  resetFavoriteToolsRemoteForTests()
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(<GlobalCommandPalette />))
  for (let i = 0; i < 5; i++) await act(async () => {})
}

const storedFavorites = () => JSON.parse(localStorage.getItem("favorite-tools") ?? "[]") as string[]
const settingsWrites = () => calls.filter((c) => c.url === "/api/settings" && c.method !== "GET")

beforeEach(() => {
  calls = []
  localStorage.clear()
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = null
  document.body.innerHTML = ""
  localStorage.clear()
  vi.unstubAllGlobals()
  resetFavoriteToolsRemoteForTests()
})

describe("GlobalCommandPalette favorite pruning", () => {
  it("drops a starred tool that left the catalog from this browser, keeping order, when signed out", async () => {
    stubSettings(null)
    localStorage.setItem("favorite-tools", JSON.stringify(["/rank", "/retired-tool", "/research"]))
    await mountPalette()
    expect(storedFavorites()).toEqual(["/rank", "/research"])
    expect(settingsWrites()).toEqual([])
  })

  it("keeps a star saved at a tool's old path, read at its new one", async () => {
    stubSettings(null)
    localStorage.setItem("favorite-tools", JSON.stringify(["/versus-ai", "/cards/progress-tracking"]))
    await mountPalette()
    // Read at the new paths, so nothing is stale: storage is left as it was.
    expect(storedFavorites()).toEqual(["/versus-ai", "/cards/progress-tracking"])
    expect(settingsWrites()).toEqual([])
    await act(async () => openGlobalCommandPalette())
    const values = [...document.querySelectorAll("[cmdk-item]")].map((r) => r.getAttribute("data-value"))
    expect(values).toEqual(expect.arrayContaining(["fav-/practice/versus-ai", "fav-/coaching/progress"]))
  })

  it("prunes a stale star that arrives from the account and syncs one removeFavoriteTools op", async () => {
    stubSettings({ favoriteTools: ["/research", "/gone-a", "/gone-b"] })
    localStorage.setItem("favorite-tools", JSON.stringify(["/research"]))
    await mountPalette()
    expect(storedFavorites()).toEqual(["/research"])
    expect(settingsWrites().map((c) => c.body)).toEqual([{ removeFavoriteTools: ["/gone-a", "/gone-b"] }])
  })

  it("writes nothing when every star is still a catalog tool", async () => {
    stubSettings({ favoriteTools: ["/research", "/research?section=programs"] })
    await mountPalette()
    expect(storedFavorites()).toEqual(["/research", "/research?section=programs"])
    expect(settingsWrites()).toEqual([])
  })
})
