/**
 * `@debate-ai/help-docs#typecheck` runs `fumadocs-mdx && tsc --noEmit` so the
 * `.source/` collections exist before `tsc`. The web app's vinext/Vite build
 * loads `source.config.ts`, which imports `fumadocs-mdx/plugins/last-modified`.
 *
 * fumadocs-mdx@16.0.0 removed the CLI (`bin`) and dropped the
 * `./plugins/last-modified` export, so keep the 15.x pin (and root override)
 * until the Macro API migration lands.
 */
import { accessSync, constants, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';

const root = fileURLToPath(new URL('..', import.meta.url));
// test/ → package → packages/ → repo root
// packages/platform/debate-help-docs/test → repo root
const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
const require = createRequire(import.meta.url);

function resolveFumadocsMdxPkg(): {
  pkgPath: string;
  pkg: {
    version: string;
    bin?: string | Record<string, string>;
    exports?: Record<string, unknown>;
  };
} {
  const pkgPath = require.resolve('fumadocs-mdx/package.json');
  const pkg = require(pkgPath) as {
    version: string;
    bin?: string | Record<string, string>;
    exports?: Record<string, unknown>;
  };
  return { pkgPath, pkg };
}

function resolveFumadocsMdxBin(): string {
  const { pkgPath, pkg } = resolveFumadocsMdxPkg();
  expect(pkg.bin, 'fumadocs-mdx must expose a CLI bin for typecheck').toBeTruthy();
  const binRel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin!['fumadocs-mdx'];
  expect(binRel).toBeTruthy();
  return join(dirname(pkgPath), binRel);
}

describe('fumadocs-mdx typecheck binary + Vite plugin exports', () => {
  it('pins fumadocs-mdx 15.x in help-docs and root overrides (CLI + last-modified)', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
    };
    expect(pkg.scripts.typecheck).toMatch(/^fumadocs-mdx\b/);
    expect(pkg.dependencies['fumadocs-mdx']).toMatch(/^15\./);

    const rootPkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
      overrides?: Record<string, string>;
    };
    expect(rootPkg.overrides?.['fumadocs-mdx']).toBe('15.6.6');

    const installed = resolveFumadocsMdxPkg().pkg;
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

  it('exports ./plugins/last-modified for vinext/Vite source.config import', async () => {
    const { pkg } = resolveFumadocsMdxPkg();
    expect(pkg.exports?.['./plugins/last-modified'], 'v16 dropped this export').toBeTruthy();

    const mod = await import('fumadocs-mdx/plugins/last-modified');
    expect(mod.default).toBeTypeOf('function');
  });
});
