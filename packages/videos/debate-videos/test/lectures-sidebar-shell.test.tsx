/**
 * @fileoverview The dictionary and rankings branches keep the sidebar.
 *
 * The in-library dictionary view and `/practice/rankings` used to answer with
 * a bare page: `LecturesPage` returned their branch without the column, and
 * because `hasEmbeddedDock` reports every `/videos` path as already carrying a
 * sidebar-hosted dock, the app's `CategoryDock` kept its fixed instance hidden
 * too. Clicking either link in the sidebar therefore removed the sidebar — and
 * the dock with it.
 *
 * {@link LecturesSidebarShell} is what puts the column back, so this pins that
 * it renders the dock slot it is given, the nav tree, and the footer — and,
 * below `md` where that column is hidden and the dock's mobile bar is
 * suppressed by the same `hasEmbeddedDock` rule, the block that stands in for
 * it.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: unknown; alt?: string; className?: string }) =>
    createElement("img", {
      src: typeof src === "string" ? src : (src as { src: string })?.src,
      alt,
      className,
    }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: unknown; className?: string }) =>
    createElement("a", { href, className }, children as never),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/practice/rankings",
  useSearchParams: () => new URLSearchParams(),
}));

const { LecturesSidebarShell } = await import("../src/panels/LecturesSidebarShell");

function render(activeId: string, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(LecturesSidebarShell, {
      dockSlot: createElement("div", { "data-testid": "dock-slot" }, "dock"),
      activeId,
      children: createElement("main", null, "page"),
      ...extra,
    }),
  );
}

describe("LecturesSidebarShell", () => {
  it("renders the dock slot it is handed", () => {
    expect(render("dictionary")).toContain('data-testid="dock-slot"');
  });

  it("renders the nav tree, so the next hop is one click away", () => {
    const html = render("rankings");
    // A video destination, a tool destination, a Learning row and the
    // statistics row — i.e. the whole tree, not a stub.
    expect(html).toContain('href="/lectures"');
    expect(html).not.toContain('href="/coaching"');
    expect(html).toContain('href="/research"');
    expect(html).toContain('href="/practice/features"');
    expect(html).not.toContain('href="/topics"');
    expect(html).toContain('href="/practice/debates"');
  });

  it("renders the site footer links", () => {
    const html = render("dictionary");
    expect(html).toContain("Privacy");
  });

  it("renders the page it wraps beside the column", () => {
    expect(render("dictionary")).toContain("<main>page</main>");
  });

  it("marks the column as app chrome, so the pre-paint rule can hide it in a frame", () => {
    expect(render("dictionary")).toContain("data-app-chrome");
  });

  it("does not draw an expand-sidebar button on the icon rail", () => {
    expect(render("dictionary")).not.toContain('aria-label="Expand sidebar"');
  });

  it("puts the compact account slot on the rail, not the full account row", () => {
    const html = render("dictionary", {
      accountSlot: createElement("div", { "data-testid": "account-full" }, "Ada Lovelace"),
      railAccountSlot: createElement("div", { "data-testid": "account-compact" }, "avatar"),
    });
    const railStart = html.indexOf("data-sidebar-rail");
    expect(railStart).toBeGreaterThan(-1);
    const railEnd = html.indexOf("</nav>", railStart);
    const rail = html.slice(railStart, railEnd);
    expect(rail).toContain('data-testid="account-compact"');
    expect(rail).not.toContain('data-testid="account-full"');
    expect(rail).not.toContain("Ada Lovelace");
  });
});

describe("the md:hidden block, which is what a phone sees", () => {
  /** The mobile column, sliced out of the markup. */
  function mobileMarkup(): string {
    const html = render("dictionary");
    const start = html.indexOf('class="md:hidden p-3"');
    expect(start).toBeGreaterThan(-1);
    const end = html.indexOf("<main>", start);
    return html.slice(start, end === -1 ? undefined : end);
  }

  it("carries the video quick links, minus the glossary/statistics tiles", () => {
    const mobile = mobileMarkup();
    expect(mobile).toContain('href="/videos/rounds"');
    expect(mobile).toContain('href="/lectures"');
    expect(mobile).not.toContain('href="/videos/college"');
    expect(mobile).not.toContain('href="/practice/rules"');
    expect(mobile).not.toContain('href="/topics"');
  });

  it("carries the Research tool section, collapsed so the page stays in view", () => {
    const mobile = mobileMarkup();
    // Debates rows live under Debates in the desktop tree; on a phone those
    // rows live in the dock Settings menu, not this ToolNavTree.
    expect(mobile).not.toMatch(/<h1[^>]*>Debate<\/h1>/);
    expect(mobile).toMatch(/<h1[^>]*>Research<\/h1>/);
    expect(mobile).toMatch(
      /<a[^>]*aria-expanded="false"[^>]*>(?:(?!<\/a>)[\s\S])*<h1[^>]*>Research<\/h1>/,
    );
  });

  it("still renders the page after it", () => {
    expect(render("dictionary")).toContain("<main>page</main>");
  });
});
