/**
 * @fileoverview After debate-icons moved to packages/platform, schools.ts still
 * re-exported school-rank wordmarks through `../school-rank`. That path only
 * resolved while the package lived under packages/rankings. vinext then failed
 * the Worker build with UNRESOLVED_IMPORT for every college and high-school png.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

const pkgRoot = path.resolve(import.meta.dirname, "..");
const schoolsSource = readFileSync(path.join(pkgRoot, "schools.ts"), "utf8");
const pngImports = [...schoolsSource.matchAll(/from "(\.[^"]+\.png)"/g)].map((match) => match[1]);

describe("schools.ts asset imports", () => {
  it("resolves every re-exported png from this package", () => {
    expect(pngImports.length).toBeGreaterThan(0);
    for (const relativePath of pngImports) {
      expect(existsSync(path.resolve(pkgRoot, relativePath)), relativePath).toBe(true);
    }
  });

  it("re-exports school-rank wordmarks from packages/rankings/school-rank", () => {
    const schoolRankImports = pngImports.filter((relativePath) => relativePath.includes("school-rank/"));
    expect(schoolRankImports.length).toBeGreaterThan(0);
    for (const relativePath of schoolRankImports) {
      expect(relativePath.startsWith("../../rankings/school-rank/"), relativePath).toBe(true);
    }
  });
});
