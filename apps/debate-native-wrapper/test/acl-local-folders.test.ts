import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('local-folders ACL', () => {
  it('allows local_folders_list in the dedicated permission and the bundle', () => {
    const listOnly = read('src-tauri/permissions/allow-local-folders-list.toml');
    expect(listOnly).toMatch(/identifier\s*=\s*"allow-local-folders-list"/);
    expect(listOnly).toContain('"local_folders_list"');

    const bundle = read('src-tauri/permissions/allow-local-folders.toml');
    expect(bundle).toMatch(/identifier\s*=\s*"allow-local-folders"/);
    for (const command of [
      'local_folders_list',
      'local_folders_add',
      'local_folders_remove',
      'local_folders_read_dir',
      'local_folders_read_file',
      'local_folders_open_external',
      'local_folders_watch',
    ]) {
      expect(bundle).toContain(`"${command}"`);
    }
  });

  it('grants list to both local and remote webview capabilities', () => {
    for (const file of ['src-tauri/capabilities/default.json', 'src-tauri/capabilities/remote.json']) {
      const capability = JSON.parse(read(file));
      expect(capability.permissions, file).toEqual(
        expect.arrayContaining(['allow-local-folders', 'allow-local-folders-list']),
      );
    }
  });

  it('registers local_folders_list with the AppManifest in build.rs', () => {
    expect(read('src-tauri/build.rs')).toContain('"local_folders_list"');
  });
});
