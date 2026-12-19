import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const store = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'store.json'), 'utf8')).microsoftStore;

describe('store.json', () => {
  it('carries the Partner Center identity the MSIX manifest must match', () => {
    expect(store).toMatchObject({
      storeId: '9N5CGFM6Q9CG',
      identityName: 'QwkSearch.DebateAI',
      publisher: 'CN=C5CBD03F-FCA6-4656-B5DA-539A1702D683',
      publisherDisplayName: 'QwkSearch',
      packageFamilyName: 'QwkSearch.DebateAI_mprsvgb3732w6',
    });
    expect(store.packageSid).toMatch(/^S-1-15-2-(\d+-){6}\d+$/);
  });

  it('leaves the store links null until the product is live', () => {
    expect(store.storeDeepLink).toBeNull();
    expect(store.webStoreUrl).toBeNull();
  });
});
