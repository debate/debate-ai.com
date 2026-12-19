// @vitest-environment jsdom
/**
 * @fileoverview Tests for the round sidebar's section toggles: parsing the
 * stored choice and saving it.
 */

import { afterEach, describe, expect, it } from "vite-plus/test"

import {
  DEFAULT_SIDEBAR_SECTIONS,
  SIDEBAR_SECTIONS,
  parseSidebarSections,
  readSidebarSections,
  SIDEBAR_SECTIONS_STORAGE_KEY,
  writeSidebarSections,
} from "../src/utils/sidebar-sections"

afterEach(() => localStorage.clear())

describe("sidebar sections", () => {
  it("shows every section by default", () => {
    expect(parseSidebarSections(null)).toEqual(DEFAULT_SIDEBAR_SECTIONS)
    expect(Object.values(DEFAULT_SIDEBAR_SECTIONS).every(Boolean)).toBe(true)
  })

  it("lists My Personal Documents last, shown by default", () => {
    expect(SIDEBAR_SECTIONS[SIDEBAR_SECTIONS.length - 1]?.id).toBe("files")
    expect(DEFAULT_SIDEBAR_SECTIONS.files).toBe(true)
  })

  it("shows the personal files for a layout saved before that section existed, leaving its other choices alone", () => {
    const saved = '{"speeches":true,"timer":false,"cameras":true,"shared":false,"tabs":true}'
    expect(parseSidebarSections(saved)).toEqual({
      speeches: true,
      timer: false,
      cameras: true,
      shared: false,
      tabs: true,
      files: true,
    })
  })

  it("respects a stored choice to hide the personal files", () => {
    expect(parseSidebarSections('{"files":false}').files).toBe(false)
  })

  it("keeps stored booleans and ignores anything else", () => {
    expect(parseSidebarSections('{"timer":false,"cameras":"no","bogus":false}')).toEqual({
      ...DEFAULT_SIDEBAR_SECTIONS,
      timer: false,
    })
    expect(parseSidebarSections("not json")).toEqual(DEFAULT_SIDEBAR_SECTIONS)
  })

  it("round-trips through localStorage", () => {
    writeSidebarSections({ ...DEFAULT_SIDEBAR_SECTIONS, tabs: false })
    expect(JSON.parse(localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY)!).tabs).toBe(false)
    expect(readSidebarSections().tabs).toBe(false)
  })
})
