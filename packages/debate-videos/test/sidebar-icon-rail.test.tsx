/** @vitest-environment jsdom */
/**
 * @fileoverview `SidebarIconRail` mounted: one labelled square link per main
 * Debate / Research / Learn app, hover preview tooltips with name + description,
 * the active app highlighted, Lectures count badge, and the expand control.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

import { click, flush, mount, type Mounted } from "./helpers/mount";

// Radix tooltip measures the trigger; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const nav = vi.hoisted(() => ({ pathname: "/research" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className, ...rest }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className, ...rest }, children),
}));

vi.mock("next/image", () => ({
  default: ({
    alt = "",
    ...rest
  }: {
    alt?: string;
    src?: unknown;
    width?: number;
    height?: number;
    className?: string;
    unoptimized?: boolean;
  }) => createElement("img", { alt, ...rest }),
}));

vi.mock("../src/hooks/useVideoFeed", () => ({
  useVideoMeta: () => ({
    meta: null,
    counts: {
      total: 0,
      rounds: 0,
      lectures: 0,
      lecturesOnly: 0,
      topPicks: 0,
      byStyle: {},
      newTopPicks: 0,
      newByStyle: {},
    },
    lectureCategories: [],
    suggestions: { keywords: [], tournaments: [] },
    isLoading: false,
  }),
}));

import { SidebarIconRail } from "../src/components/navigation/sidebar-nav/SidebarIconRail";
import { getSidebarRailApps } from "../src/components/navigation/sidebar-nav/sidebar-rail-sections";
import { SIDEBAR_RAIL_WIDTH } from "../src/ui/layout/sidebar-rail";
import { RAIL_FISHEYE_SCALES } from "../src/ui/layout/sidebar-rail-fisheye";
import { formatCount } from "@debate-ai/rankings/src/format-count";

let view: Mounted | null = null;

async function render(props: React.ComponentProps<typeof SidebarIconRail> = {}) {
  view = await mount(<SidebarIconRail {...props} />);
  return view.container;
}

const apps = getSidebarRailApps();
const appLink = (container: HTMLElement, title: string) =>
  container.querySelector<HTMLAnchorElement>(`a[aria-label="${title}"]`)!;

beforeEach(() => {
  nav.pathname = "/research";
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("SidebarIconRail footer", () => {
  it("draws no footer by default", async () => {
    const container = await render();
    expect(container.querySelector("[data-sidebar-rail-footer]")).toBeNull();
  });

  it("pins the footer at the very foot of the rail, below the expand button", async () => {
    const container = await render({ onExpand: () => {}, footer: <span data-testid="foot">account</span> });
    const rail = container.querySelector("nav[data-sidebar-rail]")!;
    const footer = container.querySelector("[data-sidebar-rail-footer]")!;
    expect(rail.lastElementChild).toBe(footer);
    expect(footer.contains(container.querySelector('[data-testid="foot"]'))).toBe(true);
    expect(footer.previousElementSibling).toBe(
      container.querySelector('button[aria-label="Expand sidebar"]'),
    );
  });

  it("pushes the footer to the bottom itself when there is no expand button", async () => {
    const container = await render({ footer: <span>account</span> });
    expect(container.querySelector("[data-sidebar-rail-footer]")!.className).toContain("mt-auto");
  });
});

describe("SidebarIconRail", () => {
  it("draws one labelled squircle link per Debate + Research + Learn app", async () => {
    const container = await render();
    const links = [...container.querySelectorAll<HTMLAnchorElement>("nav[data-sidebar-rail] a[data-rail-squircle]")];
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual(apps.map((app) => app.title));
    expect(links).toHaveLength(14);
    for (const app of apps) {
      const link = appLink(container, app.title);
      expect(link.getAttribute("href")).toBe(app.href);
      expect(link.hasAttribute("data-rail-squircle")).toBe(true);
      expect(link.className).toMatch(/rounded-2xl|rounded-\[1\.15rem\]/);
      expect(link.className).toContain("size-14");
      expect(link.textContent).toContain(app.shortTitle);
      const colored = link.querySelector("[data-rail-colored-icon]");
      const glyph = link.querySelector("svg");
      expect(colored != null || glyph != null).toBe(true);
    }
  });

  it("uses compact vertical stacking so more icons fit", async () => {
    const container = await render();
    const rail = container.querySelector("nav[data-sidebar-rail]")!;
    const stack = rail.querySelector(":scope > div")!;
    const debate = container.querySelector('[data-rail-group="debate"]')!;
    expect(rail.className).toContain("py-1.5");
    expect(stack.className).toContain("gap-1");
    expect(debate.className).toContain("gap-1");
  });

  it("draws colored Debate app icons for Videos / QwkSearch-style destinations", async () => {
    const container = await render();
    for (const href of [
      "/videos/rounds",
      "/debate",
      "/research/agents",
      "/research/cards",
      "/lectures",
    ]) {
      const colored = container.querySelector(
        `[data-rail-app="${href}"] [data-rail-colored-icon]`,
      );
      expect(colored).not.toBeNull();
    }
    // Forums and Topics still use Lucide when no colored asset maps.
    expect(
      container.querySelector('[data-rail-app="/news"] [data-rail-colored-icon]'),
    ).toBeNull();
    expect(container.querySelector('[data-rail-app="/news"] svg')).not.toBeNull();
    expect(
      container.querySelector('[data-rail-app="/topics"] [data-rail-colored-icon]'),
    ).toBeNull();
  });

  it("stacks Debate, Research, and Learn without bar separators", async () => {
    const container = await render();
    expect(container.querySelector('[data-rail-group="debate"]')).not.toBeNull();
    expect(container.querySelector('[data-rail-group="research"]')).not.toBeNull();
    expect(container.querySelector('[data-rail-group="learn"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-rail-separator]")).toHaveLength(0);
    expect(container.querySelectorAll('[role="separator"]')).toHaveLength(0);
  });

  it("lists Forums, Lectures, AI Journal and Learn to Debate in the Learn stack", async () => {
    const container = await render();
    const learn = container.querySelector('[data-rail-group="learn"]')!;
    const hrefs = [...learn.querySelectorAll("a[data-rail-squircle]")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/news", "/lectures", "/journal", "/docs/debate-basics"]);
    expect(appLink(container, "Forums").getAttribute("href")).toBe("/news");
    expect(appLink(container, "Lectures").getAttribute("href")).toBe("/lectures");
    expect(appLink(container, "AI Journal").getAttribute("href")).toBe("/journal");
    expect(appLink(container, "Learn to Debate").getAttribute("href")).toBe(
      "/docs/debate-basics",
    );
  });

  it("marks the active app with a left-edge pill", async () => {
    nav.pathname = "/research";
    const container = await render();
    const activePill = container.querySelector('[data-rail-app="/research"] [data-rail-pill][data-active]');
    expect(activePill).not.toBeNull();
    expect(activePill!.className).toContain("h-12");
  });

  it("shows the Lectures count badge when a library total is present", async () => {
    const container = await render({ lectureCount: 3000 });
    const badge = container.querySelector('[data-rail-app="/lectures"] [data-rail-count]');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe(formatCount(3000));
  });

  it("is a desktop-only strip sized for Discord-like squircles", async () => {
    const container = await render();
    const rail = container.querySelector<HTMLElement>("nav[data-sidebar-rail]")!;
    expect(rail.className).toContain("flex");
    expect(rail.className).toContain("max-md:hidden");
    expect(rail.className.split(/\s+/)).not.toContain("hidden");
    expect(rail.style.width).toBe(`${SIDEBAR_RAIL_WIDTH}px`);
  });
});

describe("SidebarIconRail typography", () => {
  it("uses larger short labels (text-base) above the prior text-sm rail", async () => {
    const container = await render({ lectureCount: 3000 });
    const label = container.querySelector(
      '[data-rail-app="/research"] [data-rail-squircle] span:not([data-rail-count])',
    )!;
    expect(label.className).toContain("text-base");
    expect(label.className).not.toContain("text-sm");
    expect(label.className).not.toContain("text-xs");
    expect(label.className).not.toContain("text-[10px]");
    expect(label.className).not.toContain("text-[8px]");

    const badge = container.querySelector(
      '[data-rail-app="/lectures"] [data-rail-count]',
    )!;
    expect(badge.className).toContain("text-sm");
    expect(badge.className).not.toContain("text-xs");
    expect(badge.className).not.toContain("text-[10px]");
    expect(badge.className).not.toContain("text-[9px]");

    const app = apps.find((entry) => entry.href === "/debate")!;
    const link = appLink(container, app.title);
    await flush(() => {
      link.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
      link.focus();
    });
    await flush(() => {
      link.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    });
    const tip = await waitForTooltip(app.href);
    const title = tip.querySelector("p");
    const blurb = tip.querySelectorAll("p")[1];
    expect(title?.className).toContain("text-base");
    expect(blurb?.className).toContain("text-sm");
  });
});

describe("SidebarIconRail fisheye hover", () => {
  it("scales the hovered squircle and nearby neighbors without moving the active pill", async () => {
    nav.pathname = "/research";
    const container = await render();
    const researchApp = apps.find((entry) => entry.href === "/research")!;
    const citesApp = apps.find((entry) => entry.href === "/research/cards")!;
    const agentsApp = apps.find((entry) => entry.href === "/research/agents")!;
    const research = appLink(container, researchApp.title);
    const pill = container.querySelector('[data-rail-app="/research"] [data-rail-pill][data-active]')!;
    const row = container.querySelector('[data-rail-app="/research"] > div')!;

    expect(research.getAttribute("data-rail-scale")).toBeNull();
    expect(pill.className).toContain("h-12");

    // React wires onPointerEnter from bubbling pointerover (not pointerenter).
    await flush(() => {
      row.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, cancelable: true }),
      );
    });

    const hovered = appLink(container, researchApp.title);
    const neighborCites = appLink(container, citesApp.title);
    const neighborAgents = appLink(container, agentsApp.title);
    expect(hovered.getAttribute("data-rail-scale")).toBe(String(RAIL_FISHEYE_SCALES[0]));
    expect((hovered as HTMLElement).style.transform).toBe(`scale(${RAIL_FISHEYE_SCALES[0]})`);
    expect(neighborCites.getAttribute("data-rail-scale")).toBe(String(RAIL_FISHEYE_SCALES[1]));
    expect(neighborAgents.getAttribute("data-rail-scale")).toBe(String(RAIL_FISHEYE_SCALES[1]));
    // Pill stays a sibling outside the scaled squircle.
    expect(pill.parentElement).not.toBe(hovered);
    expect(pill.className).toContain("h-12");
    expect((pill as HTMLElement).style.transform).toBe("");
  });
});

describe("SidebarIconRail hover preview", () => {
  it("shows the app name and description in a tooltip on hover", async () => {
    const container = await render();
    const app = apps.find((entry) => entry.href === "/debate")!;
    const link = appLink(container, app.title);
    await flush(() => {
      link.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
      link.focus();
    });
    // Radix opens on focus/hover; query by the tooltip marker once present.
    await flush(() => {
      link.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    });
    const tip = await waitForTooltip(app.href);
    expect(tip.textContent).toContain(app.title);
    expect(tip.textContent).toContain(app.description);
  });

  it("shows Learn app tooltips with name and description", async () => {
    const container = await render();
    const app = apps.find((entry) => entry.href === "/news")!;
    const link = appLink(container, app.title);
    await flush(() => {
      link.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
      link.focus();
    });
    await flush(() => {
      link.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    });
    const tip = await waitForTooltip(app.href);
    expect(tip.textContent).toContain("Forums");
    expect(tip.textContent).toContain(app.description);
  });
});

describe("SidebarIconRail active app", () => {
  it("highlights the link for the current page", async () => {
    nav.pathname = "/research";
    const container = await render();
    const current = container.querySelectorAll('a[aria-current="page"]');
    expect([...current].map((a) => a.getAttribute("href"))).toEqual(["/research"]);
    expect(current[0].className).toContain("text-primary");
  });

  it("highlights Watch Debates on /videos/rounds", async () => {
    nav.pathname = "/videos/rounds";
    const container = await render();
    expect(appLink(container, "Watch Debates").getAttribute("aria-current")).toBe("page");
  });

  it("highlights My Outlines on /reason-editor", async () => {
    nav.pathname = "/reason-editor";
    const container = await render();
    expect(appLink(container, "My Outlines").getAttribute("aria-current")).toBe("page");
  });

  it("highlights Learn apps on their routes", async () => {
    nav.pathname = "/lectures";
    let container = await render();
    expect(appLink(container, "Lectures").getAttribute("aria-current")).toBe("page");
    await view?.unmount();
    view = null;

    nav.pathname = "/journal/critiques";
    container = await render();
    expect(appLink(container, "AI Journal").getAttribute("aria-current")).toBe("page");
  });
});

describe("SidebarIconRail expand button", () => {
  it("is absent without a handler", async () => {
    const container = await render();
    expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeNull();
  });

  it("calls the handler", async () => {
    const onExpand = vi.fn();
    const container = await render({ onExpand });
    await click(container.querySelector('button[aria-label="Expand sidebar"]')!);
    expect(onExpand).toHaveBeenCalledTimes(1);
  });
});

async function waitForTooltip(href: string, attempts = 20): Promise<HTMLElement> {
  for (let i = 0; i < attempts; i++) {
    const tip = document.querySelector<HTMLElement>(`[data-rail-tooltip="${href}"]`);
    if (tip) return tip;
    await flush(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`tooltip for ${href} did not open`);
}
