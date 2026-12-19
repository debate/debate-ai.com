/**
 * @fileoverview Shared Cites card Markdown compiles through fumadocs mdx-remote
 * (Markdown format) with Synergy-style highlights.
 */
import { describe, expect, it } from "vite-plus/test"
import { executeMdxSync } from "@fumadocs/mdx-remote/client"
import {
  compileSharedCiteMarkdown,
  SHARED_CITE_MD_PATH,
} from "../lib/shared-cites/compile"

describe("compileSharedCiteMarkdown", () => {
  it("compiles ==highlights== under the Synergy path and returns executable JS", async () => {
    const { compiled } = await compileSharedCiteMarkdown(
      "## Claim\n\n==Highlighted impact== and plain prose.\n",
    )
    expect(compiled).toContain("use strict")
    expect(SHARED_CITE_MD_PATH).toContain("journal/critiques/")

    const { default: Body, toc } = executeMdxSync(compiled)
    expect(typeof Body).toBe("function")
    expect(toc?.some((item) => item.url === "#claim")).toBe(true)
  }, 30_000)
})
