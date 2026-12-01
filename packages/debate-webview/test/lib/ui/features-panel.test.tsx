import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FeaturesPanel, LatestOutlinesStrip, outlineFileMeta } from "../../../src/lib/ui/features/FeaturesPanel";
import type { LatestOutlineFile } from "@debate-ai/reason-docs/lib/topic-starters/latest-files";
import { SpotlightCard, cardHueShift } from "../../../src/lib/ui/features/effects";
import { APP_FEATURES, buildFeatureSections } from "../../../src/lib/feature-catalog";
import {
  README_BADGE_ROWS,
  README_BANNER,
  README_SHOWCASE,
  README_VIDEO,
} from "../../../src/lib/ui/features/readme-media";
import { CARDS_VISION } from "../../../src/lib/ui/features/cards-vision";

describe("FeaturesPanel", () => {
  const html = renderToStaticMarkup(<FeaturesPanel />);

  it("renders no outline-file strip until real files load, and no popular-cards strip", () => {
    expect(html).not.toContain('data-testid="latest-outlines"');
    expect(html).not.toContain("Popular cards this week");
  });

  it("keeps the hero's top padding minimal so the videos marquee sits near the top", () => {
    const hero = html.match(/<section class="([^"]*overflow-hidden[^"]*)"/)?.[1] ?? "";
    expect(hero).toContain("pt-2");
    expect(hero).not.toMatch(/(^|\s)(sm:|lg:)?pt-(14|20)(\s|$)/);
  });

  it("hides the videos label visually but keeps it for screen readers", () => {
    expect(html).toContain('aria-label="Latest videos"');
    expect(html).toMatch(/<h2 class="sr-only">\s*Latest videos\s*<\/h2>/);
  });

  it("lands on the CARDS tab: only its panel renders on load, no feature category", () => {
    const sections = buildFeatureSections(APP_FEATURES);
    expect(html).toContain('data-testid="features-tabpanel-cards"');
    for (const section of sections) {
      expect(html).not.toContain(`data-testid="features-tabpanel-${section.category}"`);
    }
  });

  it("renders the Core Workspaces features when only the categories are shown", () => {
    const [first, ...rest] = buildFeatureSections(APP_FEATURES);
    expect(first.label).toBe("Core Workspaces");
    const categories = renderToStaticMarkup(<FeaturesPanel cards={false} />);
    expect(categories).toContain(`data-testid="features-tabpanel-${first.category}"`);
    expect(categories).not.toContain('data-testid="features-tabpanel-cards"');
    for (const feature of first.entries) {
      expect(categories).toContain(`href="${feature.href}"`);
    }
    for (const section of rest) {
      expect(categories).not.toContain(`data-testid="features-tabpanel-${section.category}"`);
    }
  });

  it("renders CARDS first, Core Workspaces second, then the categories in order with their counts", () => {
    const sections = buildFeatureSections(APP_FEATURES);
    expect(html).toContain('role="tablist"');
    const ids = [...html.matchAll(/id="features-tab-([a-z]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["cards", ...sections.map((section) => section.category)]);
    expect(ids[1]).toBe("workspaces");
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(/id="features-tab-cards" aria-selected="true"/);
    expect(html).toMatch(/CARDS<span class="tabular-nums opacity-60">\(4\)<\/span>/);
    expect(CARDS_VISION).toHaveLength(4);
    expect(html).toContain("Core Workspaces");
    // Server rendering escapes the ampersand.
    expect(html).toContain("Recognition &amp; Progress");
    for (const section of sections) {
      expect(html).toContain(`${section.label.replace(/&/g, "&amp;")}<span class="tabular-nums opacity-60">(${section.entries.length})</span>`);
    }
  });

  it("embeds the Drive folder of PDF guides in the Documents tab only", () => {
    expect(html).not.toContain('data-testid="documents-folder-viewer"');
    const documents = APP_FEATURES.filter((feature) => feature.category === "documents");
    const single = renderToStaticMarkup(<FeaturesPanel entries={documents} cards={false} />);
    expect(single).toContain('data-testid="features-tabpanel-documents"');
    expect(single).toContain('data-testid="documents-folder-viewer"');
    expect(single).toContain("drive.google.com/embeddedfolderview");
    for (const feature of documents) {
      expect(single).toContain(`href="${feature.href}"`);
    }
  });

  it("links entries that have a long-form doc into the app's own docs site", () => {
    // The panel takes `featureDocUrl`'s default base, so a doc lands on
    // `/docs/features/…` without the source file's extension. Prediction Markets
    // sits on a later tab, so it is rendered on its own here.
    const single = renderToStaticMarkup(
      <FeaturesPanel entries={[APP_FEATURES.find((f) => f.id === "prediction-markets")!]} cards={false} />,
    );
    expect(single).toContain("/docs/features/prediction-markets");
    expect(single).not.toContain("prediction-markets.md");
  });

  it("shows the root README's banner, badges and workspace screenshots", () => {
    expect(html).toContain(`src="${README_BANNER}"`);
    const docsBadgeSrc = "https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white";
    for (const badge of README_BADGE_ROWS.flat()) {
      const src = `src="${badge.src.replace(/&/g, "&amp;")}"`;
      if (badge.src === docsBadgeSrc) {
        expect(html).not.toContain(src);
      } else {
        expect(html).toContain(src);
      }
    }
    for (const workspace of README_SHOWCASE) {
      expect(html).toContain(`src="${workspace.image}"`);
      expect(html).toContain(`href="${workspace.href}"`);
    }
  });

  it("embeds the tour video behind a click on the banner, not on page load", () => {
    // The whole point of the poster is that nothing is requested from YouTube
    // until a reader asks for it, so the server-rendered page carries the
    // banner — the video's poster frame and the button that starts it — and no
    // YouTube iframe. (The Documents tab's Drive folder viewer is mounted as
    // soon as that tab opens, so it is the one iframe allowed.)
    expect(html).toContain(`src="${README_BANNER}"`);
    expect(html).toContain(`aria-label="Play video: ${README_VIDEO.title}"`);
    expect(html).not.toMatch(/<iframe[^>]*youtube/);
    expect(html).not.toContain("youtube-nocookie.com/embed");
  });

  it("offers the video on YouTube as well as embedded", () => {
    expect(html).toContain(`href="${README_VIDEO.watchUrl}"`);
  });

  it("renders the CARDS overview and every point of its vision", () => {
    expect(html).toContain('id="cards-vision"');
    expect(html).toContain("Overview");
    expect(html).toContain("Features &amp; Capabilities");
    expect(html).toContain("Crowdsourced Annotated Research for Debating Solutions (CARDS)");
    expect(html).toContain("war of warrants");
    for (const point of CARDS_VISION) {
      // Static markup escapes "&" as "&amp;".
      expect(html).toContain(point.title.replace(/&/g, "&amp;"));
    }
  });


  it("renders only the entries it is given", () => {
    const single = renderToStaticMarkup(
      <FeaturesPanel entries={[APP_FEATURES.find((f) => f.id === "prediction-markets")!]} cards={false} />,
    );
    expect(single).toContain("Prediction Markets");
    expect(single).not.toContain("Practice Debates");
    // A single section means no tab row.
    expect(single).not.toContain('role="tablist"');
  });

  it("renders the shared EmptyState when no feature matches the search query", () => {
    const single = renderToStaticMarkup(
      <FeaturesPanel entries={[APP_FEATURES.find((f) => f.id === "prediction-markets")!]} cards={false} />,
    );
    expect(single).not.toContain('data-slot="empty-state"');

    const empty = renderToStaticMarkup(<FeaturesPanel entries={[]} cards={false} />);
    expect(empty).toContain('data-slot="empty-state"');
    expect(empty).toContain("No features match &quot;&quot;.");
  });

  it("gives every card its own hover hue", () => {
    // Unitless, because `globals.css` adds it to the bare `--accent-hue`
    // inside one `calc()`.
    // Only the selected (first category) tab's cards are on the page.
    const categories = renderToStaticMarkup(<FeaturesPanel cards={false} />);
    for (const entry of buildFeatureSections(APP_FEATURES)[0].entries) {
      expect(categories).toContain(`--da-card-hue:${cardHueShift(APP_FEATURES.indexOf(entry))}`);
    }
    expect(html).toContain("da-card-tint");
  });

  it("colours a card by its catalog position, not its place in the filter", () => {
    const index = APP_FEATURES.findIndex((f) => f.id === "prediction-markets");
    expect(index).toBeGreaterThan(0);

    // Rendered alone it is the only card on the page, but it keeps the hue its
    // catalog position gives it — so searching does not recolour the grid.
    const single = renderToStaticMarkup(
      <FeaturesPanel entries={[APP_FEATURES.find((f) => f.id === "prediction-markets")!]} cards={false} />,
    );
    expect(single).toContain(`--da-card-hue:${cardHueShift(0)}`);
  });
});

describe("SpotlightCard", () => {
  it("renders static markup with initial hueShift style", () => {
    const cardHtml = renderToStaticMarkup(
      <SpotlightCard hueShift={120}>
        <div>Card Content</div>
      </SpotlightCard>,
    );
    expect(cardHtml).toContain("--da-card-hue:120");
    expect(cardHtml).toContain("da-card-tint");
    expect(cardHtml).toContain("da-border-beam");
    expect(cardHtml).toContain("Card Content");
  });

  it("renders without tint when hueShift is omitted", () => {
    const cardHtml = renderToStaticMarkup(
      <SpotlightCard>
        <div>Plain Card</div>
      </SpotlightCard>,
    );
    expect(cardHtml).not.toContain("da-card-tint");
    expect(cardHtml).toContain("Plain Card");
  });
});

describe("cardHueShift", () => {
  it("stays inside one turn of the wheel", () => {
    for (let i = 0; i < 200; i++) {
      const hue = cardHueShift(i);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
    }
  });

  it("separates neighbours far enough to read as different colours", () => {
    // Consecutive cards are a golden angle apart, so no row of a three-column
    // grid can come up in near-identical hues.
    for (let i = 0; i < 200; i++) {
      const gap = Math.abs(cardHueShift(i + 1) - cardHueShift(i));
      expect(Math.min(gap, 360 - gap)).toBeGreaterThan(80);
    }
  });

  it("is stable for a given index", () => {
    expect(cardHueShift(7)).toBe(cardHueShift(7));
    expect(cardHueShift(0)).toBe(0);
  });

  it("shifts hues predictably when an offset is provided", () => {
    expect(cardHueShift(0, 90)).toBe(90);
    expect(cardHueShift(0, 360)).toBe(0);
    expect(cardHueShift(0, 450)).toBe(90);
    for (let i = 0; i < 50; i++) {
      const hue = cardHueShift(i, 120);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
    }
  });

  it("maintains separation between neighbouring cards even with an offset", () => {
    const offset = 77;
    for (let i = 0; i < 50; i++) {
      const gap = Math.abs(cardHueShift(i + 1, offset) - cardHueShift(i, offset));
      expect(Math.min(gap, 360 - gap)).toBeGreaterThan(80);
    }
  });
});

describe("FeaturesPanel hero layout", () => {
  const html = renderToStaticMarkup(<FeaturesPanel />);

  it("puts the slogan and extension on the left and the video on the right on wide screens", () => {
    const copy = html.indexOf('data-testid="hero-copy"');
    const video = html.indexOf("Play video:");
    expect(copy).toBeGreaterThan(-1);
    expect(copy).toBeLessThan(html.indexOf("Debate is destiny."));
    expect(html).toMatch(/class="[^"]*order-2[^"]*lg:order-1[^"]*"[^>]*data-testid="hero-copy"/);
    expect(html).toMatch(/class="[^"]*order-1[^"]*lg:order-2[^"]*"[^>]*data-testid="hero-media"/);
    expect(html).toMatch(/class="[^"]*items-start[^"]*"[^>]*data-testid="hero-layout"/);
    expect(html).toMatch(/class="[^"]*lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1fr\)\][^"]*"[^>]*data-testid="hero-layout"/);
    expect(html).toMatch(/class="[^"]*min-w-0[^"]*"[^>]*data-testid="hero-copy"/);
  });

  it("keeps the video in a 16:9, column-wide frame with a capped width and the poster uncropped", () => {
    expect(html).toMatch(/class="[^"]*w-full[^"]*min-w-0[^"]*"[^>]*data-testid="hero-video"/);
    expect(html).toMatch(/class="[^"]*aspect-video[^"]*w-full[^"]*max-w-2xl[^"]*"[^>]*data-testid="hero-video-frame"/);
    const frame = html.slice(html.indexOf('data-testid="hero-video-frame"'), html.indexOf("Play video:"));
    expect(frame).toMatch(/<img[^>]*alt="Debate AI"[^>]*object-contain/);
    expect(frame).not.toMatch(/<img[^>]*alt="Debate AI"[^>]*object-cover/);
  });

  it("centres the README badges on the page below both columns", () => {
    const strip = html.indexOf('data-testid="hero-badges"');
    expect(strip).toBeGreaterThan(html.indexOf("Play video:"));
    expect(html.indexOf('data-testid="readme-badges"')).toBeGreaterThan(strip);
    expect(html).toMatch(/class="[^"]*items-center[^"]*"[^>]*data-testid="hero-badges"/);
  });

  it("drops only the Docs shield from the homepage badge row", () => {
    const docsBadgeSrc = "https://img.shields.io/badge/Docs-blue?logo=ReadTheDocs&logoColor=white";
    const row = html.slice(html.indexOf('data-testid="readme-badges"'));
    const [, ...remaining] = README_BADGE_ROWS;
    const expected = remaining.map((badges) => badges.filter((badge) => badge.src !== docsBadgeSrc));

    expect(row).not.toContain("badge/Docs-blue");
    expect(row).not.toContain('href="https://debate-ai.com/docs"');
    expect(row).toContain("badge/API-blue");
    expect(row).toContain('href="https://debate-ai.com/api"');

    let cursor = 0;
    for (const badge of expected.flat()) {
      const at = row.indexOf(badge.src.replace(/&/g, "&amp;"), cursor);
      expect(at).toBeGreaterThanOrEqual(cursor);
      cursor = at + 1;
    }

    const social = expected[0].map((badge) => badge.alt);
    expect(social).toEqual([
      "Reddit Forum",
      "Tournaments",
      "Website",
      "Ask DeepWiki",
      "API",
      "YouTube",
      "Production uptime",
      "Lines of code",
    ]);
  });
});

describe("FeaturesPanel downloads", () => {
  const html = renderToStaticMarkup(<FeaturesPanel />);

  it("has a downloads section with the Chrome extension button above the badges", () => {
    // The section has no visible "Downloads" heading any more; the marker is
    // the contract.
    expect(html).toContain('data-testid="downloads"');
    expect(html).toContain("noecbaibfhbmpapofcdkgchfifmoinfj");
    expect(html.indexOf('data-testid="downloads"')).toBeLessThan(html.indexOf('data-testid="readme-badges"'));
  });

  it("puts the Chrome extension first, in its own box with its features, before the app downloads", () => {
    const box = html.indexOf('data-testid="extension-download"');
    expect(box).toBeGreaterThan(-1);
    expect(box).toBeLessThan(html.indexOf("play.google.com"));
    expect(box).toBeLessThan(html.indexOf('data-testid="desktop-downloads"'));
    expect(html.indexOf("noecbaibfhbmpapofcdkgchfifmoinfj")).toBeLessThan(html.indexOf('data-testid="app-downloads"'));
    expect(box).toBeLessThan(html.indexOf('data-testid="app-downloads"'));
    expect(html).toContain("Read cards on the page");
    expect(html).toContain("Offline local app");
  });

  it("puts the five store buttons and DOIs under the video in the right column, in equal-size cells", () => {
    const copy = html.indexOf('data-testid="hero-copy"');
    const media = html.indexOf('data-testid="hero-media"');
    const video = html.indexOf('data-testid="hero-video"');
    const native = html.indexOf('data-testid="native-downloads"');
    const badges = html.indexOf('data-testid="hero-badges"');
    expect(copy).toBeLessThan(media);
    expect(media).toBeLessThan(video);
    expect(html.indexOf("Play video:")).toBeLessThan(native);
    expect(native).toBeLessThan(badges);
    expect(html.indexOf('data-testid="extension-download"')).toBeLessThan(media);
    expect(html).toMatch(/class="[^"]*flex-wrap[^"]*"[^>]*data-testid="desktop-downloads"/);
    const column = html.slice(native, badges);
    const order = ["windows", "macos", "linux", "ios"].map((platform) => {
      expect(column).toContain(`data-testid="desktop-download-${platform}"`);
      return column.indexOf(`data-testid="desktop-download-${platform}"`);
    });
    order.push(column.indexOf('data-testid="app-downloads"'));
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order[4]).toBeLessThan(column.indexOf('data-testid="doi-badges"'));
    expect(column).toContain("play.google.com/store/apps/details?id=com.debate.ai");
    const cells = column.match(/class="[^"]*basis-\[calc\(\(100%-1\.5rem\)\/3\)\][^"]*"/g) ?? [];
    expect(cells).toHaveLength(5);
    expect(new Set(cells).size).toBe(1);
    expect(column.match(/class="aspect-\[3\/1\] w-full[^"]*"/g)).toHaveLength(5);
    expect(column.indexOf("desktop-downloads")).toBeLessThan(column.indexOf('data-testid="doi-badges"'));
    for (const doi of ["10.5281/zenodo.20320435", "10.5281/zenodo.20320093", "10.5281/zenodo.20517983"]) {
      expect(column).toContain(`href="https://doi.org/${doi}"`);
    }
    expect(html.slice(copy, media)).not.toContain("desktop-download-");
    expect(html.slice(html.indexOf('data-testid="readme-badges"'))).not.toContain("zenodo.org/badge");
  });

  it("offers the iOS build as a sideload .ipa", () => {
    const ios = html.slice(html.indexOf('data-testid="desktop-download-ios"'), html.indexOf('data-testid="doi-badges"'));
    expect(ios).toContain("Download for iOS");
    expect(ios).toContain(">.ipa (sideload)</a>");
    expect(ios).toContain(
      'href="https://github.com/debate/debate-ai.com/releases/download/native-wrapper-v1.0.0/debate-ai-1.0.0-ios-arm64-unsigned-sideload.ipa"',
    );
  });

  it("links the Android app on Google Play next to the extension", () => {
    expect(html).toContain("play.google.com/store/apps/details?id=com.debate.ai");
  });

  it("links every desktop installer from the v1.0.0 release", () => {
    for (const platform of ["windows", "macos", "linux", "ios"]) {
      expect(html).toContain(`data-testid="desktop-download-${platform}"`);
    }
    for (const file of [
      "debate-ai-1.0.0-windows-x64-setup.exe",
      "debate-ai-1.0.0-windows-x64.msi",
      "debate-ai-1.0.0-macos-universal.dmg",
      "debate-ai-1.0.0-macos-universal.app.tar.gz",
      "debate-ai-1.0.0-linux-x64.appimage",
      "debate-ai-1.0.0-linux-x64.deb",
      "debate-ai-1.0.0-linux-x64.rpm",
      "debate-ai-1.0.0-ios-arm64-unsigned-sideload.ipa",
    ]) {
      expect(html).toContain(`releases/download/native-wrapper-v1.0.0/${file}`);
    }
  });
});

describe("LatestOutlinesStrip", () => {
  const now = Date.parse("2026-11-16T12:00:00Z");
  const base: LatestOutlineFile = {
    id: 1,
    title: "Warming 1AC",
    topicCode: "vcx27",
    format: "vcx",
    formatLabel: "Policy",
    topicName: "Health",
    href: "/vcx27/aff/warming-1ac",
    updatedAt: "2026-11-13T12:00:00Z",
    author: null,
    quoteCount: 12,
    pageCount: 4,
  };

  it("renders a linked tile per file with its format, topic and stats", () => {
    const html = renderToStaticMarkup(
      <LatestOutlinesStrip files={[base, { ...base, id: 2, topicName: null, formatLabel: "LD", topicCode: "lda27", href: "/lda27/x" }]} now={now} />,
    );
    expect(html).toContain('data-testid="latest-outlines"');
    expect(html).toContain('aria-label="Latest outline files"');
    expect(html).toMatch(/<h2 class="sr-only">\s*Latest outline files\s*<\/h2>/);
    expect(html).toContain('href="/vcx27/aff/warming-1ac"');
    expect(html).toContain('title="Warming 1AC (Health)"');
    expect(html).toContain("12 cards · 3 days ago");
    expect(html).toContain('href="/lda27/x"');
    expect(html).toContain("Topic Starters");
  });

  it("describes a file by cards, else pages, and by age", () => {
    expect(outlineFileMeta({ ...base, quoteCount: 1, updatedAt: "2026-11-16T08:00:00Z" }, now)).toBe("1 card · today");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: 1, updatedAt: "2026-11-15T08:00:00Z" }, now)).toBe("1 page · yesterday");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: 3, updatedAt: null }, now)).toBe("3 pages");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: null, updatedAt: "not a date" }, now)).toBe("Outline file");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: null, updatedAt: "2026-01-02T12:00:00Z" }, now)).toMatch(/2026/);
  });
});
