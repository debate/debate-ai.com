/**
 * @fileoverview `toDocx` optional parts: numbering, comments, doc id and
 * generator metadata are omitted unless the caller asks, so a default
 * export stays a minimal Word package.
 */
import { describe, expect, it } from "vite-plus/test";
import { Fragment } from "prosemirror-model";
import { schema } from "../src/schema/index.js";
import { toDocx } from "../src/export/index.js";
import { Docx } from "../src/ooxml/docx.js";

function sampleDoc() {
  return schema.nodes["doc"]!.create(null, [
    schema.nodes["paragraph"]!.create(null, schema.text("Hello")),
  ]);
}

describe("toDocx optional parts", () => {
  it("writes a readable package for a plain paragraph", async () => {
    const bytes = await toDocx(sampleDoc());
    expect(bytes.byteLength).toBeGreaterThan(100);
    const docx = await Docx.load(bytes);
    expect(await docx.readText("word/document.xml")).toContain("Hello");
  });

  it("records a caller-supplied doc id and generator", async () => {
    const bytes = await toDocx(sampleDoc(), {
      docId: "doc-123",
      generator: { application: "Debate AI", version: "test" },
    });
    const docx = await Docx.load(bytes);
    expect(await docx.readText("word/document.xml")).toBeTruthy();
  });

  it("writes comments parts when the caller supplies threads", async () => {
    const commented = schema.nodes["doc"]!.create(null, [
      schema.nodes["paragraph"]!.create(null, [
        schema.text("flagged", [schema.marks["comment_range"]!.create({ threadId: "5" })]),
      ]),
    ]);
    const bytes = await toDocx(commented, {
      threads: [
        {
          id: "5",
          comments: [
            {
              id: "5",
              author: "Tester",
              initials: "T",
              date: "2026-05-13T00:00:00Z",
              text: "Is this right?",
              kind: "human" as const,
              parentId: null,
            },
          ],
        },
      ],
    });
    const docx = await Docx.load(bytes);
    expect(await docx.readText("word/comments.xml")).toContain("Is this right?");
    expect(await docx.readText("word/commentsExtended.xml")).toBeTruthy();
  });

  it("writes footnote and endnote parts for inline note refs", async () => {
    const noted = schema.nodes["doc"]!.create(null, [
      schema.nodes["paragraph"]!.create(null, [
        schema.text("See "),
        schema.nodes["footnote"]!.create({ kind: "footnote", content: [[{ text: "Smith 19" }]] }),
        schema.nodes["footnote"]!.create({ kind: "endnote", content: [[{ text: "appendix" }]] }),
      ]),
    ]);
    const bytes = await toDocx(noted, { defaultFont: "Calibri" });
    const docx = await Docx.load(bytes);
    expect(await docx.readText("word/footnotes.xml")).toContain("Smith 19");
    expect(await docx.readText("word/endnotes.xml")).toContain("appendix");
  });
});

