/**
 * Style-clean XML serialization + dangling style-ref stripping.
 */

import { describe, expect, it } from 'vite-plus/test';
import { Docx } from '../src/ooxml/docx.js';
import { fixDanglingStyleRefs, serializeXmlDoc } from '../src/ooxml/style-clean/style-fixup.js';

describe('serializeXmlDoc', () => {
  it('prepends an XML declaration when the serializer omits one', () => {
    const doc = new DOMParser().parseFromString(
      `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:styleId="Normal"/></w:styles>`,
      'application/xml',
    );
    const out = serializeXmlDoc(doc);
    expect(out.startsWith('<?xml')).toBe(true);
    expect(out).toContain('w:styleId');
    // Idempotent when a declaration is already present.
    expect(serializeXmlDoc(new DOMParser().parseFromString(out, 'application/xml')).match(/<\?xml/g)).toHaveLength(1);
  });
});

describe('fixDanglingStyleRefs', () => {
  async function pack(documentXml: string, stylesXml: string): Promise<Uint8Array> {
    const d = Docx.empty();
    d.writeText('word/document.xml', documentXml);
    d.writeText('word/styles.xml', stylesXml);
    return d.toBuffer();
  }

  it('returns the input unchanged when styles.xml is missing', async () => {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>`,
    );
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>`,
    );
    const noStyles = new Uint8Array(await zip.generateAsync({ type: 'uint8array' }));
    const result = await fixDanglingStyleRefs(noStyles);
    expect(result.removed).toBe(0);
    expect(result.bytes).toBe(noStyles);
  });

  it('strips pStyle/rStyle pointing at removed style ids and basedOn xrefs', async () => {
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="KeepMe"><w:name w:val="Keep Me"/><w:basedOn w:val="Gone"/></w:style>
</w:styles>`;
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Gone"/></w:pPr><w:r><w:rPr><w:rStyle w:val="AlsoGone"/></w:rPr><w:t>x</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>ok</w:t></w:r></w:p>
  </w:body>
</w:document>`;
    const { bytes, removed } = await fixDanglingStyleRefs(await pack(document, styles));
    expect(removed).toBeGreaterThanOrEqual(3); // Gone pStyle, AlsoGone rStyle, Gone basedOn
    const out = await Docx.load(bytes);
    const docXml = (await out.readText('word/document.xml'))!;
    const stylesXml = (await out.readText('word/styles.xml'))!;
    expect(docXml).not.toContain('w:val="Gone"');
    expect(docXml).not.toContain('w:val="AlsoGone"');
    expect(docXml).toContain('w:val="Normal"');
    expect(stylesXml).not.toContain('w:val="Gone"');
    expect(stylesXml).toContain('w:styleId="KeepMe"');
  });

  it('is a no-op when every referenced style still exists', async () => {
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>`;
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t>ok</w:t></w:r></w:p></w:body>
</w:document>`;
    const input = await pack(document, styles);
    const { removed, bytes } = await fixDanglingStyleRefs(input);
    expect(removed).toBe(0);
    expect(bytes).toBe(input);
  });
});
