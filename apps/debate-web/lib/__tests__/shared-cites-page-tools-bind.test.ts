// @vitest-environment jsdom
/**
 * @fileoverview App bind registers MDX menus for Shared Cites Actions.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test"

const register = vi.fn()

vi.mock("@debate-ai/research-evidence", () => ({
  registerSharedCitesPageTools: (...args: unknown[]) => register(...args),
}))

vi.mock("@debate-ai/help-docs/shared-cites-page-tools", () => ({
  sharedCitesPageTools: { Root: "Root", Surface: "Surface", Toolbar: "Toolbar", Viewer: "Viewer" },
}))

afterEach(() => {
  register.mockClear()
  vi.resetModules()
})

describe("shared cites page tools bind", () => {
  it("registers the help-docs menu module on import", async () => {
    await import("../shared-cites-page-tools/bind")
    expect(register).toHaveBeenCalledTimes(1)
    expect(register.mock.calls[0]![0]).toEqual({
      Root: "Root",
      Surface: "Surface",
      Toolbar: "Toolbar",
      Viewer: "Viewer",
    })
  })
})
