import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it } from "vite-plus/test"

const root = fileURLToPath(new URL("..", import.meta.url))
const require = createRequire(import.meta.url)
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function resolveOpenapiTsBin(): string {
  const pkgPath = require.resolve("@hey-api/openapi-ts/package.json")
  const pkg = require(pkgPath) as { bin: string | Record<string, string> }
  const binRel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin["openapi-ts"]
  return join(dirname(pkgPath), binRel)
}

/**
 * `@hey-api/openapi-ts@0.99.0` crashes under TypeScript 7 because the native
 * package no longer exports `ts.SyntaxKind` (`AnyKeyword` TypeError). The
 * `0.0.0-next-*` line drops that compiler-API dependency. Keep the pin and
 * this smoke generate green so `turbo typecheck` (which depends on `generate`)
 * stays unblocked across the monorepo.
 *
 * Writes into a temp output dir — openapi-ts still deletes its configured
 * output even with `--dry-run`, so we never point at `src/generated/`.
 */
describe("openapi-ts generate", () => {
  it("pins a TypeScript-7-compatible @hey-api/openapi-ts build", () => {
    const pkg = JSON.parse(readFileSync(`${root}/package.json`, "utf8")) as {
      devDependencies: Record<string, string>
    }
    const pin = pkg.devDependencies["@hey-api/openapi-ts"]
    expect(pin).toMatch(/^0\.0\.0-next-/)

    const installed = require("@hey-api/openapi-ts/package.json") as {
      version: string
      dependencies?: Record<string, string>
    }
    expect(installed.version).toBe(pin)
    expect(installed.version).not.toBe("0.99.0")
    // Stable 0.99 still pulled typescript; next builds generate without it.
    expect(installed.dependencies?.typescript).toBeUndefined()
  })

  it("generates into a temp dir under the workspace TypeScript (no SyntaxKind crash)", () => {
    const outDir = mkdtempSync(join(tmpdir(), "debate-api-client-openapi-ts-"))
    tempDirs.push(outDir)

    const result = spawnSync(
      process.execPath,
      [
        resolveOpenapiTsBin(),
        "--input",
        "./debate-openapi.yml",
        "--output",
        outDir,
        "--plugins",
        "@hey-api/typescript",
        "--no-log-file",
        "--silent",
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: process.env,
      },
    )

    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(`${result.stderr}${result.stdout}`).not.toMatch(/AnyKeyword|SyntaxKind/)
    expect(readFileSync(join(outDir, "types.gen.ts"), "utf8")).toContain(
      "export type ClientOptions",
    )
  })
})
