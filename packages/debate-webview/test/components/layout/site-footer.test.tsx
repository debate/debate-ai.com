/**
 * @fileoverview Pins the standard footer: the sections it prints, that its
 * links come from the same data the sidebar and dock menus use, and that an
 * in-app route stays a router link rather than an absolute URL (which would
 * tear the app down and lose the sidebar and the persistent player).
 */

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  APP_DOCK_LINKS,
  FOOTER_LINKS,
  SIDEBAR_TOOL_SECTIONS,
} from "@debate-ai/videos";

import { APP_EMAIL } from "../../../src/lib/config/site";
import { SiteFooter } from "../../../src/components/layout/footer/SiteFooter";

/** Static markup escapes `&`, as in a title that carries one. */
const escaped = (text: string) => text.replaceAll("&", "&amp;");

describe("SiteFooter", () => {
  const html = renderToStaticMarkup(<SiteFooter />);

  it("prints its link sections", () => {
    expect(html).toContain(`aria-label="Apps"`);
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      expect(html).toContain(`aria-label="${escaped(section.title)}"`);
    }
    expect(html).toContain(`aria-label="Help and Support"`);
    expect(html).toContain(`aria-label="Legal"`);
    expect(html).toContain(`aria-label="Site"`);
    // Debate-community links share the Site section, not a column of their own.
    expect(html).not.toContain(`aria-label="Debate"`);
    expect(html).toContain("<footer");
  });

  it("mirrors the sidebar: the dock's apps and every tool in every nav-tree section", () => {
    for (const link of APP_DOCK_LINKS) {
      expect(html).toContain(`href="${link.href}"`);
    }
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      for (const tool of section.tools) {
        expect(html).toContain(`href="${tool.href}"`);
        expect(html).toContain(escaped(tool.title));
      }
    }
  });

  it("omits Formats & Rules, the Glossary and Overview Home, and prints no empty Learning column", () => {
    expect(html).not.toContain(`href="/practice/rules"`);
    expect(html).not.toContain(`href="/practice/features"`);
    expect(html).not.toContain("Overview Home");
    expect(html).not.toContain(`href="/practice/glossary"`);
    expect(html).not.toContain("Rules &amp; Glossary");
    expect(html).not.toContain("Introduction");
    expect(html).not.toContain(`aria-label="Learning"`);
  });

  it("reaches every external/legal footer link the dock menu does", () => {
    for (const link of FOOTER_LINKS) {
      expect(html).toContain(`href="${link.url}"`);
    }
  });

  it("is a theme-aware brand footer: wordmark and slogan, with no call-to-action button", () => {
    expect(html).toMatch(/<footer[^>]*bg-background[^>]*text-muted-foreground/);
    expect(html).not.toMatch(/neutral-\d|text-white|bg-white|white\/|blue-\d/);
    expect(html).toContain(`aria-label="Debate AI home"`);
    expect(html).toContain(`alt="Debate AI"`);
    expect(html).toContain(
      "If AI is humanity&#x27;s last invention, then the debate on collective consciousness is the final frontier.",
    );
    expect(html).not.toContain("Start a debate vs AI");
    expect(html).not.toMatch(/<a[^>]*bg-primary/);
  });

  it("keeps the footer compact: tight padding before the wordmark and the link columns", () => {
    expect(html).toContain("px-4 py-6 sm:px-6");
    expect(html).not.toContain("py-12");
  });

  it("groups links under uppercase bold headings and adds a Help and Support group with docs and email", () => {
    expect(html).toMatch(
      /<h2 class="[^"]*font-bold uppercase[^"]*text-foreground">Help and Support<\/h2>/,
    );
    const help = html.match(/<nav aria-label="Help and Support">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(help).toContain('href="/docs" target="_self"');
    expect(help).toContain(`href="mailto:${APP_EMAIL}"`);
    expect(APP_EMAIL).toBe("support@debate-ai.com");
    expect(help).not.toContain('target="_blank"');
    expect(html).not.toMatch(/<h2[^>]*>Legal<\/h2>/);
  });

  it("stacks the brand column: logo, slogan, then the icon row, then the copyright, then Terms and Privacy", () => {
    const at = (needle: string) => html.indexOf(needle);
    const order = [
      `aria-label="Debate AI home"`,
      "If AI is humanity&#x27;s last invention",
      `<nav aria-label="Site"`,
      "© 2026 Debate AI Institute. All rights reserved.",
      `<nav aria-label="Legal">`,
      `<nav aria-label="Apps">`,
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);
    const columns = html.slice(at(`<nav aria-label="Apps">`));
    expect(columns.lastIndexOf(`<nav aria-label="`)).toBe(
      columns.indexOf(`<nav aria-label="Help and Support">`),
    );

    const legal = html.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(legal).toContain('href="/legal/terms">Terms</a>');
    expect(legal).toContain('href="/legal/privacy">Privacy</a>');
    expect(html).not.toMatch(/aria-label="(Terms|Privacy)"/);
  });

  it("has no bottom bar: the icons, copyright and legal links all live in the brand column", () => {
    const columns = html.indexOf(`<nav aria-label="Apps">`);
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

  it("closes the link columns with Help and Support (Docs, then Email)", () => {
    // The icon row also links /docs, so look for the column's own links after its heading.
    const helpStart = html.indexOf(`<nav aria-label="Help and Support">`);
    const at = (needle: string, from = 0) => html.indexOf(needle, from);
    const order = [
      at(`<nav aria-label="Apps">`),
      helpStart,
      at('href="/docs"', helpStart),
      at('href="mailto:support@debate-ai.com"', helpStart),
    ];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);
    expect(html.lastIndexOf(`<nav aria-label="`)).toBe(helpStart);

    const email = html.match(/<a [^>]*href="mailto:support@debate-ai.com"[^>]*>Email<\/a>/)?.[0] ?? "";
    expect(email).not.toContain("_blank");
  });

  it("shows the Site links and YouTube as a single row of labelled icon buttons", () => {
    const site = html.match(/<nav aria-label="Site"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(site).toContain("<svg");
    for (const name of ["Docs", "Github", "Support", "Reddit", "YouTube"]) {
      expect(site).toContain(`aria-label="${name}" title="${name}"`);
      // Icons only: the name is not printed as visible text.
      expect(site).not.toContain(`<span>${name}</span>`);
    }
    expect(site.match(/<li>|<li /g)).toHaveLength(5);
    expect(site).toContain('href="https://www.youtube.com/@agents_dev_vids"');
  });

  it("follows in-app routes in place, so the sidebar and player survive the hop", () => {
    // An absolute `origin + url` href is what tore the whole app down before.
    expect(html).toContain('href="/videos"');
    expect(html).not.toContain('href="http://localhost:3000/');
  });

  it("sends outside sites to a new tab", () => {
    // `APP_DOCK_LINKS` are in-app routes; the external rows live in
    // `FOOTER_LINKS`, all in the one Site section.
    const outside = FOOTER_LINKS.filter((link) => link.url.startsWith("http"));
    expect(outside.length).toBeGreaterThan(0);
    for (const link of outside) {
      expect(html).toContain(
        `href="${link.url}" target="_blank" rel="noopener noreferrer"`,
      );
    }
  });

  it("loads /docs as a real page, since the help site has no app shell", () => {
    expect(html).toContain(`href="/docs" target="_self"`);
  });

  it("closes with the institute's copyright line", () => {
    expect(html).toContain("© 2026 Debate AI Institute. All rights reserved.");
  });
});