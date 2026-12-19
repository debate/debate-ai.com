import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * This app is outside the Bun workspace, so `bun install` here cannot resolve
 * `catalog:` the way the root workspace can. Vite+ versions must stay explicit.
 */
describe('Vite+ pins', () => {
  it('uses explicit versions instead of workspace catalogs', () => {
    const pkg = JSON.parse(
      readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'),
    ) as { devDependencies?: Record<string, string> };

    expect(pkg.devDependencies?.['vite-plus']).toBe('1.11.1');
    expect(pkg.devDependencies?.vitest).toBe('5.1.2');
    expect(pkg.devDependencies?.['@vitest/coverage-v8']).toBe('5.1.2');
  });
});
