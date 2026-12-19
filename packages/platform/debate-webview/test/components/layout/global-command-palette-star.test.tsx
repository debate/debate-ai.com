/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const push = vi.fn()
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/tools",
}))

import { GlobalCommandPalette, openGlobalCommandPalette } from "../../../src/components/layout/command-palette/GlobalCommandPalette"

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

let root: Root
let host: HTMLDivElement

beforeEach(() => {
  // Signed out: the account fetch fails and favorites stay local.
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))))
  localStorage.setItem("favorite-tools", JSON.stringify(["/research"]))
  host = document.createElement("div")
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<GlobalCommandPalette />))
  act(() => openGlobalCommandPalette())
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ""
  localStorage.clear()
  push.mockReset()
  vi.unstubAllGlobals()
})

function type(text: string) {
  const input = document.querySelector<HTMLInputElement>("[cmdk-input]")!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  act(() => {
    setValue.call(input, text)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

const rows = () => [...document.querySelectorAll<HTMLElement>("[cmdk-item]")]
const rowFor = (label: string) => rows().find((r) => r.querySelector(".font-medium")?.textContent === label)
const storedFavorites = () => JSON.parse(localStorage.getItem("favorite-tools") ?? "[]") as string[]
const status = () => document.querySelector("[data-testid=palette-star-status]")?.textContent

function pressCtrlD() {
  const input = document.querySelector<HTMLInputElement>("[cmdk-input]")!
  const event = new KeyboardEvent("keydown", { key: "d", ctrlKey: true, bubbles: true, cancelable: true })
  act(() => {
    input.dispatchEvent(event)
  })
  return event
}

describe("GlobalCommandPalette stars", () => {
  it("stars a tool whose page has no header from its search row, without opening it", () => {
    type("rankings")
    const row = rowFor("Team & School Debate Rankings")!
    const star = row.querySelector<HTMLButtonElement>("[data-palette-star]")!
    expect(star.getAttribute("aria-pressed")).toBe("false")
    act(() => star.click())
    expect(storedFavorites()).toEqual(["/research", "/rank"])
    expect(push).not.toHaveBeenCalled()
    expect(rowFor("Team & School Debate Rankings")!.querySelector("[data-palette-star]")!.getAttribute("aria-pressed")).toBe("true")
    expect(status()).toBe("Added Team & School Debate Rankings to favorites")
  })

  it("unstars from the Favorites group", () => {
    const fav = rows().find((r) => r.getAttribute("data-value") === "fav-/research")!
    const star = fav.querySelector<HTMLButtonElement>("[data-palette-star]")!
    expect(star.getAttribute("aria-pressed")).toBe("true")
    act(() => star.click())
    expect(storedFavorites()).toEqual([])
    expect(rows().some((r) => r.getAttribute("data-value") === "fav-/research")).toBe(false)
    expect(status()).toBe("Removed Teamwork from favorites")
  })

  it("toggles the selected tool with Ctrl-D and keeps the browser's bookmark chord from firing", () => {
    type("rankings")
    const first = rows()[0]
    expect(first.getAttribute("data-selected")).toBe("true")
    const href = first.getAttribute("data-value")!
    const event = pressCtrlD()
    expect(event.defaultPrevented).toBe(true)
    expect(storedFavorites()).toContain(href)
    pressCtrlD()
    expect(storedFavorites()).not.toContain(href)
  })

  it("puts no star on rows that aren't catalog tools, and Ctrl-D leaves them alone", () => {
    // "Go to" destinations such as Settings aren't catalog tools.
    const settings = rows().find((r) => r.getAttribute("data-value") === "go-/settings")
    expect(settings).toBeDefined()
    expect(settings!.querySelector("[data-palette-star]")).toBeNull()
  })

  it("stars a section tool (href with ?section=) and lists it under Favorites", () => {
    type("coaching programs")
    const star = rowFor("Coaching Programs")!.querySelector<HTMLButtonElement>("[data-palette-star]")!
    expect(star.getAttribute("aria-pressed")).toBe("false")
    act(() => star.click())
    expect(storedFavorites()).toEqual(["/research", "/research?section=programs"])
    expect(push).not.toHaveBeenCalled()
    expect(status()).toBe("Added Coaching Programs to favorites")
    type("")
    expect(rows().some((r) => r.getAttribute("data-value") === "fav-/research?section=programs")).toBe(true)
  })

  it("does nothing on Ctrl-D when the selected row isn't starrable", () => {
    type("settings")
    const first = rows()[0]
    expect(first.getAttribute("data-value")).toBe("/settings")
    const before = storedFavorites()
    const event = pressCtrlD()
    expect(event.defaultPrevented).toBe(false)
    expect(storedFavorites()).toEqual(before)
  })
})
