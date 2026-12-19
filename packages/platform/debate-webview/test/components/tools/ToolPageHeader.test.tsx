import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { ToolPageHeader } from "../../../src/components/tools/ToolPageHeader";
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups";

describe("ToolPageHeader", () => {
  it("keeps the controls row and drops the icon / eyebrow / title / description / mini-guide filler", () => {
    const prep = ALL_TOOLS.find((tool) => tool.href === "/research")!;
    expect(prep.highlights && prep.highlights.length > 0).toBe(true);

    const html = renderToStaticMarkup(
      <ToolPageHeader
        href="/research"
        backHref="/debate"
        backLabel="round workspace"
        guide="research-collaboration"
        description="Squad research hub"
        highlights={prep.highlights}
      />,
    );

    expect(html).toContain("Back");
    expect(html).toContain("to round workspace");
    expect(html).toContain('aria-label="Docs"');
    expect(html).not.toContain(">Docs<");
    expect(html).not.toContain("What this tool does");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("Research Collaboration");
    expect(html).not.toContain("Squad research hub");
    for (const highlight of prep.highlights!) {
      expect(html).not.toContain(highlight.replace(/'/g, "&#x27;"));
    }
  });

  it("renders Docs as an icon-only control with an accessible name", () => {
    const html = renderToStaticMarkup(
      <ToolPageHeader href="/practice/drills" backHref="/debate" backLabel="round workspace" guide="practice-tools" />,
    );

    expect(html).toMatch(/aria-label="Docs"[^>]*class="[^"]*h-9 w-9/);
    expect(html).not.toMatch(/>\s*Docs\s*</);
  });

  it("still resolves an uncataloged page's explicit title for Docs tooling, without rendering it", () => {
    for (const href of ["/research/cards/library", "/research/cards/argument-library"]) {
      expect(ALL_TOOLS.some((tool) => tool.href === href)).toBe(false);
    }

    const html = renderToStaticMarkup(
      <ToolPageHeader
        href="/research/cards/library"
        backHref="/research/cards"
        backLabel="shared cards"
        title="Shared Evidence Library"
        description="Search cut cards."
        guide="research-collaboration"
      />,
    );
    expect(html).toContain("Read the Shared Evidence Library documentation");
    expect(html).not.toContain(">Shared Evidence Library</h1>");
    expect(html).not.toContain("Search cut cards.");
    expect(html).not.toContain(">/research/cards/library</h1>");
  });

  it("accepts highlights overrides without showing them", () => {
    const html = renderToStaticMarkup(
      <ToolPageHeader
        href="/practice/drills"
        backHref="/debate"
        backLabel="round workspace"
        highlights={["Custom highlight one", "Custom highlight two"]}
      />,
    );

    expect(html).not.toContain("Custom highlight one");
    expect(html).not.toContain("Custom highlight two");
    expect(html).not.toContain("What this tool does");
  });

  it("shows no account-save notice, badge or Save now button", () => {
    const html = renderToStaticMarkup(
      <ToolPageHeader href="/contacts" backHref="/tools" backLabel="tools" />,
    );
    expect(html).not.toContain("data-tool-storage-note");
    expect(html).not.toContain("to your account");
    expect(html).not.toContain("Save now");
  });

  it("still renders optional related-tool children under the controls row", () => {
    const html = renderToStaticMarkup(
      <ToolPageHeader href="/contacts" backHref="/tools" backLabel="tools">
        <a href="/related">Related tool</a>
      </ToolPageHeader>,
    );
    expect(html).toContain("Related tool");
    expect(html).toContain("Back");
  });
});
