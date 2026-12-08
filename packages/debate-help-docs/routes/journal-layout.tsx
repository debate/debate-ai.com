/**
 * @file journal-layout.tsx
 * @description Layout for the Journal of Argument Intelligence at `/journal`, mounted by the
 * web app at `app/journal/layout.tsx`: the docs' root layout (Fumadocs
 * provider, stylesheet) around the docs' page-tree layout, so the journal looks
 * and navigates like every other docs page.
 */
import type { ReactNode } from 'react';
import DocsRootLayout from './root-layout';
import RootDocsLayout from './docs-layout';

export { metadata } from './root-layout';

export default function JournalLayout({ children }: { children: ReactNode }) {
  return (
    <DocsRootLayout>
      <RootDocsLayout>{children}</RootDocsLayout>
    </DocsRootLayout>
  );
}
