import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { cn, setStateInURL } from "../../src/ui/lib/utils"

describe("cn", () => {
  it("joins classes and lets later Tailwind utilities win", () => {
    expect(cn("p-2", false && "hidden", "p-4", ["text-sm"])).toBe("p-4 text-sm")
  })
})

describe("setStateInURL", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/page?keep=1&drop=2")
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("reads the current parameters without touching history", () => {
    const replace = vi.spyOn(window.history, "replaceState")
    expect(setStateInURL()).toEqual({ keep: "1", drop: "2" })
    expect(setStateInURL({})).toEqual({ keep: "1", drop: "2" })
    expect(replace).not.toHaveBeenCalled()
  })

  it("sets values and removes nullish and empty ones, replacing history by default", () => {
    const replace = vi.spyOn(window.history, "replaceState")
    const push = vi.spyOn(window.history, "pushState")
    const state = setStateInURL({ view: "search", n: "3", drop: null, keep: "" })
    expect(state).toEqual({ view: "search", n: "3" })
    expect(window.location.search).toBe("?view=search&n=3")
    expect(replace).toHaveBeenCalledOnce()
    expect(push).not.toHaveBeenCalled()
  })

  it("pushes a history entry when asked", () => {
    const push = vi.spyOn(window.history, "pushState")
    setStateInURL({ view: "results" }, { addToBrowserHistory: true })
    expect(push).toHaveBeenCalledOnce()
    expect(window.location.search).toContain("view=results")
  })

  it("keeps nullish values untouched when removeNullish is off", () => {
    const state = setStateInURL({ keep: null, drop: "", extra: undefined, fresh: "x" }, { removeNullish: false })
    expect(state).toEqual({ keep: "1", fresh: "x", drop: "" })
  })

  it("returns undefined during server rendering", () => {
    vi.stubGlobal("window", undefined)
    try {
      expect(setStateInURL({ a: "1" })).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
