// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { cn, setStateInURL } from "../src/ui/lib/utils"

beforeEach(() => {
  window.history.replaceState({}, "", "/page")
})

afterEach(() => vi.restoreAllMocks())

describe("cn", () => {
  it("joins class names, drops falsy ones, and lets the later Tailwind utility win", () => {
    expect(cn("px-2", false, null, undefined, "py-1")).toBe("px-2 py-1")
    expect(cn("px-2", "px-4")).toBe("px-4")
    expect(cn(["a", { b: true, c: false }])).toBe("a b")
  })
})

describe("setStateInURL", () => {
  it("reads the current query string as an object when called with no state", () => {
    window.history.replaceState({}, "", "/page?view=search&q=debate")
    expect(setStateInURL()).toEqual({ view: "search", q: "debate" })
  })

  it("writes parameters by replacing the current history entry", () => {
    const replace = vi.spyOn(window.history, "replaceState")
    const push = vi.spyOn(window.history, "pushState")
    expect(setStateInURL({ view: "search", n: "3" })).toEqual({ view: "search", n: "3" })
    expect(window.location.search).toBe("?view=search&n=3")
    expect(replace).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
  })

  it("pushes a new history entry when asked, so Back works", () => {
    const push = vi.spyOn(window.history, "pushState")
    setStateInURL({ view: "results" }, { addToBrowserHistory: true })
    expect(push).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe("?view=results")
  })

  it("removes parameters set to null, undefined or an empty string, keeping the rest", () => {
    window.history.replaceState({}, "", "/page?a=1&b=2&c=3&d=4")
    expect(setStateInURL({ a: null, b: undefined, c: "" })).toEqual({ d: "4" })
    expect(window.location.search).toBe("?d=4")
  })

  it("with removeNullish off keeps an empty string but still ignores null and undefined", () => {
    window.history.replaceState({}, "", "/page?keep=1")
    expect(setStateInURL({ empty: "", gone: null, missing: undefined }, { removeNullish: false })).toEqual({
      keep: "1",
      empty: "",
    })
  })

  it("does not touch history for an empty state object", () => {
    const replace = vi.spyOn(window.history, "replaceState")
    setStateInURL({})
    expect(replace).not.toHaveBeenCalled()
  })

  it("leaves other URL parts alone", () => {
    window.history.replaceState({}, "", "/page?x=1#section")
    setStateInURL({ y: "2" })
    expect(window.location.pathname).toBe("/page")
    expect(window.location.hash).toBe("#section")
  })
})
