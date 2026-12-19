/**
 * @file blog-layout.tsx
 * @description Layout for the product blog at `/blog`, mounted by the web app
 * at `app/blog/layout.tsx`. Same docs root (Fumadocs provider, `docs.css`) and
 * notebook DocsLayout as `/docs` and `/journal`, with the blog's own page tree
 * so posts stay out of the docs sidebar.
 */
import type { ReactNode } from 'react';
import { DocsLayout } from 'fumadocs-ui/layouts/notebook';
import { DebateAiLogo } from '@debate-ai/icons/brand';
import DocsRootLayout from './root-layout';
import { baseOptions } from './layout.config';
import { AppSidebarDocsTree } from '../components/fumadocs/layout/app-sidebar-docs-tree';
import { SearchWithThemesIcon, SearchWithToolbarSlot } from '../components/fumadocs/layout/header-toolbar';
import { blogSource } from '../lib/fumadocs/source';
import { BLOG_BASE_PATH } from '../lib/fumadocs/base-path';

export const metadata = {
  title: {
    default: 'Blog',
    template: '%s | Debate AI Blog',
  },
  description: 'Product notes from Debate AI.',
};

export default function BlogLayout({ children }: { children: ReactNode }) {
  const tree = blogSource.getPageTree();
  return (
    <DocsRootLayout>
      <DocsLayout
        tree={tree}
        {...baseOptions}
        nav={{
          ...baseOptions.nav,
          title: (
            <span className="inline-flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={DebateAiLogo} alt="Debate AI" width={400} height={89} className="h-6 w-auto" />
              <span>Blog</span>
            </span>
          ),
          url: BLOG_BASE_PATH,
        }}
        slots={{ searchTrigger: { sm: SearchWithThemesIcon, full: SearchWithToolbarSlot } }}
      >
        <AppSidebarDocsTree tree={tree} />
        {children}
      </DocsLayout>
    </DocsRootLayout>
  );
}
