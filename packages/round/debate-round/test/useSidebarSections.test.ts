// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { useSidebarSections } from "../src/hooks/useSidebarSections"
import { DEFAULT_SIDEBAR_SECTIONS, SIDEBAR_SECTIONS_STORAGE_KEY } from "../src/utils/sidebar-sections"
import { cleanup, flush, renderHook, run } from "./dom-helpers"

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe("useSidebarSections", () => {
  it("starts from the defaults when nothing is stored", async () => {
    const hook = await renderHook(() => useSidebarSections())
    await flush()
    expect(hook.result.current.sections).toEqual(DEFAULT_SIDEBAR_SECTIONS)
  })

  it("loads a saved choice on mount, keeping defaults for malformed keys", async () => {
    localStorage.setItem(SIDEBAR_SECTIONS_STORAGE_KEY, JSON.stringify({ timer: false, cameras: "no" }))
    const hook = await renderHook(() => useSidebarSections())
    await flush()
    expect(hook.result.current.sections).toEqual({ ...DEFAULT_SIDEBAR_SECTIONS, timer: false })
  })

  it("toggles one section and persists it, then resets to the defaults", async () => {
    const hook = await renderHook(() => useSidebarSections())
    await run(() => hook.result.current.setSection("cameras", false))
    expect(hook.result.current.sections.cameras).toBe(false)
    expect(hook.result.current.sections.timer).toBe(true)
    expect(JSON.parse(localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY)!).cameras).toBe(false)

    await run(() => hook.result.current.resetSections())
    expect(hook.result.current.sections).toEqual(DEFAULT_SIDEBAR_SECTIONS)
    expect(JSON.parse(localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY)!)).toEqual(DEFAULT_SIDEBAR_SECTIONS)
  })
})
