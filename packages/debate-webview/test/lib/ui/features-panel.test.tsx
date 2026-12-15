import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import {
  FeaturesPanel,
  LATEST_VIDEO_SKELETON_COUNT,
  LatestFullDebatesStrip,
  LatestOutlinesStrip,
  LatestVideoSkeletons,
  fullDebateWhen,
  outlineFileMeta,
} from "../../../src/lib/ui/features/FeaturesPanel";
import type { LatestOutlineFile } from "@debate-ai/reason-docs/lib/topic-starters/latest-files";
import { SpotlightCard, cardHueShift } from "../../../src/lib/ui/features/effects";
import { APP_FEATURES, buildFeatureSections } from "../../../src/lib/feature-catalog";
import { HOMEPAGE_BADGE_ROWS } from "../../../src/lib/ui/features/homepage-badges";
import {
  README_BANNER,
  README_SHOWCASE,
  README_VIDEO,
} from "../../../src/lib/ui/features/readme-media";
import { CARDS_VISION } from "../../../src/lib/ui/features/cards-vision";
import { EXTENSION_DOWNLOAD_FEATURES } from "../../../src/lib/ui/features/desktop-downloads";
import { EXTENSION_ID } from "../../../src/lib/config/site";

describe("FeaturesPanel", () => {
  const html = renderToStaticMarkup(<FeaturesPanel />);

  it("renders no outline or full-debate strips until real rows load, and no popular-cards strip", () => {
    expect(html).not.toContain('data-testid="latest-outlines"');
    expect(html).not.toContain('data-testid="latest-full-debates"');
    expect(html).not.toContain("Popular cards this week");
  });

  it("keeps the hero's top padding minimal so the videos marquee sits near the top", () => {
    const hero = html.match(/<section class="([^"]*overflow-hidden[^"]*)"/)?.[1] ?? "";
    expect(hero).toContain("pt-2");
    expect(hero).not.toMatch(/(^|\s)(sm:|lg:)?pt-(14|20)(\s|$)/);
  });

  it("keeps the features panel within the content column (no page-level sideways scroll)", () => {
    expect(html).toMatch(/data-testid="features-panel"/);
    expect(html).toMatch(/class="[^"]*da-features[^"]*min-w-0[^"]*max-w-full[^"]*"/);
    // Feature ticker marquées stay clipped to the section, not the viewport.
    expect(html).toMatch(/<section class="[^"]*overflow-hidden[^"]*py-10"/);
  });

  it("gives major sections under the hero more vertical breathing room", () => {
    const hero = html.match(/<section class="([^"]*overflow-hidden[^"]*)"/)?.[1] ?? "";
    expect(hero).toContain("pb-16");
    expect(html).toMatch(
      /class="[^"]*mb-10[^"]*"[^>]*aria-label="Latest videos"/,
    );
    expect(html).toMatch(
      /class="[^"]*mt-4[^"]*flex-col[^"]*lg:mt-8[^"]*"[^>]*data-testid="hero-layout"/,
    );
    expect(html).toMatch(
      /id="showcase"[^>]*class="[^"]*pt-12[^"]*pb-24[^"]*"/,
    );
    expect(html).toMatch(/id="catalog"[^>]*class="[^"]*pt-8[^"]*pb-24[^"]*"/);
    // Outcomes thumbnail lives inside the Practice & Coaching catalog tab, not
    // as its own section between showcase and catalog.
    expect(html).not.toContain('data-testid="outcomes-promo-section"');
  });

  it("renders the Workspaces Features section as an alternating list, not a card grid", () => {
    expect(html).toContain('data-testid="features-showcase"');
    expect(html).toContain('aria-labelledby="showcase-heading"');
    expect(html).toMatch(/id="showcase-heading"[^>]*>Workspaces</);
    expect(html).toContain("LEARN, CARDS, FIAT, and REASON");
    expect(html).toContain('data-testid="features-showcase-list"');
    expect(html).toMatch(
      /<(?:div)[^>]*(?:class="[^"]*gap-20[^"]*"[^>]*data-testid="features-showcase-list"|data-testid="features-showcase-list"[^>]*class="[^"]*gap-20[^"]*")/,
    );
    // No dense multi-column SpotlightCard dashboard for workspaces.
    const showcaseEnd = html.indexOf('id="catalog"');
    const showcaseHtml = html.slice(html.indexOf('id="showcase"'), showcaseEnd);
    expect(showcaseHtml).not.toContain("grid-cols-4");
    expect(showcaseHtml).not.toContain("group/workspace");
    expect(showcaseHtml).not.toContain("SpotlightCard");
    expect(showcaseHtml).not.toContain("da-card-tint");
    for (const workspace of README_SHOWCASE) {
      expect(html).toContain(`data-testid="showcase-block-${workspace.name.toLowerCase()}"`);
    }
    // Alternating order: second block flips copy/preview on large screens.
    const cardsBlock = html.match(
      /data-testid="showcase-block-cards"[\s\S]*?<\/article>/,
    )?.[0] ?? "";
    expect(cardsBlock).toContain("lg:order-2");
    expect(cardsBlock).toContain("rounded-[20px]");
    expect(cardsBlock).toContain("ring-1");
  });

  it("hides the videos label visually but keeps it for screen readers", () => {
    expect(html).toContain('aria-label="Latest videos"');
    expect(html).toMatch(/<h2 class="sr-only">\s*Latest videos\s*<\/h2>/);
  });

  it("shows four compact Skeleton placeholders for Latest videos before the fetch settles", () => {
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('data-testid="latest-video-tile"');
    // Marquee duplicates its track, so each skeleton appears twice in the markup.
    expect(html.match(/data-testid="latest-video-skeleton"/g)?.length).toBe(
      LATEST_VIDEO_SKELETON_COUNT * 2,
    );
    const skeleton = renderToStaticMarkup(<LatestVideoSkeletons count={1} />);
    expect(skeleton).toContain("w-[148px]");
    expect(skeleton).toContain("sm:w-[176px]");
    expect(skeleton).toContain("aspect-video");
    expect(skeleton).toContain('data-slot="skeleton"');
  });

  it("lands on the Mission & Overview tab: only its panel renders on load, no feature category", () => {
    const sections = buildFeatureSections(APP_FEATURES);
    expect(html).toContain('data-testid="features-tabpanel-cards"');
    for (const section of sections) {
      expect(html).not.toContain(`data-testid="features-tabpanel-${section.category}"`);
    }
  });

  it("renders the Evidence & Research features when only the categories are shown", () => {
    const [first, ...rest] = buildFeatureSections(APP_FEATURES);
    expect(first.label).toBe("Evidence & Research");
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

  it("renders Mission & Overview first, then the categories in order with their counts", () => {
    const sections = buildFeatureSections(APP_FEATURES);
    expect(html).toContain('role="tablist"');
    const ids = [...html.matchAll(/id="features-tab-([a-z]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["cards", ...sections.map((section) => section.category)]);
    expect(ids[1]).toBe("evidence");
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(/id="features-tab-cards" aria-selected="true"/);
    expect(html).toMatch(/Mission &amp; Overview<\/span><span class="tabular-nums opacity-60" data-testid="features-tab-count-cards">4<\/span>/);
    expect(CARDS_VISION).toHaveLength(4);
    expect(html).not.toContain("Core Workspaces");
    // Server rendering escapes the ampersand.
    expect(html).toContain("Recognition &amp; Progress");
    for (const section of sections) {
      expect(html).toContain(
        `${section.label.replace(/&/g, "&amp;")}</span><span class="tabular-nums opacity-60" data-testid="features-tab-count-${section.category}">${section.entries.length}</span>`,
      );
    }
  });

  it("puts the category tabs in a sidebar left of the cards, under the search box", () => {
    const search = html.indexOf('aria-label="Search features"');
    const layout = html.indexOf('data-testid="features-layout"');
    const sidebar = html.indexOf('data-testid="features-sidebar"');
    const tablist = html.indexOf('role="tablist"');
    const panel = html.indexOf('data-testid="features-tabpanel-cards"');
    expect(search).toBeGreaterThan(-1);
    expect(search).toBeLessThan(layout);
    expect(layout).toBeLessThan(sidebar);
    expect(sidebar).toBeLessThan(tablist);
    expect(tablist).toBeLessThan(panel);
    expect(html).toMatch(/class="[^"]*lg:grid-cols-\[16rem_minmax\(0,1fr\)\][^"]*"[^>]*data-testid="features-layout"/);
    // Vertical on desktop, a horizontally scrolling strip on narrow screens.
    expect(html).toMatch(/<div role="tablist"[^>]*class="[^"]*overflow-x-auto[^"]*lg:flex-col[^"]*"/);
    expect(html).toMatch(/<nav aria-label="Feature categories"[^>]*lg:sticky[^>]*data-testid="features-sidebar"/);
  });

  it("gives every tab an icon, and only the selected tab a tab stop", () => {
    const list = html.slice(html.indexOf('role="tablist"'), html.indexOf('data-testid="features-tabpanel-cards"'));
    const tabs = list.match(/<button[^>]*role="tab"[\s\S]*?<\/button>/g) ?? [];
    expect(tabs).toHaveLength(buildFeatureSections(APP_FEATURES).length + 1);
    for (const tab of tabs) expect(tab).toContain("<svg");
    expect(tabs.filter((tab) => tab.includes('tabindex="0"'))).toHaveLength(1);
    expect(tabs[0]).toContain('tabindex="0"');
  });

  it("links the Drive folder of PDF guides in the Documents tab only, without embedding", () => {
    expect(html).not.toContain('data-testid="documents-folder-links"');
    const documents = APP_FEATURES.filter((feature) => feature.category === "documents");
    const single = renderToStaticMarkup(<FeaturesPanel entries={documents} cards={false} />);
    expect(single).toContain('data-testid="features-tabpanel-documents"');
    expect(single).toContain('data-testid="documents-folder-links"');
    expect(single).toContain("PDF guides and handouts");
    expect(single).toContain("drive.google.com/drive/folders/");
    expect(single).toContain("Open in Google Drive");
    expect(single).not.toContain("drive.google.com/embeddedfolderview");
    expect(single).not.toContain('data-testid="documents-folder-viewer"');
    expect(single).not.toMatch(/<iframe[\s\S]*drive\.google/);
    for (const feature of documents) {
      expect(single).toContain(`href="${feature.href}"`);
    }
  });

  it("nests AI Judge Decision under Pre-Round Intelligence inside Practice & Coaching, not as its own section", () => {
    const practice = APP_FEATURES.filter((feature) => feature.category === "practice");
    const single = renderToStaticMarkup(<FeaturesPanel entries={practice} cards={false} />);
    expect(single).toContain('data-testid="features-tabpanel-practice"');
    expect(single).toContain('data-testid="features-subgroup-intelligence"');
    expect(single).toMatch(/<h3[^>]*>Pre-Round Intelligence<\/h3>/);
    expect(single).toContain("What you know about the opponent and judge before the round starts.");
    expect(single).toContain('data-testid="features-nested-ai-judge-decision"');
    expect(single).toContain('href="/practice/judge-decision"');
    expect(single).toContain("AI Judge Decision");
    expect(single).toContain(
      "AI-generated round decisions under a round&#x27;s saved judge paradigm and flow summary",
    );
    const groupStart = single.indexOf('data-testid="features-subgroup-intelligence"');
    const nestedStart = single.indexOf('data-testid="features-nested-ai-judge-decision"');
    expect(nestedStart).toBeGreaterThan(groupStart);
    expect(single.indexOf('href="/practice/judge-decision"')).toBeGreaterThan(groupStart);
    expect(single.indexOf('href="/practice/debates"')).toBeLessThan(groupStart);
    // Nested item, not a peer SpotlightCard section under the group heading.
    const groupHtml = single.slice(groupStart);
    expect(groupHtml).toContain("<ul");
    expect(groupHtml.indexOf("AI Judge Decision")).toBeGreaterThan(groupHtml.indexOf("<ul"));
    expect(html).not.toContain('id="features-tab-intelligence"');
  });

  it("shows the outcomes thumbnail under the Practice & Coaching tab only", () => {
    expect(html).not.toContain('data-testid="practice-outcomes-link"');
    expect(html).not.toContain('data-testid="outcomes-promo"');
    expect(html).not.toContain('data-testid="outcomes-promo-section"');

    const practice = APP_FEATURES.filter((feature) => feature.category === "practice");
    const single = renderToStaticMarkup(<FeaturesPanel entries={practice} cards={false} />);
    expect(single).toContain('data-testid="features-tabpanel-practice"');
    expect(single).toContain('data-testid="outcomes-promo-section"');
    expect(single).toContain('data-testid="outcomes-promo"');
    expect(single).toContain('data-testid="practice-outcomes-link"');
    expect(single).toContain('href="https://debate-ai.com/videos"');
    expect(single).toContain('src="https://i.imgur.com/mT2umOx.jpeg"');
    expect(single).toContain(
      'alt="Alternatives tab: Aff win chance for the speech as given versus three rebuttal redos"',
    );
    expect(single).toContain(
      "Alternative video outcomes and rebuttal redos — see how different responses swing the ballot.",
    );
    const panel = single.slice(single.indexOf('data-testid="features-tabpanel-practice"'));
    expect(panel.indexOf('data-testid="outcomes-promo"')).toBeGreaterThan(
      panel.indexOf('data-testid="features-subgroup-intelligence"'),
    );

    const evidence = APP_FEATURES.filter((feature) => feature.category === "evidence");
    const other = renderToStaticMarkup(<FeaturesPanel entries={evidence} cards={false} />);
    expect(other).toContain('data-testid="features-tabpanel-evidence"');
    expect(other).not.toContain('data-testid="outcomes-promo"');
    expect(other).not.toContain('data-testid="outcomes-promo-section"');
  });

  it("has no documentation link on the feature cards", () => {
    const single = renderToStaticMarkup(
      <FeaturesPanel entries={[APP_FEATURES.find((f) => f.id === "prediction-markets")!]} cards={false} />,
    );
    expect(single).toContain("Prediction Markets");
    expect(single).not.toContain("/docs/features/");
    expect(single).not.toContain(">Documentation<");
    expect(single).not.toContain("Read docs for");
  });

  it("omits category and tag chips from the top of every feature card", () => {
    const entry = APP_FEATURES.find((f) => f.id === "contribution-leaderboard")!;
    expect(entry.tags).toEqual(["ranking", "score"]);
    const single = renderToStaticMarkup(<FeaturesPanel entries={[entry]} cards={false} />);
    expect(single).toContain("Contribution Leaderboard");
    expect(single).toContain(entry.description);
    // Sidebar destinations omit the icon + title + description section header;
    // the category name is only on the tab (or aria-label when there is one panel).
    expect(single).not.toMatch(/<h2[^>]*>Recognition &amp; Progress<\/h2>/);
    expect(single).toContain('aria-label="Recognition &amp; Progress"');
    const cardStart = single.indexOf("Contribution Leaderboard");
    const cardRegion = single.slice(Math.max(0, cardStart - 200), cardStart);
    expect(cardRegion).not.toContain("Recognition &amp; Progress");
    expect(cardRegion).not.toContain(">ranking<");
    expect(cardRegion).not.toContain(">score<");
    expect(single).not.toMatch(/da-chip[^>]*>ranking</);
    expect(single).not.toMatch(/da-chip[^>]*>score</);
  });

  it("hides the icon + title + description header on every homepage sidebar destination", () => {
    const documents = APP_FEATURES.filter((feature) => feature.category === "documents");
    const single = renderToStaticMarkup(<FeaturesPanel entries={documents} cards={false} />);
    expect(single).toContain('data-testid="features-tabpanel-documents"');
    expect(single).not.toMatch(/<h2[^>]*>Documents<\/h2>/);
    expect(single).not.toContain(
      "Research documents, the card editor, speech docs, and the shared Google Drive folder of PDF guides.",
    );
    expect(single).not.toContain("da-accent-fill");

    expect(html).toContain('data-testid="features-tabpanel-cards"');
    expect(html).not.toContain("Crowdsourced Annotated Research for Debating Solutions (CARDS)");
    expect(html).not.toMatch(/<h2[^>]*>Crowdsourced Annotated Research/);
  });

  it("shows the root README's banner, badges and workspace screenshots", () => {
    expect(html).toContain(`src="${README_BANNER}"`);
    for (const badge of HOMEPAGE_BADGE_ROWS.flat()) {
      expect(html).toContain(`src="${badge.src.replace(/&/g, "&amp;")}"`);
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
    // YouTube iframe. PDF guides are link-only (no Drive embed) for the same reason.
    expect(html).toContain(`src="${README_BANNER}"`);
    expect(html).toContain(`aria-label="Play video: ${README_VIDEO.title}"`);
    expect(html).not.toMatch(/<iframe[^>]*youtube/);
    expect(html).not.toContain("youtube-nocookie.com/embed");
  });

  it("offers the video on YouTube as well as embedded", () => {
    expect(html).toContain(`href="${README_VIDEO.watchUrl}"`);
  });

  it("renders the Mission & Overview content and every point of its vision", () => {
    expect(html).toContain('id="cards-vision"');
    expect(html).toContain("Overview");
    expect(html).toContain("Features &amp; Capabilities");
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

  it("puts the slogan above the video (stacked, not beside or below)", () => {
    const copy = html.indexOf('data-testid="hero-copy"');
    const media = html.indexOf('data-testid="hero-media"');
    const slogan = html.indexOf("Fiat dream to destiny");
    const supporting = html.indexOf("If AI is humanity&#x27;s last invention");
    const video = html.indexOf("Play video:");
    expect(copy).toBeGreaterThan(-1);
    expect(copy).toBeLessThan(slogan);
    expect(slogan).toBeLessThan(supporting);
    expect(supporting).toBeLessThan(media);
    expect(media).toBeLessThan(video);
    expect(html).toMatch(/class="[^"]*flex[^"]*flex-col[^"]*items-center[^"]*"[^>]*data-testid="hero-layout"/);
    expect(html).not.toMatch(/lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1fr\)\][^"]*"[^>]*data-testid="hero-layout"/);
    expect(html).toMatch(/class="[^"]*min-w-0[^"]*w-full[^"]*text-center[^"]*"[^>]*data-testid="hero-copy"/);
  });

  it("keeps the beta under-development badge out of SSR markup (host-gated to d.ebate.app)", () => {
    expect(html).not.toContain('data-testid="beta-development-badge"');
    expect(html).not.toContain("beta — under development");
  });

  it("places the beta badge after the Chrome Web Store button in the hero copy column", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const panelPath = fileURLToPath(
      new URL("../../../src/lib/ui/features/FeaturesPanel.tsx", import.meta.url),
    );
    const source = await readFile(panelPath, "utf8");
    const heroCopy = source.indexOf('data-testid="hero-copy"');
    const chrome = source.indexOf("<ChromeExtensionDownload");
    const badge = source.indexOf("<BetaDevelopmentBadge");
    expect(heroCopy).toBeGreaterThan(-1);
    expect(chrome).toBeGreaterThan(heroCopy);
    expect(badge).toBeGreaterThan(chrome);
    expect(badge).toBeLessThan(source.indexOf('data-testid="hero-media"'));
  });

  it("keeps the Fiat dream slogan on its own line above a smaller supporting sentence", () => {
    expect(html).toMatch(
      /class="[^"]*text-2xl[^"]*tracking-tighter[^"]*sm:text-3xl[^"]*lg:text-4xl[^"]*"/,
    );
    expect(html).toMatch(
      /<span class="[^"]*da-shimmer-text[^"]*block[^"]*whitespace-nowrap[^"]*">Fiat dream to destiny<\/span>/,
    );
    expect(html).toMatch(
      /class="[^"]*mt-3[^"]*block[^"]*text-lg[^"]*sm:text-xl[^"]*"[^>]*>\s*If AI is humanity&#x27;s last invention/,
    );
  });

  it("keeps the video in a 16:9, column-wide frame with a capped width and the poster uncropped", () => {
    expect(html).toMatch(/class="[^"]*w-full[^"]*min-w-0[^"]*"[^>]*data-testid="hero-video"/);
    expect(html).toMatch(/class="[^"]*aspect-video[^"]*w-full[^"]*max-w-2xl[^"]*"[^>]*data-testid="hero-video-frame"/);
    const frame = html.slice(html.indexOf('data-testid="hero-video-frame"'), html.indexOf("Play video:"));
    expect(frame).toMatch(/<img[^>]*alt="Debate AI"[^>]*object-contain/);
    expect(frame).not.toMatch(/<img[^>]*alt="Debate AI"[^>]*object-cover/);
  });

  it("keeps the hero media column to the tour video, badges, and native downloads (no outcomes promo)", () => {
    const mediaStart = html.indexOf('data-testid="hero-media"');
    const mediaEnd = html.indexOf("</section>", mediaStart);
    const media = html.slice(mediaStart, mediaEnd);
    expect(media).toContain('data-testid="hero-video"');
    expect(media).toContain('data-testid="hero-badges"');
    expect(media).toContain('data-testid="native-downloads"');
    expect(media).not.toContain('data-testid="outcomes-promo"');
  });

  it("keeps the outcomes / rebuttal-redos thumbnail out of the showcase→catalog gap", () => {
    const showcase = html.indexOf('id="showcase"');
    const catalog = html.indexOf('id="catalog"');
    expect(showcase).toBeGreaterThan(-1);
    expect(catalog).toBeGreaterThan(showcase);
    const between = html.slice(showcase, catalog);
    expect(between).not.toContain('data-testid="outcomes-promo-section"');
    expect(between).not.toContain('data-testid="outcomes-promo"');
    expect(between).not.toContain("https://i.imgur.com/mT2umOx.jpeg");
  });

  it("places the README badges under the video in the media column", () => {
    const media = html.indexOf('data-testid="hero-media"');
    const video = html.indexOf('data-testid="hero-video"');
    const strip = html.indexOf('data-testid="hero-badges"');
    expect(strip).toBeGreaterThan(media);
    expect(strip).toBeGreaterThan(video);
    expect(html.indexOf('data-testid="readme-badges"')).toBeGreaterThan(strip);
    expect(html).toMatch(/class="[^"]*items-center[^"]*"[^>]*data-testid="hero-badges"/);
  });

  it("renders the homepage badges in four README-style rows, with the Docs shield and one DOI", () => {
    const row = html.slice(html.indexOf('data-testid="readme-badges"'));

    expect(row).toContain("badge/Docs-blue");
    expect(row).toContain('href="https://debate-ai.com/docs"');
    expect(row).toContain("badge/API-blue");
    expect(row).toContain('href="https://debate-ai.com/api"');
    // Journal DOI is an Imgur badge (not Zenodo) after the homepage/welcome outcomes work.
    expect(row).toContain("https://i.imgur.com/XlRIZzi.png");
    expect(row.match(/zenodo\.org\/badge/g)).toBeNull();
    expect(row).toContain('href="https://d.ebate.app/journal"');
    // Stacked rows: container is flex-col so each README-style row sits under the last.
    expect(html).toMatch(
      /<div class="[^"]*flex-col[^"]*items-center[^"]*gap-1\.5[^"]*"[^>]*data-testid="readme-badges"/,
    );

    let cursor = 0;
    for (const badge of HOMEPAGE_BADGE_ROWS.flat()) {
      const at = row.indexOf(badge.src.replace(/&/g, "&amp;"), cursor);
      expect(at).toBeGreaterThanOrEqual(cursor);
      cursor = at + 1;
    }

    expect(HOMEPAGE_BADGE_ROWS).toHaveLength(4);
    expect(HOMEPAGE_BADGE_ROWS.map((badges) => badges.map((badge) => badge.alt))).toEqual([
      [
        "DOI",
        "Reddit Forum",
        "Documentation",
        "Developer docs",
        "API",
        "YouTube",
        "Ask DeepWiki",
      ],
      [
        "Website",
        "PRs Welcome",
        "Deploy to Cloudflare Workers",
        "Claude",
        "Next.js",
        "Cloudflare Workers",
        "shadcn/ui",
        "grab.js.org",
      ],
      [
        "CI status",
        "CI status",
        "Production uptime",
        "Contributors",
        "Open Pull Requests",
        "Join Discord",
      ],
      [
        "200k lines",
        "Coverage",
        "GitHub last commit",
        "Commit activity",
        "GitHub commits",
      ],
    ]);
    expect(row).toContain("badge/Dev_Docs-1F2937");
    expect(row).toContain('href="https://debate-ai.com/docs/dev"');
    expect(row).toContain("test-packages.yml/badge.svg?branch=master");
    expect(row).not.toContain("Tournaments");
  });

  it("opens external badge links in a new tab safely", () => {
    const row = html.slice(html.indexOf('data-testid="readme-badges"'));
    expect(row).toContain(
      '<a href="https://codecov.io/gh/debate/debate-ai.com" target="_blank" rel="noopener noreferrer"',
    );
  });
});

describe("FeaturesPanel downloads", () => {
  const html = renderToStaticMarkup(<FeaturesPanel />);

  it("has a downloads section under the git badges, anchored at #downloads", () => {
    expect(html).toMatch(/id="downloads"[^>]*data-testid="native-downloads"/);
    const badges = html.indexOf('data-testid="readme-badges"');
    const native = html.indexOf('data-testid="native-downloads"');
    expect(native).toBeGreaterThan(badges);
    expect(html.indexOf('data-testid="hero-badges"')).toBeLessThan(native);
  });

  it("keeps the Chrome extension button under the slogan with its feature copy", () => {
    const copy = html.indexOf('data-testid="hero-copy"');
    const media = html.indexOf('data-testid="hero-media"');
    const chrome = html.indexOf('data-testid="extension-download"');
    expect(chrome).toBeGreaterThan(copy);
    expect(chrome).toBeLessThan(media);
    expect(html.match(/data-testid="extension-download"/g)).toHaveLength(1);
    expect(html).toContain(`https://chromewebstore.google.com/detail/${EXTENSION_ID}`);
    expect(html.slice(media)).not.toContain("chromewebstore");
    expect(html.slice(html.indexOf('data-testid="native-downloads"'))).not.toContain(
      'data-testid="extension-download"',
    );
  });

  it("describes the extension for assistive tech and lists its features exactly once, for the tooltip", () => {
    const cell = html.slice(html.indexOf('data-testid="extension-download"'));
    const describedBy = /aria-describedby="([^"]+)"/.exec(cell)?.[1];
    expect(describedBy).toBeTruthy();
    expect(cell).toContain(`id="${describedBy}"`);
    const list = cell.slice(cell.indexOf('data-testid="extension-features"'), cell.indexOf("</ul>"));
    for (const feature of EXTENSION_DOWNLOAD_FEATURES) {
      expect(list).toContain(feature.title);
      expect(list).toContain(feature.detail.replace(/"/g, "&quot;").replace(/'/g, "&#x27;"));
    }
    expect(html).toContain("Read cards on the page");
    expect(html).toContain("Offline local app");
    expect(html).not.toContain("Already cut?.");
  });

  it("puts the five native store buttons under the git badges, in equal-size cells", () => {
    const copy = html.indexOf('data-testid="hero-copy"');
    const media = html.indexOf('data-testid="hero-media"');
    const slogan = html.indexOf("If AI is humanity&#x27;s last invention");
    const badges = html.indexOf('data-testid="readme-badges"');
    const native = html.indexOf('data-testid="native-downloads"');
    expect(copy).toBeLessThan(media);
    expect(slogan).toBeGreaterThan(copy);
    expect(slogan).toBeLessThan(media);
    expect(badges).toBeGreaterThan(media);
    expect(native).toBeGreaterThan(badges);
    expect(html).toMatch(/class="[^"]*flex-wrap[^"]*"[^>]*data-testid="desktop-downloads"/);
    const column = html.slice(native);
    const order = [
      "desktop-download-windows",
      "desktop-download-macos",
      "desktop-download-linux",
      "desktop-download-ios",
      "app-downloads",
    ].map((id) => {
      expect(column).toContain(`data-testid="${id}"`);
      return column.indexOf(`data-testid="${id}"`);
    });
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(column).toContain("play.google.com/store/apps/details?id=com.debate.ai");
    const cells = column.match(/class="[^"]*basis-\[calc\(\(100%-1\.5rem\)\/3\)\][^"]*"/g) ?? [];
    expect(cells).toHaveLength(5);
    expect(new Set(cells).size).toBe(1);
    const frames = column.match(/class="aspect-\[3\/1\] w-full[^"]*"/g) ?? [];
    expect(frames).toHaveLength(5);
    for (const frame of frames) {
      // renderToStaticMarkup escapes `&` in attribute values.
      expect(frame).toContain("hover:[&amp;_img]:invert");
      expect(frame).toContain("focus-within:[&amp;_img]:invert");
    }
    expect(html.slice(copy, media)).not.toContain("desktop-download-");
    expect(html.slice(copy, media)).not.toContain("play.google.com");
  });

  it("does not show unique-download labels under any store badge", () => {
    expect(html).not.toContain("download-count-");
    const chrome = html.slice(html.indexOf('data-testid="extension-download"'), html.indexOf('data-testid="hero-media"'));
    const downloads = html.slice(html.indexOf('data-testid="desktop-downloads"'));
    expect(chrome).not.toMatch(/\bunique\b/i);
    expect(downloads).not.toMatch(/\bunique\b/i);
  });

  it("uses black store badges that invert to white on hover", () => {
    const chrome = html.slice(html.indexOf('data-testid="extension-download"'), html.indexOf('data-testid="hero-media"'));
    const downloads = html.slice(html.indexOf('data-testid="desktop-downloads"'));
    expect(chrome).not.toContain("chrome-extension-white");
    expect(chrome).toContain("hover:[&amp;_img]:invert");
    expect(downloads).toContain("hover:[&amp;_img]:invert");
    expect(downloads).toContain("focus-within:[&amp;_img]:invert");
  });

  it("offers the iOS build as a sideload .ipa on the badge, without a format caption", () => {
    const ios = html.slice(html.indexOf('data-testid="desktop-download-ios"'));
    expect(ios).toContain("Download for iOS");
    expect(ios).not.toContain(".ipa (sideload)");
    expect(ios).toContain(
      'href="https://github.com/debate/debate-ai.com/releases/download/native-wrapper-v1.0.0/debate-ai-1.0.0-ios-arm64-unsigned-sideload.ipa"',
    );
  });

  it("does not show installer format names under the download badges", () => {
    const downloads = html.slice(html.indexOf('data-testid="desktop-downloads"'));
    for (const label of [".exe", ".msi", ".dmg", ".app.tar.gz", ".appimage", ".deb", ".rpm", ".ipa (sideload)"]) {
      expect(downloads).not.toContain(`>${label}</a>`);
      expect(downloads).not.toContain(`>${label}<`);
    }
  });

  it("links the Android app on Google Play", () => {
    expect(html).toContain("play.google.com/store/apps/details?id=com.debate.ai");
  });

  it("leaves store badges un-highlighted on SSR where the OS is unknown", () => {
    // autoHighlight is on every DownloadAppButton; with no matching OS the golden
    // glow classes stay off so the static homepage markup stays quiet.
    const chrome = html.slice(html.indexOf('data-testid="extension-download"'), html.indexOf('data-testid="hero-media"'));
    const downloads = html.slice(html.indexOf('data-testid="desktop-downloads"'));
    expect(chrome).not.toContain("ring-yellow-400");
    expect(downloads).not.toContain("ring-yellow-400");
  });

  it("links each platform's recommended installer from the v1.0.0 release", () => {
    for (const platform of ["windows", "macos", "linux", "ios"]) {
      expect(html).toContain(`data-testid="desktop-download-${platform}"`);
    }
    for (const file of [
      "debate-ai-1.0.0-windows-x64-setup.exe",
      "debate-ai-1.0.0-macos-universal.dmg",
      "debate-ai-1.0.0-linux-x64.appimage",
      "debate-ai-1.0.0-ios-arm64-unsigned-sideload.ipa",
    ]) {
      expect(html).toContain(`releases/download/native-wrapper-v1.0.0/${file}`);
    }
    for (const file of [
      "debate-ai-1.0.0-windows-x64.msi",
      "debate-ai-1.0.0-macos-universal.app.tar.gz",
      "debate-ai-1.0.0-linux-x64.deb",
      "debate-ai-1.0.0-linux-x64.rpm",
    ]) {
      expect(html).not.toContain(`releases/download/native-wrapper-v1.0.0/${file}`);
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

  it("renders a linked tile per file with its format chip and title", () => {
    const html = renderToStaticMarkup(
      <LatestOutlinesStrip files={[base, { ...base, id: 2, topicName: null, formatLabel: "LD", topicCode: "lda27", href: "/lda27/x" }]} now={now} />,
    );
    expect(html).toContain('data-testid="latest-outlines"');
    expect(html).toContain('aria-label="Latest outline files"');
    expect(html).toMatch(/<h2 class="sr-only">\s*Latest outline files\s*<\/h2>/);
    expect(html).toContain('href="/vcx27/aff/warming-1ac"');
    expect(html).toContain('title="Warming 1AC (Health)"');
    expect(html).toContain("Warming 1AC");
    expect(html).toContain("Policy");
    expect(html).toContain("vcx27");
    expect(html).not.toContain("12 cards · 3 days ago");
    expect(html).not.toContain("Topic Starters");
    expect(html).toContain('href="/lda27/x"');
  });

  it("describes a file by cards, else pages, and by age", () => {
    expect(outlineFileMeta({ ...base, quoteCount: 1, updatedAt: "2026-11-16T08:00:00Z" }, now)).toBe("1 card · today");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: 1, updatedAt: "2026-11-15T08:00:00Z" }, now)).toBe("1 page · yesterday");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: 3, updatedAt: null }, now)).toBe("3 pages");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: null, updatedAt: "not a date" }, now)).toBe("Outline file");
    expect(outlineFileMeta({ ...base, quoteCount: null, pageCount: null, updatedAt: "2026-01-02T12:00:00Z" }, now)).toMatch(/2026/);
  });
});

describe("LatestFullDebatesStrip", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const debate = {
    id: "debate-hspolicy26-1-2",
    title: "Walter Payton BeRo vs Westwood GoLe",
    body: "Glenbrooks · Round 1 · HS Policy 2026-27",
    href: "/@walter-payton",
    format: "policy",
    formatLabel: "HS Policy",
    tournament: "Glenbrooks",
    round: "1",
    timestamp: Date.parse("2026-12-04T12:00:00Z"),
    caselistLabel: "HS Policy 2026-27",
    aff: { school: "Walter Payton", team: "BeRo", cardCount: 4 },
    neg: { school: "Westwood", team: "GoLe", cardCount: 7 },
  };

  it("renders Aff vs Neg tiles with format chip and title", () => {
    const withFiat = {
      ...debate,
      href: "/debate?affDoc=10&negDoc=20&style=policy&title=Walter%20Payton%20BeRo%20vs%20Westwood%20GoLe",
    };
    const html = renderToStaticMarkup(<LatestFullDebatesStrip debates={[withFiat]} now={now} />);
    expect(html).toContain('data-testid="latest-full-debates"');
    expect(html).toContain('aria-label="Latest full debates"');
    expect(html).toContain('href="/debate?affDoc=10&amp;negDoc=20&amp;style=policy');
    expect(html).toContain("Walter Payton BeRo vs Westwood GoLe");
    expect(html).toContain("HS Policy");
    expect(html).toContain("R1");
    expect(html).not.toContain("Glenbrooks");
    expect(html).not.toContain("3 days ago");
  });

  it("formats relative ages for full-debate tiles", () => {
    expect(fullDebateWhen(now, now)).toBe("today");
    expect(fullDebateWhen(now - 86_400_000, now)).toBe("yesterday");
    expect(fullDebateWhen(now - 3 * 86_400_000, now)).toBe("3 days ago");
  });
});
