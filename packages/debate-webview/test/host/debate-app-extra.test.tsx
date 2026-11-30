/** @vitest-environment jsdom */
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ loadWebFonts: vi.fn(), routes: null as null | unknown[] }))

vi.mock("../../src/components/theme/ThemeProvider", () => ({
  ThemeProvider: ({ children }: { children?: ReactNode }) => <div data-theme>{children}</div>,
}))
vi.mock("../../src/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children?: ReactNode }) => <div data-shell>{children}</div>,
}))
vi.mock("../../src/components/layout/providers/FontProvider", () => ({
  FontProvider: ({ children }: { children?: ReactNode }) => <div data-font>{children}</div>,
}))
vi.mock("../../src/host/AppRouter", () => ({
  AppRouter: ({ routes }: { routes: unknown[] }) => {
    mocks.routes = routes
    return <div data-router />
  },
}))
vi.mock("../../src/routes", () => ({ APP_ROUTES: [{ id: "app" }] }))
vi.mock("../../src/styles/web-fonts", () => ({ loadWebFonts: mocks.loadWebFonts }))

import { DebateApp, applyStoredAppearance } from "../../src/host/DebateApp"
import { cleanup, mount } from "../helpers/dom"

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ""
  document.documentElement.removeAttribute("style")
  document.body.className = ""
  mocks.loadWebFonts.mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("applyStoredAppearance", () => {
  it("applies the default theme and clears the font", () => {
    document.documentElement.style.setProperty("--app-font", "Old")
    applyStoredAppearance()
    expect(document.documentElement.classList.contains("theme-modern-minimal")).toBe(true)
    expect(document.documentElement.style.getPropertyValue("--app-font")).toBe("")
    expect(document.body.classList.contains("theme-root")).toBe(true)
    expect(mocks.loadWebFonts).toHaveBeenCalledWith(document)
  })

  it("uses the stored theme and font", () => {
    localStorage.setItem("color-theme", "sunset-2")
    localStorage.setItem("fontFamily", "Lora")
    const root = document.createElement("div")
    applyStoredAppearance(root)
    expect(root.classList.contains("theme-sunset-2")).toBe(true)
    expect(root.style.getPropertyValue("--app-font")).toBe("Lora")
  })

  it("ignores an invalid theme and the system font", () => {
    localStorage.setItem("color-theme", "Bad Theme!")
    localStorage.setItem("fontFamily", "system-default")
    const root = document.createElement("div")
    applyStoredAppearance(root)
    expect(root.classList.contains("theme-modern-minimal")).toBe(true)
    expect(root.style.getPropertyValue("--app-font")).toBe("")
  })

  it("falls back to the defaults when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    const root = document.createElement("div")
    applyStoredAppearance(root)
    expect(root.classList.contains("theme-modern-minimal")).toBe(true)
  })

  it("copes with a document that has no body", () => {
    const body = Object.getOwnPropertyDescriptor(Document.prototype, "body")!
    Object.defineProperty(document, "body", { configurable: true, get: () => null })
    try {
      expect(() => applyStoredAppearance(document.createElement("div"))).not.toThrow()
    } finally {
      delete (document as unknown as { body?: unknown }).body
      expect(Object.getOwnPropertyDescriptor(Document.prototype, "body")).toEqual(body)
    }
  })
})

describe("DebateApp", () => {
  it("nests the router in the providers with the app routes last", () => {
    const view = mount(<DebateApp />)
    expect(view.container.querySelector("[data-theme] [data-font] [data-shell] [data-router]")).not.toBeNull()
    expect(mocks.routes).toEqual([{ id: "app" }])
  })

  it("puts the host's extra routes first", () => {
    const extra = [{ id: "extra" }] as never
    mount(<DebateApp extraRoutes={extra} />)
    expect(mocks.routes).toEqual([{ id: "extra" }, { id: "app" }])
  })
})
