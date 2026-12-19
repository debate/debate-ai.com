/**
 * @fileoverview The pure rules of organization blogs: who may publish and
 * modify, field validation, slugs, safe Markdown, excerpts, rate limits, RSS.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  POST_CREATE_LIMIT,
  POST_WRITE_LIMIT,
  buildOrganizationRss,
  canModifyPost,
  canPublishPosts,
  isOrgManager,
  makeExcerpt,
  parseBody,
  parseLocation,
  parseProfileLinks,
  parseSlug,
  parseStatus,
  parseTitle,
  parseWebUrl,
  postWriteWait,
  readProfileLinks,
  renderPostMarkdown,
  slugify,
} from "../../../src/lib/organizations/blog";

describe("roles", () => {
  it("treats owners and admins as managers, including in a multi-role string", () => {
    expect(isOrgManager("owner")).toBe(true);
    expect(isOrgManager("admin")).toBe(true);
    expect(isOrgManager("member,admin")).toBe(true);
    expect(isOrgManager("member")).toBe(false);
    expect(isOrgManager(null)).toBe(false);
  });

  it("lets members publish only when the organization allows it, and never non-members", () => {
    expect(canPublishPosts("owner", false)).toBe(true);
    expect(canPublishPosts("admin", false)).toBe(true);
    expect(canPublishPosts("member", false)).toBe(false);
    expect(canPublishPosts("member", true)).toBe(true);
    expect(canPublishPosts(null, true)).toBe(false);
  });

  it("lets a member modify only their own posts, and managers any", () => {
    expect(canModifyPost("owner", false, "me", "other")).toBe(true);
    expect(canModifyPost("member", true, "me", "me")).toBe(true);
    expect(canModifyPost("member", true, "me", "other")).toBe(false);
    expect(canModifyPost("member", false, "me", "me")).toBe(false);
    expect(canModifyPost(null, true, "me", "me")).toBe(false);
  });
});

describe("slugify", () => {
  it("lowercases, folds accents and joins words with hyphens", () => {
    expect(slugify("Café Debate: Nationals 2027!")).toBe("cafe-debate-nationals-2027");
    expect(slugify("  It's   a --- test  ")).toBe("its-a-test");
  });

  it("gives an empty slug for text with no letters or digits", () => {
    expect(slugify("!!! ???")).toBe("");
  });

  it("caps the length without leaving a trailing hyphen", () => {
    const slug = slugify(`${"word ".repeat(40)}`);
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("field parsing", () => {
  it("validates slugs", () => {
    expect(parseSlug("hello-world-2")).toEqual({ ok: true, value: "hello-world-2" });
    expect(parseSlug("Hello").ok).toBe(false);
    expect(parseSlug("a--b").ok).toBe(false);
    expect(parseSlug("-a").ok).toBe(false);
    expect(parseSlug("").ok).toBe(false);
    expect(parseSlug(5).ok).toBe(false);
    expect(parseSlug("a".repeat(81)).ok).toBe(false);
  });

  it("validates titles and bodies", () => {
    expect(parseTitle("  Big   news ")).toEqual({ ok: true, value: "Big news" });
    expect(parseTitle("   ").ok).toBe(false);
    expect(parseTitle("x".repeat(141)).ok).toBe(false);
    expect(parseBody("a\r\nb")).toEqual({ ok: true, value: "a\nb" });
    expect(parseBody("").ok).toBe(false);
    expect(parseBody("x".repeat(50_001)).ok).toBe(false);
  });

  it("accepts only web addresses, and blank means none", () => {
    expect(parseWebUrl("https://example.com/a.png", "Cover")).toEqual({ ok: true, value: "https://example.com/a.png" });
    expect(parseWebUrl("", "Cover")).toEqual({ ok: true, value: null });
    expect(parseWebUrl(null, "Cover")).toEqual({ ok: true, value: null });
    expect(parseWebUrl("javascript:alert(1)", "Cover").ok).toBe(false);
    expect(parseWebUrl("data:text/html,hi", "Cover").ok).toBe(false);
    expect(parseWebUrl("not a url", "Cover").ok).toBe(false);
    expect(parseWebUrl(3, "Cover").ok).toBe(false);
    expect(parseWebUrl(`https://x.com/${"a".repeat(500)}`, "Cover").ok).toBe(false);
  });

  it("validates status", () => {
    expect(parseStatus("draft").ok).toBe(true);
    expect(parseStatus("published").ok).toBe(true);
    expect(parseStatus("archived").ok).toBe(false);
  });

  it("parses the About links, labelling bare URLs by host and dropping blanks", () => {
    expect(parseProfileLinks([{ label: "Twitter", url: "https://x.com/lincoln" }, { url: "https://lincoln.edu/debate" }, { url: "" }])).toEqual({
      ok: true,
      value: [
        { label: "Twitter", url: "https://x.com/lincoln" },
        { label: "lincoln.edu", url: "https://lincoln.edu/debate" },
      ],
    });
    expect(parseProfileLinks([{ url: "ftp://x" }]).ok).toBe(false);
    expect(parseProfileLinks("nope").ok).toBe(false);
    expect(parseProfileLinks(Array.from({ length: 9 }, () => ({ url: "https://a.com" }))).ok).toBe(false);
    expect(parseProfileLinks(undefined)).toEqual({ ok: true, value: [] });
    expect(parseLocation("  Austin,   TX ")).toEqual({ ok: true, value: "Austin, TX" });
    expect(parseLocation("   ")).toEqual({ ok: true, value: null });
  });

  it("reads stored links defensively", () => {
    expect(readProfileLinks('[{"label":"A","url":"https://a.com"}]')).toEqual([{ label: "A", url: "https://a.com/" }]);
    expect(readProfileLinks("{broken")).toEqual([]);
    expect(readProfileLinks('[{"url":"javascript:1"}]')).toEqual([]);
    expect(readProfileLinks(null)).toEqual([]);
  });
});

describe("renderPostMarkdown", () => {
  it("renders Markdown", () => {
    const html = renderPostMarkdown("# Title\n\nSome **bold** and a [link](https://example.com).");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer nofollow ugc"');
  });

  it("escapes raw HTML instead of running it", () => {
    const html = renderPostMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
  });

  it("drops javascript: and data: link and image targets", () => {
    const html = renderPostMarkdown("[x](javascript:alert(1)) ![y](data:image/svg+xml,<svg>) [ok](/org/a) ![z](https://e.com/i.png)");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:");
    expect(html).toContain('href="/org/a"');
    expect(html).toContain('src="https://e.com/i.png"');
  });

  it("escapes quotes in attributes", () => {
    expect(renderPostMarkdown('[a](https://e.com "x\\" onmouseover=\\"1")')).not.toMatch(/onmouseover=[^&]/);
  });
});

describe("makeExcerpt", () => {
  it("strips Markdown to plain text", () => {
    expect(makeExcerpt("# Hi\n\nA **bold** [link](https://x.com) and `code`.\n\n- item")).toBe("Hi A bold link and code. item");
  });

  it("cuts long text at a word with an ellipsis", () => {
    const excerpt = makeExcerpt("lorem ipsum ".repeat(60));
    expect(excerpt.length).toBeLessThanOrEqual(201);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt).not.toMatch(/\s…$/);
  });
});

describe("postWriteWait", () => {
  const now = 1_000_000;

  it("is zero with no recent writes", () => {
    expect(postWriteWait("create", [], [], now)).toBe(0);
  });

  it("holds creation to the hourly limit and says when the oldest slot frees", () => {
    const created = Array.from({ length: POST_CREATE_LIMIT.perHour }, (_, i) => now - 600 - i * 60);
    const wait = postWriteWait("create", created, created, now);
    const oldest = created[created.length - 1]!;
    expect(wait).toBe(oldest + 3600 - now);
    expect(postWriteWait("edit", created, created, now)).toBe(0);
  });

  it("holds creation to the daily limit", () => {
    const created = Array.from({ length: POST_CREATE_LIMIT.perDay }, (_, i) => now - 7200 - i * 600);
    const wait = postWriteWait("create", created, [], now);
    expect(wait).toBe(created[created.length - 1]! + 86_400 - now);
  });

  it("holds edits to the hourly write limit", () => {
    const written = Array.from({ length: POST_WRITE_LIMIT.perHour }, (_, i) => now - 10 - i);
    expect(postWriteWait("edit", [], written, now)).toBeGreaterThan(0);
    expect(postWriteWait("edit", [], written.slice(1), now)).toBe(0);
  });

  it("ignores writes older than the window", () => {
    const old = Array.from({ length: 100 }, () => now - 100_000);
    expect(postWriteWait("create", old, old, now)).toBe(0);
  });
});

describe("buildOrganizationRss", () => {
  const org = { name: "Lincoln & Co", slug: "lincoln", description: "Debate <club>" };

  it("builds an RSS 2.0 channel with escaped text and permalinks", () => {
    const xml = buildOrganizationRss(
      org,
      [{ slug: "hello", title: "Hello & <welcome>", excerpt: "First post", publishedAt: 1_700_000_000, authorName: "Ana" }],
      "https://d.ebate.app",
    );
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain("<title>Lincoln &amp; Co</title>");
    expect(xml).toContain("<link>https://d.ebate.app/org/lincoln</link>");
    expect(xml).toContain("<description>Debate &lt;club&gt;</description>");
    expect(xml).toContain("<title>Hello &amp; &lt;welcome&gt;</title>");
    expect(xml).toContain('<guid isPermaLink="true">https://d.ebate.app/org/lincoln/posts/hello</guid>');
    expect(xml).toContain("<pubDate>Tue, 14 Nov 2023 22:13:20 GMT</pubDate>");
    expect(xml).toContain('href="https://d.ebate.app/org/lincoln/rss.xml"');
  });

  it("is a valid empty channel with no posts", () => {
    const xml = buildOrganizationRss({ ...org, description: "" }, [], "https://d.ebate.app");
    expect(xml).toContain("<description>News from Lincoln &amp; Co</description>");
    expect(xml).not.toContain("<item>");
    expect(xml).not.toContain("lastBuildDate");
  });
});
