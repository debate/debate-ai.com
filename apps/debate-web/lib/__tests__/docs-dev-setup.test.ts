/**
 * @fileoverview Pins the minimized `/docs/dev/setup` section: only Deploy and
 * Environment variables remain as setup pages; schema references live under
 * `/docs/dev/database`. Lives here because debate-help-docs is not its own
 * Vitest project.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const SETUP = join(REPO_ROOT, "packages/platform/debate-help-docs/dev-docs/setup")
const DATABASE = join(REPO_ROOT, "packages/platform/debate-help-docs/dev-docs/database")

describe("dev-docs setup (minimized)", () => {
  it("keeps only Deploy and Environment variables as setup pages", () => {
    const pages = readdirSync(SETUP)
      .filter((name) => /\.mdx?$/.test(name))
      .sort()
    expect(pages).toEqual(["deploy.md", "environment-variables.md", "index.md"])

    const meta = JSON.parse(readFileSync(join(SETUP, "meta.json"), "utf8")) as { pages: string[] }
    expect(meta.pages).toEqual(["index", "deploy", "environment-variables"])
  })

  it("does not keep the removed small setup runbooks", () => {
    for (const gone of ["local-development.md", "operations.md", "database.md", "app-schema.md", "tabroom-schema.md"]) {
      expect(existsSync(join(SETUP, gone)), gone).toBe(false)
    }
  })

  it("hosts the schema references under database/", () => {
    expect(existsSync(join(DATABASE, "app-schema.md"))).toBe(true)
    expect(existsSync(join(DATABASE, "tabroom-drizzle-schema.md"))).toBe(true)
    expect(existsSync(join(DATABASE, "tabroom-schema.md"))).toBe(true)
    expect(existsSync(join(DATABASE, "index.md"))).toBe(true)

    const meta = JSON.parse(readFileSync(join(DATABASE, "meta.json"), "utf8")) as { pages: string[] }
    expect(meta.pages).toEqual(["index", "app-schema", "tabroom-drizzle-schema", "tabroom-schema"])
  })

  it("points Deploy at the schema create section and env catalog", () => {
    const deploy = readFileSync(join(SETUP, "deploy.md"), "utf8")
    expect(deploy).toMatch(/^## Run it locally$/m)
    expect(deploy).toMatch(/^## Create the schema$/m)
    expect(deploy).toMatch(/^## Scheduled jobs$/m)
    expect(deploy).toContain("./environment-variables.md")
    expect(deploy).toContain("../database/")
  })
})
