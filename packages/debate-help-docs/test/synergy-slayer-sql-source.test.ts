import { describe, expect, it } from "vitest";
import { createSynergySlayerSource, isSynergySlayerSqlSlug, synergySlayerContentPath } from "../lib/synergy-slayer/sql-source";
import { stripMdxImports, synergySlayerPlainMarkdown, synergyPagesByPath } from "../lib/synergy-slayer/compile";

describe("createSynergySlayerSource", () => {
  it("maps SQL rows to Fumadocs virtual page files under journal/", () => {
    const source = createSynergySlayerSource([
      {
        slug: "critiques/index",
        title: "Synergy Slayer",
        description: "Abstract",
        content: "---\ntitle: Synergy Slayer\n---\n\nBody",
      },
    ]);
    expect(source.files).toEqual([
      {
        type: "page",
        path: "journal/critiques/index.mdx",
        data: {
          title: "Synergy Slayer",
          description: "Abstract",
          content: "---\ntitle: Synergy Slayer\n---\n\nBody",
        },
      },
    ]);
  });
});

describe("isSynergySlayerSqlSlug", () => {
  it("recognizes Synergy paper slugs under journal", () => {
    expect(isSynergySlayerSqlSlug(["journal", "critiques", "index"])).toBe(true);
    expect(isSynergySlayerSqlSlug(["journal", "call-for-papers"])).toBe(false);
    expect(isSynergySlayerSqlSlug(["features", "history"])).toBe(false);
  });
});

describe("stripMdxImports / plain markdown", () => {
  it("removes Accordion imports for mdx-remote", () => {
    const source = `---
title: "1. Title"
---

import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';

Hello ==world==.
`;
    expect(stripMdxImports(source)).not.toContain("import {");
    expect(stripMdxImports(source)).toContain("Hello ==world==.");
    expect(synergySlayerPlainMarkdown(source)).toBe("Hello ==world==.");
  });
});

describe("synergyPagesByPath", () => {
  it("keys pages by content-relative path", () => {
    expect(
      synergyPagesByPath([{ slug: "critiques/references", title: "", description: "", content: "refs" }]),
    ).toEqual({ [synergySlayerContentPath("critiques/references")]: "refs" });
  });
});
