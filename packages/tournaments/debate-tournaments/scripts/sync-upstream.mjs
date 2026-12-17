#!/usr/bin/env node
/**
 * Pulls upstream Tabroom (github.com/debate/debate-tournaments) into
 * `packages/tournaments/debate-tournaments-tabroom/` (git submodule; also cloned on demand
 * when missing) and copies the reachable parts into `packages/tournaments/debate-tabroom/src/`
 * (see `upstream.json` `vendorDir`), with this package's modifications
 * re-applied on top.
 *
 * Runtime and CI import `@debate-ai/tabroom` (committed under
 * `packages/tournaments/debate-tabroom/src/`). Prefer `bun run up` to advance the submodule
 * pin, or let this script clone the path when it is missing.
 *
 * Package layout (sync inputs → outputs):
 *   patches/     line patches applied to the upstream checkout
 *   overlay/     whole-file Workers replacements (MariaDB → D1, etc.)
 *   scripts/     this sync + seed/schema helpers
 *   migrations/  generated D1 DDL (gitignored schema) + tracked demo_tournament.sql
 *   src/         runtime adapter + React UI (not overwritten by sync)
 *   test/        unit tests
 *
 *   node scripts/sync-upstream.mjs              # re-vendor the pinned commit
 *   node scripts/sync-upstream.mjs --latest     # move the pin to upstream's branch head
 *   node scripts/sync-upstream.mjs --ref <sha>  # move the pin to a specific commit
 *   node scripts/sync-upstream.mjs --source ../some-local-clone
 *                                               # use a local clone instead of GitHub
 *   node scripts/sync-upstream.mjs --save-patch # record edits made in the clone as a patch
 *   node scripts/sync-upstream.mjs --seed       # also write .upstream-seed.sql (sample data)
 *
 * Steps:
 *  1. Ensure `packages/tournaments/debate-tournaments-tabroom/` is a clone of the repo in
 *     `upstream.json` (clone if missing; fetch otherwise) and check out the
 *     pinned commit (or `--latest` / `--ref <sha>`).
 *  2. Apply `patches/*.patch` with `git apply --3way` — small line edits to
 *     upstream files. If upstream changed the same lines, the conflict is left
 *     in the clone to resolve; then run `--save-patch` and sync again.
 *  3. Walk the import graph from `entries` and copy exactly the reachable
 *     files into `packages/tournaments/debate-tabroom/src/`, rewriting `express` and
 *     `@tabroom/types` imports to their in-package targets and marking `.ts`
 *     files `// @ts-nocheck` (upstream is type-checked upstream, not here).
 *  4. Layer `overlay/` on top — whole-file replacements for the modules that
 *     cannot run on Workers (MariaDB pool, Sequelize, winston, config.json).
 *  5. Regenerate `migrations/` (gitignored) and the boolean/date column lists
 *     from upstream's schema dump (`scripts/lib/mysql-to-sqlite.mjs`).
 *
 * `packages/tournaments/debate-tabroom/src/` is generated — edit `patches/` or `overlay/`
 * instead, so the change survives the next upstream pull.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applySchemaRules,
  booleanColumns,
  dateColumns,
  mysqlInsertsToSqlite,
  parseMysqlTables,
  seedCleanupStatements,
  tablesToSqlite,
} from "./lib/mysql-to-sqlite.mjs";
import { JUNCTIONS, SENSITIVE } from "./lib/schema-rules.mjs";
import { renderSchemaDoc } from "./lib/schema-doc.mjs";
import { upgradeStatements } from "./lib/schema-upgrade.mjs";

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = join(PKG, "upstream.json");
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const UPSTREAM = join(PKG, "../debate-tournaments-tabroom");
const VENDOR = join(PKG, config.vendorDir);
const PATCHES = join(PKG, "patches");
const OVERLAYS = join(PKG, "overlay");

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
};

const gitRaw = (...args) => execFileSync("git", ["-C", UPSTREAM, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const git = (...args) => gitRaw(...args).trim();
const log = (msg) => console.log(`[sync-upstream] ${msg}`);

// ── 1. upstream checkout (submodule or on-demand; CI uses vendored tabroom) ────
function ensureUpstreamCheckout() {
  const source = option("--source") ? resolve(option("--source")) : config.repository;
  if (!existsSync(join(UPSTREAM, ".git"))) {
    if (existsSync(UPSTREAM)) {
      // Empty leftover from the former submodule path, or a non-git directory.
      for (const entry of readdirSync(UPSTREAM)) {
        throw new Error(
          `${UPSTREAM} exists but is not a git clone (contains ${entry}). Remove it or pass --source <clone>.`,
        );
      }
      rmSync(UPSTREAM, { recursive: true, force: true });
    }
    log(`cloning ${source} into ${relative(PKG, UPSTREAM)}`);
    execFileSync("git", ["clone", "--quiet", source, UPSTREAM], { stdio: "inherit" });
    return;
  }
  git("remote", "set-url", "origin", source);
  log(`fetching ${source}`);
  execFileSync("git", ["-C", UPSTREAM, "fetch", "--quiet", "origin"], { stdio: "inherit" });
}

function resolveCommit() {
  if (option("--ref")) return git("rev-parse", `${option("--ref")}^{commit}`);
  if (flag("--latest")) return git("rev-parse", `origin/${config.branch}`);
  return config.commit;
}

// ── 2. patches ────────────────────────────────────────────────────────────────
const patchFiles = () =>
  existsSync(PATCHES) ? readdirSync(PATCHES).filter((f) => f.endsWith(".patch")).sort().map((f) => join(PATCHES, f)) : [];

function checkoutAndPatch(commit) {
  git("checkout", "--quiet", "--force", commit);
  git("clean", "-fdxq");
  for (const patch of patchFiles()) {
    try {
      git("apply", "--3way", "--whitespace=nowarn", patch);
      log(`applied ${relative(PKG, patch)}`);
    } catch (err) {
      console.error(String(err.stderr || err.message));
      console.error(
        `\n[sync-upstream] ${relative(PKG, patch)} no longer applies cleanly to ${commit.slice(0, 12)}.\n` +
          `Resolve the conflict markers in ${relative(process.cwd(), UPSTREAM)}/, then run:\n` +
          `  node scripts/sync-upstream.mjs --save-patch && node scripts/sync-upstream.mjs\n`,
      );
      process.exit(1);
    }
  }
}

function savePatch() {
  if (!existsSync(join(UPSTREAM, ".git"))) {
    throw new Error("No packages/tournaments/debate-tournaments-tabroom/ clone to save a patch from — run a sync first.");
  }
  git("add", "-A");
  const diff = gitRaw("diff", "--cached", "--binary", config.commit);
  git("reset", "--quiet");
  mkdirSync(PATCHES, { recursive: true });
  for (const old of patchFiles()) rmSync(old);
  const target = join(PATCHES, "0001-debate-ai.patch");
  if (diff.trim()) {
    writeFileSync(target, diff);
    log(`wrote ${relative(PKG, target)} (${diff.split("\n").length} lines)`);
  } else {
    log("no changes against the pinned commit; patches/ cleared");
  }
}

// ── 3. overlay ────────────────────────────────────────────────────────────────
const overlayPath = (rel) => join(OVERLAYS, rel);
const upstreamPath = (rel) => join(UPSTREAM, rel);
const sourceOf = (rel) => (existsSync(overlayPath(rel)) ? overlayPath(rel) : upstreamPath(rel));
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const exists = (rel) => isFile(overlayPath(rel)) || isFile(upstreamPath(rel));

const IMPORT_RE = /(\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\2/g;

function resolveRelative(fromRel, spec) {
  const base = posix.normalize(posix.join(posix.dirname(fromRel), spec));
  const candidates = [base, base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".d.ts"), `${base}.ts`, `${base}.js`, `${base}/index.ts`, `${base}/index.js`];
  return candidates.find((c) => !c.startsWith("..") && exists(c));
}

const packageName = (spec) => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");

function collectGraph() {
  const files = new Set();
  const externals = new Map();
  const missing = [];
  const queue = [...config.entries];
  while (queue.length) {
    const rel = queue.shift();
    if (files.has(rel)) continue;
    files.add(rel);
    const text = readFileSync(sourceOf(rel), "utf8");
    for (const m of text.matchAll(IMPORT_RE)) {
      const spec = m[3];
      if (config.importRewrites[spec]) {
        queue.push(config.importRewrites[spec]);
      } else if (spec.startsWith(".")) {
        const target = resolveRelative(rel, spec);
        if (target) queue.push(target);
        else {
          const fromVendor = resolve(VENDOR, posix.dirname(rel), spec);
          if (!fromVendor.startsWith(VENDOR)) continue;
          missing.push(`${rel} → ${spec}`);
        }
      } else {
        const name = packageName(spec);
        if (!externals.has(name)) externals.set(name, rel);
      }
    }
  }
  return { files: [...files].sort(), externals, missing };
}

function rewriteImports(rel, text) {
  return text.replace(IMPORT_RE, (whole, head, quote, spec) => {
    const target = config.importRewrites[spec];
    if (!target) return whole;
    let to = posix.relative(posix.dirname(rel), target).replace(/\.ts$/, ".js");
    if (!to.startsWith(".")) to = `./${to}`;
    return `${head}${quote}${to}${quote}`;
  });
}

function writeVendor(files, commit) {
  rmSync(VENDOR, { recursive: true, force: true });
  for (const rel of files) {
    const dest = join(VENDOR, rel);
    mkdirSync(dirname(dest), { recursive: true });
    let text = rewriteImports(rel, readFileSync(sourceOf(rel), "utf8"));
    if (rel.endsWith(".ts") && !text.startsWith("// @ts-nocheck")) text = `// @ts-nocheck\n${text}`;
    writeFileSync(dest, text);
  }
  for (const rel of config.copy ?? []) {
    if (isFile(upstreamPath(rel))) copyFileSync(upstreamPath(rel), join(VENDOR, rel));
  }
  const overlays = listFiles(OVERLAYS).map((p) => relative(OVERLAYS, p).split("\\").join("/"));
  for (const rel of overlays) {
    const src = overlayPath(rel);
    const dest = join(VENDOR, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }
  writeFileSync(
    join(VENDOR, "UPSTREAM.json"),
    `${JSON.stringify(
      {
        $comment: "Generated by debate-tournaments/scripts/sync-upstream.mjs — do not edit packages/tournaments/debate-tabroom/src by hand.",
        repository: config.repository,
        commit,
        patches: patchFiles().map((p) => relative(PKG, p)),
        overlays,
        files: files.length,
      },
      null,
      2,
    )}\n`,
  );
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

// ── 4. D1 schema ──────────────────────────────────────────────────────────────
function writeSchema(commit) {
  const dump = readFileSync(upstreamPath(config.schemaDump), "utf8");
  const tables = parseMysqlTables(dump);
  const ruled = applySchemaRules(tables);
  const kept = ruled.filter((t) => !config.skipTables.includes(t.name));
  const keptNames = new Set(kept.map((t) => t.name));
  const statements = tablesToSqlite(ruled, { skipTables: config.skipTables });
  const header = [
    `-- Generated by packages/tournaments/debate-tournaments/scripts/sync-upstream.mjs from`,
    `-- ${config.repository} @ ${commit}`,
    `-- (${config.schemaDump}). Do not edit — change the converter or upstream instead.`,
    `-- Skipped tables: ${config.skipTables.join(", ") || "none"}.`,
  ].join("\n");
  const migration = join(PKG, config.migration);
  mkdirSync(dirname(migration), { recursive: true });
  const previous = existsSync(migration) ? readFileSync(migration, "utf8") : null;
  const next = `${header}\n\n${statements.join("\n--> statement-breakpoint\n")}\n`;
  writeFileSync(migration, next);
  log(`wrote ${config.migration} (${kept.length} tables)`);
  if (previous !== null && previous !== next) writeUpgrade(previous, next, ruled, commit);

  const docPath = join(PKG, config.schemaDoc);
  writeFileSync(docPath, renderSchemaDoc(kept, readFileSync(docPath, "utf8"), { skipTables: config.skipTables }));
  log(`wrote ${relative(PKG, docPath)}`);

  const columns = join(PKG, config.columnsModule);
  mkdirSync(dirname(columns), { recursive: true });
  const sensitiveCols = new Set([...SENSITIVE.credential, ...SENSITIVE.pii]);
  writeFileSync(
    columns,
    [
      "// Generated by scripts/sync-upstream.mjs from upstream's schema dump. Do not edit.",
      "",
      "/** Columns that are TINYINT(1) — MySQL booleans — in every upstream table that has them. */",
      `export const BOOLEAN_COLUMNS: readonly string[] = ${JSON.stringify(booleanColumns(tables), null, 2)};`,
      "",
      "/** Columns holding DATETIME/TIMESTAMP/DATE values in some upstream table. */",
      `export const DATE_COLUMNS: readonly string[] = ${JSON.stringify(dateColumns(tables), null, 2)};`,
      "",
      "/** Reference columns from `scripts/lib/relationships.mjs`: `table` → `column` → target table and evidence. */",
      `export const REFERENCES: Readonly<Record<string, Readonly<Record<string, { target: string; verified: string | false }>>>> = {\n${kept
        .map((t) => [t.name, t.columns.filter((c) => c.reference && keptNames.has(c.reference))])
        .filter(([, refs]) => refs.length)
        .map(([name, refs]) => `  ${JSON.stringify(name)}: {\n${refs.map((c) => `    ${JSON.stringify(c.name)}: ${JSON.stringify({ target: c.reference, verified: c.verified })},`).join("\n")}\n  },`)
        .join("\n")}\n};`,
      "",
      "/** Public field allowlist per table: every column except credentials and personal contact details. */",
      `export const PUBLIC_COLUMNS: Readonly<Record<string, readonly string[]>> = {\n${kept
        .map((t) => `  ${JSON.stringify(t.name)}: ${JSON.stringify(t.columns.filter((c) => !sensitiveCols.has(`${t.name}.${c.name}`)).map((c) => c.name))},`)
        .join("\n")}\n};`,
      "",
      "/** Column names no table allows publicly, stripped from every API response. */",
      `export const PRIVATE_KEYS: readonly string[] = ${JSON.stringify(
        [...new Set(kept.flatMap((t) => t.columns.filter((c) => sensitiveCols.has(`${t.name}.${c.name}`)).map((c) => c.name)))]
          .filter((name) => kept.every((t) => t.columns.every((c) => c.name !== name || sensitiveCols.has(`${t.name}.${c.name}`))))
          .sort(),
        null,
        2,
      )};`,
      "",
      "/** Unique indexes with a nullable column: SQLite treats NULLs as distinct, so they admit duplicates. */",
      `export const NULLABLE_UNIQUE_INDEXES: readonly { table: string; index: string; columns: readonly string[] }[] = ${JSON.stringify(
        kept.flatMap((t) =>
          t.indexes
            .filter((ix) => ix.unique && ix.columns.some((name) => !t.columns.find((c) => c.name === name)?.notNull))
            .map((ix) => ({ table: t.name, index: `${t.name}__${ix.name}`, columns: ix.columns })),
        ),
        null,
        2,
      )};`,
      "",
      "/** Set-membership tables whose pair should be unique (`schema-rules.mjs` JUNCTIONS). */",
      `export const JUNCTIONS: Readonly<Record<string, readonly [string, string]>> = ${JSON.stringify(
        Object.fromEntries(Object.entries(JUNCTIONS).filter(([t]) => keptNames.has(t))),
        null,
        2,
      )};`,
      "",
      "/** Upstream tables created by the D1 migration. */",
      `export const TABLES: readonly string[] = ${JSON.stringify(
        tables.map((t) => t.name).filter((n) => !config.skipTables.includes(n)),
        null,
        2,
      )};`,
      "",
    ].join("\n"),
  );

  if (flag("--seed")) {
    const seedPath = join(PKG, ".upstream-seed.sql");
    const inserts = [
      ...mysqlInsertsToSqlite(dump, { skipTables: config.skipTables }),
      ...seedCleanupStatements(ruled, { skipTables: config.skipTables }),
    ];
    writeFileSync(seedPath, `${inserts.join("\n")}\n`);
    log(`wrote ${relative(PKG, seedPath)} (${inserts.length} insert statements, upstream test data)`);
  }
}

/** Writes `NNNN_tabroom_schema_upgrade.sql`, numbered after the last migration. */
function writeUpgrade(previous, next, tables, commit) {
  const dir = dirname(join(PKG, config.migration));
  const last = Math.max(...readdirSync(dir).map((f) => Number.parseInt(f, 10)).filter(Number.isFinite));
  const name = `${String(last + 1).padStart(4, "0")}_tabroom_schema_upgrade.sql`;
  const header = [
    `-- Generated by packages/tournaments/debate-tournaments/scripts/sync-upstream.mjs: upgrades a database`,
    `-- that already ran an earlier ${posix.basename(config.migration)} to the one generated from`,
    `-- ${config.repository} @ ${commit}.`,
    `-- Do not edit. It also runs cleanly on a database created from the new schema.`,
  ].join("\n");
  writeFileSync(join(dir, name), `${header}\n\n${upgradeStatements(previous, next, tables).join("\n--> statement-breakpoint\n")}\n`);
  log(`wrote ${relative(PKG, join(dir, name))} (the schema changed)`);
}

// ── main ──────────────────────────────────────────────────────────────────────
if (flag("--save-patch")) {
  savePatch();
  process.exit(0);
}

ensureUpstreamCheckout();
const commit = resolveCommit();
log(`upstream commit ${commit}`);
checkoutAndPatch(commit);

const { files, externals, missing } = collectGraph();
for (const m of missing) console.warn(`[sync-upstream] warning: unresolved import ${m}`);
const unexpected = [...externals].filter(([name]) => !config.allowedExternals.includes(name));
for (const [name, from] of unexpected) {
  console.warn(`[sync-upstream] warning: new external dependency "${name}" (imported by ${from}) — add it to package.json and allowedExternals, or overlay the importer`);
}
writeVendor(files, commit);
log(`vendored ${files.length} files into ${config.vendorDir}`);
writeSchema(commit);

if (commit !== config.commit) {
  config.commit = commit;
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
  log(`pinned upstream.json to ${commit}`);
}
if (unexpected.length) process.exitCode = 2;