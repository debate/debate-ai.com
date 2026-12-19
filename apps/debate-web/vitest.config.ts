import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite-plus";

// Note: debate-editor's assembled `src/` and debate-tabroom's vendored Tabroom
// `src/` are included via measuredPackageSources (coverage.include). CardMirror
// upstream under packages/research/debate-editor/vendor/cardmirror is assemble input only.

/**
 * Monorepo-wide Vitest config, kept here alongside the web app rather than at
 * the repo root so the root stays free of tool configs.
 *
 * Every workspace package under `packages/<domain>/*` is registered as a
 * project, and so are the three apps with tests (this web app, the browser
 * extension and the native wrapper), so a single `bun run test` (at the root
 * or in this folder) runs every suite, and a single `bun run coverage`
 * produces one merged `coverage/lcov.info` covering both `packages/` and
 * `apps/` for Codecov to ingest.
 *
 * `root` is pinned to the repo root so the globs below resolve the same way no
 * matter which directory Vitest is invoked from.
 */
const repoRoot = path.resolve(import.meta.dirname, "../..");

/**
 * Every package's `src/`, except git submodules / optional local clones of full
 * upstream apps (their own toolchains). debate-editor commits its assembled
 * `src/` (vendored CardMirror + patch + overlay); Tabroom lives in
 * `packages/tournaments/debate-tabroom/src/`.
 */
const EXCLUDED_PACKAGE_DIRS = new Set([
  "debate-rankings-sync-data",
  "debate-editor-cardmirror",
  "debate-tournaments-tabroom",
]);

/** `domain/pkg` paths under `packages/` that are real workspace packages. */
function listNestedPackageRels() {
  const packagesRoot = path.join(repoRoot, "packages");
  const rels = [];
  for (const domain of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!domain.isDirectory()) continue;
    const domainPath = path.join(packagesRoot, domain.name);
    // Domain folders have no package.json; a leftover flat package at
    // packages/<pkg> would, and must not be registered as a Vitest project.
    if (existsSync(path.join(domainPath, "package.json"))) continue;
    for (const pkg of readdirSync(domainPath, { withFileTypes: true })) {
      if (!pkg.isDirectory() || EXCLUDED_PACKAGE_DIRS.has(pkg.name)) continue;
      rels.push(`${domain.name}/${pkg.name}`);
    }
  }
  return rels;
}

const measuredPackageSources = listNestedPackageRels().map(
  (rel) => `packages/${rel}/src/**/*.{ts,tsx}`,
);

export default defineConfig({
  root: repoRoot,
  test: {
    // Nested domain layout: packages/<domain>/<pkg>. debate-help-docs is a
    // Fumadocs/Next.js site, but its few component tests (test/) run as a
    // project like any package's.
    projects: [
      "packages/*/*",
      // Git submodules / optional upstream sync clones (own toolchains; not ours to test).
      "!packages/rankings/debate-rankings-sync-data",
      "!packages/research/debate-editor-cardmirror",
      "!packages/tournaments/debate-tournaments-tabroom",
      // The browser extension carries its own config (jsdom, its own `@`
      // alias), so it's registered by path and runs under that config.
      "apps/debate-browser-ext",
      // The native wrapper is outside the workspace too: its profile ->
      // generated files mapping and offline host page run under its own config
      // (jsdom, the offline build's site constant). Its Rust tests report
      // coverage separately, from native-wrapper-ci.yml.
      "apps/debate-native-wrapper",
      // The web app has no test/ folder for the glob above to find, but parts
      // of apps/debate-ai.com/lib are plain Node libraries worth unit testing
      // (the D1 read-replication session wrapper, for one). Registered inline
      // rather than as a path, since the app's only Vitest config is this file.
      {
        // The app's own `@/…` alias, so a lib module under test resolves its
        // imports the same way the app does rather than only under `next build`.
        resolve: {
          alias: {
            "@/": `${path.join(import.meta.dirname, "")}/`,
          },
        },
        test: {
          name: "@debate-ai/ai-web",
          environment: "node",
          // `.tsx` too: the shell's error boundary is only meaningful as a
          // rendered tree, and its regression (a throw failing the *server*
          // render into a 500) is asserted through `react-dom/server`.
          include: ["apps/debate-web/lib/**/__tests__/**/*.test.ts?(x)"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reportsDirectory: path.join(repoRoot, "coverage"),
      reporter: ["text", "lcov", "html"],
      include: [
        ...measuredPackageSources,
        // debate-tabroom ships .js helpers alongside .ts; include them too.
        "packages/tournaments/debate-tabroom/src/**/*.js",
        // The web app's routes, server libraries and Worker entry.
        "apps/debate-web/{app,lib,worker}/**/*.{ts,tsx}",
        // The browser extension's source, entrypoints and UI.
        "apps/debate-browser-ext/{src,lib,entrypoints,components}/**/*.{ts,tsx}",
        // The native wrapper's JavaScript: the profile mapping configure.mjs
        // writes out, and the offline build's host page.
        "apps/debate-native-wrapper/scripts/wrapper-config.mjs",
        "apps/debate-native-wrapper/offline/**/*.{ts,tsx}",
      ],
      exclude: [
        "**/*.d.ts",
        "**/node_modules/**",
        "**/test/**",
        "**/__tests__/**",
        // Build-time stand-ins for modules the Worker can't load.
        "apps/debate-web/lib/stubs/**",
        // Data assets and generated JSON carry no logic to cover.
        "packages/rankings/debate-rankings/data/**",
        // Editor font binaries / license text under src (not executable).
        "packages/research/debate-editor/src/editor/fonts/**",
        // Editor CLI/MCP entrypoints — not imported by the Debate AI embed.
        "packages/research/debate-editor/src/tools/**",
        // Vendored CardMirror upstream (assemble input only).
        "packages/research/debate-editor/vendor/**",
      ],
    },
  },
});
