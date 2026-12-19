/**
 * @fileoverview Keep `package.json` `exports` in sync with `src/` so Wrangler
 * (esbuild) can resolve extensionless `@debate-ai/rankings/src/...` imports.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("package.json exports", () => {
  it("lists every src module with an exact file target (esbuild-safe)", async () => {
    const scriptUrl = pathToFileURL(
      path.join(root, "scripts/sync-package-exports.mjs"),
    ).href;
    const { buildRankingsExports } = await import(scriptUrl);
    const expected = buildRankingsExports() as Record<string, string>;
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
      exports: Record<string, string>;
    };

    expect(pkg.exports).toEqual(expected);
    expect(pkg.exports["./src/format-count"]).toBe("./src/format-count.ts");
    expect(pkg.exports["./src/view-count"]).toBe("./src/view-count.tsx");
    expect(pkg.exports["./src/leaderboard/team-label/TeamLabel"]).toBe(
      "./src/leaderboard/team-label/TeamLabel.tsx",
    );
    // No extensionless wildcards that esbuild cannot fall through.
    expect(Object.keys(pkg.exports).filter((key) => key.startsWith("./src/") && key.includes("*"))).toEqual(
      [],
    );
  });
});
