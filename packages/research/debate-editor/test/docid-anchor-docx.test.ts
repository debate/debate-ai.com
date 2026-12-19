/**
 * High-value upstream Debate Editor helpers Debate AI uses when linking
 * flashcards / live zones to .docx and .cmir files.
 */
import { describe, expect, it } from "vite-plus/test";
import { Docx } from "../src/ooxml/docx";
import { gzip, isGzip } from "../src/native/codec";
import { readDocIdFromBytes, stampDocId } from "../src/docid";
import { ensureHeadingAnchor } from "../src/anchor-docx";
import { newHeadingId } from "../src/schema/ids";

async function minimalDocxWithHeading(text: string): Promise<Uint8Array> {
  const docx = Docx.empty();
  docx.writeText(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>${text}</w:t></w:r>
    </w:p>
    <w:sectPr/>
  </w:body>
</w:document>`,
  );
  return docx.toBuffer();
}

describe("readDocIdFromBytes / stampDocId", () => {
  it("round-trips a docId on a .cmir (plain and gzip)", async () => {
    const plain = new TextEncoder().encode(JSON.stringify({ formatVersion: 1, content: [] }));
    expect(await readDocIdFromBytes(plain, "cmir")).toBeNull();
    const stamped = await stampDocId(plain, "cmir", "doc-plain");
    expect(await readDocIdFromBytes(stamped, "cmir")).toBe("doc-plain");

    const gz = gzip(plain);
    expect(isGzip(gz)).toBe(true);
    const stampedGz = await stampDocId(gz, "cmir", "doc-gz");
    expect(isGzip(stampedGz)).toBe(true);
    expect(await readDocIdFromBytes(stampedGz, "cmir")).toBe("doc-gz");
  });

  it("round-trips a docId on a minimal .docx without rewriting other parts", async () => {
    const empty = await Docx.empty().toBuffer();
    expect(await readDocIdFromBytes(empty, "docx")).toBeNull();
    const stamped = await stampDocId(empty, "docx", "docx-1");
    expect(await readDocIdFromBytes(stamped, "docx")).toBe("docx-1");
  });

  it("returns null for corrupt inputs instead of throwing", async () => {
    expect(await readDocIdFromBytes(new Uint8Array([1, 2, 3]), "docx")).toBeNull();
    expect(await readDocIdFromBytes(new Uint8Array([1, 2, 3]), "cmir")).toBeNull();
  });
});

describe("ensureHeadingAnchor", () => {
  it("injects a pmd-heading bookmark on the matching paragraph", async () => {
    const bytes = await minimalDocxWithHeading("Advantage One");
    const desiredId = newHeadingId();
    const result = await ensureHeadingAnchor(bytes, 0, desiredId, "Advantage One");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.added).toBe(true);
    expect(result.headingId).toBe(desiredId);
    const again = await ensureHeadingAnchor(result.bytes, 0, newHeadingId(), "Advantage One");
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.added).toBe(false);
    expect(again.headingId).toBe(desiredId);
  });

  it("refuses to bookmark the wrong paragraph text", async () => {
    const bytes = await minimalDocxWithHeading("Advantage One");
    const result = await ensureHeadingAnchor(bytes, 0, newHeadingId(), "Different heading");
    expect(result).toMatchObject({ ok: false, reason: "text-mismatch" });
  });

  it("fails when the paragraph index is out of range", async () => {
    const bytes = await minimalDocxWithHeading("Advantage One");
    const result = await ensureHeadingAnchor(bytes, 99, newHeadingId(), "Advantage One");
    expect(result).toMatchObject({ ok: false, reason: "paragraph-not-found" });
  });
});
