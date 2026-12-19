import { describe, expect, it } from "vite-plus/test";
import {
  createSynergySlayerSource,
  isSynergySlayerSqlSlug,
  synergySlayerContentPath,
  synergySlayerSqlLookupSlugs,
} from "../lib/synergy-slayer/sql-source";
import {
  mdxRemoteRuntimeEvalSupported,
  stripMdxImports,
  synergySlayerPlainMarkdown,
  synergyPagesByPath,
} from "../lib/synergy-slayer/compile";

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

describe("synergySlayerSqlLookupSlugs", () => {
  it("maps a paper folder URL to the SQL index row slug", () => {
    expect(synergySlayerSqlLookupSlugs(["journal", "critiques"])).toEqual([
      "critiques",
      "critiques/index",
    ]);
  });

  it("keeps article slugs as a single candidate", () => {
    expect(synergySlayerSqlLookupSlugs(["journal", "critiques", "01-concerned-reader-standard"])).toEqual([
      "critiques/01-concerned-reader-standard",
    ]);
  });

  it("returns nothing for non-Synergy slugs", () => {
    expect(synergySlayerSqlLookupSlugs(["journal", "call-for-papers"])).toEqual([]);
  });
});

describe("mdxRemoteRuntimeEvalSupported", () => {
  it("is true under Node/Vitest (Workers return false and skip SQL MDX remote)", () => {
    expect(mdxRemoteRuntimeEvalSupported()).toBe(true);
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
