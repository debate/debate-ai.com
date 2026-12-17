import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  frontmatter,
  parseMdcFrontmatter,
  planCursorRulesFromClaude,
  rewriteLinks,
} from "./sync-cursor-rules-from-claude.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("rewrites architecture sibling links to .claude paths", () => {
  assert.equal(
    rewriteLinks("See [overview.md](overview.md).", "architecture"),
    "See [overview.md](.claude/architecture/overview.md).",
  );
});

test("emits Cursor .mdc frontmatter with description and alwaysApply", () => {
  const text = frontmatter({
    description: "Example rule",
    globs: "packages/round/debate-round/**",
    alwaysApply: false,
  });
  assert.match(text, /description: Example rule/);
  assert.match(text, /globs: packages\/debate-round\/\*\*/);
  assert.match(text, /alwaysApply: false/);
  assert.deepEqual(parseMdcFrontmatter(text), {
    description: "Example rule",
    globs: "packages/round/debate-round/**",
    alwaysApply: "false",
  });
});

test("keeps a .mdc mirror for every planned .claude note", () => {
  const planned = planCursorRulesFromClaude(repoRoot);
  assert.ok(planned.length > 10);

  const ruleFiles = new Set(
    readdirSync(join(repoRoot, ".cursor/rules")).filter((name) =>
      name.endsWith(".mdc"),
    ),
  );

  for (const { srcRel, meta } of planned) {
    const ruleName = `${meta.ruleName}.mdc`;
    assert.ok(ruleFiles.has(ruleName), `missing ${ruleName} for ${srcRel}`);
    const raw = readFileSync(join(repoRoot, ".cursor/rules", ruleName), "utf8");
    const fm = parseMdcFrontmatter(raw);
    assert.ok(fm, ruleName);
    assert.ok(fm.description);
    assert.ok(fm.alwaysApply === "true" || fm.alwaysApply === "false");
    assert.ok(raw.includes(`Cursor mirror of \`${srcRel}\``));
    if (meta.alwaysApply) {
      assert.equal(fm.alwaysApply, "true");
    } else if (meta.globs) {
      assert.equal(fm.globs, meta.globs);
    } else {
      assert.equal(fm.globs, undefined);
    }
  }
});
