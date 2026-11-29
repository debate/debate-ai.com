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

  it("omits Rules & Glossary and Overview Home, and prints no empty Learning column", () => {
    expect(html).not.toContain(`href="/practice/rules"`);
    expect(html).not.toContain(`href="/practice/features"`);
    expect(html).not.toContain("Overview Home");
    expect(html).not.toContain("Rules &amp; Glossary");
    expect(html).not.toContain(`aria-label="Learning"`);
  });

  it("reaches every external/legal footer link the dock menu does", () => {
    for (const link of FOOTER_LINKS) {
      expect(html).toContain(`href="${link.url}"`);
    }
  });

  it("shows the Site links and YouTube as a single row of labelled icon buttons", () => {
    const site = html.match(/<nav aria-label="Site">[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(site).toContain("<svg");
    for (const name of ["Docs", "Github", "Support", "Privacy", "Reddit", "YouTube"]) {
      expect(site).toContain(`aria-label="${name}" title="${name}"`);
      // Icons only: the name is not printed as visible text.
      expect(site).not.toContain(`<span>${name}</span>`);
    }
    expect(site.match(/<li>|<li /g)).toHaveLength(6);
    expect(site).toContain('href="https://www.youtube.com/@debate-ai"');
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