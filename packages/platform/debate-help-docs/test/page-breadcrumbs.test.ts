/**
 * Breadcrumb trails for docs pages: folder path plus sibling dropdowns.
 */
import { describe, expect, it } from 'vite-plus/test';
import type { Root } from 'fumadocs-core/page-tree';
import { getPageBreadcrumbs } from '../lib/fumadocs/page-breadcrumbs';

const tree = {
  name: 'Docs',
  children: [
    {
      type: 'folder',
      name: 'Features',
      index: { type: 'page', name: 'Features', url: '/docs/features' },
      children: [
        { type: 'page', name: 'Cards', url: '/docs/features/cards' },
        { type: 'page', name: 'Flow', url: '/docs/features/flow' },
      ],
    },
    {
      type: 'folder',
      name: 'Learn',
      index: { type: 'page', name: 'Learn', url: '/docs/learn' },
      children: [{ type: 'page', name: 'Timers', url: '/docs/learn/timers' }],
    },
  ],
} as Root;

describe('getPageBreadcrumbs', () => {
  it('returns the folder path then the page, each with siblings', () => {
    const crumbs = getPageBreadcrumbs(tree, '/docs/features/flow');
    expect(crumbs).toHaveLength(2);
    expect(crumbs[0]?.name).toBe('Features');
    expect(crumbs[0]?.url).toBe('/docs/features');
    expect(crumbs[0]?.siblings.map((s) => s.name)).toEqual(['Features', 'Learn']);
    expect(crumbs[1]?.name).toBe('Flow');
    expect(crumbs[1]?.url).toBe('/docs/features/flow');
    expect(crumbs[1]?.siblings.map((s) => ({ name: s.name, current: s.current }))).toEqual([
      { name: 'Cards', current: false },
      { name: 'Flow', current: true },
    ]);
  });

  it('returns empty when the page is not in the tree', () => {
    expect(getPageBreadcrumbs(tree, '/docs/missing')).toEqual([]);
  });
});
