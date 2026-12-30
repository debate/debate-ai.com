/**
 * @fileoverview What goes in `/sitemap.xml`, and what must not.
 *
 * The sitemap is a claim to a search engine about which URLs are indexable, so
 * the tests are about the claims rather than the XML: that every entry is an
 * absolute URL on the canonical host, that no redirect and no per-user page is
 * listed, and that the static half of the file cannot drift away from the
 * sidebar the rest of the site is built out of.
 */

import { describe, expect, it } from "vite-plus/test";
import { SIDEBAR_VIDEO_LINKS, VIDEO_GOAT_LINK } from "@debate-ai/videos";

import {
  authorSitemapEntries,
  buildProfileSitemap,
  buildSitemap,
  MAX_SITEMAP_URLS,
  docsSitemapEntries,
  lectureCategorySitemapEntries,
  organizationSitemapEntries,
  profileSitemapEntries,
  staticSitemapEntries,
  videoSitemapEntries,
} from "../sitemap";
import { absoluteUrl, DEFAULT_SITE_ORIGIN } from "../site-url";

/** No database here, so the video half is exercised through the pure builder. */
const VIDEO_INPUT = { videos: [], lectureCategories: [], docsPages: [] };

describe("absoluteUrl", () => {
  it("prefixes a site-relative path with the canonical origin", () => {
    expect(absoluteUrl("/videos")).toBe(`${DEFAULT_SITE_ORIGIN}/videos`);
    expect(absoluteUrl("videos")).toBe(`${DEFAULT_SITE_ORIGIN}/videos`);
  });

  it("leaves an already-absolute URL alone", () => {
    expect(absoluteUrl("https://i.ytimg.com/vi/abc/hqdefault.jpg")).toBe(
      "https://i.ytimg.com/vi/abc/hqdefault.jpg",
    );
  });
});

describe("staticSitemapEntries", () => {
  const entries = staticSitemapEntries();
  const paths = entries.map((entry) => new URL(entry.url).pathname);

  it("emits only absolute URLs on the canonical host", () => {
    for (const entry of entries) {
      expect(entry.url.startsWith(`${DEFAULT_SITE_ORIGIN}/`)).toBe(true);
    }
  });

  it("lists the video library as the homepage", () => {
    // `/` is a redirect to `/videos` (app/page.tsx), so the library is the
    // site's front door and is what the sitemap names.
    expect(paths).toContain("/videos");
    expect(paths).toContain("/blog");
    expect(paths).not.toContain("/");
  });

  it("lists no URL twice", () => {
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("lists the Terms of Service and the Privacy Policy as two pages", () => {
    expect(paths).toContain("/legal/terms");
    expect(paths).toContain("/legal/privacy");
  });

  it("carries every public video-library category the sidebar links to", () => {
    for (const link of SIDEBAR_VIDEO_LINKS) {
      if (link.href === "/videos/favorites" || link.href === "/videos/history") continue;
      expect(paths, `expected ${link.href} in the sitemap`).toContain(link.href);
    }
  });

  it("still indexes Hall of Fame even though it is off the sidebar", () => {
    expect(paths).toContain(VIDEO_GOAT_LINK.href);
  });

  it("omits the per-user library views", () => {
    // These render from the signed-in visitor's own favourites and watch
    // history, so they are one empty page to anyone else.
    expect(paths).not.toContain("/videos/favorites");
    expect(paths).not.toContain("/videos/history");
  });

  it("lists no redirect", () => {
    // The paths that moved under their sidebar category are 308s (see
    // lib/redirects/category-paths.ts); a sitemap carrying one spends crawl
    // budget on a URL that can only forward.
    for (const moved of ["/cards", "/practice/statistics", "/research/topics", "/rules", "/versus-ai", "/coach"]) {
      expect(paths).not.toContain(moved);
    }
  });

  it("lists the Topics & Statistics page at /topics", () => {
    expect(paths).toContain("/topics");
  });
});

describe("lectureCategorySitemapEntries", () => {
  it("builds a page per category and encodes the key", () => {
    const entries = lectureCategorySitemapEntries(["topic_lectures", "drills & reps"]);
    expect(entries.map((entry) => new URL(entry.url).pathname)).toEqual([
      "/lectures/topic_lectures",
      "/lectures/drills%20%26%20reps",
    ]);
  });

  it("drops an empty key rather than emitting /lectures/ twice", () => {
    expect(lectureCategorySitemapEntries(["", "topic_lectures"])).toHaveLength(1);
  });
});

describe("docsSitemapEntries", () => {
  it("absolutises the URLs the Fumadocs source reports", () => {
    const [entry] = docsSitemapEntries(["/docs/guides/practice-tools"]);
    expect(entry.url).toBe(`${DEFAULT_SITE_ORIGIN}/docs/guides/practice-tools`);
  });

  it("ignores anything that is not a site-relative path", () => {
    expect(docsSitemapEntries(["https://example.com/x", ""])).toEqual([]);
  });
});

describe("videoSitemapEntries", () => {
  it("carries the canonical path and the row's last-modified date", () => {
    const lastModified = new Date("2026-03-01T00:00:00Z");
    const [entry] = videoSitemapEntries([
      { path: "/videos/2022/ndt/finals/dartmouth-sv-michigan-pr", lastModified },
    ]);
    expect(entry.url).toBe(`${DEFAULT_SITE_ORIGIN}/videos/2022/ndt/finals/dartmouth-sv-michigan-pr`);
    expect(entry.lastModified).toBe(lastModified);
  });

  it("omits lastmod when the row cannot supply one", () => {
    // The JSON fallback carries no per-row timestamp, and a wrong <lastmod> is
    // worse than none.
    const [entry] = videoSitemapEntries([{ path: "/videos/archive/library/some-lecture", lastModified: null }]);
    expect("lastModified" in entry).toBe(false);
  });

  it("lists a shared path once, keeping the later change", () => {
    // Two rows can build the same path when a title slug collides; a sitemap
    // that names a URL twice is a malformed file.
    const entries = videoSitemapEntries([
      { path: "/videos/2019/lectures/duel", lastModified: new Date("2026-01-01T00:00:00Z") },
      { path: "/videos/2019/lectures/duel", lastModified: new Date("2026-05-01T00:00:00Z") },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0].lastModified).toEqual(new Date("2026-05-01T00:00:00Z"));
  });

  it("skips a row with no path", () => {
    expect(videoSitemapEntries([{ path: "", lastModified: null }])).toEqual([]);
  });
});

describe("buildSitemap", () => {
  const entries = buildSitemap({
    videos: [{ path: "/videos/2022/ndt/finals/dartmouth-sv-michigan-pr", lastModified: null }],
    lectureCategories: ["topic_lectures"],
    docsPages: ["/docs", "/docs/guides/practice-tools"],
  });

  it("assembles every source into one file of absolute URLs", () => {
    const paths = entries.map((entry) => new URL(entry.url).pathname);
    expect(paths).toContain("/videos");
    expect(paths).toContain("/lectures/topic_lectures");
    expect(paths).toContain("/docs/guides/practice-tools");
    expect(paths).toContain("/videos/2022/ndt/finals/dartmouth-sv-michigan-pr");
  });

  it("names no URL twice across the whole file", () => {
    const urls = entries.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("is a valid sitemap with no dynamic parts to fill in", () => {
    expect(buildSitemap(VIDEO_INPUT).length).toBeGreaterThan(0);
  });
});

describe("authorSitemapEntries", () => {
  it("lists each author page once, at its absolute URL", () => {
    const entries = authorSitemapEntries([
      { path: "/authors/steven-pinker" },
      { path: "/authors/steven-pinker" },
      { path: "/authors/ryan-galloway" },
    ]);
    expect(entries.map((entry) => entry.url)).toEqual([
      absoluteUrl("/authors/steven-pinker"),
      absoluteUrl("/authors/ryan-galloway"),
    ]);
  });

  it("ignores anything that is not an author page", () => {
    expect(authorSitemapEntries([{ path: "" }, { path: "/videos" }, { path: "/authors/ok" }]).length).toBe(1);
  });

  it("is part of the whole sitemap, along with the index", () => {
    const urls = buildSitemap({ ...VIDEO_INPUT, authors: [{ path: "/authors/ryan-galloway" }] }).map((entry) => entry.url);
    expect(urls).toContain(absoluteUrl("/authors"));
    expect(urls).toContain(absoluteUrl("/authors/ryan-galloway"));
  });
});

describe("organizationSitemapEntries", () => {
  it("lists organization pages and posts as absolute canonical URLs", () => {
    const lastModified = new Date("2030-01-01T00:00:00Z");
    const entries = organizationSitemapEntries([
      { path: "/org/lincoln", lastModified },
      { path: "/org/lincoln/posts/hello" },
    ]);
    expect(entries.map((e) => e.url)).toEqual([
      absoluteUrl("/org/lincoln"),
      absoluteUrl("/org/lincoln/posts/hello"),
    ]);
    expect(entries[0]).toMatchObject({ lastModified, changeFrequency: "weekly" });
    expect(entries[1]).toMatchObject({ changeFrequency: "monthly" });
  });

  it("drops duplicates and anything that is not an organization path", () => {
    const entries = organizationSitemapEntries([
      { path: "/org/a" },
      { path: "/org/a" },
      { path: "/account" },
      { path: "" },
    ]);
    expect(entries.map((e) => e.url)).toEqual([absoluteUrl("/org/a")]);
  });

  it("flows into the whole sitemap", () => {
    const urls = buildSitemap({ ...VIDEO_INPUT, organizations: [{ path: "/org/lincoln" }] }).map((e) => e.url);
    expect(urls).toContain(absoluteUrl("/org/lincoln"));
    expect(buildSitemap(VIDEO_INPUT).map((e) => e.url)).not.toContain(absoluteUrl("/org/lincoln"));
  });
});

describe("profileSitemapEntries", () => {
  it("lists each team and school profile handle once, at its absolute URL", () => {
    const entries = profileSitemapEntries([
      { path: "/@college-prep" },
      { path: "/@college-prep" },
      { path: "/@harker-lin-lee" },
      { path: "/@michigan" },
    ]);
    expect(entries.map((entry) => entry.url)).toEqual([
      absoluteUrl("/@college-prep"),
      absoluteUrl("/@harker-lin-lee"),
      absoluteUrl("/@michigan"),
    ]);
  });

  it("ignores anything that is not an @handle profile path", () => {
    expect(profileSitemapEntries([{ path: "" }, { path: "/videos" }, { path: "/teams/college-prep" }, { path: "/@ok" }])).toHaveLength(1);
  });

  it("flows into the whole sitemap", () => {
    const urls = buildSitemap({ ...VIDEO_INPUT, profiles: [{ path: "/@college-prep" }] }).map((e) => e.url);
    expect(urls).toContain(absoluteUrl("/@college-prep"));
    expect(buildSitemap(VIDEO_INPUT).map((e) => e.url)).not.toContain(absoluteUrl("/@college-prep"));
  });

  it("does not name any URL twice across the whole file", () => {
    const entries = buildSitemap({
      ...VIDEO_INPUT,
      profiles: [{ path: "/@college-prep" }, { path: "/@harker-lin-lee" }],
    });
    const urls = entries.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

describe("buildProfileSitemap", () => {
  it("lists each team and school handle once, at its absolute URL", () => {
    const entries = buildProfileSitemap({
      schools: ["college-prep", "michigan"],
      teams: ["harker-yang-smith", "college-prep-yang-smith"],
    });
    expect(entries.map((entry) => entry.url)).toEqual([
      absoluteUrl("/@college-prep"),
      absoluteUrl("/@michigan"),
      absoluteUrl("/@harker-yang-smith"),
      absoluteUrl("/@college-prep-yang-smith"),
    ]);
  });

  it("lists a handle once when it names both a school and a team", () => {
    const entries = buildProfileSitemap({ schools: ["college-prep"], teams: ["college-prep"] });
    expect(entries.map((entry) => entry.url)).toEqual([absoluteUrl("/@college-prep")]);
  });

  it("drops handles that are not clean URL slugs", () => {
    const entries = buildProfileSitemap({
      schools: ["College Prep", "em-dash—x", "@college-prep"],
      teams: ["harker-yang-smith"],
    });
    expect(entries.map((entry) => entry.url)).toEqual([
      absoluteUrl("/@college-prep"),
      absoluteUrl("/@harker-yang-smith"),
    ]);
  });

  it("never exceeds the 50,000-URL sitemap limit", () => {
    const many = Array.from({ length: MAX_SITEMAP_URLS * 2 }, (_, index) => `team-${index}`);
    const entries = buildProfileSitemap({ schools: [], teams: many });
    expect(entries.length).toBeLessThanOrEqual(MAX_SITEMAP_URLS);
  });
});
