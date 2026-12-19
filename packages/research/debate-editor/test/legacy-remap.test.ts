/**
 * Direct unit coverage for `remapLegacyStyles` — usage gate, mixedMode,
 * protected names, and paragraph/run remaps.
 */

import { describe, expect, it } from 'vite-plus/test';
import { Docx } from '../src/ooxml/docx.js';
import { OoxmlDoc, W } from '../src/ooxml/style-clean/ooxml-doc.js';
import { remapLegacyStyles } from '../src/ooxml/style-clean/legacy-remap.js';

const XMLNS = `xmlns:w="${W}"`;
const documentXml = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${XMLNS}><w:body>${body}</w:body></w:document>`;
const stylesXml = (styles: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${XMLNS}>${styles}</w:styles>`;

async function load(body: string, styles: string): Promise<OoxmlDoc> {
  const docx = Docx.empty();
  docx.writeText('word/document.xml', documentXml(body));
  docx.writeText('word/styles.xml', stylesXml(styles));
  return OoxmlDoc.fromDocx(docx);
}

const STYLE_NORMAL =
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>';
const STYLE_TAGS =
  '<w:style w:type="paragraph" w:styleId="Tags"><w:name w:val="Tags"/></w:style>';
const STYLE_CARDS =
  '<w:style w:type="paragraph" w:styleId="Cards"><w:name w:val="Cards"/></w:style>';
const STYLE_BLOCK =
  '<w:style w:type="paragraph" w:styleId="BlockHeadings"><w:name w:val="Block Headings"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>';
const STYLE_AUTHOR =
  '<w:style w:type="character" w:styleId="Author-Date"><w:name w:val="Author-Date"/></w:style>';
const STYLE_UNDER =
  '<w:style w:type="character" w:styleId="DebateUnderline"><w:name w:val="Debate Underline"/></w:style>';
const STYLE_HEADING4 =
  '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="Heading 4"/></w:style>';

describe('remapLegacyStyles', () => {
  it('no-ops when legacy styles are defined but unused', async () => {
    const doc = await load(
      `<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>plain</w:t></w:r></w:p>`,
      STYLE_NORMAL + STYLE_TAGS + STYLE_CARDS,
    );
    expect(remapLegacyStyles(doc, { mixedMode: false })).toBe(false);
    expect(doc.paragraphs[0]!.style.styleId).toBe('Normal');
  });

  it('no-ops for a modern Verbatim-only document', async () => {
    const doc = await load(
      `<w:p><w:pPr><w:pStyle w:val="Heading4"/></w:pPr><w:r><w:t>tag</w:t></w:r></w:p>`,
      STYLE_NORMAL + STYLE_HEADING4,
    );
    expect(remapLegacyStyles(doc, { mixedMode: true })).toBe(false);
  });

  it('remaps Tags→Heading4, Cards→Normal, and char styles when used', async () => {
    const doc = await load(
      [
        `<w:p><w:pPr><w:pStyle w:val="Tags"/></w:pPr><w:r><w:t>A tag</w:t></w:r></w:p>`,
        `<w:p><w:pPr><w:pStyle w:val="Cards"/></w:pPr><w:r><w:rPr><w:rStyle w:val="Author-Date"/></w:rPr><w:t>Smith 24</w:t></w:r></w:p>`,
        `<w:p><w:r><w:rPr><w:rStyle w:val="DebateUnderline"/></w:rPr><w:t>under</w:t></w:r></w:p>`,
      ].join(''),
      STYLE_NORMAL + STYLE_TAGS + STYLE_CARDS + STYLE_AUTHOR + STYLE_UNDER,
    );
    expect(remapLegacyStyles(doc, { mixedMode: false })).toBe(true);
    expect(doc.paragraphs[0]!.style.styleId).toBe('Heading4');
    expect(doc.paragraphs[1]!.style.styleId).toBe('Normal');
    expect(doc.paragraphs[1]!.runs[0]!.style.styleId).toBe('Style13ptBold');
    expect(doc.paragraphs[2]!.runs[0]!.style.styleId).toBe('StyleUnderline');
  });

  it('respects protected style names (never remapped)', async () => {
    const doc = await load(
      `<w:p><w:pPr><w:pStyle w:val="Tags"/></w:pPr><w:r><w:t>keep</w:t></w:r></w:p>`,
      STYLE_NORMAL + STYLE_TAGS,
    );
    expect(
      remapLegacyStyles(doc, {
        mixedMode: false,
        protectedNamesLower: new Set(['tags']),
      }),
    ).toBe(false);
    expect(doc.paragraphs[0]!.style.styleId).toBe('Tags');
  });

  it('remaps Block Headings via the outline-level heading map', async () => {
    const doc = await load(
      [
        `<w:p><w:pPr><w:pStyle w:val="BlockHeadings"/></w:pPr><w:r><w:t>Block</w:t></w:r></w:p>`,
        `<w:p><w:pPr><w:pStyle w:val="Tags"/></w:pPr><w:r><w:t>Tag</w:t></w:r></w:p>`,
      ].join(''),
      STYLE_NORMAL + STYLE_BLOCK + STYLE_TAGS,
    );
    expect(remapLegacyStyles(doc, { mixedMode: true })).toBe(true);
    // mixedMode trusts outline level 2 → Heading3 (1-based outline 2 → level 3).
    expect(doc.paragraphs[0]!.style.styleId).toMatch(/^Heading[1-4]$/);
    expect(doc.paragraphs[1]!.style.styleId).toBe('Heading4');
  });
});
