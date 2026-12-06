/**
 * @fileoverview Covers `buildToolStorageOverview` (Settings → General "Where
 * each tool saves"): SQL vs synced rows, derived tools dropped, parent-route
 * collections, sync states, duplicate hrefs, and the real catalog.
 */
import { describe, expect, it } from "vitest"

import type { ToolRecordHydrationResult } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror"
import { ALL_TOOLS, TOOL_GROUPS } from "../../../src/routes/tools/tool-groups"
import { resolveToolStorage } from "../../../src/lib/tools/tool-storage"
import {
  buildToolStorageOverview,
  countToolStorageRows,
  toolStorageStatusLabel,
  withStoragePagesOutsideCatalog,
} from "../../../src/lib/tools/tool-storage-overview"

const synced = { enabled: true, reconciled: true, results: [] as ToolRecordHydrationResult[] }

const groups = [
  {
    heading: "Practice",
    tools: [
      { href: "/research", label: "Prep" },
      { href: "/word-count", label: "Word Count" },
      { href: "/rank", label: "Rankings" },
    ],
  },
  { heading: "Research", tools: [{ href: "/research/cards/awards", label: "Card Awards" }] },
  { heading: "Again", tools: [{ href: "/word-count", label: "Word Count" }] },
  { heading: "Unknown", tools: [{ href: "/nope", label: "Nope" }] },
]

describe("buildToolStorageOverview", () => {
  it("lists SQL and synced tools, drops derived and unknown ones and empty groups", () => {
    const overview = buildToolStorageOverview(groups, synced)
    expect(overview.map((g) => g.heading)).toEqual(["Practice", "Research"])
    expect(overview[0].rows.map((r) => r.href)).toEqual(["/research", "/word-count"])
    expect(overview[0].rows[1]).toMatchObject({
      status: { kind: "account" },
      where: "Saved to your account: word-count rounds.",
    })
    expect(overview[0].rows[0].status).toEqual({ kind: "synced" })
  })

  it("follows the sync state for synced tools", () => {
    expect(buildToolStorageOverview(groups, { ...synced, reconciled: false })[0].rows[0].status).toEqual({
      kind: "syncing",
    })
    expect(buildToolStorageOverview(groups, { ...synced, enabled: false })[0].rows[0].status).toEqual({
      kind: "local",
    })
  })

  it("asks a signed-out visitor to sign in for SQL-backed tools instead of claiming they're saved", () => {
    const signedOut = buildToolStorageOverview(groups, { ...synced, enabled: false, reconciled: false })
    expect(signedOut[0].rows[1]).toMatchObject({
      href: "/word-count",
      status: { kind: "signIn" },
      where: "Saved to your account once you sign in: word-count rounds.",
    })
    // Signed in, the same row is saved to the account whatever the merge state.
    expect(buildToolStorageOverview(groups, { ...synced, reconciled: false })[0].rows[1].status).toEqual({
      kind: "account",
    })
  })

  it("links a signed-in single-collection tool to its Manage list, and nothing else", () => {
    const catalog = [
      {
        heading: "Mixed",
        tools: [
          { href: "/summaries", label: "Summaries" },
          { href: "/research", label: "Prep" },
          { href: "/word-count", label: "Word Count" },
        ],
      },
    ]
    const [single] = resolveToolStorage("/summaries")?.kind === "synced"
      ? (resolveToolStorage("/summaries") as { collections: string[] }).collections
      : []
    expect(single).toBeTruthy()
    const rows = buildToolStorageOverview(catalog, synced)[0].rows
    expect(rows[0].manageHref).toBe(`/settings?manage=tools%3A${single}#saved-data`)
    // Several collections (one link each would be noise) and SQL tables get none.
    expect((resolveToolStorage("/research") as { collections: string[] }).collections.length).toBeGreaterThan(1)
    expect(rows[1].manageHref).toBeUndefined()
    expect(rows[2].manageHref).toBeUndefined()
    // Signed out there is nothing in the account to manage yet.
    const signedOut = buildToolStorageOverview(catalog, { ...synced, enabled: false })[0].rows
    expect(signedOut.every((row) => row.manageHref === undefined)).toBe(true)
  })

  it("reports a failure in a collection filed under the tool's parent route", () => {
    const results: ToolRecordHydrationResult[] = [
      { collection: "evidenceLibraryEntries", adopted: 0, pushed: 0, synced: false, error: "Record too large" },
    ]
    const research = buildToolStorageOverview(groups, { ...synced, results })[1]
    expect(research.rows[0]).toMatchObject({
      href: "/research/cards/awards",
      status: { kind: "failed", error: "Record too large" },
    })
  })

  it("says a synced tool's SQL items are saved to the account, and keeps its sync status", () => {
    const [group] = buildToolStorageOverview([{ heading: "Practice", tools: [{ href: "/practice/versus-ai", label: "Practice vs AI" }] }], synced)
    expect(group.rows[0].where).toBe("Saved to your account: practice debates vs AI, plus its other settings.")
    expect(group.rows[0].status).toEqual({ kind: "synced" })
  })

  it("never tells a signed-out visitor a row is already saved to the account", () => {
    const signedOut = { ...synced, enabled: false, reconciled: false }
    const [practice] = buildToolStorageOverview(groups, signedOut)
    expect(practice.rows[0]).toMatchObject({
      href: "/research",
      status: { kind: "local" },
      where: "Kept on this device until you sign in, then saved to your account.",
    })
    const [vsAi] = buildToolStorageOverview([{ heading: "Practice", tools: [{ href: "/practice/versus-ai", label: "Practice vs AI" }] }], signedOut)
    expect(vsAi.rows[0].where).toBe(
      "Saved to your account once you sign in: practice debates vs AI. Its other settings are kept on this device until then.",
    )
    // Across the real catalog, no signed-out row opens with the signed-in claim.
    const lines = buildToolStorageOverview(TOOL_GROUPS, signedOut).flatMap((g) => g.rows.map((r) => r.where))
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line).not.toMatch(/^Saved to your account(:|\.)/)
  })

  it("gives a signed-in synced tool a plain saved line", () => {
    expect(buildToolStorageOverview(groups, synced)[0].rows[0].where).toBe("Saved to your account.")
  })

  it("covers every catalog tool that stores something", () => {
    const listed = buildToolStorageOverview(TOOL_GROUPS, synced).flatMap((g) => g.rows.map((r) => r.href))
    const storing = [...new Set(ALL_TOOLS.map((t) => t.href))].filter((href) => {
      const storage = resolveToolStorage(href)
      return storage !== null && storage.kind !== "derived"
    })
    expect(new Set(listed)).toEqual(new Set(storing))
    expect(listed).toHaveLength(new Set(listed).size)
  })
})

describe("toolStorageStatusLabel", () => {
  it("has a label for each status", () => {
    expect(toolStorageStatusLabel({ kind: "account" })).toBe("Saved to account")
    expect(toolStorageStatusLabel({ kind: "signIn" })).toBe("Sign in to save")
    expect(toolStorageStatusLabel({ kind: "local" })).toBe("This device only")
    expect(toolStorageStatusLabel({ kind: "syncing" })).toBe("Syncing…")
    expect(toolStorageStatusLabel({ kind: "synced" })).toBe("Synced")
    expect(toolStorageStatusLabel({ kind: "failed", error: "x" })).toBe("Couldn't sync")
  })
})

describe("buildToolStorageOverview query", () => {
  it("keeps every row for a blank or whitespace query", () => {
    expect(buildToolStorageOverview(groups, synced, { query: "  " })).toEqual(buildToolStorageOverview(groups, synced))
  })

  it("matches tool labels case-insensitively and drops groups left empty", () => {
    const overview = buildToolStorageOverview(groups, synced, { query: "WORD" })
    expect(overview.map((g) => g.heading)).toEqual(["Practice"])
    expect(overview[0].rows.map((r) => r.href)).toEqual(["/word-count"])
  })

  it("keeps a whole group when its heading matches", () => {
    const overview = buildToolStorageOverview(groups, synced, { query: "research" })
    expect(overview.map((g) => g.heading)).toEqual(["Research"])
    expect(overview[0].rows.map((r) => r.href)).toEqual(["/research/cards/awards"])
  })

  it("never moves a tool hidden in its first group to a later one", () => {
    // "/word-count" is also listed under "Again"; a query matching only that heading must not resurface it there.
    expect(buildToolStorageOverview(groups, synced, { query: "again" })).toEqual([])
  })

  it("returns nothing when no label or heading matches", () => {
    expect(buildToolStorageOverview(groups, synced, { query: "zzz" })).toEqual([])
  })
})

describe("countToolStorageRows", () => {
  it("adds up rows across groups", () => {
    expect(countToolStorageRows(buildToolStorageOverview(groups, synced))).toBe(3)
    expect(countToolStorageRows([])).toBe(0)
  })
})
