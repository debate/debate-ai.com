/**
 * @fileoverview Pins how the sidebar footer follows its links.
 *
 * An app route — "Privacy" now that the "Features" row is out of the footer
 * — must go through the router: rendered as `origin + path`, an absolute URL,
 * Next treats it as external, so clicking it reloaded the document into a bare
 * page with no sidebar and stopped the persistent player. `/docs/features`, on
 * the other hand, is a statically exported build served from `public/` and
 * *must* keep its full page load. These assertions are about that difference.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ReactNode } from "react";
import { FOOTER_LINKS } from "../src/ui/layout/footer-links";

/** Stands in for `next/link`, which only renders in-app navigations. */
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className, "data-router-link": "true" }, children),
}));

const { Footer } = await import("../src/ui/layout/footer");

const markup = renderToStaticMarkup(createElement(Footer));

describe("the sidebar footer", () => {
  it("lists an in-app route", () => {
    expect(FOOTER_LINKS.map((link) => link.url)).toContain("/legal/privacy");
  });

  it("links the Terms of Service and the Privacy Policy separately", () => {
    const legal = FOOTER_LINKS.filter((link) => link.url.startsWith("/legal"));
    expect(legal.map((link) => [link.text, link.url])).toEqual([
      ["Terms", "/legal/terms"],
      ["Privacy", "/legal/privacy"],
    ]);
  });

  it("follows an app route through the router, with no absolute URL", () => {
    expect(markup).toMatch(/<a href="\/legal\/privacy"[^>]*data-router-link="true"/);
    expect(markup).not.toContain('href="http://localhost/legal/privacy"');
    expect(markup).toMatch(/<a href="\/legal\/terms"[^>]*data-router-link="true"/);
  });

  it("keeps a full page load for the statically exported docs site", () => {
    expect(markup).toContain('<a href="/docs/features"');
    expect(markup).not.toMatch(/<a href="\/docs\/features"[^>]*data-router-link/);
  });

  it("points Docs at the features index", () => {
    const docs = FOOTER_LINKS.find((link) => link.text === "Docs");
    expect(docs?.url).toBe("/docs/features");
    expect(docs?.hardNavigate).toBe(true);
  });

  it("opens outside sites in a new tab", () => {
    expect(markup).toMatch(/<a href="https:\/\/github.com\/debate" target="_blank"/);
  });
});
