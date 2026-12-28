/**
 * @fileoverview The lecture category bar groups its cards under section
 * headings, and on All Videos the round collections (Atlantic,
 * Parliamentary, Congress) join its Formats section. Speech is hidden while
 * it has no videos.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    "aria-current": ariaCurrent,
    "aria-label": ariaLabel,
  }: {
    href: string;
    children?: unknown;
    className?: string;
    "aria-current"?: string;
    "aria-label"?: string;
  }) =>
    createElement(
      "a",
      { href, className, "aria-current": ariaCurrent, "aria-label": ariaLabel },
      children as never,
    ),
}));

const { LectureCategoryGridGallery } = await import(
  "../src/components/navigation/category-gallery/LectureCategoryGridGallery"
);

const { formatBadgeIdForStyle, GOAT_CATEGORY_PLAYLIST_HREF } = await import(
  "../src/components/navigation/category-gallery/FormatBadgeCards"
);

const categories = [
  { key: "negative_strategy", label: "Negative Strategy", count: 75, newCount: 0, maxViews: 1 },
  { key: "novice___introductory", label: "Novice & Introductory", count: 716, newCount: 0, maxViews: 1 },
  { key: "topic_lectures", label: "Topic Lectures", count: 312, newCount: 0, maxViews: 1 },
  { key: "pf_topic_lectures", label: "PF Topic Lectures", count: 120, newCount: 0, maxViews: 1 },
  { key: "wsd", label: "WSD", count: 32, newCount: 0, maxViews: 1 },
  { key: "nsda_speech", label: "NSDA Speech", count: 40, maxViews: 1, newCount: 0 },
  { key: "original_oratory", label: "Original Oratory", count: 18, newCount: 0, maxViews: 1 },
  { key: "brand_new", label: "Brand New", count: 3, newCount: 0, maxViews: 1 },
];

function sectionOf(html: string, title: string): string {
  const start = html.indexOf(`<section aria-label="${title}"`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</section>", start));
}

describe("lecture category sections", () => {
  it("files each category under its heading, unknown ones under More", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "mock_trial", label: "Mock Trial", count: 12, newCount: 0, maxViews: 1 }],
      }),
    );
    expect(sectionOf(html, "General")).toContain("Novice &amp; Introductory");
    expect(sectionOf(html, "Strategy")).toContain("Negative Strategy");
    expect(sectionOf(html, "Topics &amp; ideas")).toContain("Topic Lectures");
    expect(sectionOf(html, "Topics &amp; ideas")).toContain("PF Topic Lectures");
    expect(sectionOf(html, "Formats")).toContain('href="/lectures/wsd"');
    expect(sectionOf(html, "General")).toContain('href="/lectures/mock_trial"');
    expect(sectionOf(html, "Formats")).not.toContain('href="/lectures/mock_trial"');
    expect(sectionOf(html, "Speech events")).toContain('href="/lectures/nsda_speech"');
    expect(sectionOf(html, "Speech events")).toContain('href="/lectures/original_oratory"');
    expect(sectionOf(html, "Topics &amp; ideas")).not.toContain("NSDA Speech");
    expect(sectionOf(html, "Formats")).not.toContain("NSDA Speech");
    expect(sectionOf(html, "More")).toContain("Brand New");
  });

  it("shows only the Formats section on the rounds scope", () => {
    const html = renderToStaticMarkup(createElement(LectureCategoryGridGallery, { categories, scope: "rounds" }));
    expect(sectionOf(html, "Formats")).toContain('href="/lectures/wsd"');
    expect(html).not.toContain('href="/lectures/mock_trial"');
    for (const title of ["General", "Strategy", "Topics &amp; ideas", "Speech events", "More"]) {
      expect(html).not.toContain(`<section aria-label="${title}"`);
    }
  });

  it("lists Mock Trial practice lectures on the lectures scope, not Formats", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "mock_trial", label: "Mock Trial", count: 155, newCount: 0, maxViews: 1 }],
        scope: "lectures",
      }),
    );
    expect(sectionOf(html, "General")).toContain('href="/lectures/mock_trial"');
    expect(sectionOf(html, "General")).toContain(">155<");
    expect(html).not.toContain('<section aria-label="Formats"');
  });

  it("links the rounds-scope Mock Trial collection to courtroom rounds", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "mock_trial", label: "Mock Trial", count: 155, newCount: 0, maxViews: 1 }],
        scope: "rounds",
        extraLinks: [{ id: "mock_trial", title: "Mock Trial", href: "/videos/mock_trial", count: 37, icon: null }],
      }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain('href="/videos/mock_trial"');
    expect(formats).toContain(">37<");
    expect(formats).not.toContain('href="/lectures/mock_trial"');
    expect(formats).not.toContain(">155<");
  });

  it("displays Extemporaneous as Extemp lectures under Speech events and Extemp rounds under Formats", () => {
    const withExtemp = [
      ...categories,
      { key: "extemporaneous", label: "Extemporaneous", count: 26, newCount: 0, maxViews: 1 },
    ];
    const lecturesHtml = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: withExtemp,
        scope: "lectures",
      }),
    );
    const speechEvents = sectionOf(lecturesHtml, "Speech events");
    expect(speechEvents).toContain('href="/lectures/extemporaneous"');
    expect(speechEvents).toContain("Extemp lectures");
    expect(speechEvents).toContain(">26<");
    expect(lecturesHtml).not.toContain('href="/videos/extemp"');

    const roundsHtml = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: withExtemp,
        scope: "rounds",
        extraLinks: [{ id: "extemp", title: "Extemp rounds", href: "/videos/extemp", count: 33, icon: null }],
      }),
    );
    const formats = sectionOf(roundsHtml, "Formats");
    expect(formats).toContain('href="/videos/extemp"');
    expect(formats).toContain("Extemp rounds");
    expect(formats).toContain(">33<");
    expect(formats).not.toContain('href="/lectures/extemporaneous"');
    expect(formats).not.toContain(">26<");
  });

  it("links the GOAT trophy on the rounds gallery to Greatest of All Time 300", () => {
    // `/videos/rounds` renders LectureCategoryGridGallery with scope "rounds",
    // which mounts FormatBadgeCards; the GOAT card opens the playlist.
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories,
        scope: "rounds",
        formatCounts: { topPicks: 253 },
      }),
    );
    const goatHref = `href="${GOAT_CATEGORY_PLAYLIST_HREF}"`;
    const goat = html.indexOf(goatHref);
    const college = html.indexOf('href="/videos/college"');
    expect(goat).toBeGreaterThan(-1);
    expect(college).toBeGreaterThan(-1);
    expect(goat).toBeLessThan(college);
    expect(html).not.toContain('href="/videos/goat"');
    expect(html).toContain('aria-label="Hall of Fame"');
    expect(html).toContain('alt="Greatest of All-Time trophy"');
    expect(html).toContain(">253<");
  });

  it("leaves the Formats section and the format badges off the lectures scope", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, { categories, scope: "lectures", formatCounts: { college: 4 } }),
    );
    expect(html).not.toContain('<section aria-label="Formats"');
    expect(html).not.toContain('href="/videos/college"');
    expect(html).not.toContain('href="/lectures/wsd"');
    expect(sectionOf(html, "Strategy")).toContain("Negative Strategy");
  });

  it("has no All Lectures card", () => {
    const html = renderToStaticMarkup(createElement(LectureCategoryGridGallery, { categories }));
    expect(html).not.toContain("All Lectures");
    expect(html).not.toContain('href="/lectures"');
  });

  it("leads with the four main category badges", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, { categories, formatCounts: { college: 1400, parli: 15 } }),
    );
    const hrefs = ["/videos/college", "/videos/policy", "/videos/pf", "/videos/ld"].map((href) =>
      html.indexOf(`href="${href}"`),
    );
    expect(hrefs.every((index) => index > -1)).toBe(true);
    expect([...hrefs].sort((a, b) => a - b)).toEqual(hrefs);
    expect(hrefs[3]).toBeLessThan(html.indexOf('<section aria-label="General"'));
    expect(html.slice(0, html.indexOf('<section aria-label="General"'))).not.toContain("/videos/parli");
    expect(html).not.toContain("w-[350px]");
    expect(html).toContain("College Policy");
    expect(html).toContain("Individual");
    expect(html).toContain("Forum");
    expect(html).toContain(">1400<");
  });

  it("lists Parli under Formats with its count", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, { categories, formatCounts: { parli: 15 } }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain('href="/videos/parli"');
    expect(formats).toContain(">15<");
  });

  it("lists Parli lectures under General on the lectures scope, separate from Formats rounds", () => {
    const withParli = [...categories, { key: "parli", label: "Parli", count: 6, newCount: 0, maxViews: 1 }];
    const lecturesHtml = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: withParli,
        scope: "lectures",
        formatCounts: { parli: 15 },
      }),
    );
    expect(sectionOf(lecturesHtml, "General")).toContain('href="/lectures/parli"');
    expect(sectionOf(lecturesHtml, "General")).toContain(">6<");
    expect(lecturesHtml).not.toContain('href="/videos/parli"');
    expect(lecturesHtml).not.toContain('<section aria-label="Formats"');

    const roundsHtml = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: withParli,
        scope: "rounds",
        formatCounts: { parli: 15 },
      }),
    );
    const formats = sectionOf(roundsHtml, "Formats");
    expect(formats).toContain('href="/videos/parli"');
    expect(formats).toContain(">15<");
    expect(formats).not.toContain('href="/lectures/parli"');
    expect(formats).not.toContain(">6<");
  });

  it("files Public Forum as Forum Lectures under Topics & ideas", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "public_forum", label: "Public Forum", count: 40, newCount: 0, maxViews: 1 }],
      }),
    );
    expect(sectionOf(html, "Topics &amp; ideas")).toContain('href="/lectures/public_forum"');
    expect(sectionOf(html, "Topics &amp; ideas")).toContain("Forum Lectures");
    expect(sectionOf(html, "Formats")).not.toContain("public_forum");
    expect(html).not.toContain(">Public Forum<");
  });

  it("files Theory under Strategy and LD Lectures under Topics & ideas", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [
          ...categories,
          { key: "theory", label: "Theory", count: 12, newCount: 0, maxViews: 1 },
          { key: "ld_lectures", label: "LD Lectures", count: 9, newCount: 0, maxViews: 1 },
        ],
      }),
    );
    expect(sectionOf(html, "Strategy")).toContain('href="/lectures/theory"');
    expect(sectionOf(html, "Topics &amp; ideas")).toContain('href="/lectures/ld_lectures"');
    expect(sectionOf(html, "Topics &amp; ideas")).toContain("LD Lectures");
    expect(sectionOf(html, "More")).not.toContain("Theory");
  });

  it("files Round Analysis under Topics & ideas, not Strategy", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "round_analysis", label: "Round Analysis", count: 17, newCount: 0, maxViews: 1 }],
      }),
    );
    expect(sectionOf(html, "Topics &amp; ideas")).toContain('href="/lectures/round_analysis"');
    expect(sectionOf(html, "Strategy")).not.toContain("round_analysis");
  });

  it("lists the other sections' items as compact pills in a 2 to 4 column grid", () => {
    const html = renderToStaticMarkup(createElement(LectureCategoryGridGallery, { categories }));
    for (const title of ["General", "Strategy", "Topics &amp; ideas", "Speech events", "More"]) {
      expect(sectionOf(html, title)).toContain("grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4");
    }
    expect(html).toContain("rounded-full");
    expect(html).not.toContain("minmax(9.5rem,12rem)");
  });

  it("lays the Formats pills out in four narrow columns with tight padding", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, { categories, formatCounts: { parli: 15 } }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain('<section aria-label="Formats" class="min-w-0 max-w-xl"');
    expect(formats).toContain('<ul class="grid max-w-xl grid-cols-4 gap-0.5"');
    expect(formats).not.toContain("sm:grid-cols-3");
    expect(formats).not.toContain("lg:grid-cols-4");
    expect(formats).toContain("gap-0.5 px-0.5 py-0.5");
    expect(formats).toContain("text-[11px]");
    expect(formats).not.toContain("px-1.5 py-0.5");
    expect(formats).not.toContain("px-2 py-1");
    expect(formats).toContain("truncate");
    expect(formats.match(/<li/g)).toHaveLength(formats.match(/rounded-full border-\[0\.75px\]/g)!.length);
  });

  it("stacks the Formats pills in one column in the list layout", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, { categories, layout: "list" }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain('<ul class="grid grid-cols-1 gap-1.5"');
    // Sidebar list layout stays full-width of the rail; max-w-xl is grid-only.
    expect(formats).not.toContain("max-w-xl");
  });

  it("draws the top badges as just a small logo, label and count, with no padding", () => {
    const html = renderToStaticMarkup(createElement(LectureCategoryGridGallery, { categories }));
    const badges = html.slice(0, html.indexOf('<section aria-label="General"'));
    // Four format logos plus the GOAT trophy button ahead of College Policy.
    expect(badges.match(/h-24 w-24/g)).toHaveLength(5);
    expect(html).not.toContain("h-40 w-40");
    expect(badges).not.toMatch(/class="[^"]*\bp-\d/);
  });

  it("draws only the four format cards on the formats scope, the active one selected", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories,
        scope: "formats",
        activeFormatId: "ld",
        formatCounts: { ld: 321 },
      }),
    );
    for (const href of ["/videos/college", "/videos/policy", "/videos/pf", "/videos/ld"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toContain("<section");
    expect(html).toContain(">321<");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html.indexOf('aria-current="page"')).toBeGreaterThan(html.indexOf('href="/videos/pf"'));
    expect(html.indexOf('aria-current="page"')).toBeLessThan(html.indexOf(">321<"));
  });

  it("draws the format cards without any category facets, none selected by default", () => {
    const html = renderToStaticMarkup(createElement(LectureCategoryGridGallery, { scope: "formats" }));
    // GOAT trophy plus the four format cards.
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(html).not.toContain("aria-current");
    expect(html.indexOf(`href="${GOAT_CATEGORY_PLAYLIST_HREF}"`)).toBeLessThan(
      html.indexOf('href="/videos/college"'),
    );
    expect(html).toContain('aria-label="Hall of Fame"');
  });

  it("maps a debate style to its division card", () => {
    expect(formatBadgeIdForStyle(1)).toBe("policy");
    expect(formatBadgeIdForStyle(2)).toBe("pf");
    expect(formatBadgeIdForStyle(3)).toBe("ld");
    expect(formatBadgeIdForStyle(4)).toBe("college");
    expect(formatBadgeIdForStyle(8)).toBeUndefined();
    expect(formatBadgeIdForStyle("")).toBeUndefined();
  });

  it("lists no Open Super Debates card anywhere", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "open_super_debates", label: "Open Super Debates", count: 3, newCount: 0, maxViews: 1 }],
      }),
    );
    expect(html).not.toContain("Open Super Debates");
    expect(html).not.toContain("/lectures/open_super_debates");
  });

  it("shows Open Public in Formats after Demo Debates, linked by its slug", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [
          ...categories,
          { key: "demo_debates", label: "Demo Debates", count: 78, newCount: 0, maxViews: 1 },
          { key: "open_public", label: "Open Public", count: 5, newCount: 2, maxViews: 1 },
        ],
      }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain("Open Public");
    expect(formats).toContain('href="/lectures/open_public"');
    expect(formats.indexOf("Open Public")).toBeGreaterThan(formats.indexOf("Demo Debates"));
    expect(sectionOf(html, "More")).not.toContain("Open Public");
  });

  it("keeps the total count and adds a yellow badge for videos new in the last 2 weeks", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [
          ...categories,
          { key: "demo_debates", label: "Demo Debates", count: 78, newCount: 4, maxViews: 1 },
        ],
        formatCounts: { topPicks: 256, college: 1400, parli: 15 },
        formatNewCounts: { topPicks: 3, college: 12, parli: 1 },
      }),
    );
    const goatStart = html.indexOf(`href="${GOAT_CATEGORY_PLAYLIST_HREF}"`);
    const goat = html.slice(goatStart, html.indexOf("</a>", goatStart));
    expect(goat).toContain(">256<");
    expect(goat).toContain(">3<");
    expect(goat).toContain("bg-amber-400");
    expect(goat).toContain('aria-label="3 new in the last 2 weeks"');
    const college = html.slice(
      html.indexOf('href="/videos/college"'),
      html.indexOf("</a>", html.indexOf('href="/videos/college"')),
    );
    expect(college).toContain(">1400<");
    expect(college).toContain(">12<");
    expect(college).toContain("bg-amber-400");
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain(">78<");
    expect(formats).toContain(">4<");
    expect(formats).toContain(">15<");
    expect(formats).toContain(">1<");
    expect(formats).toContain('aria-label="4 new in the last 2 weeks"');
  });

  it("hides the yellow new badge when a category has no recent uploads", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories,
        formatCounts: { topPicks: 256 },
        formatNewCounts: { topPicks: 0 },
      }),
    );
    const goatStart = html.indexOf(`href="${GOAT_CATEGORY_PLAYLIST_HREF}"`);
    const goat = html.slice(goatStart, html.indexOf("</a>", goatStart));
    expect(goat).toContain(">256<");
    expect(goat).not.toContain("bg-amber-400");
    expect(goat).not.toContain("new in the last 2 weeks");
  });

  it("draws Open Public with its Super Debate badge instead of a lucide glyph", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [{ key: "open_public", label: "Open Public", count: 5, newCount: 0, maxViews: 1 }],
      }),
    );
    const pill = html.slice(html.indexOf('href="/lectures/open_public"'), html.indexOf("</a>", html.indexOf('href="/lectures/open_public"')));
    expect(pill).toMatch(/<img[^>]*icon-open-public[^>]*class="h-4 w-4 object-contain"/);
    expect(pill).not.toContain("<svg");
  });

  it("lists Miscellaneous in General, after the other General categories", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories: [...categories, { key: "miscellaneous", label: "Miscellaneous", count: 7, newCount: 0, maxViews: 1 }],
      }),
    );
    const general = sectionOf(html, "General");
    expect(general).toContain('href="/lectures/miscellaneous"');
    expect(general).toContain(">7<");
    expect(general.indexOf("/lectures/miscellaneous")).toBeGreaterThan(general.indexOf("/lectures/novice___introductory"));
    expect(html).not.toContain('<section aria-label="Miscellaneous"');
    expect(sectionOf(html, "More")).not.toContain("Miscellaneous");
  });

  it("adds the collection links to Formats", () => {
    const html = renderToStaticMarkup(
      createElement(LectureCategoryGridGallery, {
        categories,
        extraLinks: [{ id: "parli", title: "Parliamentary", href: "/videos/parli", count: 15, icon: null }],
      }),
    );
    const formats = sectionOf(html, "Formats");
    expect(formats).toContain('href="/videos/parli"');
    expect(formats).toContain(">15<");
  });
});
