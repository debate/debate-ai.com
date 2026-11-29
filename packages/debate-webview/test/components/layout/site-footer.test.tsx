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

  it("lists the Learning entry points in their own column, in order", () => {
    const learning = html.match(/<nav aria-label="Learning">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(html).toMatch(/<h2 class="[^"]*font-bold uppercase[^"]*text-foreground">Learning<\/h2>/);
    const rows = [...learning.matchAll(/<a [^>]*?href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual([
      ["/docs", "Introduction"],
      ["/practice/features", "Overview Home"],
      ["/practice/rules", "Rules &amp; Glossary"],
      ["/docs/debate-basics/start-debate-squad", "Debate Basics"],
      ["/docs/features", "Features"],
    ]);
  });

  it("reaches every external/legal footer link the dock menu does", () => {
    for (const link of FOOTER_LINKS) {
      expect(html).toContain(`href="${link.url}"`);
    }
  });

  it("is a theme-aware brand footer: wordmark, slogan and a pill call to action", () => {
    expect(html).toMatch(/<footer[^>]*bg-background[^>]*text-muted-foreground/);
    expect(html).not.toMatch(/neutral-\d|text-white|bg-white|white\/|blue-\d/);
    expect(html).toContain(`aria-label="Debate AI home"`);
    expect(html).toContain(`alt="Debate AI"`);
    expect(html).toContain(
      "If AI is humanity&#x27;s last invention, then the debate on collective consciousness is the final frontier.",
    );
    expect(html).toMatch(
      /<a[^>]*rounded-full[^>]*href="\/practice\/versus-ai">Start a debate vs AI<svg/,
    );
  });

  it("groups links under uppercase bold headings", () => {
    expect(html).toMatch(/<h2 class="[^"]*font-bold uppercase[^"]*text-foreground">Apps<\/h2>/);
    expect(html).not.toMatch(/<h2[^>]*>Legal<\/h2>/);
  });

  it("puts the icon row under the wordmark and slogan, and only the copyright in the bottom bar", () => {
    const slogan = html.indexOf("the final frontier.");
    const icons = html.indexOf(`<nav aria-label="Site"`);
    const columns = html.indexOf(`<nav aria-label="Apps"`);
    expect(slogan).toBeGreaterThan(-1);
    expect(icons).toBeGreaterThan(slogan);
    expect(icons).toBeLessThan(columns);

    const barStart = html.indexOf("border-t border-border pt-6");
    const bar = html.slice(html.lastIndexOf("<div", barStart));
    expect(bar).not.toContain(`<nav aria-label="Site">`);
  });

  it("follows the copyright with Terms, Privacy, then Help and Support (Docs, Email)", () => {
    const barStart = html.indexOf("border-t border-border pt-6");
    const bar = html.slice(html.lastIndexOf("<div", barStart));
    const at = (needle: string) => bar.indexOf(needle);
    const order = [
      "© 2026 Debate AI Institute",
      'href="/legal/terms"',
      'href="/legal/privacy"',
      "Help and Support",
      'href="/docs"',
      'href="mailto:support@debate-ai.com"',
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((p, q) => p - q)).toEqual(order);

    const email = bar.match(/<a [^>]*href="mailto:support@debate-ai.com"[^>]*>Email<\/a>/)?.[0] ?? "";
    expect(email).not.toContain("_blank");
    expect(bar.match(/<nav aria-label="Legal">[\s\S]*?<\/nav>/)?.[0]).toContain(">Terms<");
  });

  it("shows the Site links and YouTube as a single row of labelled icon buttons", () => {
    const site = html.match(/<nav aria-label="Site">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(site).toContain("<svg");
    for (const name of ["Docs", "Github", "Support", "Terms", "Privacy", "Reddit", "YouTube"]) {
      expect(site).toContain(`aria-label="${name}" title="${name}"`);
      // Icons only: the name is not printed as visible text.
      expect(site).not.toContain(`<span>${name}</span>`);
    }
    expect(site.match(/<li>|<li /g)).toHaveLength(7);
    expect(site).toContain('href="https://www.youtube.com/@debate-ai"');
    expect(site.match(/<a[^>]*aria-label="Terms"[^>]*>/)?.[0]).toContain('href="/legal/terms"');
    expect(site.match(/<a[^>]*aria-label="Privacy"[^>]*>/)?.[0]).toContain('href="/legal/privacy"');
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