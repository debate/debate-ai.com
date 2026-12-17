/**
 * One-shot extractor: reads critique/policy MDX from debate-help-docs into
 * JSON under src/data/. Run from the repo root:
 *   bun packages/videos/debate-videos/scripts/extract-docs-resolutions.mjs
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

// packages/videos/debate-videos/scripts → repo root
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..")
const critiquePath = path.join(root, "packages/platform/debate-help-docs/dev-docs/topics/critique-topics.mdx")
const policyPath = path.join(root, "packages/platform/debate-help-docs/dev-docs/topics/policy-topics.mdx")
const outDir = path.join(root, "packages/videos/debate-videos/src/data")

function parseCritique(md) {
  const body = md.replace(/^---[\s\S]*?---\n*/, "")
  const rows = []
  for (const part of body.split(/^## /m).slice(1)) {
    const nl = part.indexOf("\n")
    const section = part.slice(0, nl).trim()
    const rest = part.slice(nl + 1)
    const items = [
      ...rest.matchAll(/^### (\d+)\. (.+)\nResolved: (.+)\n\n- Affirmative: (.+)\n- Negative: (.+)$/gm),
    ]
    for (const m of items) {
      rows.push({
        id: `Crit.${m[1]}`,
        source: Number(m[1]),
        section,
        title: m[2].trim(),
        resolution: m[3].trim().replace(/\.$/, "") + ".",
        affirmative: m[4].trim(),
        negative: m[5].trim(),
      })
    }
  }
  return rows
}

function parsePolicy(md) {
  const body = md.replace(/^---[\s\S]*?---\n*/, "")
  const rows = []
  for (const part of body.split(/^## /m).slice(1)) {
    const nl = part.indexOf("\n")
    const area = part.slice(0, nl).trim().replace(/\s*\[#.*?\]\s*$/, "")
    const rest = part.slice(nl + 1)
    const pastTopics = rest.match(/^Past topics: (.+)$/m)?.[1]?.trim() ?? ""
    const bestRaw = rest.match(/^Best resolution: Resolved: (.+)$/m)?.[1]?.trim() ?? ""
    const bestResolution = bestRaw ? bestRaw.replace(/\.$/, "") + "." : ""
    const items = [
      ...rest.matchAll(/^### (\d+)\. (.+?)(?:\s*\[#.*?\])?\n\nResolved: (.+)\n\n- Pro: (.+)\n- Con: (.+)$/gm),
    ]
    for (const m of items) {
      rows.push({
        id: `Pol.${m[1]}`,
        source: Number(m[1]),
        area,
        title: m[2].trim(),
        resolution: m[3].trim().replace(/\.$/, "") + ".",
        pro: m[4].trim(),
        con: m[5].trim(),
        pastTopics,
        bestResolution,
      })
    }
  }
  return rows
}

const critique = parseCritique(fs.readFileSync(critiquePath, "utf8"))
const policy = parsePolicy(fs.readFileSync(policyPath, "utf8"))
if (critique.length !== 20) throw new Error(`expected 20 critique, got ${critique.length}`)
if (policy.length !== 32) throw new Error(`expected 32 policy, got ${policy.length}`)

fs.writeFileSync(path.join(outDir, "critique-resolutions.json"), `${JSON.stringify(critique, null, 2)}\n`)
fs.writeFileSync(path.join(outDir, "policy-resolutions.json"), `${JSON.stringify(policy, null, 2)}\n`)
console.log(`wrote ${critique.length} critique, ${policy.length} policy`)
