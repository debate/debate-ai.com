// @vitest-environment jsdom
/**
 * @fileoverview The sidebar's "Learning" section: open on arrival, expanded to
 * the second level (top-level folders open, deeper ones shut), every docs
 * page a full page load, a failed load retried on reopen, and nothing on
 * /docs, where the docs layout portals its own tree in.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ pathname: "/practice" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className, "data-client-link": "" }, children),
}));

type DocsNavTreeModule = typeof import("../src/components/navigation/sidebar-nav/DocsNavTree");
const DOCS_TREE_URL = "/docs/api/docs-tree";
// Re-imported per test: the module keeps one tree request per page load.
let DocsNavTree: DocsNavTreeModule["DocsNavTree"];

const TREE = [
  { type: "page", name: "Introduction", url: "/docs" },
  {
    type: "folder",
    name: "Argument Overviews",
    url: "/docs/debate-basics",
    children: [
      { type: "page", name: "Disadvantages", url: "/docs/debate-basics/da" },
      { type: "page", name: "Formats & Rules", url: "/docs/debate-basics/formats-rules" },
      { type: "page", name: "Glossary", url: "/docs/debate-basics/glossary" },
    ],
  },
  {
    type: "folder",
    name: "Help Guide",
    url: "/docs/features",
    children: [
      { type: "page", name: "Timers", url: "/docs/features/timers" },
      {
        type: "folder",
        name: "UI navigation",
        url: "/docs/features/app-ui",
        children: [{ type: "page", name: "App dock", url: "/docs/features/app-ui#app-nav-dock" }],
      },
    ],
  },
];

let view: Mounted | null = null;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  nav.pathname = "/practice";
  fetchMock = vi.fn(async () => new Response(JSON.stringify(TREE), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  ({ DocsNavTree } = await import("../src/components/navigation/sidebar-nav/DocsNavTree"));
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.unstubAllGlobals();
});

function headingToggle(container: HTMLElement): HTMLElement {
  const row = container.querySelector<HTMLElement>('a[href="/docs"][aria-expanded]');
  if (!row) throw new Error("no Docs heading");
  return row;
}

describe("DocsNavTree", () => {
  async function loaded(): Promise<Mounted> {
    const mounted = await mount(<DocsNavTree />);
    for (let i = 0; i < 20 && !mounted.container.textContent?.includes("Strategy Lectures"); i++) {
      await flush(() => new Promise((r) => setTimeout(r, 5)));
    }
    return mounted;
  }

  it("pins Strategy Lectures then Overview Home above the rest of the tree and leaves Introduction out", async () => {
    view = await loaded();
    const text = view.container.textContent ?? "";
    const lectures = text.indexOf("Strategy Lectures");
    const features = text.indexOf("Overview Home");
    const overviews = text.indexOf("Argument Overviews");
    const docsFeatures = text.indexOf("Help Guide");
    expect(text).toContain("Learning");
    expect(text).not.toContain("Introduction");
    expect(lectures).toBeGreaterThanOrEqual(0);
    expect(features).toBeGreaterThan(lectures);
    expect(overviews).toBeGreaterThan(features);
    expect(docsFeatures).toBeGreaterThan(overviews);
    expect(text).not.toContain("Rules & Glossary");
    expect(view.container.querySelector('a[href="/lectures"]')).not.toBeNull();
    expect(view.container.querySelector('a[href="/practice/features"]')).not.toBeNull();
    expect(view.container.querySelector('a[href="/docs"]:not([aria-expanded])')).toBeNull();
  });

  it("lists Formats & Rules and the Glossary inside the Argument Overviews folder", async () => {
    view = await loaded();
    expect(view.container.querySelector('a[href="/docs/debate-basics/formats-rules"]')).toBeNull();
    const expand = view.container.querySelector<HTMLElement>('button[aria-label="Expand Argument Overviews"]');
    await flush(() => expand!.click());
    const rules = view.container.querySelector('a[href="/docs/debate-basics/formats-rules"]');
    const glossary = view.container.querySelector('a[href="/docs/debate-basics/glossary"]');
    expect(rules?.textContent).toContain("Formats & Rules");
    expect(glossary?.textContent).toContain("Glossary");
  });

  it("starts open and fetches the tree", async () => {
    view = await loaded();
    expect(headingToggle(view.container).getAttribute("aria-expanded")).toBe("true");
    expect(fetchMock).toHaveBeenCalledWith(DOCS_TREE_URL);
    expect(view.container.textContent).toContain("Strategy Lectures");
    expect(view.container.textContent).toContain("Overview Home");
    expect(view.container.textContent).not.toContain("Introduction");
    expect(view.container.textContent).not.toContain("Loading");
  });

  it("shows only the top-level labels, with every folder shut", async () => {
    view = await loaded();
    const text = view.container.textContent ?? "";
    expect(text).toContain("Help Guide");
    expect(text).not.toContain("Timers");
    expect(text).not.toContain("UI navigation");
    const features = view.container.querySelector('a[href="/docs/features"]');
    expect(features?.hasAttribute("data-client-link")).toBe(false);

    const expandFeatures = view.container.querySelector<HTMLElement>('button[aria-label="Expand Help Guide"]');
    await flush(() => expandFeatures!.click());
    expect(view.container.textContent).toContain("Timers");
    expect(view.container.textContent).not.toContain("App dock");
    expect(view.container.querySelector('a[href="/docs/features/timers"]')?.hasAttribute("data-client-link")).toBe(
      false,
    );

    const expandNested = view.container.querySelector<HTMLElement>('button[aria-label="Expand UI navigation"]');
    await flush(() => expandNested!.click());
    expect(view.container.querySelector('a[href="/docs/features/app-ui#app-nav-dock"]')).not.toBeNull();

    const collapseFeatures = view.container.querySelector<HTMLElement>('button[aria-label="Collapse Help Guide"]');
    await flush(() => collapseFeatures!.click());
    expect(view.container.textContent).not.toContain("Timers");
  });

  it("retries a failed load when reopened", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("", { status: 404 }));
    view = await mount(<DocsNavTree />);
    for (let i = 0; i < 20 && !view.container.textContent?.includes("Couldn't"); i++) {
      await flush(() => new Promise((r) => setTimeout(r, 5)));
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain("Couldn't load the docs.");
    await flush(() => headingToggle(view!.container).click());
    await flush(() => headingToggle(view!.container).click());
    for (let i = 0; i < 20 && !view.container.textContent?.includes("Overview Home"); i++) {
      await flush(() => new Promise((r) => setTimeout(r, 5)));
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(view.container.textContent).toContain("Overview Home");
    expect(view.container.textContent).not.toContain("Introduction");
  });

  it("renders and fetches nothing on /docs", async () => {
    nav.pathname = "/docs/features";
    view = await mount(<DocsNavTree />);
    expect(view.container.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
