/** @vitest-environment jsdom */
/**
 * @fileoverview `SidebarIconRail` mounted: one labelled square link per main
 * Debate / Research / Learn app, hover preview tooltips with name + description,
 * the active app highlighted, and the Lectures count badge.
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, type ReactNode } from "react";

import { flush, mount, type Mounted } from "./helpers/mount";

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
import {
  RAIL_DISTANCE,
  RAIL_ICON_SIZE,
  RAIL_MAGNIFICATION,
  railPeakScale,
  scaleAt,
} from "../src/ui/layout/sidebar-rail-fisheye";
import { formatCount } from "@debate-ai/rankings/src/format-count";

let view: Mounted | null = null;
let fine = true;
let mediaListeners: Array<() => void> = [];

function installMatchMedia() {
  window.matchMedia = ((query: string) => ({
    get matches() {
      return fine;
    },
    media: query,
    addEventListener: (_: string, cb: () => void) => mediaListeners.push(cb),
    removeEventListener: (_: string, cb: () => void) => {
      mediaListeners = mediaListeners.filter((l) => l !== cb);
    },
  })) as unknown as typeof window.matchMedia;
}

async function render(props: React.ComponentProps<typeof SidebarIconRail> = {}) {
  view = await mount(<SidebarIconRail {...props} />);
  return view.container;
}

const apps = getSidebarRailApps();
const appLink = (container: HTMLElement, title: string) =>
  container.querySelector<HTMLAnchorElement>(`a[aria-label="${title}"]`)!;
const appSquircle = (container: HTMLElement, title: string) =>
  appLink(container, title).querySelector<HTMLElement>("[data-rail-squircle]")!;

beforeEach(() => {
  nav.pathname = "/research";
  fine = true;
  mediaListeners = [];
  installMatchMedia();
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.restoreAllMocks();
});

describe("SidebarIconRail footer", () => {
  it("draws no footer by default", async () => {
    const container = await render();
    expect(container.querySelector("[data-sidebar-rail-footer]")).toBeNull();
  });

  it("pins the footer at the very foot of the rail", async () => {
    const container = await render({ footer: <span data-testid="foot">account</span> });
    const rail = container.querySelector("nav[data-sidebar-rail]")!;
    const footer = container.querySelector("[data-sidebar-rail-footer]")!;
    expect(rail.lastElementChild).toBe(footer);
    expect(footer.contains(container.querySelector('[data-testid="foot"]'))).toBe(true);
    expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeNull();
  });

  it("pushes the footer to the bottom of the rail", async () => {
    const container = await render({ footer: <span>account</span> });
    expect(container.querySelector("[data-sidebar-rail-footer]")!.className).toContain("mt-auto");
  });
});

describe("SidebarIconRail", () => {
  it("draws one labelled squircle link per Debate + Research + Learn app", async () => {
    const container = await render();
    const links = [...container.querySelectorAll<HTMLAnchorElement>("nav[data-sidebar-rail] a[data-rail-hit]")];
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual(apps.map((app) => app.title));
    expect(links).toHaveLength(13);
    for (const app of apps) {
      const link = appLink(container, app.title);
      const squircle = appSquircle(container, app.title);
      expect(link.getAttribute("href")).toBe(app.href);
      expect(link.hasAttribute("data-rail-hit")).toBe(true);
      expect(squircle).not.toBeNull();
      expect(squircle.className).toMatch(/rounded-xl|rounded-\[1rem\]/);
      if (app.compactLabel) {
        expect(link.className).toContain("h-[44px]");
        expect(link.className).toContain("w-full");
        expect(squircle.className).toContain("h-[44px]");
        expect(squircle.className).toContain("w-full");
      } else {
        expect(link.className).toContain("size-[44px]");
        expect(squircle.className).toContain("size-[44px]");
      }
      expect(link.textContent).toContain(app.shortTitle);
      const colored = link.querySelector("[data-rail-colored-icon]");
      const glyph = link.querySelector("svg");
      expect(colored != null || glyph != null).toBe(true);
    }
  });

  it("uses compact vertical stacking and a scrollable icons container for tight viewports", async () => {
    const container = await render();
    const rail = container.querySelector("nav[data-sidebar-rail]")!;
    const stack = rail.querySelector("[data-sidebar-rail-scroll]")!;
    const debate = container.querySelector('[data-rail-group="debate"]')!;
    expect(rail.className).toContain("py-1");
    expect(stack.className).toContain("min-h-0");
    expect(stack.className).toContain("flex-1");
    expect(stack.className).toContain("overflow-y-auto");
    expect(stack.className).toContain("overflow-x-hidden");
    expect(stack.className).toContain("overscroll-y-contain");
    const centered = rail.querySelector("[data-sidebar-rail-center]")!;
    expect(centered.className.split(/\s+/)).toContain("my-auto");
    expect(centered.className.split(/\s+/)).toContain("gap-px");
    expect(centered.className.split(/\s+/)).toContain("pt-2");
    expect(debate.className.split(/\s+/)).toContain("gap-px");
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
    // Forums still uses Lucide when no colored asset maps. Topics is a
    // Practice tab, so the rail has no Topics squircle.
    expect(
      container.querySelector('[data-rail-app="/news"] [data-rail-colored-icon]'),
    ).toBeNull();
    expect(container.querySelector('[data-rail-app="/news"] svg')).not.toBeNull();
    expect(container.querySelector('[data-rail-app="/topics"]')).toBeNull();
  });

  it("stacks Debate, Research, and Learn without bar separators", async () => {
    const container = await render();
    expect(container.querySelector('[data-rail-group="debate"]')).not.toBeNull();
    expect(container.querySelector('[data-rail-group="research"]')).not.toBeNull();
    expect(container.querySelector('[data-rail-group="learn"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-rail-separator]")).toHaveLength(0);
    expect(container.querySelectorAll('[role="separator"]')).toHaveLength(0);
  });

  it("lists Lectures, Forums, AI Journal and Learn to Debate in the Learn stack", async () => {
    const container = await render();
    const learn = container.querySelector('[data-rail-group="learn"]')!;
    const hrefs = [...learn.querySelectorAll("a[data-rail-hit]")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/lectures", "/news", "/journal", "/docs/features"]);
    expect(appLink(container, "Lectures").getAttribute("href")).toBe("/lectures");
    expect(appLink(container, "Forums").getAttribute("href")).toBe("/news");
    expect(appLink(container, "AI Journal").getAttribute("href")).toBe("/journal");
    expect(appLink(container, "Learn to Debate").getAttribute("href")).toBe(
      "/docs/features",
    );
  });

  it("marks the active app with a left-edge pill", async () => {
    nav.pathname = "/research";
    const container = await render();
    const activePill = container.querySelector('[data-rail-app="/research"] [data-rail-pill][data-active]');
    expect(activePill).not.toBeNull();
    expect(activePill!.className).toContain("h-10");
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
    expect(SIDEBAR_RAIL_WIDTH).toBe(77);
  });
});

describe("SidebarIconRail typography", () => {
  it("uses compact short labels (text-xs) so all icons fit standard desktop viewports without scrolling", async () => {
    const container = await render({ lectureCount: 3000 });
    const label = container.querySelector(
      '[data-rail-app="/research"] [data-rail-label]',
    )!;
    expect(label.className).toContain("text-xs");
    expect(label.className).not.toContain("text-base");
    expect(label.className).not.toContain("text-sm");
    expect(label.className).not.toContain("text-[10px]");
    expect(label.className).not.toContain("text-[8px]");

    const badge = container.querySelector(
      '[data-rail-app="/lectures"] [data-rail-count]',
    )!;
    expect(badge.className).toContain("text-[9px]");
    expect(badge.className).toContain("-right-2.5");
    expect(badge.className).not.toContain("text-sm");
    expect(badge.className).not.toContain("text-xs");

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
    expect(title?.className).toContain("text-sm");
    expect(blurb?.className).toContain("text-xs");
  });

  it("labels the tournament squircle Tournament and draws it smaller than the other rail labels", async () => {
    const container = await render();
    const link = appLink(container, "Tournaments");
    expect(link.getAttribute("href")).toBe("/tournament");
    expect(link.textContent).toContain("Tournament");
    expect(link.textContent).not.toContain("Tourneys");

    const tournamentLabel = container.querySelector(
      '[data-rail-app="/tournament"] [data-rail-label]',
    )!;
    expect(tournamentLabel.textContent).toBe("Tournament");
    expect(tournamentLabel.className).toContain("text-[11px]");
    expect(tournamentLabel.className).not.toContain("text-sm");
    expect(tournamentLabel.className).toContain("max-w-full");
    expect(tournamentLabel.className.split(/\s+/)).toContain("px-0");
    expect(tournamentLabel.className.split(/\s+/)).not.toContain("px-0.5");
    expect(tournamentLabel.className).not.toContain("max-w-[4.5rem]");
    expect(tournamentLabel.className).not.toContain("max-w-[5.5rem]");

    const otherLabel = container.querySelector(
      '[data-rail-app="/debate"] [data-rail-label]',
    )!;
    expect(otherLabel.className).toContain("text-xs");
    expect(otherLabel.className).not.toContain("text-sm");
  });
});

describe("SidebarIconRail fisheye hover", () => {
  function scaleOf(transform: string) {
    const match = /scale\(([\d.]+)\)/.exec(transform);
    return match ? Number(match[1]) : 1;
  }

  /**
   * Slot n sits at y = n * 60, 56px tall, so its centre is n * 60 + 28 —
   * same layout stub the dock interaction suite uses on the X axis.
   */
  function stubRailRects() {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const appRow = this.closest("[data-rail-app]");
      const rail = this.closest("[data-sidebar-rail]");
      const appsInRail = rail ? [...rail.querySelectorAll("[data-rail-app]")] : [];
      const slot = appRow ? appsInRail.indexOf(appRow) : 0;
      const top = Math.max(0, slot) * 60;
      return {
        left: 0,
        width: RAIL_ICON_SIZE,
        right: RAIL_ICON_SIZE,
        top,
        bottom: top + RAIL_ICON_SIZE,
        height: RAIL_ICON_SIZE,
        x: 0,
        y: top,
        toJSON() {},
      } as DOMRect;
    });
  }

  function railEl(container: HTMLElement) {
    return container.querySelector<HTMLElement>("nav[data-sidebar-rail]")!;
  }

  function enter(container: HTMLElement) {
    act(() => {
      railEl(container).dispatchEvent(
        new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }),
      );
    });
  }

  function moveTo(container: HTMLElement, clientY: number) {
    act(() => {
      railEl(container).dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientY }));
    });
  }

  function leave(container: HTMLElement) {
    act(() => {
      railEl(container).dispatchEvent(
        new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }),
      );
    });
  }

  it("magnifies the icon under the cursor most and falls off with distance like the dock", async () => {
    stubRailRects();
    nav.pathname = "/research";
    const container = await render();
    const researchIndex = apps.findIndex((entry) => entry.href === "/research");
    const researchApp = apps[researchIndex]!;
    const citesApp = apps.find((entry) => entry.href === "/research/cards")!;
    const agentsApp = apps.find((entry) => entry.href === "/research/agents")!;
    const peak = railPeakScale(RAIL_ICON_SIZE, RAIL_MAGNIFICATION);
    const pill = container.querySelector('[data-rail-app="/research"] [data-rail-pill][data-active]')!;

    expect(appSquircle(container, researchApp.title).style.transform).toBe("none");
    expect(pill.className).toContain("h-10");

    const researchCenter = researchIndex * 60 + RAIL_ICON_SIZE / 2;
    enter(container);
    moveTo(container, researchCenter);

    const hovered = appSquircle(container, researchApp.title);
    const neighborCites = appSquircle(container, citesApp.title);
    const neighborAgents = appSquircle(container, agentsApp.title);
    expect(scaleOf(hovered.style.transform)).toBeCloseTo(peak, 5);
    expect(hovered.getAttribute("data-rail-scale")).toBe(String(peak));
    // Neighbours sit 60px away — same linear falloff as the dock.
    const neighborScale = scaleAt(60, RAIL_DISTANCE, peak);
    expect(scaleOf(neighborCites.style.transform)).toBeCloseTo(neighborScale, 5);
    expect(scaleOf(neighborAgents.style.transform)).toBeCloseTo(neighborScale, 5);
    expect(neighborScale).toBeGreaterThan(1);
    expect(neighborScale).toBeLessThan(peak);
    // Hit area stays a fixed size; scale is only on the visual squircle.
    expect(appLink(container, researchApp.title).className).toContain("size-[44px]");
    // Pill stays a sibling outside the scaled squircle.
    expect(pill.parentElement).not.toBe(hovered);
    expect(pill.className).toContain("h-10");
    expect((pill as HTMLElement).style.transform).toBe("");
  });

  it("returns icons to rest when the cursor leaves", async () => {
    stubRailRects();
    const container = await render();
    const researchIndex = apps.findIndex((entry) => entry.href === "/research");
    const researchApp = apps[researchIndex]!;
    enter(container);
    moveTo(container, researchIndex * 60 + RAIL_ICON_SIZE / 2);
    expect(appSquircle(container, researchApp.title).style.transform).not.toBe("none");
    leave(container);
    expect(appSquircle(container, researchApp.title).style.transform).toBe("none");
    expect(appSquircle(container, researchApp.title).getAttribute("data-rail-scale")).toBeNull();
  });

  it("leaves icons still for a coarse pointer", async () => {
    fine = false;
    stubRailRects();
    const container = await render();
    const researchIndex = apps.findIndex((entry) => entry.href === "/research");
    const researchApp = apps[researchIndex]!;
    enter(container);
    moveTo(container, researchIndex * 60 + RAIL_ICON_SIZE / 2);
    expect(appSquircle(container, researchApp.title).style.transform).toBe("none");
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
    // Active fill lives on the visual squircle; the hit area stays size-fixed.
    expect(current[0].querySelector("[data-rail-squircle]")!.className).toContain(
      "text-primary-foreground",
    );
    expect(current[0].querySelector("[data-rail-squircle]")!.className).toContain("bg-primary");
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

  it("highlights Practice on /topics", async () => {
    nav.pathname = "/topics";
    const container = await render();
    expect(appLink(container, "Practice").getAttribute("aria-current")).toBe("page");
    expect(container.querySelector('[data-rail-app="/topics"]')).toBeNull();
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

describe("SidebarIconRail expand control", () => {
  it("does not draw an expand-sidebar button on the rail", async () => {
    const container = await render({ footer: <span>account</span> });
    expect(container.querySelector('button[aria-label="Expand sidebar"]')).toBeNull();
    expect(container.textContent).not.toContain("Expand sidebar");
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
