/**
 * @file search.tsx
 * @description Custom search dialog component for documentation search.
 */
'use client';
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { useDocsSearch } from 'fumadocs-core/search/client';
import { useI18n } from 'fumadocs-ui/contexts/i18n';
import { usePathname } from 'next/navigation';
import { isDevDocsPath, withBasePath, withDevBasePath } from '../../../lib/fumadocs/base-path';

export default function DefaultSearchDialog(props: SharedProps) {
  const { locale } = useI18n(); // (optional) for i18n
  // The developer docs (/docs/dev) are a separate site with their own index.
  const devDocs = isDevDocsPath(usePathname());
  // Query the Worker (`GET ?query=`). A static client would download the
  // full exported database before the first result.
  const { search, setSearch, query } = useDocsSearch({
    type: 'fetch',
    api: devDocs ? withDevBasePath('/api/search') : withBasePath('/api/docs-search'),
    locale,
  });

  return (
    <SearchDialog
      search={search}
      onSearchChange={setSearch}
      isLoading={query.isLoading}
      {...props}
    >
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList items={query.data !== 'empty' ? query.data : null} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
