// @vitest-environment jsdom
/**
 * @fileoverview Covers how convertDocxToHTML obtains its bytes from a URL
 * (the network is faked) and how the manual parser renders run-level
 * formatting: bold, underline and highlight set directly on a run, through a
 * character style, and switched back off.
 */

import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grab = vi.hoisted(() => vi.fn());
vi.mock("grab-url", () => ({ default: grab }));

import { convertDocxToHTML } from "../src/parsers/docx-to-html";

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

const STYLES_XML = `<?xml version="1.0"?><w:styles ${W}>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>
  <w:style w:type="character" w:styleId="Emph"><w:name w:val="Emphasis"/><w:rPr><w:b/><w:u/></w:rPr></w:style>
  <w:style w:type="character" w:styleId="Marker"><w:name w:val="Highlighted Text"/><w:rPr><w:b w:val="0"/><w:u w:val="none"/></w:rPr></w:style>
</w:styles>`;

async function makeDocx(body: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`,
  );
  zip.file("word/styles.xml", STYLES_XML);
  return zip.generateAsync({ type: "arraybuffer" });
}

const run = (text: string, props = "") =>
  `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t>${text}</w:t></w:r>`;

beforeEach(() => grab.mockReset());

describe("convertDocxToHTML from a URL", () => {
  it("downloads an http URL and converts the blob it gets back", async () => {
    const bytes = await makeDocx(`<w:p>${run("Fetched card text")}</w:p>`);
    grab.mockResolvedValueOnce({ data: new Blob([bytes]) });
    const html = await convertDocxToHTML("https://example.com/file.docx", {
      useDocxPreview: false,
    });
    expect(grab).toHaveBeenCalledWith("https://example.com/file.docx");
    expect(html).toBe("<p>Fetched card text</p>");
  });

  it("rethrows a download error", async () => {
    grab.mockResolvedValueOnce({ error: "404 Not Found" });
    await expect(
      convertDocxToHTML("https://example.com/missing.docx"),
    ).rejects.toThrow("404 Not Found");
  });

  it("rejects a response that is not a blob", async () => {
    grab.mockResolvedValueOnce({ data: "<html>login page</html>" });
    await expect(
      convertDocxToHTML("https://example.com/file.docx"),
    ).rejects.toThrow("Result is not a valid blob");
    grab.mockResolvedValueOnce({});
    await expect(
      convertDocxToHTML("https://example.com/file.docx"),
    ).rejects.toThrow("Result is not a valid blob");
  });

  it("refuses a string that is not an http URL instead of guessing a path", async () => {
    await expect(convertDocxToHTML("/local/file.docx")).rejects.toThrow(
      "Could not read DOCX input",
    );
    expect(grab).not.toHaveBeenCalled();
  });
});

describe("manual parser run formatting", () => {
  const manual = async (body: string, plainTextOnly = false) =>
    convertDocxToHTML(await makeDocx(body), {
      useDocxPreview: false,
      plainTextOnly,
    });

  it("wraps bold, underlined and highlighted runs in b, u and mark", async () => {
    const html = await manual(
      `<w:p>${run("plain ")}${run("bold ", "<w:b/>")}${run("under ", '<w:u w:val="single"/>')}${run("lit", '<w:highlight w:val="yellow"/>')}</w:p>`,
    );
    expect(html).toContain("plain <b>bold ");
    expect(html).toContain("<u>");
    expect(html).toContain("<mark>lit");
    expect(html).toContain("</mark>");
    expect(html.startsWith("<p>")).toBe(true);
  });

  it("applies a character style's formatting through w:rStyle", async () => {
    const html = await manual(
      `<w:p>${run("a ")}${run("emphasised ", '<w:rStyle w:val="Emph"/>')}${run("b")}</w:p>`,
    );
    expect(html).toContain("<u><b>emphasised ");
    expect(html).toMatch(/<\/u><\/b>|<\/b><\/u>/);
  });

  it("treats w:val=0 and w:val=none as formatting switched off", async () => {
    const html = await manual(
      `<w:p>${run("x ", '<w:b w:val="0"/><w:u w:val="none"/>')}${run("y", '<w:rStyle w:val="Marker"/>')}</w:p>`,
    );
    expect(html).toBe("<p>x y</p>");
  });

  it("ignores a run style the document never defines", async () => {
    const html = await manual(
      `<w:p>${run("kept ", '<w:rStyle w:val="Ghost"/>')}</w:p>`,
    );
    expect(html).toBe("<p>kept </p>");
  });

  it("uses a paragraph's own outline level and falls back to <p> past h6", async () => {
    const html = await manual(
      `<w:p><w:pPr><w:outlineLvl w:val="2"/></w:pPr>${run("Block")}</w:p>` +
        `<w:p><w:pPr><w:outlineLvl w:val="8"/></w:pPr>${run("Too deep")}</w:p>` +
        `<w:p><w:pPr><w:pStyle w:val="Unknown"/></w:pPr>${run("Mystery style")}</w:p>`,
    );
    expect(html).toBe("<h3>Block</h3><p>Too deep</p><p>Mystery style</p>");
  });

  it("skips empty paragraphs and whitespace-only runs", async () => {
    const html = await manual(
      `<w:p></w:p><w:p>${run("   ")}</w:p><w:p>${run("real")}</w:p>`,
    );
    expect(html).toBe("<p></p><p>real</p>");
  });

  it("separates plain-text paragraphs with whitespace and strips every tag", async () => {
    const text = await manual(
      `<w:p>${run("one ", "<w:b/>")}</w:p><w:p>${run("two")}</w:p>`,
      true,
    );
    expect(text).toBe("one two");
  });
});
