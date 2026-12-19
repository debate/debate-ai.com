import { describe, expect, it } from 'vite-plus/test';

import {
  MSIX_ASSET_FILES,
  MSIX_ASSET_SIZES,
  buildAppxManifest,
  escapeXmlAttr,
  msixVersionFromAppVersion,
  pickMainExecutable,
} from '../scripts/msix-from-msi.mjs';

const store = {
  identityName: 'QwkSearch.DebateAI',
  publisher: 'CN=C5CBD03F-FCA6-4656-B5DA-539A1702D683',
  publisherDisplayName: 'QwkSearch',
};

describe('msix-from-msi', () => {
  it('maps app versions to four-part MSIX versions', () => {
    expect(msixVersionFromAppVersion('1.2.3')).toBe('1.2.3.0');
    expect(msixVersionFromAppVersion('1.2.3-beta.1')).toBe('1.2.3.0');
    expect(() => msixVersionFromAppVersion('1.2')).toThrow(/Cannot make an MSIX version/);
  });

  it('escapes XML attribute characters', () => {
    expect(escapeXmlAttr(`A&B<"'>`)).toBe('A&amp;B&lt;&quot;&apos;&gt;');
  });

  it('lists the Store visual asset set with sizes', () => {
    expect(MSIX_ASSET_FILES).toEqual(Object.keys(MSIX_ASSET_SIZES));
    expect(MSIX_ASSET_SIZES['Wide310x150Logo.png']).toEqual([310, 150]);
  });

  it('builds a full-trust AppxManifest that matches store identity', () => {
    const xml = buildAppxManifest({
      ...store,
      displayName: 'Debate AI',
      description: 'Cards, flowing, and video in one app.',
      version: '1.0.0',
      executable: 'Debate AI.exe',
    });

    expect(xml).toContain(`Name="${store.identityName}"`);
    expect(xml).toContain(`Publisher="${store.publisher}"`);
    expect(xml).toContain(`PublisherDisplayName>${store.publisherDisplayName}<`);
    expect(xml).toContain('Version="1.0.0.0"');
    expect(xml).toContain('Executable="Debate AI.exe"');
    expect(xml).toContain('EntryPoint="Windows.FullTrustApplication"');
    expect(xml).toContain('runFullTrust');
    expect(xml).toContain('Assets\\StoreLogo.png');
    expect(xml).not.toContain('&<');
  });

  it('rejects incomplete manifest inputs', () => {
    expect(() =>
      buildAppxManifest({
        ...store,
        displayName: 'Debate AI',
        description: 'x',
        version: '1.0.0',
        executable: '',
      }),
    ).toThrow(/missing executable/);
  });

  it('picks the product-named exe from an MSI extract listing', () => {
    const picked = pickMainExecutable(
      [
        'Program Files/Debate AI/helpers/webview2setup.exe',
        'Program Files/Debate AI/Debate AI.exe',
        'Windows/Installer/uninstall.exe',
      ],
      'Debate AI',
    );
    expect(picked).toBe('Program Files/Debate AI/Debate AI.exe');
  });

  it('falls back to the deepest non-helper exe when the product name is absent', () => {
    const picked = pickMainExecutable(
      ['a/setup.exe', 'Program Files/App/bin/app.exe'],
      'Missing Name',
    );
    expect(picked).toBe('Program Files/App/bin/app.exe');
  });

  it('errors when the extract has no executables', () => {
    expect(() => pickMainExecutable([], 'Debate AI')).toThrow(/No \.exe files/);
  });
});
