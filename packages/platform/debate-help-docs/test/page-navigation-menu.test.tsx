/** @vitest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import type { Root } from "fumadocs-core/page-tree";
import { PageNavigationMenu } from "../components/fumadocs/layout/page-navigation-menu";
import { getPageNeighbours } from "../lib/fumadocs/page-neighbours";
import type { PageBreadcrumb } from "../lib/fumadocs/page-breadcrumbs";

const page = (name: string, url: string, external?: boolean) => ({ type: "page" as const, name, url, external });

const tree: Root = {
  name: "Docs",
  children: [
    page("Welcome", "/docs"),
    {
      type: "folder",
      name: "Journal",
      index: page("Journal Home", "/journal"),
      children: [
        page("13. Discursive Sophistry of Sound-Bites in Isolation Masks Ignoring Real Harms", "/journal/13"),
        page("14. Nietzsche Requires Pragmatic Conceptualization of Ethics", "/journal/14"),
        { type: "separator", name: "More" },
        page("External", "https://example.com", true),
        page("15. Debating Case Specifics is our Duty to Decolonize Stolen Land", "/journal/15"),
      ],
    },
  ],
};

const crumbs: PageBreadcrumb[] = [
  {
    name: "Journal",
    url: "/journal",
    siblings: [{ name: "Journal", url: "/journal", current: true }],
  },
  {
    name: "14. Nietzsche Requires Pragmatic Conceptualization of Ethics",
    url: "/journal/14",
    siblings: [{ name: "14. Nietzsche", url: "/journal/14", current: true }],
  },
];

function menu(neighbours = getPageNeighbours(tree, "/journal/14")) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <PageNavigationMenu breadcrumbs={crumbs} outline={[{ title: "Intro", url: "#intro", depth: 2 }]} neighbours={neighbours} />,
  );
  return host;
}

describe("getPageNeighbours", () => {
  it("returns the pages either side in footer order, skipping external links and separators", () => {
    const { previous, next } = getPageNeighbours(tree, "/journal/14");
    expect(previous?.url).toBe("/journal/13");
    expect(next?.url).toBe("/journal/15");
    expect(next?.name).toBe("15. Debating Case Specifics is our Duty to Decolonize Stolen Land");
  });

  it("lists a folder's index page before its children", () => {
    expect(getPageNeighbours(tree, "/journal/13").previous?.url).toBe("/journal");
    expect(getPageNeighbours(tree, "/journal").previous?.url).toBe("/docs");
  });

  it("has no previous on the first page and no next on the last", () => {
    expect(getPageNeighbours(tree, "/docs").previous).toBeUndefined();
    expect(getPageNeighbours(tree, "/journal/15").next).toBeUndefined();
  });

  it("matches a trailing-slash URL, and returns nothing for a page outside the tree", () => {
    expect(getPageNeighbours(tree, "/journal/14/").next?.url).toBe("/journal/15");
    expect(getPageNeighbours(tree, "/nope")).toEqual({});
  });
});

describe("PageNavigationMenu previous and next", () => {
  it("puts Previous then Next, with full titles, before the breadcrumb rows", () => {
    const links = [...menu().querySelectorAll<HTMLAnchorElement>("nav a")];
    expect(links[0].getAttribute("href")).toBe("/journal/13");
    expect(links[0].textContent).toBe(
      "Previous13. Discursive Sophistry of Sound-Bites in Isolation Masks Ignoring Real Harms",
    );
    expect(links[0].getAttribute("rel")).toBe("prev");
    expect(links[1].getAttribute("href")).toBe("/journal/15");
    expect(links[1].textContent).toBe("Next15. Debating Case Specifics is our Duty to Decolonize Stolen Land");
    expect(links[1].getAttribute("rel")).toBe("next");
    expect(links[2].getAttribute("href")).toBe("/journal");
  });

  it("does not truncate the titles", () => {
    const title = menu().querySelector('nav a[href="/journal/13"] .font-medium');
    expect(title?.className).not.toContain("truncate");
  });

  it("omits an entry with no previous or next page", () => {
    const first = menu({ next: { name: "Two", url: "/two" } });
    const links = [...first.querySelectorAll("nav a")].map((a) => a.getAttribute("href"));
    expect(links[0]).toBe("/two");
    expect(first.textContent).not.toContain("Previous");

    const last = menu({ previous: { name: "One", url: "/one" } });
    expect(last.textContent).toContain("Previous");
    expect(last.textContent).not.toContain("Next");

    const none = menu({});
    expect(none.textContent).not.toContain("Previous");
    expect(none.textContent).not.toContain("Next");
    expect(none.querySelector("nav a")?.getAttribute("href")).toBe("/journal");
  });

  it("stays keyboard reachable: plain links, opened by focus within the menu, in tab order", () => {
    const host = menu();
    expect(host.querySelector("button")?.getAttribute("aria-haspopup")).toBe("menu");
    expect(host.innerHTML).toContain("group-focus-within/docnav:visible");
    const first = host.querySelector<HTMLAnchorElement>("nav a");
    expect(first?.getAttribute("tabindex")).toBeNull();
    expect(host.querySelector("nav")?.className).toContain("max-w-[calc(100vw-2rem)]");
  });

  it("still renders for a page whose only content is a neighbour", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <PageNavigationMenu breadcrumbs={[]} outline={[]} neighbours={{ next: { name: "Two", url: "/two" } }} />,
    );
    expect(host.querySelector('nav a[href="/two"]')).not.toBeNull();
    expect(host.querySelector('[role="separator"]')).toBeNull();
  });
});
