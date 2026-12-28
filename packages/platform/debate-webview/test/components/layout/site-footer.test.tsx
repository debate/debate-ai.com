/**
 * @fileoverview Pins the standard footer: the sections it prints, that its
 * links come from the same data the sidebar and dock menus use, and that an
 * in-app route stays a router link rather than an absolute URL (which would
 * tear the app down and lose the sidebar and the persistent player).
 */

import { describe, expect, it, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FOOTER_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  VIDEO_ROUNDS_LINK,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "@debate-ai/videos";

import { APP_EMAIL } from "../../../src/lib/config/site";
import {
  STATUS_BADGE_SRC_DARK,
  STATUS_BADGE_SRC_LIGHT,
  STATUS_PAGE_URL,
} from "../../../src/lib/ui/features/status-badge";

/** Static markup escapes `&` in URLs the same way as title text. */
const htmlAttr = (value: string) => value.replaceAll("&", "&amp;");

const STATUS_HREF_ATTR = htmlAttr(STATUS_PAGE_URL);
const STATUS_BADGE_LIGHT_ATTR = htmlAttr(STATUS_BADGE_SRC_LIGHT);
const STATUS_BADGE_DARK_ATTR = htmlAttr(STATUS_BADGE_SRC_DARK);

const DEBATE_FOOTER_LINKS = [
  { title: "Watch", href: VIDEO_ROUNDS_LINK.href },
  { title: "Live Round", href: "/debate" },
  ...VIDEOS_SECTION_DEBATE_LINKS.filter((tool) => tool.title !== "Live Debate"),
];

vi.mock("../../../src/components/settings/FeedbackDialog", () => ({
  FeedbackDialog: ({ open }: { open: boolean }) => (
    <div data-testid="feedback-dialog" data-open={String(open)} />
  ),
}));

import { SiteFooter } from "../../../src/components/layout/footer/SiteFooter";

/** Static markup escapes `&`, as in a title that carries one. */
const escaped = (text: string) => text.replaceAll("&", "&amp;");

describe("SiteFooter", () => {
  const html = renderToStaticMarkup(<SiteFooter />);

  it("prints its link sections", () => {
    expect(html).not.toContain(`aria-label="Apps"`);
    expect(html).toContain(`aria-label="Debate"`);
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      expect(html).toContain(`aria-label="${escaped(section.title)}"`);
    }
    expect(html).toContain(`aria-label="Learn"`);
    expect(html).not.toContain(`aria-label="Videos"`);
    expect(html).not.toContain(`aria-label="Help and Support"`);
    expect(html).toContain(`aria-label="Legal"`);
    expect(html).toContain(`aria-label="Site"`);
    // Community links share the Site section, not a fourth nav column.
    expect(html).toContain("<footer");
  });

  it("lists Debate as Watch, Live Round, Practice, Tournaments and Rankings, plus every Research tool", () => {
    const debate = html.match(/<nav aria-label="Debate">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(debate).not.toContain("Watch Debates");
    expect(debate).not.toContain("Live Debate");
    expect(VIDEO_ROUNDS_LINK.href).toBe("/videos/rounds");
    expect(DEBATE_FOOTER_LINKS.map((tool) => [tool.title, tool.href])).toEqual([
      ["Watch", "/videos/rounds"],
      ["Live Round", "/debate"],
      ["Flow2", "/flow2"],
      ["Practice", "/practice/debates"],
      ["Tournaments", "/tournament"],
      ["Rankings", "/rank"],
    ]);
    for (const tool of DEBATE_FOOTER_LINKS) {
      expect(debate).toContain(`href="${tool.href}"`);
      expect(debate).toContain(escaped(tool.title));
    }
    const debateLinks = [
      ...debate.matchAll(/<li><a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a><\/li>/g),
    ].map((m) => [(m[2] ?? "").replace(/<[^>]+>/g, ""), m[1]]);
    expect(debateLinks).toEqual([
      ["Watch", "/videos/rounds"],
      ["Live Round", "/debate"],
      ["Flow2", "/flow2"],
      ["Practice", "/practice/debates"],
      ["Tournaments", "/tournament"],
      ["Rankings", "/rank"],
    ]);
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      for (const tool of section.tools) {
        expect(html).toContain(`href="${tool.href}"`);
        expect(html).toContain(escaped(tool.title));
      }
    }
  });

  it("omits Formats & Rules and the Glossary, which live in the docs tree", () => {
    expect(html).not.toContain(`href="/practice/rules"`);
    expect(html).not.toContain(`href="/practice/glossary"`);
    expect(html).not.toContain(`href="/docs/debate-basics/glossary"`);
    expect(html).not.toContain("Rules &amp; Glossary");
  });

  it("closes with a Learn column: heading linked to /docs, then its links", () => {
    const learning = html.match(/<nav aria-label="Learn">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(learning).toMatch(/<h2 [^>]*><a href="\/docs"[^>]*>Learn<\/a><\/h2>/);
    const links = [...learning.matchAll(/<li><a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a><\/li>/g)].map(
      (m) => [(m[2] ?? "").replace(/<[^>]+>/g, ""), m[1]],
    );
    expect(links).toEqual([
      ["Lectures", "/lectures"],
      ["Forums", "/news"],
      ["AI Journal", "/journal"],
      ["Docs", "/docs"],
      ["Learn to Debate", "/docs/debate-basics/debate-resource-links"],
    ]);
    expect(learning).not.toContain("Introduction");
    expect(learning).toContain('href="/docs"');
    expect(learning).toContain('href="/journal" target="_self"');
    expect(learning).toContain('href="/docs" target="_self"');
    expect(learning).not.toContain("Homepage");
    expect(learning).not.toContain("Help Guide");
    expect(learning).not.toContain('href="/docs/features/app-ui"');
    expect(learning).not.toContain('href="/practice/features"');
    expect(learning).not.toContain('href="/docs/topics/policy-topics"');
    expect(learning).not.toContain('target="_blank"');
  });

  it("does not list Topics under Research or Learn; Practice is the Debate path", () => {
    const learning = html.match(/<nav aria-label="Learn">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const research = html.match(/<nav aria-label="Research">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const debate = html.match(/<nav aria-label="Debate">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(learning).not.toContain('href="/docs/topics/policy-topics"');
    expect(learning).not.toMatch(/>Topics</);
    expect(research).not.toContain('href="/topics"');
    expect(research).not.toContain("Topics");
    expect(debate).toContain("Practice");
  });

  it("picks up shared-nav Researchers and Practice-above-Tournaments labels/order", () => {
    const debate = html.match(/<nav aria-label="Debate">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const research = html.match(/<nav aria-label="Research">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(research).toContain("Researchers");
    expect(research).not.toContain("Research Agents");
    const researchLinks = [
      ...research.matchAll(/<li><a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a><\/li>/g),
    ].map((m) => [(m[2] ?? "").replace(/<[^>]+>/g, ""), m[1]]);
    expect(researchLinks).toEqual([
      ["My Outlines", "/reason-editor"],
      ["Researchers", "/research/agents"],
      ["Teamwork", "/research"],
      ["Shared Cites", "/research/cards"],
    ]);
    expect(debate.indexOf("Watch")).toBeGreaterThan(-1);
    expect(debate.indexOf("Live Round")).toBeGreaterThan(-1);
    expect(debate.indexOf("Practice")).toBeGreaterThan(-1);
    expect(debate.indexOf("Tournaments")).toBeGreaterThan(-1);
    expect(debate.indexOf("Watch")).toBeLessThan(debate.indexOf("Live Round"));
    expect(debate.indexOf("Live Round")).toBeLessThan(debate.indexOf("Practice"));
    expect(debate.indexOf("Practice")).toBeLessThan(debate.indexOf("Tournaments"));
    expect(DEBATE_FOOTER_LINKS.map((tool) => tool.title)).toEqual([
      "Watch",
      "Live Round",
      "Flow2",
      "Practice",
      "Tournaments",
      "Rankings",
    ]);
  });

  it("replaces the Homepage row with AI Journal after Lectures", () => {
    // The sidebar pins Forums, Lectures, then Homepage;
    // the footer keeps those and prints Homepage as AI Journal.
    const learning = html.match(/<nav aria-label="Learn">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(learning).toMatch(/<a [^>]*href="\/news"[^>]*>[\s\S]*Forums<\/a>/);
    expect(learning).toMatch(/<a [^>]*href="\/lectures"[^>]*>[\s\S]*Lectures<\/a>/);
    expect(learning).toMatch(/<a [^>]*href="\/journal"[^>]*>[\s\S]*AI Journal<\/a>/);
    expect(learning).toContain('href="/journal" target="_self"');
    expect(html.match(/AI Journal/g)).toHaveLength(1);
    expect(html).not.toContain("Homepage");
    expect(html).not.toContain("Debate AI Journal");
    expect(html).not.toContain("Journal of Argument Intelligence");
    const journal = learning.match(/<a [^>]*href="\/journal"[^>]*>/)?.[0] ?? "";
    expect(journal).toContain("text-sm");
    expect(journal).toContain("text-muted-foreground");
    expect(journal).not.toContain("text-xs");
  });

  it("sets the copyright line and the legal links in the same small type", () => {
    const fine = "text-xs font-normal text-muted-foreground";
    const copyright = html.match(
      /<p class="([^"]*)">© 2026 Debate AI Institute\. All rights reserved\.<\/p>/,
    );
    expect(copyright?.[1]).toBe(fine);

    const legal = html.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const classes = [
      ...legal.matchAll(/<(?:a|button) [^>]*class="([^"]*)"/g),
    ].map((match) => match[1] ?? "");
    expect(classes).toHaveLength(5);
    for (const className of classes) {
      expect(className).toContain("text-xs");
      expect(className).toContain("font-normal");
      expect(className).toContain("text-muted-foreground");
      expect(className).not.toContain("text-sm");
      expect(className).not.toMatch(/font-(light|medium|semibold|bold)/);
    }

    expect(legal).toContain('href="/legal/terms"');
    expect(legal).toContain('href="/legal/privacy"');
    expect(legal).toContain(`href="${STATUS_HREF_ATTR}"`);
    expect(legal).toMatch(/>Status<\/a>/);
    expect(legal).not.toContain(`src="${STATUS_BADGE_LIGHT_ATTR}"`);
    expect(legal).not.toContain(`srcSet="${STATUS_BADGE_DARK_ATTR}"`);
    expect(legal).not.toContain("<picture>");
    expect(legal).toContain('href="/docs/features"');
    expect(legal).not.toContain(`href="mailto:${APP_EMAIL}"`);
    expect(legal).toMatch(/<button [^>]*type="button"[^>]*>[\s\S]*Feedback<\/button>/);
  });

  it("reaches every external/legal footer link the dock menu does", () => {
    for (const link of FOOTER_LINKS) {
      expect(html).toContain(`href="${link.url}"`);
    }
  });

  it("is a theme-aware brand footer: wordmark with no slogan or call-to-action button", () => {
    expect(html).toMatch(/<footer[^>]*bg-background[^>]*text-muted-foreground/);
    expect(html).not.toMatch(/neutral-\d|text-white|bg-white|white\/|blue-\d/);
    expect(html).toContain(`aria-label="Debate AI home"`);
    expect(html).toContain(`alt="Debate AI"`);
    expect(html).not.toContain(
      "If AI is humanity&#x27;s last invention, then the debate on collective consciousness is the final frontier.",
    );
    expect(html).not.toContain("Start a debate vs AI");
    expect(html).not.toMatch(/<a[^>]*bg-primary/);
  });

  it("spaces the brand and link columns so Debate / Research / Learn read clearly", () => {
    expect(html).toContain("pl-4 pr-8 py-8 sm:pl-6 sm:pr-12");
    expect(html).toContain("gap-10");
    expect(html).toContain("lg:gap-12");
    expect(html).toContain("gap-x-8");
    expect(html).toContain("gap-y-8");
    expect(html).toContain("lg:gap-x-12");
    expect(html).toContain("min-w-[9.5rem]");
    expect(html).toContain("mb-4 text-xs font-bold uppercase");
    expect(html).toContain("flex flex-col gap-0.5");
    expect(html).not.toContain("px-4 py-6 sm:px-6");
    expect(html).not.toContain("py-12");
  });

  it("groups links under uppercase bold headings, with no Help and Support column", () => {
    expect(html).toMatch(/<h2 class="[^"]*font-bold uppercase[^"]*text-foreground">Debate<\/h2>/);
    expect(html).not.toContain("Help and Support");
    expect(html).not.toMatch(/<h2[^>]*>Legal<\/h2>/);
    expect(html).not.toMatch(/<h2[^>]*>Apps<\/h2>/);
    expect(APP_EMAIL).toBe("support@debate-ai.com");
  });

  it("stacks the brand column: logo, then the icon row, then the copyright, then Terms and Privacy", () => {
    const at = (needle: string) => html.indexOf(needle);
    const order = [
      `aria-label="Debate AI home"`,
      `<nav aria-label="Site"`,
      "© 2026 Debate AI Institute. All rights reserved.",
      `<nav aria-label="Legal">`,
      `<nav aria-label="Debate">`,
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);
    const columns = html.slice(at(`<nav aria-label="Debate">`));
    expect(columns.indexOf(`<nav aria-label="Help and Support">`)).toBe(-1);
    expect(columns.indexOf(`<nav aria-label="Apps">`)).toBe(-1);
    expect(columns.lastIndexOf(`<nav aria-label="`)).toBe(
      columns.indexOf(`<nav aria-label="Learn">`),
    );

    const legal = html.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(legal).toMatch(/href="\/legal\/terms"[^>]*>[\s\S]*Terms<\/a>/);
    expect(legal).toMatch(/href="\/legal\/privacy"[^>]*>[\s\S]*Privacy<\/a>/);
    expect(legal).toContain(
      `href="${STATUS_HREF_ATTR}" target="_blank" rel="noopener noreferrer"`,
    );
    expect(legal).toMatch(/>Status<\/a>/);
    expect(legal).not.toContain('aria-label="Status"');
    expect(legal).not.toContain(`src="${STATUS_BADGE_LIGHT_ATTR}"`);
    expect(legal).toContain('href="/docs/features" target="_self"');
    expect(legal).not.toContain(`href="mailto:${APP_EMAIL}"`);
    expect(html).not.toMatch(/aria-label="(Terms|Privacy)"/);
  });

  it("has no bottom bar: the icons, copyright and legal links all live in the brand column", () => {
    const columns = html.indexOf(`<nav aria-label="Debate">`);
    const brand = html.slice(0, columns);
    expect(brand).toContain(`<nav aria-label="Site"`);
    expect(brand).toContain("© 2026 Debate AI Institute");
    expect(brand).toContain(`<nav aria-label="Legal">`);
    // Each appears exactly once, so nothing is duplicated after the link columns.
    expect(html.match(/<nav aria-label="Site"/g)).toHaveLength(1);
    expect(html.match(/© 2026 Debate AI Institute/g)).toHaveLength(1);
    expect(html.match(/<nav aria-label="Legal">/g)).toHaveLength(1);
    expect(html).not.toContain("border-t border-border pt-4");
    expect(html).not.toContain("sm:justify-between");
  });

  it("prints Terms, Privacy, Status, Docs, then Feedback after the copyright", () => {
    const legal = html.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const at = (needle: string) => legal.indexOf(needle);
    const order = [
      at(">Terms</a>"),
      at(">Privacy</a>"),
      at(">Status</a>"),
      at('href="/docs/features"'),
      at(">Feedback</button>"),
    ];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);
    expect(legal).toContain(`href="${STATUS_HREF_ATTR}"`);
    expect(legal).toMatch(/<a [^>]*href="[^"]*stats\.uptimerobot\.com\/V3HfCBM9de[^"]*"[^>]*>[\s\S]*Status<\/a>/);
    expect(legal).not.toContain("<picture>");
    expect(legal).not.toContain(`src="${STATUS_BADGE_LIGHT_ATTR}"`);
    expect(legal).not.toContain(`srcSet="${STATUS_BADGE_DARK_ATTR}"`);
    expect(legal).not.toContain("badge.uptimerobot.com");
    expect(html).not.toContain("badge.uptimerobot.com");
    expect(html).not.toContain("<picture>");
    expect(legal).toMatch(/<a [^>]*href="\/docs\/features"[^>]*>[\s\S]*Docs<\/a>/);
    expect(legal).not.toContain(`href="mailto:${APP_EMAIL}"`);
    // Feedback opens FeedbackDialog (same form as Settings), not a mailto/Discord href.
    expect(legal).toMatch(/<button [^>]*type="button"[^>]*>[\s\S]*Feedback<\/button>/);
    expect(html).toContain('data-testid="feedback-dialog"');
    expect(html).toContain('data-open="false"');
    expect(legal).not.toContain(">Email<");
    expect(html).not.toContain(">Email<");
  });

  it("puts a Lucide icon before every labelled footer link, including the legal row", () => {
    const legal = html.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0] ?? "";
    const labelledNavs = [
      legal,
      ...["Debate", "Research", "Learn"].map(
        (name) => html.match(new RegExp(`<nav aria-label="${name}">[\\s\\S]*?<\\/nav>`))?.[0] ?? "",
      ),
    ];
    for (const nav of labelledNavs) {
      const rows = [...nav.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? "");
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row).toContain("<svg");
        expect(row).toMatch(/aria-hidden="true"/);
      }
    }
    expect(legal).toMatch(/href="\/legal\/terms"[^>]*>[\s\S]*<svg[\s\S]*Terms<\/a>/);
    expect(legal).toMatch(/href="\/legal\/privacy"[^>]*>[\s\S]*<svg[\s\S]*Privacy<\/a>/);
    expect(legal).toMatch(
      /<a [^>]*href="[^"]*stats\.uptimerobot\.com\/V3HfCBM9de[^"]*"[^>]*>[\s\S]*<svg[\s\S]*Status<\/a>/,
    );
  });

  it("orders the link columns Debate, Research, Learn: two across on mobile, one row on desktop", () => {
    // Three columns mirroring the sidebar (no Apps column).
    const names = [...html.matchAll(/<nav aria-label="([^"]*)">/g)].map((m) => m[1]);
    const columns = names.slice(names.indexOf("Debate"));
    expect(columns).toEqual(["Debate", "Research", "Learn"]);
    expect(html).not.toContain(`aria-label="Videos"`);
    expect(html).not.toContain(`aria-label="Apps"`);
    expect(html.lastIndexOf(`<nav aria-label="`)).toBe(html.indexOf(`<nav aria-label="Learn">`));
    expect(html).toContain("grid-cols-2");
    expect(html).toContain("sm:grid-cols-3");
    expect(html).not.toContain("sm:grid-cols-4");
    expect(html).toContain("lg:grid-flow-col");
  });

  it("shows the Site links, support email, and YouTube as a single row of labelled icon buttons", () => {
    const site = html.match(/<nav aria-label="Site"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(site).toContain("<svg");
    // Docs and Status live in the legal row, not the social icon row.
    expect(site).not.toContain(`aria-label="Docs"`);
    expect(site).not.toContain(`aria-label="Status"`);
    for (const name of ["Github", "Support", "Reddit", "Email", "YouTube"]) {
      expect(site).toContain(`aria-label="${name}" title="${name}"`);
      // Icons only: the name is not printed as visible text.
      expect(site).not.toContain(`<span>${name}</span>`);
    }
    expect(site.match(/<li>|<li /g)).toHaveLength(6);
    expect(site).toContain(`href="mailto:${APP_EMAIL}"`);
    expect(site).toContain('href="https://www.youtube.com/@agents_dev_vids"');
    const email =
      site.match(new RegExp(`<a [^>]*href="mailto:${APP_EMAIL}"[^>]*>[\\s\\S]*?<\\/a>`))?.[0] ?? "";
    expect(email).toContain('aria-label="Email"');
    expect(email).toContain("size-9");
    expect(email).toContain('target="_self"');
    expect(email).not.toContain('target="_blank"');
  });

  it("links the Debate Coaches Facebook group as an icon button that opens in a new tab", () => {
    const site = html.match(/<nav aria-label="Site"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
    const link =
      site.match(/<a [^>]*href="https:\/\/www\.facebook\.com\/groups\/DEBATECOACHES"[^>]*>[\s\S]*?<\/a>/)?.[0] ??
      "";
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('aria-label="Debate Coaches Facebook group"');
    expect(link).toContain('title="Debate Coaches Facebook group"');
    expect(link).toContain("<svg");
    expect(link).toContain("size-9");
    expect(link).not.toContain("<span>");
  });

  it("follows in-app routes in place, so the sidebar and player survive the hop", () => {
    // An absolute `origin + url` href is what tore the whole app down before.
    // Practice is the Debate column's lead row.
    expect(html).toContain('href="/practice/debates"');
    expect(html).not.toContain('href="http://localhost:3000/');
  });

  it("sends outside sites to a new tab", () => {
    // External rows live in `FOOTER_LINKS`, all in the one Site section.
    const outside = FOOTER_LINKS.filter((link) => link.url.startsWith("http"));
    expect(outside.length).toBeGreaterThan(0);
    for (const link of outside) {
      expect(html).toContain(
        `href="${link.url}" target="_blank" rel="noopener noreferrer"`,
      );
    }
  });

  it("loads /docs as a real page, since the help site has no app shell", () => {
    const learning = html.match(/<nav aria-label="Learn">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(learning).toMatch(/<h2 [^>]*><a href="\/docs"[^>]*>Learn<\/a><\/h2>/);
    expect(learning).not.toContain("Introduction");
  });

  it("closes with the institute's copyright line", () => {
    expect(html).toContain("© 2026 Debate AI Institute. All rights reserved.");
  });
});