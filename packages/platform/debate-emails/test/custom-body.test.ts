import { describe, expect, it } from "vite-plus/test";
import {
  EMAIL_TEMPLATE_STARTERS,
  WELCOME_DIGEST_TEMPLATE_STARTER,
  WELCOME_TEMPLATE_STARTER,
  isSafeEmailHref,
  parseEmailBody,
} from "../src/custom-body";

describe("isSafeEmailHref", () => {
  it.each(["https://a.co", "HTTP://a.co", "mailto:a@b.co", "/", "/research?x=1", "MAILTO:a@b.co"])("allows %s", (href) => {
    expect(isSafeEmailHref(href)).toBe(true);
  });

  it.each(["", "//evil.com", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "ftp://a.co", "docs", " https://a.co", "tel:123"])(
    "rejects %j",
    (href) => {
      expect(isSafeEmailHref(href)).toBe(false);
    },
  );
});

describe("parseEmailBody", () => {
  it("returns no blocks for empty or whitespace-only input", () => {
    expect(parseEmailBody("")).toEqual([]);
    expect(parseEmailBody("  \n\n \t \n\n")).toEqual([]);
  });

  it("normalizes CRLF and lone CR line endings", () => {
    const blocks = parseEmailBody("# Hi\r\n\r\nline one\r\nline two\r\rnext");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "paragraph"]);
    expect(blocks[1]).toMatchObject({ lines: [[{ text: "line one" }], [{ text: "line two" }]] });
  });

  it.each([
    ["# One", "One"],
    ["## Two", "Two"],
    ["### Three  ", "Three"],
  ])("parses %j as a heading", (input, text) => {
    expect(parseEmailBody(input)).toEqual([{ type: "heading", text }]);
  });

  it("does not treat #### or a hash without a space as a heading", () => {
    expect(parseEmailBody("#### Four")[0].type).toBe("paragraph");
    expect(parseEmailBody("#nospace")[0].type).toBe("paragraph");
  });

  it("keeps a heading followed by text in the same block as a paragraph", () => {
    const [block] = parseEmailBody("# Title\nbody");
    expect(block.type).toBe("paragraph");
  });

  it("parses a lone safe link as a button", () => {
    expect(parseEmailBody("[Go](/x)")).toEqual([{ type: "button", label: "Go", href: "/x" }]);
  });

  it("leaves a lone unsafe link as literal paragraph text", () => {
    expect(parseEmailBody("[Go](javascript:alert(1))")).toEqual([
      { type: "paragraph", lines: [[{ type: "text", text: "[Go](javascript:alert(1))" }]] },
    ]);
  });

  it("splits text around inline links and keeps surrounding text", () => {
    const [block] = parseEmailBody("see [docs](/docs), then [mail](mailto:a@b.co)!");
    expect(block).toEqual({
      type: "paragraph",
      lines: [
        [
          { type: "text", text: "see " },
          { type: "link", label: "docs", href: "/docs" },
          { type: "text", text: ", then " },
          { type: "link", label: "mail", href: "mailto:a@b.co" },
          { type: "text", text: "!" },
        ],
      ],
    });
  });

  it("skips an unsafe link but still parses a safe one on the same line", () => {
    const [block] = parseEmailBody("[bad](//evil.com) and [ok](https://a.co)");
    expect(block).toMatchObject({
      lines: [[{ type: "text", text: "[bad](//evil.com) and " }, { type: "link", label: "ok", href: "https://a.co" }]],
    });
  });

  it("does not match links whose label spans lines or whose target has spaces", () => {
    const [block] = parseEmailBody("[a b](/x y)");
    expect(block).toMatchObject({ lines: [[{ type: "text", text: "[a b](/x y)" }]] });
  });

  it("treats a button-looking block with multiple lines as a paragraph of links", () => {
    const [block] = parseEmailBody("[One](/1)\n[Two](/2)");
    expect(block.type).toBe("paragraph");
    expect((block as { lines: unknown[][] }).lines).toHaveLength(2);
  });

  it("keeps html-looking text as literal text for the renderer to escape", () => {
    const [block] = parseEmailBody("<b>hi</b>");
    expect(block).toMatchObject({ lines: [[{ type: "text", text: "<b>hi</b>" }]] });
  });

  it("treats any run of blank lines as a single block separator", () => {
    expect(parseEmailBody("a\n\n\n\nb")).toHaveLength(2);
  });
});

describe("WELCOME_TEMPLATE_STARTER", () => {
  it("parses into a heading, paragraphs and a final button, with only safe links", () => {
    const blocks = parseEmailBody(WELCOME_TEMPLATE_STARTER.body);
    expect(blocks[0].type).toBe("heading");
    expect(blocks.at(-1)).toEqual({ type: "button", label: "Open Debate AI", href: "/" });
    for (const block of blocks) {
      if (block.type === "paragraph") {
        for (const part of block.lines.flat()) if (part.type === "link") expect(isSafeEmailHref(part.href)).toBe(true);
      }
    }
  });
});

describe("WELCOME_DIGEST_TEMPLATE_STARTER", () => {
  it("merges welcome tools with digest highlights, without a personal greeting", () => {
    const blocks = parseEmailBody(WELCOME_DIGEST_TEMPLATE_STARTER.body);
    expect(blocks[0]).toEqual({ type: "heading", text: "Welcome to Debate AI!" });
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).not.toMatch(/^#?\s*Hi\b/i);
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).toContain("Here's what's new");
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).toContain("Top files");
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).toContain("Top rounds");
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).toContain("Policy");
    expect(WELCOME_DIGEST_TEMPLATE_STARTER.body).toContain("[Rankings](/rank)");
    expect(blocks.at(-1)).toEqual({ type: "button", label: "Open Debate AI", href: "/" });
    for (const block of blocks) {
      if (block.type === "paragraph") {
        for (const part of block.lines.flat()) if (part.type === "link") expect(isSafeEmailHref(part.href)).toBe(true);
      }
      if (block.type === "button") expect(isSafeEmailHref(block.href)).toBe(true);
    }
  });

  it("is listed with Welcome in EMAIL_TEMPLATE_STARTERS", () => {
    expect(EMAIL_TEMPLATE_STARTERS.map((starter) => starter.name)).toEqual(["Welcome", "Welcome + digest"]);
  });
});
