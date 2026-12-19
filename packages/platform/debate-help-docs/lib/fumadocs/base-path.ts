/**
 * @file base-path.ts
 * @description The URL prefix this docs site is served under.
 *
 * The docs are part of debate-ai.com rather than their own origin: the web
 * app mounts this package's route modules under `apps/debate-ai.com/app/docs`,
 * so every page lives under `/docs` (`/docs`, `/docs/features/…`,
 * `/docs/features/…`). There is no Next `basePath` doing the prefixing — the
 * docs share the app's router — so every URL this package builds, whether a
 * `<Link>` href, a page-tree URL, a `fetch()` or a `window.location`
 * assignment, carries the prefix itself, built from this constant.
 *
 * Keep it in sync with the route folder in the web app (`app/docs`) and with
 * `DOCS_BASE_PATH` in `@debate-ai/webview/lib/docs-links.ts`.
 *
 * @module lib/fumadocs/base-path
 */

/** URL prefix every route of this site is served under, without a trailing slash. */
export const DOCS_BASE_PATH = '/docs';

/**
 * An origin-absolute URL for a path in this site.
 *
 * @param path - Route path with a leading slash, e.g. `"/api/docs-search"`.
 */
export function withBasePath(path: string): string {
  return `${DOCS_BASE_PATH}${path === '/' ? '' : path}`;
}

/**
 * URL prefix of the Journal of Argument Intelligence (`content/docs/journal/`), served by the web
 * app at `app/journal`. It lives in the docs page tree but not under `/docs`.
 */
export const JOURNAL_BASE_PATH = '/journal';

/**
 * The URL path of a content-relative folder (`journal/critiques`):
 * the journal's folders are served under `/journal`, the rest under `/docs`.
 */
export function contentFolderUrl(dir: string): string {
  const folder = dir.replace(/^\/+|\/+$/g, '');
  return folder === 'journal' || folder.startsWith('journal/')
    ? `${JOURNAL_BASE_PATH}${folder.slice('journal'.length)}`
    : `${DOCS_BASE_PATH}/${folder}`;
}

/** Whether `pathname` is the journal or one of its pages. */
export function isJournalPath(pathname: string | null | undefined): boolean {
  return pathname === JOURNAL_BASE_PATH || !!pathname?.startsWith(`${JOURNAL_BASE_PATH}/`);
}

/**
 * URL prefix of the product blog (`content/blog/`), served by the web app at
 * `app/blog`. A separate Fumadocs collection from the docs and the journal.
 */
export const BLOG_BASE_PATH = '/blog';

/** Whether `pathname` is the blog index, a post, or a tag page. */
export function isBlogPath(pathname: string | null | undefined): boolean {
  return pathname === BLOG_BASE_PATH || !!pathname?.startsWith(`${BLOG_BASE_PATH}/`);
}

/**
 * URL prefix of the developer docs (`dev-docs/`), a separate docs instance
 * inside the same route folder (`app/docs/dev`). Linked from the user docs
 * hubs; left out of the sitemap and `noindex`.
 */
export const DEV_DOCS_BASE_PATH = `${DOCS_BASE_PATH}/dev`;

/** Whether `pathname` is a developer docs page. */
export function isDevDocsPath(pathname: string | null | undefined): boolean {
  return pathname === DEV_DOCS_BASE_PATH || !!pathname?.startsWith(`${DEV_DOCS_BASE_PATH}/`);
}

/**
 * An origin-absolute URL for a path in the developer docs.
 *
 * @param path - Route path with a leading slash, e.g. `"/api/search"`.
 */
export function withDevBasePath(path: string): string {
  return `${DEV_DOCS_BASE_PATH}${path === '/' ? '' : path}`;
}
