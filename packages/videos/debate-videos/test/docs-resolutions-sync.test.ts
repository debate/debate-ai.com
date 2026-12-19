/**
 * @fileoverview Keeps critique/policy JSON under `src/data/` aligned with the
 * help-docs MDX pages that are the source of truth.
 */

import { describe, it, expect } from "vite-plus/test"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { CRITIQUE_RESOLUTIONS } from "../src/lib/critique-resolutions/critique-resolutions"
import { POLICY_RESOLUTIONS } from "../src/lib/policy-resolutions/policy-resolutions"

// packages/videos/debate-videos/test → repo root
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..")

function parseCritique(md: string) {
  const body = md.replace(/^---[\s\S]*?---\n*/, "")
  const rows: { id: string; resolution: string }[] = []
  for (const part of body.split(/^## /m).slice(1)) {
    const rest = part.slice(part.indexOf("\n") + 1)
    for (const m of rest.matchAll(/^### (\d+)\. (.+)\nResolved: (.+)\n\n- Affirmative: (.+)\n- Negative: (.+)$/gm)) {
      rows.push({ id: `Crit.${m[1]}`, resolution: m[3].trim().replace(/\.$/, "") + "." })
    }
  }
  return rows
}

function parsePolicy(md: string) {
  const body = md.replace(/^---[\s\S]*?---\n*/, "")
  const rows: { id: string; resolution: string }[] = []
  for (const part of body.split(/^## /m).slice(1)) {
    const rest = part.slice(part.indexOf("\n") + 1)
    for (const m of rest.matchAll(
      /^### (\d+)\. (.+?)(?:\s*\[#.*?\])?\n\nResolved: (.+)\n\n- Pro: (.+)\n- Con: (.+)$/gm,
    )) {
      rows.push({ id: `Pol.${m[1]}`, resolution: m[3].trim().replace(/\.$/, "") + "." })
    }
  }
  return rows
}

describe("docs resolutions sync", () => {
  it("matches critique-topics.mdx", () => {
    const md = fs.readFileSync(
      path.join(root, "packages/platform/debate-help-docs/dev-docs/topics/critique-topics.mdx"),
      "utf8",
    )
    const fromDocs = parseCritique(md)
    expect(fromDocs).toHaveLength(20)
    expect(CRITIQUE_RESOLUTIONS.map((r) => [r.id, r.resolution])).toEqual(
      fromDocs.map((r) => [r.id, r.resolution]),
    )
  })

  it("matches policy-topics.mdx", () => {
    const md = fs.readFileSync(
      path.join(root, "packages/platform/debate-help-docs/dev-docs/topics/policy-topics.mdx"),
      "utf8",
    )
    const fromDocs = parsePolicy(md)
    expect(fromDocs).toHaveLength(32)
    expect(POLICY_RESOLUTIONS.map((r) => [r.id, r.resolution])).toEqual(
      fromDocs.map((r) => [r.id, r.resolution]),
    )
  })
})
