#!/usr/bin/env node
/**
 * Refresh `.cursor/rules/*.mdc` mirrors from `.cursor` architecture / app /
 * package notes. Keeps the workspace notes as the editable source and Cursor
 * rules as auto-attached adapters with frontmatter.
 *
 * (Historically the notes lived under `.claude/`; that tree was renamed into
 * `.cursor/` alongside `.cursor/rules`.)
 *
 * Usage: node .github/scripts/sync-cursor-rules-from-claude.mjs
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = join(scriptDir, "../..");

/** Editable notes root (architecture / apps / packages). */
const NOTES_ROOT = ".cursor";

const PACKAGE_GLOBS = {
  "dev-docs": "packages/platform/debate-help-docs/dev-docs/**",
};

/** Resolve `packages/<domain>/<name>` for Cursor rule globs (notes stay flat under `.cursor/packages/`). */
function packageSourceGlob(repoRoot, pkgName) {
  if (PACKAGE_GLOBS[pkgName]) return PACKAGE_GLOBS[pkgName];
  const packagesDir = join(repoRoot, "packages");
  if (!existsSync(packagesDir)) return `packages/${pkgName}/**`;
  for (const domain of listDirs(packagesDir)) {
    const candidate = join(packagesDir, domain.name, pkgName);
    if (existsSync(candidate)) return `packages/${domain.name}/${pkgName}/**`;
  }
  // Orphaned notes for removed packages (paper-to-web, shadcn-sidebar, …).
  return `packages/${pkgName}/**`;
}

const ARCHITECTURE = {
  "conventions.md": {
    ruleName: "architecture-conventions",
    description:
      "Repo conventions: TypeScript/ESM style, commits, PRs, tests, CI, publishing, security",
    globs: null,
    alwaysApply: true,
  },
  "overview.md": {
    ruleName: "architecture-overview",
    description:
      "Product/architecture overview: packages, shells, dependency edges between debate-* libraries",
    globs: null,
    alwaysApply: false,
  },
  "monorepo.md": {
    ruleName: "architecture-monorepo",
    description:
      "Monorepo layout: workspaces, turbo, Vitest config, apps outside workspace globs",
    globs:
      "package.json,bun.lock,turbo.json,turbo.jsonc,apps/**/package.json,packages/**/package.json",
    alwaysApply: false,
  },
  "documentation.md": {
    ruleName: "architecture-documentation",
    description:
      "Documentation layout: features vs internals MDX, /docs mounting, agent notes under .cursor",
    globs: "packages/platform/debate-help-docs/**,**/AGENTS.md,**/.cursor/**",
    alwaysApply: false,
  },
  "web-app.md": {
    ruleName: "architecture-web-app",
    description:
      "Cloudflare web app: Worker, D1, crons, service worker, deploy for apps/debate-ai.com",
    globs: "apps/debate-ai.com/**",
    alwaysApply: false,
  },
};

export function rewriteLinks(text, kind) {
  if (kind === "architecture") {
    text = text.replace(
      /\]\((overview|monorepo|documentation|web-app|conventions)\.md\)/g,
      `](${NOTES_ROOT}/architecture/$1.md)`,
    );
    text = text.replace(/\]\(\.\.\/packages\//g, `](${NOTES_ROOT}/packages/`);
    text = text.replace(/\]\(\.\.\/\.\.\/packages\//g, "](packages/");
  } else {
    text = text.replace(/\]\(\.\.\/\.\.\/architecture\//g, `](${NOTES_ROOT}/architecture/`);
    text = text.replace(/\]\(\.\.\/architecture\//g, `](${NOTES_ROOT}/architecture/`);
  }
  return text;
}

export function frontmatter({ description, globs, alwaysApply }) {
  const lines = ["---", `description: ${description}`];
  if (globs) lines.push(`globs: ${globs}`);
  lines.push(`alwaysApply: ${alwaysApply ? "true" : "false"}`);
  lines.push("---", "");
  return lines.join("\n");
}

function writeRule(repoRoot, srcRel, meta, kind) {
  const src = join(repoRoot, srcRel);
  const body = rewriteLinks(readFileSync(src, "utf8"), kind);
  const pointer = `<!-- Cursor mirror of \`${srcRel}\`. Prefer editing the ${NOTES_ROOT} source, then refresh this rule. -->\n\n`;
  let content = frontmatter(meta) + pointer + body;
  if (!content.endsWith("\n")) content += "\n";
  const destRel = join(".cursor/rules", `${meta.ruleName}.mdc`);
  writeFileSync(join(repoRoot, destRel), content);
  return { srcRel, destRel, ...meta };
}

/** List immediate child directories of `dir`, or [] when the path is missing. */
function listDirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
}

export function planCursorRulesFromClaude(repoRoot = defaultRepoRoot) {
  const planned = [];

  for (const [file, meta] of Object.entries(ARCHITECTURE)) {
    planned.push({
      srcRel: join(NOTES_ROOT, "architecture", file),
      kind: "architecture",
      meta,
    });
  }

  for (const app of listDirs(join(repoRoot, NOTES_ROOT, "apps"))) {
    const srcRel = join(NOTES_ROOT, "apps", app.name, "CLAUDE.md");
    try {
      readFileSync(join(repoRoot, srcRel));
    } catch {
      continue;
    }
    planned.push({
      srcRel,
      kind: "apps",
      meta: {
        ruleName: `apps-${app.name}`,
        description: `Workspace notes for apps/${app.name}`,
        globs: `apps/${app.name}/**`,
        alwaysApply: false,
      },
    });
  }

  for (const pkg of listDirs(join(repoRoot, NOTES_ROOT, "packages"))) {
    const srcRel = join(NOTES_ROOT, "packages", pkg.name, "CLAUDE.md");
    try {
      readFileSync(join(repoRoot, srcRel));
    } catch {
      continue;
    }
    planned.push({
      srcRel,
      kind: "packages",
      meta: {
        ruleName: `packages-${pkg.name}`,
        description: `Package notes for ${pkg.name} (boundaries, rules, dependents)`,
        globs: packageSourceGlob(repoRoot, pkg.name),
        alwaysApply: false,
      },
    });
  }

  return planned;
}

export function syncCursorRulesFromClaude(repoRoot = defaultRepoRoot) {
  mkdirSync(join(repoRoot, ".cursor/rules"), { recursive: true });
  return planCursorRulesFromClaude(repoRoot).map(({ srcRel, kind, meta }) =>
    writeRule(repoRoot, srcRel, meta, kind),
  );
}

/**
 * @param {string} text
 * @returns {{ description?: string, globs?: string, alwaysApply?: string } | null}
 */
export function parseMdcFrontmatter(text) {
  if (!text.startsWith("---\n")) return null;
  const end = text.indexOf("\n---\n", 4);
  if (end === -1) return null;
  const block = text.slice(4, end);
  /** @type {{ description?: string, globs?: string, alwaysApply?: string }} */
  const out = {};
  for (const line of block.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key === "description" || key === "globs" || key === "alwaysApply") {
      out[key] = value;
    }
  }
  return out;
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const written = syncCursorRulesFromClaude();
  console.log(`Wrote ${written.length} Cursor rules under .cursor/rules/`);
  for (const entry of written) {
    console.log(`  ${entry.destRel}`);
  }
}
