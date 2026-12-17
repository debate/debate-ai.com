/**
 * @file docs-page.tsx
 * @description Dynamic documentation page component that renders MDX content,
 * mounted by the web app at `app/docs/(pages)/[[...slug]]/page.tsx`.
 */
import { JOURNAL_DIR, pageMarkdownUrl, source } from '../lib/fumadocs/source';
import { DocsBody, DocsPage } from 'fumadocs-ui/page';
import { notFound, permanentRedirect } from 'next/navigation';
import { getMDXComponents } from '../mdx-components';
import type { Metadata } from 'next';
import { MarksMenu } from '../components/guides/highlight-toggle';
import { VoiceReadButton } from '../components/guides/voice-read-button';
import { PageAskAI } from '../components/guides/page-ask-ai';
import { ReferencesPanelButton } from '../components/guides/references-panel';
import { DOCS_AI_PROVIDERS } from '../lib/fumadocs/ask-ai-providers';
import { isSynergySlayerPage, SYNERGY_SLAYER_CLASS } from '../lib/mdx/remark-debate-highlight';
import { docsConfig } from '../lib/fumadocs/customize-docs';
import { getGithubLastEdit } from 'fumadocs-core/content/github';
import { DocsPageHeader } from '../components/fumadocs/layout/docs-page-header';
import { FeaturesExamplesCatalog } from '../components/fumadocs/layout/features-examples-grid';
import { getPageBreadcrumbs } from '../lib/fumadocs/page-breadcrumbs';
import { getPageNeighbours } from '../lib/fumadocs/page-neighbours';
import {
  featureCatalogSlug,
  getFeatureCatalogEntry,
  isFeaturesDocsSlug,
} from '../lib/fumadocs/features-catalog';
import { InlinePageToc } from '../components/fumadocs/layout/inline-page-toc';
import { hasInlineToc } from '../lib/fumadocs/inline-toc';
import { HeaderToolbar, ThemesToolbarButton, ToolbarItem } from '../components/fumadocs/layout/header-toolbar';
import { PageNavigationMenu } from '../components/fumadocs/layout/page-navigation-menu';
import { PageInfoButton } from '../components/guides/page-info';
import { SentenceSelect } from '../components/guides/sentence-select';
import { pageStats } from '../lib/fumadocs/page-stats';
import { PageFlowChartButton } from '@debate-ai/videos/page-flow-chart';
import { buttonVariants } from '../components/ui/button';
import {
  SuggestEditsControl,
  SuggestEditsRoot,
  SuggestEditsSurface,
  SuggestEditsToolbarItem,
} from '../components/guides/suggest-edits';
import { JOURNAL_BASE_PATH } from '../lib/fumadocs/base-path';
import { SynergySlayerRemoteBody } from '../components/guides/synergy-slayer-remote-body';
import { getSynergySlayerMdxAccess } from '../lib/synergy-slayer/access';
import {
  compileSynergySlayerMdxFile,
  synergySlayerPlainMarkdown,
} from '../lib/synergy-slayer/compile';
import { isSynergySlayerSqlSlug, synergySlayerSqlLookupSlugs } from '../lib/synergy-slayer/sql-source';

/** Repo path of a page's source file, from its path in the docs source. */
function contentPath(path: string): string {
  return `packages/platform/debate-help-docs/content/docs/${path}`;
}

/** The GitHub URL of a page's source file, for the Ask AI menu. */
function githubSourceUrl(path: string): string | undefined {
  if (!docsConfig.github) return undefined;
  return `${docsConfig.github}/tree/master/${contentPath(path)}`;
}

/** Lookups already made by this Worker isolate, keyed by content path. */
const lastEditCache = new Map<string, Promise<Date | undefined>>();

/**
 * Last-edit timestamp for a page, from the GitHub commits API. Fallback only:
 * the date normally comes from Git at build time (`lastModified` on the loaded
 * page, source.config.ts); builds from a shallow clone have none.
 *
 * Only attempted when a `GITHUB_TOKEN` is available: the unauthenticated API
 * allows 60 requests an hour, far fewer than the docs get views. Pages render
 * on request in the app's Worker, so each path is looked up at most once per
 * isolate and the answer reused. Any failure just hides the "last updated"
 * line.
 */
function lastEditFor(path: string): Promise<Date | undefined> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return Promise.resolve(undefined);
  let pending = lastEditCache.get(path);
  if (!pending) {
    pending = getGithubLastEdit({
      owner: 'debate',
      repo: 'debate-ai.com',
      path: contentPath(path),
      token: `Bearer ${token}`,
    }).then(
      (date) => date ?? undefined,
      () => undefined,
    );
    lastEditCache.set(path, pending);
  }
  return pending;
}

/**
 * The page a pre-regrouping feature URL now lives at.
 *
 * Feature pages used to sit flat at `features/<slug>`; they now live one level
 * down in a group folder (`features/<group>/<slug>`). In-app help links and
 * bookmarks still use the flat form, so a `features/<slug>` miss resolves to
 * the one grouped page with that file name, if exactly one exists.
 */
function movedFeaturePage(slug: string[] | undefined) {
  if (slug?.length !== 2 || slug[0] !== 'features') return undefined;
  const matches = source
    .getPages()
    .filter((page) => page.slugs.length === 3 && page.slugs[0] === 'features' && page.slugs[2] === slug[1]);
  return matches.length === 1 ? matches[0] : undefined;
}

/** Whether a docs slug names the journal, which is served at /journal, not /docs. */
function isJournalSlug(slug: string[] | undefined): boolean {
  return slug?.[0] === JOURNAL_DIR;
}

/** Where a `/docs/journal/…` address now lives: the same page under /journal. */
function journalUrl(slug: string[]): string {
  return [JOURNAL_BASE_PATH, ...slug.slice(1)].join('/');
}

export default async function Page(props: {
  params: Promise<{ slug?: string[] }>;
}) {
  const params = await props.params;
  // The journal moved out of /docs; next.config.mjs 308s these, and this is the
  // same answer should a request ever reach the docs route.
  if (params.slug && isJournalSlug(params.slug)) permanentRedirect(journalUrl(params.slug));
  return <DocsPageView slug={params.slug} />;
}

/**
 * Load a Synergy Slayer page body from SQL. Compiles with `compileFile` (safe
 * on Workers) and leaves `executeMdxSync` to the client
 * ({@link SynergySlayerRemoteBody}). Full MDX is not in the Vite/RSC graph —
 * `content/docs/journal/{paper}` holds frontmatter stubs only.
 *
 * Returns null when D1 access is unbound, the slug is not a Synergy paper, or
 * the row is missing (empty D1 before seed).
 */
async function loadSynergySlayerRemote(slug: string[] | undefined) {
  if (!isSynergySlayerSqlSlug(slug)) return null;
  const access = getSynergySlayerMdxAccess();
  if (!access) return null;
  const lookupSlugs = synergySlayerSqlLookupSlugs(slug);
  let page = null;
  for (const candidate of lookupSlugs) {
    page = await access.get(candidate);
    if (page) break;
  }
  if (!page) return null;
  const paperPrefix = `${slug![1]}/`;
  const paperPages = (await access.list()).filter(
    (row) => row.slug === slug![1] || row.slug.startsWith(paperPrefix),
  );
  const { compiled } = await compileSynergySlayerMdxFile({ page, paperPages });
  return {
    title: page.title || page.slug,
    description: page.description || '',
    compiled,
    markdown: synergySlayerPlainMarkdown(page.content),
  };
}

/** The docs page at `slug`, whichever route (/docs or /journal) mounts it. */
export async function DocsPageView({ slug }: { slug: string[] | undefined }) {
  const params = { slug };
  const page = source.getPage(params.slug);

  if (!page) {
    const moved = movedFeaturePage(params.slug);
    if (moved) permanentRedirect(moved.url);
    notFound();
  }

  // Synergy papers: body from D1 + compileFile (stubs in content/docs are frontmatter only).
  const remote = await loadSynergySlayerRemote(params.slug);
  const data = remote
    ? { title: remote.title, description: remote.description, full: (page.data as { full?: boolean }).full }
    : (page.data as { title: string; description?: string; full?: boolean });
  const loaded = remote ? null : await page.data.load();
  const FilesystemBody = loaded?.body;
  const toc = remote ? [] : loaded!.toc;
  const markdownUrl = pageMarkdownUrl(page);
  // Card underlining and highlights, and their toggle, are Synergy Slayer only.
  const synergySlayer = isSynergySlayerPage(page.path);
  // The Synergy-style papers (Synergy Slayer, Synergy Slayer of Critiques,
  // Collective Consciousness) read as finished papers: no last-edit date.
  const lastEdited = synergySlayer
    ? undefined
    : ((loaded as { lastModified?: Date } | null)?.lastModified ?? (await lastEditFor(page.path)));
  // The Info button's counts, from the processed Markdown (no work in the browser).
  const stats = pageStats(
    remote ? remote.markdown : await page.data.getText('processed'),
    toc,
  );
  const edited = (loaded as { lastModified?: Date | string } | null)?.lastModified ?? lastEdited;
  const lastUpdated = edited ? new Date(edited).toISOString() : undefined;
  const breadcrumbs = getPageBreadcrumbs(source.pageTree, page.url);
  const neighbours = getPageNeighbours(source.pageTree, page.url);
  const featuresSlug = featureCatalogSlug(params.slug);
  const featureMeta = getFeatureCatalogEntry(featuresSlug);
  const pageDescription =
    (typeof data.description === 'string' && data.description.trim()) ||
    featureMeta?.description ||
    undefined;

  // Fumadocs' own header stays off: ours (sticky breadcrumbs, title + prev/next,
  // description) replaces it. A body `#` heading that repeats the title is
  // dropped at compile time (lib/mdx/remark-drop-title-heading.ts).
  return (
    <DocsPage
      toc={toc}
      full={data.full}
      breadcrumb={{ enabled: false }}
    >
      <DocsBody>
        <SuggestEditsRoot page={page.url} title={data.title} markdownUrl={markdownUrl}>
          <DocsPageHeader
            title={data.title}
            breadcrumbs={breadcrumbs}
            description={pageDescription}
            previous={neighbours.previous}
            next={neighbours.next}
          />
          {/* Shown in the header after the search box (inline on small screens):
              large icons with tiny labels, each named again in a tooltip. */}
          <HeaderToolbar>
            {/* First, so it sits right after Search: the trail from the main
                section down, each level a submenu of its siblings, then the
                page's outline, with the previous and next page on top. */}
            <PageNavigationMenu
              breadcrumbs={breadcrumbs}
              outline={toc}
              neighbours={neighbours}
            />
            <PageAskAI
              key={page.url}
              markdownUrl={markdownUrl}
              title={data.title}
              providers={DOCS_AI_PROVIDERS}
              githubUrl={githubSourceUrl(page.path)}
              questions={synergySlayer}
              exports={synergySlayer}
            />
            {synergySlayer ? (
              <>
                {/* Synergy topbar stays at eight controls: Edit + Flow nest under Marks. */}
                <ToolbarItem label="Marks">
                  <MarksMenu
                    pageTools={
                      <>
                        <SuggestEditsControl
                          role="menuitem"
                          className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-50"
                        />
                        <PageFlowChartButton
                          pageKey={page.url}
                          title={data.title}
                          markdownUrl={markdownUrl}
                          className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-50"
                        />
                      </>
                    }
                  />
                </ToolbarItem>
                <ToolbarItem label="Voice">
                  <VoiceReadButton />
                </ToolbarItem>
                <ToolbarItem label="References">
                  <ReferencesPanelButton />
                </ToolbarItem>
              </>
            ) : (
              <>
                <SuggestEditsToolbarItem />
                <ToolbarItem label="Flow chart">
                  <PageFlowChartButton
                    pageKey={page.url}
                    title={data.title}
                    markdownUrl={markdownUrl}
                    className={buttonVariants({
                      size: 'sm',
                      className: 'gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground',
                    })}
                  />
                </ToolbarItem>
              </>
            )}
            <ToolbarItem label="Info">
              <PageInfoButton stats={stats} lastUpdated={lastUpdated} showHighlights={synergySlayer} />
            </ToolbarItem>
            {/* After Info in the page tools group (not a separate layout-slot pill). */}
            <ThemesToolbarButton />
          </HeaderToolbar>

          {/* Argument Overviews pages are long: list their sections up front, in the body. */}
          {hasInlineToc(page.slugs) && <InlinePageToc toc={toc} />}

          {/* Appearance → Zoom scales just this, not the header or sidebar.
              Edit mode replaces the MDX body with react-reason-editor. */}
          <div data-docs-zoom="">
            <SuggestEditsSurface>
              {/* Double-clicking a word selects its sentence (the build wraps each one: lib/mdx/rehype-sentences.ts). */}
              <SentenceSelect />
              {remote ? (
                <div className={SYNERGY_SLAYER_CLASS}>
                  <SynergySlayerRemoteBody compiled={remote.compiled} />
                </div>
              ) : FilesystemBody && synergySlayer ? (
                <div className={SYNERGY_SLAYER_CLASS}>
                  <FilesystemBody components={getMDXComponents()} />
                </div>
              ) : FilesystemBody ? (
                <FilesystemBody components={getMDXComponents()} />
              ) : null}
            </SuggestEditsSurface>
            {/* Features Help Guide index: full examples catalog. */}
            {isFeaturesDocsSlug(params.slug) && featuresSlug === 'index' ? (
              <FeaturesExamplesCatalog />
            ) : null}
          </div>
        </SuggestEditsRoot>
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams().filter(({ slug }) => !isJournalSlug(slug));
}

/** Metadata for a /docs URL with no page; the page itself answers 404. */
const NOT_FOUND_METADATA = {
  title: 'Page not found',
  robots: { index: false },
} satisfies Metadata;

export async function generateMetadata(props: {
  params: Promise<{ slug?: string[] }>;
}) {
  const params = await props.params;
  return docsPageMetadata(params.slug);
}

/** Metadata for the docs page at `slug`, whichever route mounts it. */
export function docsPageMetadata(slug: string[] | undefined) {
  const page = source.getPage(slug) ?? movedFeaturePage(slug);
  // A miss is a 404, not a fault: the page component calls notFound() and
  // serves it. Throwing here as well would record every stray /docs URL as
  // an error span (NEXT_NOT_FOUND) in Workers observability.
  if (!page) return NOT_FOUND_METADATA;

  return {
    title: page.data.title,
    description: page.data.description,
  } satisfies Metadata;
}
