/**
 * @file Build-time scan of the monorepo's packages for the developer docs'
 * code graphs (`dev-docs/packages/*`).
 *
 * The site runs on Cloudflare Workers, which has no filesystem, so the
 * scanning that code-tree-graph's `DependencyGraph` / `FileTreeView` server
 * components do on every render happens here instead, once, from the Vite
 * plugin in `vite.mjs`. Each package's tree becomes a lazily loaded client
 * chunk that `components/code-graph` renders.
 *
 * Scanner vendored from code-tree-graph (github.com/OpenSourceAGI/dev-tools-starter-agent,
 * `packages/code-tree-graph/lib`); its published `dist` stubs out `fs`, so
 * the npm build can't scan.
 */
import fs from "fs";
import path from "path";
import { applyDescriptions, scanDir } from "./scan";
import type { FileTreeNode } from "./types";

export type { FileTreeNode } from "./types";

/** Skipped in every package: tests, build output, generated folders. */
const IGNORE_EVERYWHERE = ["node_modules", "dist", "coverage", "test", "tests", "__tests__", ".source"];

/**
 * Extra folders to skip per package directory, where scanning everything
 * would bury the package's code.
 */
const IGNORE_BY_PACKAGE: Record<string, string[]> = {
  // Hundreds of MDX pages, not code.
  "debate-help-docs": ["content", "dev-docs"],
  // `src/` is assembled on install from vendored CardMirror plus
  // `overlay/`; the package's own files are the rest.
  "debate-editor": ["src"],
  // Ranked OpenAlex CSV dump, not source.
  "scholar-rank": ["out"],
};

/** Upstream / optional local clones — not covered by the package code graphs. */
const SKIP_CODE_GRAPH = new Set([
  "debate-rankings-sync-data",
  // Org-fork CardMirror sync clone (runtime uses debate-editor/vendor/cardmirror).
  "debate-editor-cardmirror",
  // Vendored Tabroom API subset (`@debate-ai/tabroom`); formerly debate-tournaments-tabroom.
  "debate-tabroom",
  "debate-tournaments-tabroom",
  // Vendored Kuest prediction-market engine; graphs live under debate-predictions.
  "kuest-prediction-market",
]);

/** A package the dev docs draw a code graph for. */
export interface CodeGraphPackage {
  /**
   * Package directory basename (also the dev-docs page slug under
   * `dev-docs/packages/<dir>.mdx`).
   */
  dir: string;
  /** Path relative to `packages/` (`<domain>/<dir>`). */
  rel: string;
  /** npm name from its `package.json`. */
  name: string;
}

/** Resolve a package basename (or `domain/name`) to its path under `packages/`. */
export function resolvePackageRel(packagesRoot: string, dir: string): string {
  if (dir.includes("/")) return dir;
  for (const domain of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!domain.isDirectory()) continue;
    const candidate = path.join(packagesRoot, domain.name, dir, "package.json");
    if (fs.existsSync(candidate)) return `${domain.name}/${dir}`;
  }
  return dir;
}

/**
 * Every workspace package under `packagesRoot` that the dev docs cover: the
 * ones published as `@debate-ai/*`. Upstream trees
 * (`debate-rankings-sync-data`, `debate-editor-cardmirror`, and
 * `debate-tournaments-tabroom`) are not ours and are left out. CardMirror
 * runtime sources live under `debate-editor/vendor/cardmirror`.
 *
 * Packages live one level under domain folders (`packages/<domain>/<pkg>`).
 */
export function listCodeGraphPackages(packagesRoot: string): CodeGraphPackage[] {
  const result: CodeGraphPackage[] = [];
  for (const domain of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!domain.isDirectory()) continue;
    const domainPath = path.join(packagesRoot, domain.name);
    if (fs.existsSync(path.join(domainPath, "package.json"))) continue;
    for (const entry of fs.readdirSync(domainPath, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_CODE_GRAPH.has(entry.name)) continue;
      const pkgJson = path.join(domainPath, entry.name, "package.json");
      if (!fs.existsSync(pkgJson)) continue;
      try {
        const { name } = JSON.parse(fs.readFileSync(pkgJson, "utf8")) as { name?: string };
        if (name?.startsWith("@debate-ai/")) {
          result.push({ dir: entry.name, rel: `${domain.name}/${entry.name}`, name });
        }
      } catch {
        // Unreadable package.json: not a package we can describe.
      }
    }
  }
  return result.sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * Scan one package into a file tree with per-file analysis (imports, exports,
 * functions, types) and descriptions inferred from each file's leading JSDoc.
 *
 * `dir` may be the package basename (dev-docs slug) or `domain/basename`.
 */
export function scanPackage(packagesRoot: string, dir: string): FileTreeNode[] {
  const rel = resolvePackageRel(packagesRoot, dir);
  const root = path.join(packagesRoot, rel);
  const basename = path.basename(rel);
  const ignore = new Set([...IGNORE_EVERYWHERE, ...(IGNORE_BY_PACKAGE[basename] ?? [])]);
  return applyDescriptions(scanDir(root, root, ignore), {}, root, true);
}
