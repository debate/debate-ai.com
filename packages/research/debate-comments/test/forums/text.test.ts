/**
 * @fileoverview Mention tokens and markdown-to-text flattening, which the
 * server uses for excerpts and notifications.
 */

import { describe, expect, it } from "vite-plus/test";

import {
  MAX_MENTIONS_PER_POST,
  extractMentions,
  formatMention,
  markdownToPlainText,
  plainTextExcerpt,
} from "../../src/forums/text";

describe("formatMention", () => {
  it("builds the token and strips characters that would end it early", () => {
    expect(formatMention("Ana Ruiz", "u1")).toBe("@[Ana Ruiz](u1)");
    expect(formatMention("A [weird]\nname", "u2")).toBe("@[A weirdname](u2)");
    expect(formatMention("   ", "u3")).toBe("@[member](u3)");
  });
});

describe("extractMentions", () => {
  it("returns each member once, in order", () => {
    expect(extractMentions("@[Ana](u1) and @[Ben](u2) and @[Ana again](u1)")).toEqual([
      { id: "u1", name: "Ana" },
      { id: "u2", name: "Ben" },
    ]);
  });

  it("ignores bare @words and malformed tokens", () => {
    expect(extractMentions("@ana @[no id]() @[bad id](a b)")).toEqual([]);
  });

  it("caps how many members one post can notify", () => {
    const body = Array.from({ length: MAX_MENTIONS_PER_POST + 5 }, (_, i) => `@[M${i}](u${i})`).join(" ");
    expect(extractMentions(body)).toHaveLength(MAX_MENTIONS_PER_POST);
  });
});

describe("markdownToPlainText", () => {
  it("drops markers, keeps link text and mention names, and hides spoilers", () => {
    expect(
      markdownToPlainText("# Title\n> **Bold** and *it* with [a link](https://x.y) for @[Ana](u1). ||secret||"),
    ).toBe("Title Bold and it with a link for @Ana. [spoiler]");
  });

  it("keeps the contents of code fences", () => {
    expect(markdownToPlainText("```js\nconst a = 1;\n```")).toBe("const a = 1;");
  });
});

describe("plainTextExcerpt", () => {
  it("returns short text whole and cuts long text on a word", () => {
    expect(plainTextExcerpt("short", 20)).toBe("short");
    expect(plainTextExcerpt("one two three four five", 12)).toBe("one two…");
  });
});
