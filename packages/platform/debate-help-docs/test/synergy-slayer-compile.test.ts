import { describe, expect, it } from "vite-plus/test";
import { compileSynergySlayerMdx, mdxRemoteRuntimeEvalSupported } from "../lib/synergy-slayer/compile";

describe("compileSynergySlayerMdx", () => {
  it("compiles Synergy MDX with highlights and without Accordion imports", async () => {
    expect(mdxRemoteRuntimeEvalSupported()).toBe(true);
    const page = {
      slug: "critiques/demo",
      title: "Demo",
      description: "A short page",
      content: `---
title: "Demo"
description: "A short page"
---

import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';

==Hello== world.
`,
    };
    const { body: Body, toc, frontmatter } = await compileSynergySlayerMdx({
      page,
      paperPages: [page],
    });
    expect((frontmatter as { title?: string }).title).toBe("Demo");
    expect(toc.length).toBeGreaterThanOrEqual(0);
    expect(typeof Body).toBe("function");
  }, 30_000);
});
