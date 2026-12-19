/**
 * @fileoverview `renderCardAiAnalysisHtml`: headings, lists, and the same
 * lockdown rules as the video-document / docs-answer Markdown renderers.
 */

import { describe, expect, it } from "vite-plus/test";
import { renderCardAiAnalysisHtml } from "../src/lib/card-ai-analysis-markdown";

describe("renderCardAiAnalysisHtml", () => {
  it("renders the coach sections as headings and bullet lists", () => {
    const html = renderCardAiAnalysisHtml(
      [
        "## Claim",
        "Western hegemony is ending as multipolarity rises.",
        "",
        "## Warrants",
        "The card cites shifting power and US overstretch.",
        "",
        "## Support score",
        "**7 / 10**",
        "",
        "## Flaws",
        "- Overclaims the tag",
        "- Missing internal link to impacts",
        "",
        "## Extensions",
        "- Draw out multipolarity impacts",
        "- Answer soft-power turn",
      ].join("\n"),
    );
    expect(html).toMatch(/<h2[^>]*>Claim<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Warrants<\/h2>/);
    expect(html).toMatch(/<h2[^>]*>Support score<\/h2>/);
    expect(html).toContain("<strong>7 / 10</strong>");
    expect(html).toMatch(/<ul>[\s\S]*<li>Overclaims the tag<\/li>/);
    expect(html).toContain("Draw out multipolarity impacts");
  });

  it("shows raw HTML as text and drops unsafe URLs", () => {
    const html = renderCardAiAnalysisHtml(
      '<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n![i](javascript:alert(2))',
    );
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("javascript:");
  });

  it("keeps safe links and opens them in a new tab", () => {
    const html = renderCardAiAnalysisHtml("[card](https://example.com/c)");
    expect(html).toContain('href="https://example.com/c"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("nofollow");
  });
});
