/**
 * @fileoverview Covers the `/settings?manage=` deep link into "Saved to your
 * account": building the href for each section, parsing it back, and
 * rejecting blank, malformed or unknown-section values.
 */
import { describe, expect, it } from "vitest"

import {
  SAVED_DATA_MANAGE_PARAM,
  buildSavedDataManageHref,
  isSavedDataManageKey,
  parseSavedDataManageParam,
} from "../../../src/lib/settings/saved-data-manage-link"

describe("buildSavedDataManageHref", () => {
  it("links a Tool data collection, a More saved work table and a work kind", () => {
    expect(buildSavedDataManageHref({ section: "tools", key: "flowSummaries" })).toBe(
      "/settings?manage=tools%3AflowSummaries#saved-data",
    )
    expect(buildSavedDataManageHref({ section: "more", key: "learnDecks" })).toBe(
      "/settings?manage=more%3AlearnDecks#saved-data",
    )
    expect(buildSavedDataManageHref({ section: "items", key: "docs" })).toBe("/settings?manage=docs#saved-data")
  })

  it("falls back to the plain section link for a malformed key", () => {
    expect(buildSavedDataManageHref({ section: "tools", key: "" })).toBe("/settings#saved-data")
    expect(buildSavedDataManageHref({ section: "tools", key: "a b" })).toBe("/settings#saved-data")
    expect(buildSavedDataManageHref({ section: "tools", key: "x".repeat(65) })).toBe("/settings#saved-data")
  })

  it("round-trips through URLSearchParams and the parser", () => {
    for (const target of [
      { section: "tools", key: "debateVideoFavorites" },
      { section: "more", key: "rebuttalDrills" },
      { section: "items", key: "practiceRounds" },
    ] as const) {
      const url = new URL(buildSavedDataManageHref(target), "https://example.test")
      expect(url.pathname).toBe("/settings")
      expect(url.hash).toBe("#saved-data")
      expect(parseSavedDataManageParam(url.searchParams.get(SAVED_DATA_MANAGE_PARAM))).toEqual(target)
    }
  })
})

describe("parseSavedDataManageParam", () => {
  it("reads a bare key as a work kind and trims whitespace", () => {
    expect(parseSavedDataManageParam("docs")).toEqual({ section: "items", key: "docs" })
    expect(parseSavedDataManageParam("  tools:flowKeymap ")).toEqual({ section: "tools", key: "flowKeymap" })
  })

  it("rejects missing, blank, malformed and unknown-section values", () => {
    expect(parseSavedDataManageParam(null)).toBeNull()
    expect(parseSavedDataManageParam(undefined)).toBeNull()
    expect(parseSavedDataManageParam("   ")).toBeNull()
    expect(parseSavedDataManageParam("tools:")).toBeNull()
    expect(parseSavedDataManageParam("tools:../x")).toBeNull()
    expect(parseSavedDataManageParam("tools:a:b")).toBeNull()
    expect(parseSavedDataManageParam("admin:docs")).toBeNull()
    expect(parseSavedDataManageParam("1docs")).toBeNull()
  })
})

describe("isSavedDataManageKey", () => {
  it("accepts saved-data key shapes only", () => {
    expect(isSavedDataManageKey("saved_tool-records2")).toBe(true)
    expect(isSavedDataManageKey("x".repeat(64))).toBe(true)
    expect(isSavedDataManageKey("x".repeat(65))).toBe(false)
    expect(isSavedDataManageKey("_docs")).toBe(false)
    expect(isSavedDataManageKey("docs\n")).toBe(false)
  })
})
