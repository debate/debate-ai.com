/**
 * The /docs page route must render DocsPageHeader (breadcrumbs + title):
 * remark-drop-title-heading removes a body `#` that repeats the title, so a
 * page without the header shows no title at all. A merge dropped it once.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import { DocsPageHeader } from '../../../../packages/platform/debate-help-docs/components/fumadocs/layout/docs-page-header';

/** `<PageNavigationMenu breadcrumbs={breadcrumbs} outline={toc} …/>`, on one line or several. */
const NAVIGATION_MENU = /<PageNavigationMenu\s+breadcrumbs=\{breadcrumbs\}\s+outline=\{toc\}[\s\S]*?\/>/;

const route = readFileSync(
  resolve(__dirname, '../../../../packages/platform/debate-help-docs/routes/docs-page.tsx'),
  'utf8',
);

describe('docs page route', () => {
  it('renders the page title header above the content', () => {
    const header = route.indexOf('<DocsPageHeader');
    expect(header).toBeGreaterThan(-1);
    expect(route.slice(header, header + 200)).toContain('title={data.title}');
    expect(route.slice(header, header + 200)).toContain('breadcrumbs={breadcrumbs}');
    // The header comes before the Ask AI toolbar and the MDX body.
    expect(header).toBeLessThan(route.indexOf('<PageAskAI'));
    expect(header).toBeLessThan(route.indexOf('<FilesystemBody'));
  });

  it('shows the Navigation button in the page toolbar', () => {
    expect(route).toMatch(NAVIGATION_MENU);
  });
});

describe('dev docs page route', () => {
  it('shows the Navigation button too', () => {
    const dev = readFileSync(
      resolve(__dirname, '../../../../packages/platform/debate-help-docs/routes/dev-docs-page.tsx'),
      'utf8',
    );
    expect(dev).toMatch(NAVIGATION_MENU);
    expect(dev).toContain('getPageBreadcrumbs(devSource.pageTree');
  });
});

describe('DocsPageHeader', () => {
  it('renders the breadcrumb trail with sibling dropdowns above the title', () => {
    const html = renderToStaticMarkup(
      createElement(DocsPageHeader, {
        title: 'Page title',
        breadcrumbs: [
          {
            name: 'Features',
            url: '/docs/features',
            siblings: [
              { name: 'Features', url: '/docs/features', current: true },
              { name: 'Learn', url: '/docs/learn', current: false },
            ],
          },
          {
            name: 'Page title',
            url: '/docs/features/page',
            siblings: [
              { name: 'Page title', url: '/docs/features/page', current: true },
              { name: 'Sibling', url: '/docs/features/sibling', current: false },
            ],
          },
        ],
      }),
    );
    expect(html).toContain('Page title');
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('Features');
    expect(html).toContain('href="/docs/learn"');
    expect(html).toContain('href="/docs/features/sibling"');
    expect(html).toContain('group-hover:visible');
  });
});
