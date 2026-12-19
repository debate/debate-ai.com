import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  frontmatter,
  parseMdcFrontmatter,
  planCursorRulesFromClaude,
  rewriteLinks,
} from "../../../../.github/scripts/sync-cursor-rules-from-claude.mjs";

// packages/platform/debate-help-docs/test → repo root
const repoRoot = join(import.meta.dirname, "../../../..");

describe("Cursor rules mirrored from .cursor notes", () => {
  it("rewrites architecture sibling links to .cursor paths", () => {
    expect(rewriteLinks("See [overview.md](overview.md).", "architecture")).toBe(
      "See [overview.md](.cursor/architecture/overview.md).",
    );
  });

  it("emits Cursor .mdc frontmatter with description and alwaysApply", () => {
    const text = frontmatter({
      description: "Example rule",
      globs: "packages/round/debate-round/**",
      alwaysApply: false,
    });
    expect(text).toContain("description: Example rule");
    expect(text).toContain("globs: packages/round/debate-round/**");
    expect(text).toContain("alwaysApply: false");
    expect(parseMdcFrontmatter(text)).toEqual({
      description: "Example rule",
      globs: "packages/round/debate-round/**",
      alwaysApply: "false",
    });
  });

  it("keeps a .mdc mirror for every planned .cursor note", () => {
    const planned = planCursorRulesFromClaude(repoRoot);
    expect(planned.length).toBeGreaterThan(10);

    const ruleFiles = new Set(
      readdirSync(join(repoRoot, ".cursor/rules")).filter((name) =>
        name.endsWith(".mdc"),
      ),
    );

    for (const { srcRel, meta } of planned) {
      const ruleName = `${meta.ruleName}.mdc`;
      expect(ruleFiles.has(ruleName), `missing ${ruleName} for ${srcRel}`).toBe(
        true,
      );
      const raw = readFileSync(join(repoRoot, ".cursor/rules", ruleName), "utf8");
      const fm = parseMdcFrontmatter(raw);
      expect(fm, ruleName).not.toBeNull();
      expect(fm?.description).toBeTruthy();
      expect(fm?.alwaysApply === "true" || fm?.alwaysApply === "false").toBe(
        true,
      );
      expect(raw).toContain(`Cursor mirror of \`${srcRel}\``);
      if (meta.alwaysApply) {
        expect(fm?.alwaysApply).toBe("true");
      } else if (meta.globs) {
        expect(fm?.globs).toBe(meta.globs);
      } else {
        // Apply-intelligently: description only, no globs.
        expect(fm?.globs).toBeUndefined();
      }
    }
  });
});
