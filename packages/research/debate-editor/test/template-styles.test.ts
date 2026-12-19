/**
 * Style-clean template maps — rename / template / combined lookups.
 */

import { describe, expect, it } from 'vite-plus/test';
import {
  COMBINED_STYLE_MAP,
  STYLE_RENAME_MAP,
  TEMPLATE_STYLES,
} from '../src/ooxml/style-clean/template-styles.js';

describe('template-styles maps', () => {
  it('STYLE_RENAME_MAP covers common Verbatim renames', () => {
    expect(STYLE_RENAME_MAP['Heading4']).toEqual({ name: 'Heading 4', alias: 'Tag' });
    expect(STYLE_RENAME_MAP['Style13ptBold']).toEqual({ name: 'Style13ptBold', alias: 'Cite' });
    expect(STYLE_RENAME_MAP['Analytic']).toEqual({ name: 'Analytic', alias: null });
    expect(Object.keys(STYLE_RENAME_MAP).length).toBeGreaterThan(5);
  });

  it('TEMPLATE_STYLES includes template-only styles not in the rename map', () => {
    expect(TEMPLATE_STYLES['Hyperlink']).toEqual({ name: 'Hyperlink', alias: null });
    expect(TEMPLATE_STYLES['Strong']).toEqual({ name: 'Strong', alias: null });
    expect(STYLE_RENAME_MAP['Hyperlink']).toBeUndefined();
  });

  it('COMBINED_STYLE_MAP merges rename + template without dropping keys', () => {
    for (const key of Object.keys(STYLE_RENAME_MAP)) {
      expect(COMBINED_STYLE_MAP[key]).toEqual(STYLE_RENAME_MAP[key]);
    }
    for (const key of Object.keys(TEMPLATE_STYLES)) {
      expect(COMBINED_STYLE_MAP[key]).toEqual(TEMPLATE_STYLES[key]);
    }
  });
});
