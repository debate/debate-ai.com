/**
 * Style-clean XML serialization helpers.
 */

import { describe, expect, it } from 'vitest';
import { serializeXmlDoc } from '../src/ooxml/style-clean/style-fixup.js';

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
