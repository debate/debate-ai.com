/**
 * @fileoverview Which tool pages offer a header **Download** of what they saved
 * to the account (`toolDataExportHref`): synced tools get every collection they
 * own in one file, a SQL tool only its mapped "More saved work" table or work
 * kind, and a tool that keeps other data in SQL gets nothing.
 */
import { describe, expect, it } from "vitest"

import {
  SAVED_DATA_EXPORT_PATH,
  TOOL_KIND_EXPORT_KEYS,
  TOOL_SQL_EXPORT_KEYS,
  TOOLS_WITH_UNEXPORTED_SQL,
  toolDataExportHref,
} from "../../../src/lib/tools/tool-data-export"
import { resolveToolStorage } from "../../../src/lib/tools/tool-storage"
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups"

const params = (link: string | null) => new URL(link!, "http://localhost").searchParams

describe("toolDataExportHref", () => {
  it("exports a single-collection synced tool, named after the tool", () => {
    const link = toolDataExportHref("/annotations", "Flow Annotations")
    expect(link?.startsWith(`${SAVED_DATA_EXPORT_PATH}?`)).toBe(true)
    expect(params(link).get("export")).toBe("tool")
    expect(params(link).getAll("collection")).toEqual(["flowAnnotations"])
    expect(params(link).get("name")).toBe("Flow Annotations")
  })

  it("lists every collection a multi-collection tool owns, in storage order", () => {
    const storage = resolveToolStorage("/outline")
    expect(storage?.kind === "synced" && storage.collections.length).toBeGreaterThan(1)
    const link = toolDataExportHref("/outline")
    expect(params(link).getAll("collection")).toEqual(storage?.kind === "synced" ? storage.collections : [])
  })

  it("leaves the name out when none or a blank one is given", () => {
    expect(params(toolDataExportHref("/annotations")).has("name")).toBe(false)
    expect(params(toolDataExportHref("/annotations", "   ")).has("name")).toBe(false)
  })

  it("exports a SQL tool's mapped More saved work table", () => {
    expect(toolDataExportHref("/coaching/standings", "Standings")).toBe(
      `${SAVED_DATA_EXPORT_PATH}?export=sql&key=tournamentResults`,
    )
  })

  it("exports Word Count's rounds and Speech Documents' sent speeches as their work kind", () => {
    expect(toolDataExportHref("/word-count", "Word Count")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=kind&kind=wordCountRounds`)
    expect(toolDataExportHref("/speech-documents?entry=4", "Speech Documents")).toBe(
      `${SAVED_DATA_EXPORT_PATH}?export=kind&kind=speeches`,
    )
  })

  it("maps work kinds and More saved work tables only for SQL tools, never the same tool twice", () => {
    for (const href of [...Object.keys(TOOL_KIND_EXPORT_KEYS), ...Object.keys(TOOL_SQL_EXPORT_KEYS)]) {
      expect(resolveToolStorage(href)?.kind, href).toBe("sql")
    }
    expect(Object.keys(TOOL_KIND_EXPORT_KEYS).filter((href) => href in TOOL_SQL_EXPORT_KEYS)).toEqual([])
  })

  it("offers nothing for an unmapped SQL tool, a derived page or an unknown route", () => {
    for (const href of ["/contacts", "/notifications", "/practice/debates", "/practice/predictions", "/research/market", "/rank", "/news", "/not-a-tool"]) {
      expect(toolDataExportHref(href, "x"), href).toBeNull()
    }
  })

  it("offers nothing for a synced tool whose main items live in its own SQL table", () => {
    for (const href of ["/reason-editor", "/practice/versus-ai", "/practice/judge-decision", "/debate"]) {
      expect(toolDataExportHref(href, "x"), href).toBeNull()
    }
  })

  it("offers nothing for a tool with a More saved work table, nor for pages sharing its collections", () => {
    for (const href of [
      ...TOOLS_WITH_UNEXPORTED_SQL,
      "/research?section=level",
      "/research/agents",
      "/coaching?section=ai-coach",
      "/coaching/outcomes",
      "/research/cards/scoring",
    ]) {
      expect(toolDataExportHref(href, "x"), href).toBeNull()
    }
  })

  it("only ever links collections the tool owns", () => {
    for (const tool of ALL_TOOLS) {
      const link = toolDataExportHref(tool.href, tool.label)
      if (!link || params(link).get("export") !== "tool") continue
      const storage = resolveToolStorage(tool.href)
      expect(storage?.kind, tool.href).toBe("synced")
      expect(params(link).getAll("collection"), tool.href).toEqual(storage?.kind === "synced" ? storage.collections : [])
    }
  })
})
