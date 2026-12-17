/**
 * @file journal-page.tsx
 * @description A Journal of Argument Intelligence page, mounted by the web app at
 * `app/journal/[[...slug]]/page.tsx` (the address is `/journal`, not
 * `/docs/journal`, which 308s here).
 *
 * The journal's pages live in the docs source under a `journal/` slug prefix
 * (`lib/fumadocs/source.tsx`), so this renders the same page as `/docs` does,
 * for the slug with that prefix put back.
 */
import { JOURNAL_DIR, source } from '../lib/fumadocs/source';
import { DocsPageView, docsPageMetadata } from './docs-page';

type JournalParams = { slug?: string[] };

/** The docs-source slug of a /journal URL's slug. */
function docsSlug(slug: string[] | undefined): string[] {
  return [JOURNAL_DIR, ...(slug ?? [])];
}

export default async function JournalPage(props: { params: Promise<JournalParams> }) {
  const { slug } = await props.params;
  return <DocsPageView slug={docsSlug(slug)} />;
}

export async function generateStaticParams() {
  return source
    .generateParams()
    .filter(({ slug }) => slug[0] === JOURNAL_DIR)
    .map(({ slug }) => ({ slug: slug.slice(1) }));
}

export async function generateMetadata(props: { params: Promise<JournalParams> }) {
  const { slug } = await props.params;
  return docsPageMetadata(docsSlug(slug));
}
