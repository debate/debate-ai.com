// @vitest-environment jsdom
/**
 * @fileoverview The forum's markdown: what each construct renders to, and —
 * the part that matters most — that nothing a member types becomes markup or
 * a script-bearing link.
 */

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { ForumMarkdown, parseBlocks, safeHref } from "../../../src/forums/ui/ForumMarkdown";
import { click, cleanup, find, mount } from "../../helpers/mount";

function html(body: string): string {
  return renderToStaticMarkup(<ForumMarkdown body={body} />);
}

describe("parseBlocks", () => {
  it("splits headings, quotes, lists, code, rules and paragraphs", () => {
    const blocks = parseBlocks(["# Title", "", "> quoted", "- one", "- two", "```ts", "const x = 1;", "```", "---", "plain", "text"].join("\n"));
    expect(blocks.map((block) => block.type)).toEqual(["heading", "quote", "list", "code", "rule", "paragraph"]);
    expect(blocks[3]).toEqual({ type: "code", lang: "ts", text: "const x = 1;" });
    expect(blocks[5]).toEqual({ type: "paragraph", text: "plain\ntext" });
  });

  it("keeps an unterminated code fence to the end of the post", () => {
    expect(parseBlocks("```\nno end")).toEqual([{ type: "code", lang: "", text: "no end" }]);
  });

  it("numbers an ordered list from its first item", () => {
    expect(parseBlocks("3. c\n4. d")).toEqual([{ type: "list", ordered: true, start: 3, items: ["c", "d"] }]);
  });
});

describe("safeHref", () => {
  it("allows http(s) and mailto only", () => {
    expect(safeHref("https://debate.ai/x")).toBe("https://debate.ai/x");
    expect(safeHref("mailto:a@b.co")).toBe("mailto:a@b.co");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    expect(safeHref("/relative")).toBeNull();
  });
});

describe("ForumMarkdown", () => {
  afterEach(async () => {
    await cleanup();
  });

  it("renders inline emphasis, code and strikethrough", () => {
    const out = html("**bold** *it* _also_ ~~gone~~ `x < y`");
    expect(out).toContain('<strong class="font-semibold">bold</strong>');
    expect(out).toContain("<em>it</em>");
    expect(out).toContain("<em>also</em>");
    expect(out).toContain("<del>gone</del>");
    expect(out).toMatch(/<code[^>]*>x &lt; y<\/code>/);
  });

  it("escapes raw HTML instead of rendering it", () => {
    const out = html('<script>alert("x")</script> <img src=x onerror=alert(1)>');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("links safe URLs with nofollow, and leaves unsafe ones as text", () => {
    const out = html("[docs](https://example.com) and [bad](javascript:alert(1)) and https://debate.ai/forums.");
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(out).not.toContain("javascript:");
    expect(out).toContain('href="https://debate.ai/forums"');
    expect(out).toContain("</a>.");
  });

  it("does not treat underscores inside words as emphasis", () => {
    expect(html("snake_case_name")).not.toContain("<em>");
  });

  it("renders mentions as chips carrying the member id", () => {
    const out = html("ping @[Ana Ruiz](u_1) please");
    expect(out).toMatch(/<span data-mention="u_1"[^>]*>@Ana Ruiz<\/span>/);
  });

  it("renders block structure: headings, lists, quotes, code and line breaks", () => {
    const out = html("# Head\n\n- a\n- b\n\n1. one\n\n> said\n\n```\n**not bold**\n```\n\nline one\nline two");
    expect(out).toContain("Head</h3>");
    expect(out).toMatch(/<ul[^>]*><li>a<\/li><li>b<\/li><\/ul>/);
    expect(out).toMatch(/<ol[^>]*><li>one<\/li><\/ol>/);
    expect(out).toMatch(/<blockquote[^>]*><p[^>]*>said<\/p><\/blockquote>/);
    expect(out).toContain("<code>**not bold**</code>");
    expect(out).toContain("line one<br/>line two");
  });

  it("hides spoilers until clicked", async () => {
    const { container } = await mount(<ForumMarkdown body="the winner is ||Ana||" />);
    const spoiler = find(container, "[role=button]");
    expect(spoiler.getAttribute("aria-expanded")).toBe("false");
    expect(spoiler.className).toContain("text-transparent");

    await click(spoiler);
    expect(spoiler.getAttribute("aria-expanded")).toBe("true");
    expect(spoiler.className).not.toContain("text-transparent");
  });
});
