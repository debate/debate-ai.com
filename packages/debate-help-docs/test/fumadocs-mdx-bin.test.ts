/**
 * `@debate-ai/help-docs#typecheck` runs `fumadocs-mdx && tsc --noEmit` so the
 * `.source/` collections exist before `tsc`. fumadocs-mdx@16.0.0 removed the
 * CLI (`bin`) and the last-modified / defineDocs Config APIs this package still
 * uses — keep the 15.x pin so the binary resolves under turbo typecheck.
 */
import { accessSync, constants, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);

function resolveFumadocsMdxBin(): string {
  const pkgPath = require.resolve('fumadocs-mdx/package.json');
  const pkg = require(pkgPath) as { bin?: string | Record<string, string> };
  expect(pkg.bin, 'fumadocs-mdx must expose a CLI bin for typecheck').toBeTruthy();
  const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin!['fumadocs-mdx'];
  expect(binRel).toBeTruthy();
  return join(dirname(pkgPath), binRel);
}

describe('fumadocs-mdx typecheck binary', () => {
  it('pins fumadocs-mdx 15.x (CLI still ships; 16 removed the bin)', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
    };
    expect(pkg.scripts.typecheck).toMatch(/^fumadocs-mdx\b/);
    expect(pkg.dependencies['fumadocs-mdx']).toMatch(/^15\./);

    const installed = require('fumadocs-mdx/package.json') as {
      version: string;
      bin?: string | Record<string, string>;
    };
    expect(installed.version).toMatch(/^15\./);
    expect(installed.version).not.toMatch(/^16\./);
    expect(
      typeof installed.bin === 'string' ? installed.bin : installed.bin?.['fumadocs-mdx'],
    ).toBeTruthy();
  });

  it('resolves an executable fumadocs-mdx bin on PATH for package scripts', () => {
    const binPath = resolveFumadocsMdxBin();
    accessSync(binPath, constants.F_OK);
    expect(binPath.length).toBeGreaterThan(0);
  });
});
