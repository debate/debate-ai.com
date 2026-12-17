#!/usr/bin/env node
/**
 * Rebuild package.json exports so every TypeScript module under src/ has an
 * explicit subpath. Wrangler/esbuild resolve package exports without trying
 * .ts/.tsx extensions (unlike Vite/Bun), so the old "./src/*" -> "./src/*"
 * wildcard left extensionless imports like
 * "@debate-ai/rankings/src/format-count" unresolved.
 *
 * Usage:
 *   bun packages/rankings/debate-rankings/scripts/sync-package-exports.mjs
 *   bun packages/rankings/debate-rankings/scripts/sync-package-exports.mjs --check
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = path.join(root, "package.json");
const srcRoot = path.join(root, "src");

/** @param {string} dir @param {string[]} [out] */
function walkSourceFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkSourceFiles(full, out);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(ent.name)) continue;
    if (/\.test\.(ts|tsx)$/.test(ent.name)) continue;
    out.push(full);
  }
  return out;
}

/** Build the exports map that package.json should hold. */
export function buildRankingsExports() {
  /** @type {Record<string, string>} */
  const exportsMap = {
    ".": "./src/index.ts",
    "./leaderboard": "./src/leaderboard/index.ts",
    // First-class helpers used across videos/admin without a deep /src/ path.
    "./format-count": "./src/format-count.ts",
    "./view-count": "./src/view-count.tsx",
    "./data/debate-school-names": "./data/debate-school-names.ts",
    "./data/*": "./data/*",
    "./package.json": "./package.json",
  };

  const files = walkSourceFiles(srcRoot).sort((a, b) => a.localeCompare(b));
  for (const file of files) {
    const rel = path.relative(srcRoot, file).split(path.sep).join("/");
    const noExt = rel.replace(/\.(tsx|ts)$/, "");
    // Extensionless subpath (what the monorepo imports today).
    exportsMap[`./src/${noExt}`] = `./src/${rel}`;
    // Extensioned subpath (what esbuild suggests in its notes).
    exportsMap[`./src/${rel}`] = `./src/${rel}`;
  }
  return exportsMap;
}

function main() {
  const check = process.argv.includes("--check");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const nextExports = buildRankingsExports();
  const prev = JSON.stringify(pkg.exports ?? null);
  const next = JSON.stringify(nextExports);

  if (prev === next) {
    console.log(
      `exports already in sync (${Object.keys(nextExports).length} entries)`,
    );
    return;
  }

  if (check) {
    console.error(
      "packages/rankings/debate-rankings/package.json exports are stale. Run:\n" +
        "  bun packages/rankings/debate-rankings/scripts/sync-package-exports.mjs",
    );
    process.exit(1);
  }

  pkg.exports = nextExports;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(nextExports).length} export entries`);
}

const isDirectRun = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;
if (isDirectRun) main();
