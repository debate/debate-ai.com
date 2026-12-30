/**
 * @fileoverview The URL inventory a sitemap is built from.
 *
 * Split out from `app/sitemap.ts` so the shape of the file can be tested
 * without a database, a Worker or a request. `app/sitemap.ts` does the reading
 * (videos from `videos`, lecture categories from the video meta, docs pages
 * from the Fumadocs source) and hands the results here; everything in this
 * module is a pure function of those inputs.
 *
 * ## What is and is not in a sitemap
 *
 * A sitemap lists the URLs a search engine should index, so it is a statement
 * about *indexability*, not a directory. Two consequences shape the lists below:
 *
 * - **Redirects are excluded.** `/videos/watch/<slug>` is a permanent redirect
 *   to the video's canonical path (`app/videos/watch/[slug]/page.tsx`), and the
 *   category paths that moved under `/research`, `/practice` and `/coaching` are
 *   308s (see `lib/redirects/category-paths.ts`). A sitemap must carry the
 *   destination, never the hop — listing a redirect spends crawl budget on a
 *   URL that can only ever forward.
 * - **The authenticated tool surface is excluded.** Everything under
 *   `/research/cards/*`, `/practice/*`, `/settings`, `/admin` and the per-user
 *   routes needs a signed-in session to render anything. `app/robots.ts`
 *   disallows the same paths; a sitemap that listed them would contradict it.
 * @module lib/seo/sitemap
 */

import { SIDEBAR_VIDEO_LINKS, VIDEO_GOAT_LINK } from "@debate-ai/videos";
import { absoluteUrl } from "./site-url";
import type { VideoSitemapEntry } from "@/lib/videos/video-repository";

/** A sitemap URL and the crawl hints that go with it. */
export interface SitemapEntry {
  /** Absolute URL — what goes in `<loc>`. */
  url: string;
  /** When the page last changed; omitted when it cannot be known. */
  lastModified?: Date;
  changeFrequency?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  /**
   * Relative importance, 0.0–1.0. Google has said for years that it ignores
   * this field; it is still emitted because other consumers read it, and it
   * costs one line.
   */
  priority?: number;
}

/**
 * The hand-maintained pages: the site's own front door and the handful of
 * routes that are content rather than a tool.
 *
 * The homepage is `/videos`, not `/` — `app/page.tsx` redirects `/` there, so
 * the root is a redirect and is listed nowhere, for the same reason
 * `/videos/watch/<slug>` is not.
 */
const STATIC_PAGES: ReadonlyArray<{ path: string; priority: number; changeFrequency: SitemapEntry["changeFrequency"] }> = [
  { path: "/videos", priority: 1.0, changeFrequency: "daily" },
  { path: "/lectures", priority: 0.9, changeFrequency: "weekly" },
  // The per-format round pages have no sidebar row any more (Debate Rounds
  // lists every format together) but are still pages in their own right.
  { path: "/videos/college", priority: 0.8, changeFrequency: "weekly" },
  { path: "/videos/policy", priority: 0.8, changeFrequency: "weekly" },
  { path: "/videos/ld", priority: 0.8, changeFrequency: "weekly" },
  { path: "/videos/pf", priority: 0.8, changeFrequency: "weekly" },
  // Topics & Statistics — formerly `/practice/statistics`.
  { path: "/topics", priority: 0.8, changeFrequency: "weekly" },
  // Rankings, tournaments and the other public tools that render for a
  // signed-out visitor. Team and school pages (`/@handle`) are in their own
  // sitemap, `/profiles/sitemap.xml` (see `buildProfileSitemap`).
  { path: "/rank", priority: 0.8, changeFrequency: "daily" },
  { path: "/tournament", priority: 0.7, changeFrequency: "daily" },
  { path: "/news", priority: 0.6, changeFrequency: "daily" },
  { path: "/flow2", priority: 0.5, changeFrequency: "monthly" },
  { path: "/word-count", priority: 0.4, changeFrequency: "monthly" },
  { path: "/docs", priority: 0.8, changeFrequency: "weekly" },
  { path: "/blog", priority: 0.7, changeFrequency: "weekly" },
  { path: "/authors", priority: 0.6, changeFrequency: "monthly" },
  { path: "/source", priority: 0.6, changeFrequency: "weekly" },
  { path: "/source/books", priority: 0.5, changeFrequency: "weekly" },
  { path: "/source/journals", priority: 0.5, changeFrequency: "weekly" },
  { path: "/source/news", priority: 0.5, changeFrequency: "weekly" },
  { path: "/source/nytimes", priority: 0.5, changeFrequency: "weekly" },
  { path: "/source/slate", priority: 0.5, changeFrequency: "weekly" },
  { path: "/about", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/privacy", priority: 0.3, changeFrequency: "yearly" },
];

/**
 * The video library's category pages: sidebar destinations
 * (`SIDEBAR_VIDEO_LINKS`) plus Hall of Fame (`VIDEO_GOAT_LINK`), which is
 * videos-page only and not a sidebar row.
 *
 * The two destinations deliberately left out are the ones whose content is the
 * visitor's, not the site's: `/videos/favorites` and `/videos/history` render
 * from the signed-in user's own library.
 */
const EXCLUDED_VIDEO_LINKS = new Set(["/videos/favorites", "/videos/history"]);

/** Public video category pages the sitemap indexes. */
const VIDEO_CATEGORY_SITEMAP_LINKS = [...SIDEBAR_VIDEO_LINKS, VIDEO_GOAT_LINK];

/** Paths the sitemap builds, with a stable priority tier per group. */
const PRIORITY = {
  videoCategory: 0.8,
  lectureCategory: 0.7,
  video: 0.6,
  docs: 0.7,
  author: 0.5,
  organization: 0.5,
  school: 0.6,
  team: 0.5,
  teamProfile: 0.5,
  schoolProfile: 0.5,
} as const;

/**
 * Google reads at most 50,000 URLs from one sitemap file; past that the file
 * is rejected whole. The profile sitemap stops short of it.
 */
export const MAX_SITEMAP_URLS = 50_000;

/**
 * The sitemap's fixed pages: the homepage, the content routes, and the video
 * library's category pages.
 *
 * Deduplicated by URL: `/videos` and `/lectures` are named both in
 * {@link STATIC_PAGES} and by the sidebar's own link data, and a sitemap that
 * names a URL twice is a malformed file rather than a redundant one.
 */
export function staticSitemapEntries(): SitemapEntry[] {
  const byUrl = new Map<string, SitemapEntry>();

  // The hand-maintained pages are written first so a URL they share with the
  // sidebar keeps the priority and frequency stated here.
  for (const { path, priority, changeFrequency } of STATIC_PAGES) {
    byUrl.set(absoluteUrl(path), { url: absoluteUrl(path), changeFrequency, priority });
  }

  // Walk public video category destinations; favourites / history are not in
  // that list (they live in the library toolbar) but stay in
  // EXCLUDED_VIDEO_LINKS as a belt-and-braces filter if they ever reappear.
  for (const link of VIDEO_CATEGORY_SITEMAP_LINKS) {
    if (EXCLUDED_VIDEO_LINKS.has(link.href)) continue;
    const url = absoluteUrl(link.href);
    if (byUrl.has(url)) continue;
    byUrl.set(url, { url, changeFrequency: "weekly", priority: PRIORITY.videoCategory });
  }

  return [...byUrl.values()];
}

/**
 * One entry per lecture category, `/lectures/<key>`.
 *
 * The keys come from `getVideoMeta().lectureCategories`, so a category that
 * loses its last video leaves the sitemap on the next build rather than
 * pointing at an empty page forever.
 *
 * @param keys - Lecture category keys, e.g. `topic_lectures`.
 */
export function lectureCategorySitemapEntries(keys: readonly string[]): SitemapEntry[] {
  return keys
    .filter(Boolean)
    .map((key) => ({
      url: absoluteUrl(`/lectures/${encodeURIComponent(key)}`),
      changeFrequency: "weekly" as const,
      priority: PRIORITY.lectureCategory,
    }));
}

/**
 * One entry per help-docs page.
 *
 * Fumadocs already knows each page's URL — it is the same `source` the docs
 * routes render from, and the `url` it carries already includes the `/docs`
 * prefix — so this only has to absolutise it.
 *
 * @param urls - Page URLs as the Fumadocs source reports them, e.g. `/docs/guides`.
 */
export function docsSitemapEntries(urls: readonly string[]): SitemapEntry[] {
  return urls
    .filter((url) => typeof url === "string" && url.startsWith("/"))
    .map((url) => ({
      url: absoluteUrl(url),
      changeFrequency: "weekly" as const,
      priority: PRIORITY.docs,
    }));
}

/**
 * One entry per author page, `/authors/<slug>`.
 *
 * Deduplicated by path, since a sitemap that names a URL twice is malformed.
 *
 * @param entries - Rows from `getAuthorSitemapEntries()`.
 */
export function authorSitemapEntries(entries: readonly { path: string }[]): SitemapEntry[] {
  const paths = new Set(entries.map((entry) => entry?.path).filter((path): path is string => !!path && path.startsWith("/authors/")));
  return [...paths].map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: "monthly" as const,
    priority: PRIORITY.author,
  }));
}

/**
 * One entry per public organization page and published post, `/org/<slug>` and
 * `/org/<slug>/posts/<post>`. The caller passes only organizations that opted
 * in (`listOrganizationSitemapEntries`), so a members-only page never leaks here.
 *
 * @param entries - Rows from `listOrganizationSitemapEntries()`.
 */
export function organizationSitemapEntries(entries: readonly { path: string; lastModified?: Date }[]): SitemapEntry[] {
  const byPath = new Map<string, SitemapEntry>();
  for (const entry of entries) {
    if (!entry?.path || !entry.path.startsWith("/org/") || byPath.has(entry.path)) continue;
    byPath.set(entry.path, {
      url: absoluteUrl(entry.path),
      ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
      changeFrequency: entry.path.includes("/posts/") ? "monthly" : "weekly",
      priority: PRIORITY.organization,
    });
  }
  return [...byPath.values()];
}

/**
 * One entry per team or school profile page, `/@<handle>`.
 *
 * Teams and schools share the same `@handle` address space, so the input is
 * just a deduplicated set of profile paths. Each one is indexed at its own
 * address: `/@harker-lin-lee` for a ranked team, `/@college-prep` for a
 * school.
 *
 * @param entries - Profile paths returned by the ranking dataset loader.
 */
export function profileSitemapEntries(entries: readonly { path: string }[]): SitemapEntry[] {
  const paths = new Set(entries.map((entry) => entry?.path).filter((path): path is string => !!path && path.startsWith("/@")));
  return [...paths].map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: "weekly" as const,
    priority: PRIORITY.teamProfile,
  }));
}

/**
 * One entry per video, at its canonical path.
 *
 * Deduplicated by path, because a round whose videos share a title slug can
 * build the same path twice and a sitemap that lists a URL twice is a
 * malformed file, not a redundant one.
 *
 * @param entries - Rows from `getVideoSitemapEntries()`.
 */
export function videoSitemapEntries(entries: readonly VideoSitemapEntry[]): SitemapEntry[] {
  const byPath = new Map<string, SitemapEntry>();
  for (const entry of entries) {
    if (!entry?.path) continue;
    const existing = byPath.get(entry.path);
    // Two rows on one path: keep whichever claims the later change, since
    // `<lastmod>` is the one hint on the entry that is worth being right about.
    if (existing?.lastModified && entry.lastModified && entry.lastModified > existing.lastModified) {
      existing.lastModified = entry.lastModified;
      continue;
    }
    if (!existing) {
      byPath.set(entry.path, {
        url: absoluteUrl(entry.path),
        ...(entry.lastModified ? { lastModified: entry.lastModified } : {}),
        changeFrequency: "monthly",
        priority: PRIORITY.video,
      });
    }
  }
  return [...byPath.values()];
}

/**
 * Assembles the whole sitemap.
 *
 * Ordering is a convenience for whoever opens the file, not a signal: the
 * sitemap protocol has no opinion on element order and search engines read the
 * set. Static pages lead because they are the ones a human is looking for.
 *
 * Deduplicated across the sources, not only within one. The lists are built
 * separately and genuinely overlap — `/docs` is named here and also comes back
 * from the Fumadocs source as its own root page — and a sitemap that names a
 * URL twice is a malformed file, not a redundant one. Earlier sources win, so
 * a URL's priority and frequency come from the page that declared it first.
 *
 * @param input - The dynamic parts, each already read by the caller.
 * @returns Every indexable URL on the site.
 */
export function buildSitemap(input: {
  videos: readonly VideoSitemapEntry[];
  lectureCategories: readonly string[];
  docsPages: readonly string[];
  /** Author pages; optional so a caller without the authors index still builds a sitemap. */
  authors?: readonly { path: string }[];
  /** Public organization pages and their posts; optional like `authors`. */
  organizations?: readonly { path: string; lastModified?: Date }[];
  /** Team and school profile pages, `/@<handle>`; optional like `authors`. */
  profiles?: readonly { path: string }[];
}): SitemapEntry[] {
  const entries = [
    ...staticSitemapEntries(),
    ...lectureCategorySitemapEntries(input.lectureCategories),
    ...docsSitemapEntries(input.docsPages),
    ...authorSitemapEntries(input.authors ?? []),
    ...organizationSitemapEntries(input.organizations ?? []),
    ...profileSitemapEntries(input.profiles ?? []),
    ...videoSitemapEntries(input.videos),
  ];

  const byUrl = new Map<string, SitemapEntry>();
  for (const entry of entries) {
    if (!byUrl.has(entry.url)) byUrl.set(entry.url, entry);
  }
  return [...byUrl.values()];
}

/** What `/profiles/sitemap.xml` is built from: `@handle`s, without the `@`. */
export interface ProfileSitemapInput {
  /** School page handles (`college-prep`, `michigan`). */
  schools: readonly string[];
  /** Team page handles (`college-prep-yang-smith`). */
  teams: readonly string[];
}

/** A handle as it can appear in a URL: lower-case slug words, nothing else. */
const PROFILE_HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The team and school pages, `/@<handle>`, for the separate profile sitemap.
 *
 * Kept apart from `/sitemap.xml` so neither file nears Google's
 * {@link MAX_SITEMAP_URLS} limit as the video library and the rankings grow.
 * Schools come first (they are the pages people search for by name) and a
 * handle that is both a school and a team is listed once, as the school.
 * A handle that is not a clean slug is dropped rather than listed as a URL
 * that may not resolve.
 */
export function buildProfileSitemap(input: ProfileSitemapInput): SitemapEntry[] {
  const byUrl = new Map<string, SitemapEntry>();
  const add = (handle: string, priority: number) => {
    const clean = (handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (!PROFILE_HANDLE.test(clean)) return;
    const url = absoluteUrl(`/@${clean}`);
    if (byUrl.has(url) || byUrl.size >= MAX_SITEMAP_URLS) return;
    byUrl.set(url, { url, changeFrequency: "weekly", priority });
  };
  for (const handle of input.schools) add(handle, PRIORITY.schoolProfile);
  for (const handle of input.teams) add(handle, PRIORITY.teamProfile);
  return [...byUrl.values()];
}
