/**
 * @fileoverview Which tool pages offer a header **Download** of what they saved
 * to the account (`toolDataExportHref`): synced tools get every collection they
 * own in one file, a SQL tool only its mapped "More saved work" table or work
 * kind or its own export mode (`TOOL_EXPORT_MODES`), a synced tool that also keeps SQL rows its collections plus those
 * kinds and tables (`TOOL_SQL_BUNDLE_KEYS`), and a tool with SQL rows no
 * bundle covers gets nothing.
 */
import { describe, expect, it } from "vite-plus/test"

import {
  SAVED_DATA_EXPORT_PATH,
  TOOL_EXPORT_MODES,
  TOOL_KIND_EXPORT_KEYS,
  TOOL_SQL_BUNDLE_KEYS,
  TOOL_SQL_EXPORT_KEYS,
  TOOLS_WITH_UNEXPORTED_SQL,
  toolDataExportHref,
} from "../../../src/lib/tools/tool-data-export"
import { TOOL_SQL_ALONGSIDE, resolveToolStorage } from "../../../src/lib/tools/tool-storage"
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

  it("exports Prediction Markets' wallet and bets through their own export mode", () => {
    expect(toolDataExportHref("/practice/predictions", "Prediction Markets")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=predictions`)
    expect(toolDataExportHref("/practice/predictions?market=m1")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=predictions`)
  })

  it("exports account notifications through their own export mode", () => {
    expect(toolDataExportHref("/notifications", "Notifications")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=notifications`)
  })

  it("exports contacts, requests, blocks and groups through their own export mode", () => {
    expect(toolDataExportHref("/contacts", "Contacts")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=contacts`)
  })

  it("exports the file market wallet, ledger, listings and purchases through their own export mode", () => {
    expect(toolDataExportHref("/research/market", "File Market")).toBe(`${SAVED_DATA_EXPORT_PATH}?export=fileMarket`)
  })

  it("exports everything Practice Debates keeps through its own export mode, on every tab", () => {
    for (const href of ["/practice/debates", "/practice/debates?section=drills", "/practice/debates?section=topics"]) {
      expect(toolDataExportHref(href, "Practice Debates"), href).toBe(`${SAVED_DATA_EXPORT_PATH}?export=practiceDebates`)
    }
  })

  it("maps work kinds, More saved work tables and export modes only for SQL tools, never the same tool twice", () => {
    const maps = [TOOL_KIND_EXPORT_KEYS, TOOL_SQL_EXPORT_KEYS, TOOL_EXPORT_MODES]
    for (const href of maps.flatMap((map) => Object.keys(map))) {
      expect(resolveToolStorage(href)?.kind, href).toBe("sql")
      expect(maps.filter((map) => href in map), href).toHaveLength(1)
    }
  })

  it("offers nothing for an unmapped SQL tool, a derived page or an unknown route", () => {
    for (const href of ["/rank", "/news", "/not-a-tool"]) {
      expect(toolDataExportHref(href, "x"), href).toBeNull()
    }
  })

  it("adds the SQL work kinds of a tool whose main items live in its own SQL table", () => {
    const cases: Record<string, string[]> = {
      "/reason-editor": ["docs"],
      "/practice/versus-ai": ["practiceRounds"],
      "/practice/judge-decision": ["judgeDecisions"],
      "/debate": ["flows", "rounds"],
    }
    for (const [href, kinds] of Object.entries(cases)) {
      const link = toolDataExportHref(href, "x")
      expect(params(link).get("export"), href).toBe("tool")
      expect(params(link).getAll("kind"), href).toEqual(kinds)
      const storage = resolveToolStorage(href)
      expect(params(link).getAll("collection"), href).toEqual(storage?.kind === "synced" ? storage.collections : [])
    }
    expect(params(toolDataExportHref("/reason-editor")).getAll("table")).toEqual(["quickCards", "learnDecks", "learnCards"])
  })

  it("puts opponent personas in Practice vs AI's file, the page that builds them", () => {
    const link = toolDataExportHref("/practice/versus-ai", "Practice vs AI")
    expect(params(link).getAll("kind")).toEqual(["practiceRounds"])
    expect(params(link).getAll("table")).toEqual(["customOpponentPersonas"])
    expect(TOOLS_WITH_UNEXPORTED_SQL).not.toContain("/practice")
  })

  it("adds a tool's More saved work tables, and gives pages sharing its collections the same file", () => {
    const research = toolDataExportHref("/research", "Prep")
    expect(params(research).getAll("table")).toEqual(["roundPairings", "strategyRecommendations", "coachMaterials", "sprintSessions"])
    expect(params(research).has("kind")).toBe(false)
    for (const href of ["/research?section=level", "/research/agents", "/research?section=ai-coach"]) {
      expect(params(toolDataExportHref(href, "Prep")).toString(), href).toBe(params(research).toString())
    }
    expect(params(toolDataExportHref("/coaching/outcomes")).getAll("table")).toEqual(["counselPanelAssessments"])
    expect(params(toolDataExportHref("/research/cards/scoring")).getAll("table")).toEqual(["dailyBestCardComments"])
  })

  it("only bundles synced tools, and covers every tool whose main items live in SQL", () => {
    for (const href of Object.keys(TOOL_SQL_BUNDLE_KEYS)) {
      expect(resolveToolStorage(href)?.kind, href).toBe("synced")
    }
    for (const href of Object.keys(TOOL_SQL_ALONGSIDE)) {
      expect(TOOL_SQL_BUNDLE_KEYS[href]?.kinds?.length, href).toBeGreaterThan(0)
    }
  })

  it("offers nothing for a tool whose SQL rows no bundle covers", () => {
    for (const href of TOOLS_WITH_UNEXPORTED_SQL) {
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
