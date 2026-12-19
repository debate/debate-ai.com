import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vite-plus/test';

import { generateIcons, tauriCliCommand } from '../scripts/generate-icons.mjs';

function fakeCli(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'tauri-cli-'));
  mkdirSync(dir, { recursive: true });
  const pkg = path.join(dir, 'package.json');
  writeFileSync(pkg, JSON.stringify({ bin: { tauri: './tauri.js' } }));
  return pkg;
}

describe('tauriCliCommand', () => {
  it('runs the locally installed CLI with this Node binary, with no shell', () => {
    const pkg = fakeCli();
    const cli = tauriCliCommand({ platform: 'win32', resolve: () => pkg });
    expect(cli.command).toBe(process.execPath);
    expect(cli.args).toEqual([path.join(path.dirname(pkg), 'tauri.js')]);
    expect(cli.shell).toBe(false);
  });

  it('falls back to npx.cmd through a shell on Windows', () => {
    const cli = tauriCliCommand({
      platform: 'win32',
      resolve: () => {
        throw new Error('not installed');
      },
    });
    expect(cli).toMatchObject({ command: 'npx.cmd', shell: true });
  });

  it('falls back to plain npx elsewhere', () => {
    const cli = tauriCliCommand({
      platform: 'linux',
      resolve: () => {
        throw new Error('not installed');
      },
    });
    expect(cli).toMatchObject({ command: 'npx', shell: false });
  });
});

describe('generateIcons', () => {
  const profilePath = path.join('/repo', 'profiles', 'p.json');
  const profile = { iconSource: '../icon.png' };

  it('passes the source and output dir to `tauri icon`', () => {
    const spawn = vi.fn(() => ({ status: 0 }));
    generateIcons('/repo', profile, profilePath, {
      spawn,
      cli: { command: 'node', args: ['tauri.js'], shell: false },
    });
    expect(spawn).toHaveBeenCalledWith(
      'node',
      ['tauri.js', 'icon', path.resolve('/repo', 'icon.png'), '-o', path.join('/repo', 'src-tauri', 'icons')],
      expect.objectContaining({ cwd: '/repo', shell: false }),
    );
  });

  it('exits with a diagnostic when the CLI cannot be spawned', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit');
    }) as never);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const spawn = vi.fn(() => ({ status: null, error: new Error('spawn npx ENOENT') }));
    expect(() =>
      generateIcons('/repo', profile, profilePath, {
        spawn,
        cli: { command: 'npx', args: [], shell: false },
      }),
    ).toThrow('exit');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('spawn npx ENOENT'));
    exit.mockRestore();
    error.mockRestore();
  });
});
