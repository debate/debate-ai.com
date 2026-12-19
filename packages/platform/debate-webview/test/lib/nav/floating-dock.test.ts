import { describe, expect, it, vi } from "vite-plus/test"

// The sidebar predicates come from the `@debate-ai/videos` barrel, which pulls
// in the whole package; read them from their module so this stays a unit test.
vi.mock("@debate-ai/videos", async () =>
  import("../../../../../videos/debate-videos/src/components/navigation/sidebar-nav/sidebar-routes"),
)

const { showsAppIconRailChrome, suppressesFloatingDesktopDock } = await import(
  "../../../src/lib/nav/floating-dock",
)

describe("suppressesFloatingDesktopDock", () => {
  it.each([
    "/reason-editor",
    "/reason-editor/my-file",
    "/reason-editor?doc=impacts/warming",
    "/vcx27/neg/cp/x",
    "/alexgul/aff/k-aff-answers",
  ])("never floats the dock over Debate Editor on %s", (path) => {
    expect(suppressesFloatingDesktopDock(path, false)).toBe(true)
    expect(suppressesFloatingDesktopDock(path, true)).toBe(true)
  })

  it.each(["/coaching", "/research", "/videos", "/research/cards"])(
    "hides it on %s while the sidebar (and its dock) is shown, as before",
    (path) => {
      expect(suppressesFloatingDesktopDock(path, false)).toBe(true)
    },
  )

  it.each(["/coaching", "/research", "/videos"])("floats it on %s once the sidebar is hidden", (path) => {
    expect(suppressesFloatingDesktopDock(path, true)).toBe(false)
  })

  it("keeps the floating dock on a workspace with no sidebar-hosted dock", () => {
    expect(suppressesFloatingDesktopDock("/debate", false)).toBe(false)
    expect(suppressesFloatingDesktopDock("/debate", true)).toBe(false)
  })

  it("hides the floating dock whenever the labelled icon rail is visible", () => {
    expect(suppressesFloatingDesktopDock("/debate", false, true)).toBe(true)
    expect(suppressesFloatingDesktopDock("/research", true, true)).toBe(true)
  })

  it("keeps hiding it where the page's own sidebar hosts the dock", () => {
    expect(suppressesFloatingDesktopDock("/doc", true)).toBe(true)
    expect(suppressesFloatingDesktopDock("/research/docs", true)).toBe(true)
  })

  it("does not treat the help docs as the editor", () => {
    expect(suppressesFloatingDesktopDock("/docs", true)).toBe(false)
  })
})

describe("showsAppIconRailChrome", () => {
  it.each(["/research", "/videos/rounds", "/debate", "/docs/features", "/reason-editor"])(
    "is true on %s",
    (path) => {
      expect(showsAppIconRailChrome(path)).toBe(true)
    },
  )

  it("is false off the sidebar chrome", () => {
    expect(showsAppIconRailChrome("/login")).toBe(false)
    expect(showsAppIconRailChrome(null)).toBe(false)
  })
})
