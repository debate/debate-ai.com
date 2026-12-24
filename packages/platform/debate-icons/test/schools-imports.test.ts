/**
 * `schools.ts` re-exports college and high-school wordmarks from
 * `@debate-ai/school-rank`. debate-icons lives under packages/platform, so
 * those relative imports go through `../../rankings/school-rank`. Every png
 * re-export must resolve to a file that exists on disk.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

const schoolsFile = path.resolve(import.meta.dirname, "../schools.ts");
const schoolsDir = path.dirname(schoolsFile);
const IMPORT_RE = /from "([^"]+\.png)"/g;

describe("@debate-ai/icons/schools png re-exports", () => {
  it("resolves every png import to a file on disk", () => {
    const source = readFileSync(schoolsFile, "utf8");
    const imports = [...source.matchAll(IMPORT_RE)].map((match) => match[1]);
    expect(imports.length).toBeGreaterThan(0);

    const missing = imports.filter((specifier) => !existsSync(path.resolve(schoolsDir, specifier)));
    expect(missing).toEqual([]);
  });

  it("re-exports college and high-school wordmarks from rankings/school-rank", () => {
    const source = readFileSync(schoolsFile, "utf8");
    expect(source).toContain('from "../../rankings/school-rank/colleges/baylor.png"');
    expect(source).toContain('from "../../rankings/school-rank/high-schools/bellarmine.png"');
    expect(source).not.toContain('from "../school-rank/');
  });
});
