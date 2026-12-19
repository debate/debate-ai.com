/**
 * `importFootnotes` / `importEndnotes` — parse Word notes parts into
 * FootnoteContent maps the importer attaches to footnote nodes.
 */

import { describe, expect, it } from 'vite-plus/test';
import { importNotes } from '../src/import/footnotes.js';

const importFootnotes = (xml: string | null, rels: string | null) =>
  importNotes(xml, rels, 'w:footnotes', 'w:footnote');
const importEndnotes = (xml: string | null, rels: string | null) =>
  importNotes(xml, rels, 'w:endnotes', 'w:endnote');

const footnotesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:footnote w:type="separator" w:id="-1"><w:p/></w:footnote>
  <w:footnote w:type="continuationSeparator" w:id="0"><w:p/></w:footnote>
  <w:footnote w:id="1">
    <w:p>
      <w:r><w:footnoteRef/><w:t> </w:t></w:r>
      <w:r><w:rPr><w:b/><w:i/><w:u w:val="single"/></w:rPr><w:t>Bold italic</w:t></w:r>
      <w:r><w:tab/></w:r>
      <w:r><w:t>note</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>Second para</w:t></w:r></w:p>
  </w:footnote>
  <w:footnote w:id="2">
    <w:p>
      <w:hyperlink r:id="rId1"><w:r><w:t>link text</w:t></w:r></w:hyperlink>
    </w:p>
  </w:footnote>
</w:footnotes>`;

const footnotesRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink"
    Target="https://example.com/cite" TargetMode="External"/>
</Relationships>`;

describe('importFootnotes', () => {
  it('returns empty map for null xml', () => {
    expect(importFootnotes(null, null).size).toBe(0);
  });

  it('skips separator furniture and parses note body runs', () => {
    const map = importFootnotes(footnotesXml, null);
    expect(map.has('-1')).toBe(false);
    expect(map.has('0')).toBe(false);
    expect(map.has('1')).toBe(true);
    const note = map.get('1')!;
    expect(note).toHaveLength(2);
    // Leading spacer after footnoteRef is stripped; formatting flags kept.
    expect(note[0]![0]).toMatchObject({
      text: 'Bold italic',
      bold: true,
      italic: true,
      underline: true,
    });
    expect(note[0]!.some((r) => r.text.includes('\t'))).toBe(true);
    expect(note[0]!.some((r) => r.text === 'note')).toBe(true);
    expect(note[1]).toEqual([{ text: 'Second para' }]);
  });

  it('attaches hyperlink targets from the notes rels part', () => {
    const map = importFootnotes(footnotesXml, footnotesRels);
    const note = map.get('2')!;
    expect(note[0]![0]).toMatchObject({
      text: 'link text',
      link: 'https://example.com/cite',
    });
  });
});

describe('importEndnotes', () => {
  it('parses endnotes the same way as footnotes', () => {
    const xml = footnotesXml.replace(/footnotes/g, 'endnotes').replace(/footnote/g, 'endnote');
    const map = importEndnotes(xml, null);
    expect(map.has('1')).toBe(true);
    expect(map.get('1')![0]![0]!.text).toBe('Bold italic');
  });
});
