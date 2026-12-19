/**
 * Regression: a recursive MDX glob inside seed.ts fileoverview JSDoc used to
 * terminate that comment early (TS1109 / TS1160 on web typecheck).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const seedTs = resolve(__dirname, '../seed.ts');

describe('synergy-slayer-mdx seed.ts JSDoc', () => {
  it('does not embed a glob whose */ would terminate the fileoverview comment', () => {
    const source = readFileSync(seedTs, 'utf8');
    expect(source).not.toMatch(/\*\*\/\*\.mdx/);
    expect(source.startsWith('/**')).toBe(true);
    // Fileoverview block ends before the first import.
    const afterHeader = source.slice(source.indexOf('*/') + 2);
    expect(afterHeader.trimStart().startsWith('import')).toBe(true);
  });
});
