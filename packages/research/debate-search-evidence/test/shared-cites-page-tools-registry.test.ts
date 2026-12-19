// @vitest-environment jsdom
/**
 * @fileoverview Registration seam for MDX docs menus on Shared Cites.
 */

import { afterEach, describe, expect, it } from "vite-plus/test"
import { createElement, type ReactNode } from "react"
import {
  clearSharedCitesPageTools,
  getSharedCitesPageTools,
  registerSharedCitesPageTools,
  type SharedCitesActionsContext,
  type SharedCitesPageToolsModule,
} from "../src/components/card-viewer/shared-cites-page-tools"

afterEach(() => {
  clearSharedCitesPageTools()
})

const stub: SharedCitesPageToolsModule = {
  Root: ({ children }: { context: SharedCitesActionsContext; children: ReactNode }) =>
    createElement("div", { "data-testid": "tools-root" }, children),
  Surface: ({ children }: { children: ReactNode }) =>
    createElement("div", { "data-testid": "tools-surface" }, children),
  Toolbar: ({ context }: { context: SharedCitesActionsContext }) =>
    createElement("div", {
      "data-testid": "card-action-tools",
      "data-page-key": context.pageKey,
    }),
  Viewer: ({ markdown }: { markdown: string }) =>
    createElement("div", { "data-testid": "shared-cites-mdx-body" }, markdown),
}

describe("shared cites page tools registry", () => {
  it("starts empty and accepts a registration", () => {
    expect(getSharedCitesPageTools()).toBeNull()
    registerSharedCitesPageTools(stub)
    expect(getSharedCitesPageTools()).toBe(stub)
  })

  it("clears the registration", () => {
    registerSharedCitesPageTools(stub)
    clearSharedCitesPageTools()
    expect(getSharedCitesPageTools()).toBeNull()
  })
})
