import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

import { generateWrapperFiles, resolveChromeEngine } from '../scripts/wrapper-config.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const profileJson = (name: string) => JSON.parse(read(`profiles/${name}.json`));

/** Pure helpers mirrored from chrome_engine.rs for regression coverage in Vitest. */
function pickBinary(candidates: string[], exists: (p: string) => boolean): string | null {
  for (const p of candidates) if (exists(p)) return p;
  return null;
}

function tileHalves(x: number, y: number, width: number, height: number, gap: number) {
  const usable = Math.max(width - gap, 1);
  const leftW = Math.max(Math.floor(usable / 2), 1);
  const rightW = Math.max(usable - leftW, 1);
  const rightX = x + leftW + gap;
  return [x, y, leftW, height, rightX, y, rightW, height] as const;
}

function topLeftToArdiaFrame(x: number, yTop: number, width: number, height: number, displayHeight: number) {
  return [x, displayHeight - yTop - height, width, height] as const;
}

describe('chrome-engine profile + ACL', () => {
  it('enables chromeEngine on the debate-ai profile and writes generated constants', () => {
    const profile = profileJson('debate-ai');
    expect(resolveChromeEngine(profile)).toMatchObject({
      enabled: true,
      defaultUrl: 'https://debate-ai.com',
      sideTabs: true,
      tileOnLaunch: true,
    });

    const files = generateWrapperFiles(profile, 'debate-ai', { readWorkflow: () => null, warn: () => {} });
    expect(files['src-tauri/src/generated_scheme.rs']).toContain('CHROME_ENGINE_ENABLED: bool = true');
    expect(files['src-tauri/src/generated_scheme.rs']).toContain(
      'CHROME_ENGINE_DEFAULT_URL: &str = "https://debate-ai.com"',
    );
    expect(files['src-tauri/src/generated_scheme.rs']).toContain('CHROME_ENGINE_SIDE_TABS: bool = true');
    expect(files['src-tauri/src/generated_scheme.rs']).toContain(
      'CHROME_ENGINE_TILE_ON_LAUNCH: bool = true',
    );
    expect(files['dist/splash-config.js']).toContain('__WRAPPER_CHROME_ENGINE__');
    // Launch/call stay on the local settings/tray surface — not remote sites.
    expect(JSON.parse(files['src-tauri/capabilities/remote.json']).permissions).not.toEqual(
      expect.arrayContaining(['allow-chrome-engine']),
    );
  });

  it('defaults chromeEngine to off when the profile omits it', () => {
    expect(resolveChromeEngine({ url: 'https://example.com' })).toEqual({
      enabled: false,
      defaultUrl: 'https://example.com',
      sideTabs: true,
      tileOnLaunch: true,
    });
  });

  it('grants chrome-engine commands and shell:allow-spawn scopes', () => {
    const perm = read('src-tauri/permissions/allow-chrome-engine.toml');
    expect(perm).toMatch(/identifier\s*=\s*"allow-chrome-engine"/);
    for (const command of [
      'launch_chrome_engine',
      'launch_ardia',
      'chrome_engine_status',
      'chrome_engine_open_url',
      'chrome_engine_switch_view',
      'chrome_engine_tile_windows',
      'chrome_engine_call',
    ]) {
      expect(perm).toContain(`"${command}"`);
    }

    const capability = JSON.parse(read('src-tauri/capabilities/default.json'));
    expect(capability.permissions).toEqual(expect.arrayContaining(['allow-chrome-engine']));
    const spawn = capability.permissions.find(
      (p: unknown) => typeof p === 'object' && p && (p as { identifier?: string }).identifier === 'shell:allow-spawn',
    );
    expect(spawn).toBeTruthy();
    expect(spawn.allow.map((a: { name: string }) => a.name)).toEqual(
      expect.arrayContaining(['chrome-engine', 'ardia', 'ardia-app', 'chrome-engine-app']),
    );

    expect(read('src-tauri/build.rs')).toContain('"launch_chrome_engine"');
    expect(read('src-tauri/Cargo.toml')).toContain('tauri-plugin-shell');
  });

  it('documents macOS-only limits, GPL, and the optional build script', () => {
    const docs = read('docs/CHROME_ENGINE.md');
    expect(docs).toMatch(/macOS only/i);
    expect(docs).toMatch(/GPL-3\.0/);
    expect(docs).toMatch(/separate/i);
    expect(docs).toContain('shell:allow-spawn');
    expect(existsSync(path.join(root, 'scripts/build-chrome-engine.sh'))).toBe(true);
    expect(read('scripts/build-chrome-engine.sh')).toContain('GPL-3.0');
    expect(read('dist/settings.html')).toContain('chrome-engine');
    expect(read('dist/settings.html')).toContain('chrome_engine_switch_view');
  });
});

describe('chrome-engine layout helpers', () => {
  it('picks the first existing binary candidate', () => {
    expect(
      pickBinary(['/missing/a', '/tmp', '/missing/b'], (p) => existsSync(p)),
    ).toBe('/tmp');
  });

  it('splits a work area into left/right halves', () => {
    const t = tileHalves(0, 10, 1000, 800, 0);
    expect(t[2] + t[6]).toBe(1000);
    expect(t[4]).toBe(500);
  });

  it('converts top-left frames to Ardia bottom-left frames', () => {
    expect(topLeftToArdiaFrame(10, 100, 200, 400, 1000)).toEqual([10, 500, 200, 400]);
  });
});
