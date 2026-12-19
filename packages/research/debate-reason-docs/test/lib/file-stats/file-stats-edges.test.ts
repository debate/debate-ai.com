import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_FILE_STATS,
  computeStoredFileStats,
  formatFileHoverText,
  parseFileStatFields,
  readCmirDocJson,
  statFieldsOf,
  statsFromHtml,
  yearOf,
} from "../../../src/lib/file-stats/file-stats";

describe("statsFromHtml entity decoding", () => {
  it("counts decoded characters, not entity or tag text", () => {
    expect(statsFromHtml("<p>a&amp;b&lt;c&nbsp;d&quot;e&apos;f&gt;</p>").charCount).toBe("a&b<c d\"e'f>".length);
  });

  it("decodes decimal and hex numeric entities, and leaves invalid ones as written", () => {
    expect(statsFromHtml("&#65;&#x42;&#X43;").charCount).toBe(3);
    expect(statsFromHtml("&#0;").charCount).toBe("&#0;".length);
    expect(statsFromHtml("&#x110000;").charCount).toBe("&#x110000;".length);
  });

  it("is case-insensitive for named entities and keeps unknown ones", () => {
    expect(statsFromHtml("&AMP;").charCount).toBe(1);
    expect(statsFromHtml("&bogus;").charCount).toBe("&bogus;".length);
  });

  it("ignores script and style bodies", () => {
    expect(statsFromHtml("<style>p{color:red}</style><script>alert(1)</script>hi").charCount).toBe(2);
  });

  it("counts a card only when its class is a whole class name", () => {
    const html = '<div class="x pmd-card">a</div><div class="pmd-card_body">b</div><h3 class="pmd-block">c</h3>';
    expect(statsFromHtml(html)).toMatchObject({ quoteCount: 1, blockCount: 1 });
  });
});

describe("readCmirDocJson", () => {
  it("reads the older plain-JSON envelope without gunzipping", async () => {
    const base64 = btoa(JSON.stringify({ format: "cardmirror-doc", doc: { type: "doc", content: [] } }));
    await expect(readCmirDocJson(base64)).resolves.toEqual({ type: "doc", content: [] });
  });

  it("returns undefined when the envelope has no doc and tolerates wrapped base64", async () => {
    await expect(readCmirDocJson(btoa("{}").replace(/(.{4})/g, "$1\n"))).resolves.toBeUndefined();
  });
});

describe("computeStoredFileStats edge cases", () => {
  it("is empty for whitespace-only or missing content", async () => {
    expect(await computeStoredFileStats({ content: "   \n", format: "html" })).toEqual(EMPTY_FILE_STATS);
    expect(await computeStoredFileStats({ content: undefined as unknown as string, format: "html" })).toEqual(EMPTY_FILE_STATS);
  });

  it("counts a plain-JSON .cmir through the doc tree", async () => {
    const doc = { type: "doc", content: [{ type: "block", content: [{ type: "text", text: "abc" }] }, { type: "card" }] };
    const content = btoa(JSON.stringify({ format: "cardmirror-doc", doc }));
    expect(await computeStoredFileStats({ content, format: "cmir" })).toMatchObject({ quoteCount: 1, blockCount: 1, charCount: 3 });
  });
});

describe("stat field helpers", () => {
  it("keeps only finite numeric stat fields from an untrusted row", () => {
    expect(parseFileStatFields({ quoteCount: 3, blockCount: "2", pageCount: Number.NaN, charCount: 10, extra: 1 })).toEqual({ quoteCount: 3, charCount: 10 });
    expect(parseFileStatFields({})).toEqual({});
  });

  it("copies only the stat fields that are set, keeping zeros", () => {
    expect(statFieldsOf({ quoteCount: 0, blockCount: null, pageCount: undefined, charCount: 5 })).toEqual({ quoteCount: 0, charCount: 5 });
  });
});

describe("formatFileHoverText details", () => {
  it("estimates pages when only characters are known and defaults counts to zero", () => {
    const text = formatFileHoverText({ title: "File", charCount: 12345 });
    expect(text).toContain("Pages: ");
    expect(text).toContain("Quotes: 0");
    expect(text).not.toContain("Blocks:");
    expect(text).toContain("Characters: 12,345");
  });

  it("formats epoch seconds, epoch milliseconds, Dates and rejects invalid dates", () => {
    const seconds = formatFileHoverText({ title: "F", updatedAt: 1_700_000_000 });
    const millis = formatFileHoverText({ title: "F", updatedAt: 1_700_000_000_000 });
    expect(seconds).toBe(millis);
    expect(seconds).toMatch(/Last modified: Nov 1[45], 2023/);
    expect(formatFileHoverText({ title: "F", updatedAt: new Date("2026-03-14T12:00:00Z") })).toContain("Mar 14, 2026");
    expect(formatFileHoverText({ title: "F", updatedAt: "garbage" })).not.toContain("Last modified");
    expect(formatFileHoverText({ title: "F", updatedAt: 0 })).not.toContain("Last modified");
    expect(formatFileHoverText({ title: "F", updatedAt: "" })).not.toContain("Last modified");
  });

  it("omits a blank author and zero year", () => {
    const text = formatFileHoverText({ title: "F", author: "  ", year: 0 });
    expect(text).not.toContain("Author");
    expect(text).not.toContain("Year");
  });
});

describe("yearOf edge cases", () => {
  it("is null for empty, invalid and epoch-zero values and reads Dates", () => {
    expect(yearOf(null)).toBeNull();
    expect(yearOf(undefined)).toBeNull();
    expect(yearOf("")).toBeNull();
    expect(yearOf("nope")).toBeNull();
    expect(yearOf(0)).toBeNull();
    expect(yearOf(new Date(2026, 5, 1))).toBe(2026);
  });
});
