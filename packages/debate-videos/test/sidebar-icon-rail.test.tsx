/** @vitest-environment jsdom */
/**
 * @fileoverview `SidebarIconRail` mounted: one labelled square icon per
 * top-level section, a flyout of that section's links on hover and on
 * keyboard focus, the active section's icon highlighted, and the flyout's
 * close paths (leaving, Escape, focus moving away, navigating).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createElement, type ReactNode } from "react";

import { click, flush, mount, type Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ pathname: "/research" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className, ...rest }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className, ...rest }, children),
}));

import {
  RAIL_FLYOUT_CLOSE_DELAY_MS,
  SidebarIconRail,
} from "../src/components/navigation/sidebar-nav/SidebarIconRail";
import {
  LEARNING_SECTION_ID,
  getSidebarRailSections,
} from "../src/components/navigation/sidebar-nav/sidebar-rail-sections";
import { SIDEBAR_TOOL_SECTIONS } from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";

let view: Mounted | null = null;

async function render(props: React.ComponentProps<typeof SidebarIconRail> = {}) {
  view = await mount(<SidebarIconRail {...props} />);
  return view.container;
}

const sections = getSidebarRailSections();
const button = (container: HTMLElement, label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const flyout = (container: HTMLElement, label: string) =>
  container.querySelector<HTMLElement>(`nav[aria-label="${label}"]`);

function pointer(target: Element, type: "pointerover" | "pointerout", pointerType = "mouse") {
  // React maps pointerenter/leave onto pointerover/out.
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { pointerType });
  target.dispatchEvent(event);
}

const enter = (target: Element) => flush(() => pointer(target, "pointerover"));
const leave = (target: Element) => flush(() => pointer(target, "pointerout"));

function focusKeyboard(target: HTMLElement) {
  // jsdom reports :focus-visible for programmatic focus, as a keyboard Tab would.
  return flush(() => target.focus());
}

beforeEach(() => {
  nav.pathname = "/research";
});

afterEach(async () => {
  vi.useRealTimers();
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
    expect(footer.previousElementSibling).toBe(button(container, "Expand sidebar"));
  });

  it("pushes the footer to the bottom itself when there is no expand button", async () => {
    const container = await render({ footer: <span>account</span> });
    expect(container.querySelector("[data-sidebar-rail-footer]")!.className).toContain("mt-auto");
  });
});

describe("SidebarIconRail", () => {
  it("draws one aria-labelled icon button per top-level section", async () => {
    const container = await render();
    const buttons = [...container.querySelectorAll<HTMLButtonElement>("nav[data-sidebar-rail] > div > button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(sections.map((s) => s.title));
    for (const b of buttons) {
      expect(b.querySelector("svg")).not.toBeNull();
      expect(b.className).toContain("size-10");
    }
  });

  it("is a desktop-only strip", async () => {
    const container = await render();
    const rail = container.querySelector("nav[data-sidebar-rail]")!;
    // Same docs.css trap as ResizableSidebarLayout: avoid bare `hidden`.
    expect(rail.className).toContain("flex");
    expect(rail.className).toContain("max-md:hidden");
    expect(rail.className.split(/\s+/)).not.toContain("hidden");
    expect(rail.className).toContain("w-14");
  });

  it("opens no flyout until an icon is hovered or focused", async () => {
    const container = await render();
    expect(container.querySelectorAll("nav[aria-label] nav")).toHaveLength(0);
    expect(button(container, "Debates").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("SidebarIconRail flyout", () => {
  it("opens on hover with that section's links and labels", async () => {
    const container = await render();
    const section = SIDEBAR_TOOL_SECTIONS[0];
    await enter(button(container, section.title));

    const menu = flyout(container, section.title)!;
    expect(menu).not.toBeNull();
    expect(button(container, section.title).getAttribute("aria-expanded")).toBe("true");
    const links = [...menu.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual(section.tools.map((tool) => [tool.title, tool.href]));
  });

  it("shows only one flyout at a time", async () => {
    const container = await render();
    await enter(button(container, sections[0].title));
    await enter(button(container, sections[1].title));
    expect(flyout(container, sections[0].title)).toBeNull();
    expect(flyout(container, sections[1].title)).not.toBeNull();
  });

  it("opens on keyboard focus and lets Tab reach its links without closing", async () => {
    const container = await render();
    await focusKeyboard(button(container, "Debates"));
    const menu = flyout(container, "Debates")!;
    expect(menu).not.toBeNull();

    const first = menu.querySelector("a")!;
    await focusKeyboard(first);
    expect(flyout(container, "Debates")).not.toBeNull();
  });

  it("labels the open flyout in small caps with compact row padding", async () => {
    const container = await render();
    await focusKeyboard(button(container, "Debates"));
    const menu = flyout(container, "Debates")!;
    const label = menu.querySelector("p");
    expect(label?.textContent).toBe("Debates");
    expect(label?.className).toContain("[font-variant:small-caps]");
    expect(menu.querySelector("a")?.className).toMatch(/py-1/);
    expect(menu.querySelector("a")?.className).not.toMatch(/py-1\.5/);
  });

  it("closes on Escape and hands focus back to the icon", async () => {
    const container = await render();
    await focusKeyboard(button(container, "Debates"));
    const first = flyout(container, "Debates")!.querySelector("a")!;
    await focusKeyboard(first);

    await flush(() => {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(flyout(container, "Debates")).toBeNull();
    expect(document.activeElement).toBe(button(container, "Debates"));
  });

  it("closes when focus moves out of the item", async () => {
    const container = await render();
    await focusKeyboard(button(container, "Debates"));
    expect(flyout(container, "Debates")).not.toBeNull();
    await focusKeyboard(button(container, sections[1].title));
    expect(flyout(container, "Debates")).toBeNull();
  });

  it("lingers briefly after the pointer leaves, and stays if it comes back", async () => {
    vi.useFakeTimers();
    const container = await render();
    const icon = button(container, "Debates");
    await enter(icon);
    await leave(icon);
    expect(flyout(container, "Debates")).not.toBeNull();

    await flush(() => vi.advanceTimersByTime(RAIL_FLYOUT_CLOSE_DELAY_MS - 10));
    await enter(icon);
    await flush(() => vi.advanceTimersByTime(RAIL_FLYOUT_CLOSE_DELAY_MS * 2));
    expect(flyout(container, "Debates")).not.toBeNull();

    await leave(icon);
    await flush(() => vi.advanceTimersByTime(RAIL_FLYOUT_CLOSE_DELAY_MS + 10));
    expect(flyout(container, "Debates")).toBeNull();
  });

  it("opens on click too, for pointers that cannot hover", async () => {
    const container = await render();
    await click(button(container, "Debates"));
    expect(flyout(container, "Debates")).not.toBeNull();
  });

  it("closes when the route changes", async () => {
    const container = await render();
    await enter(button(container, "Debates"));
    expect(flyout(container, "Debates")).not.toBeNull();

    nav.pathname = "/videos/goat";
    await view!.rerender(<SidebarIconRail />);
    expect(flyout(container, "Debates")).toBeNull();
  });

  it("opens the docs home with a plain page-load link under Learning", async () => {
    const container = await render();
    await enter(button(container, "Learning"));
    const docs = [...flyout(container, "Learning")!.querySelectorAll("a")].find(
      (a) => a.getAttribute("href") === "/docs",
    )!;
    expect(docs.textContent).toBe("Documentation");
    expect(docs.hasAttribute("data-client-link")).toBe(false);
  });
});

describe("SidebarIconRail active section", () => {
  it("highlights the icon of the section holding the page, and no other", async () => {
    nav.pathname = "/research";
    const container = await render();
    const holding = SIDEBAR_TOOL_SECTIONS.find((section) =>
      section.tools.some((tool) => tool.href === "/research"),
    );
    // The Research entry may move between sections; whichever holds it is lit.
    expect(holding).toBeDefined();
    const lit = [...container.querySelectorAll<HTMLButtonElement>("button[aria-current]")];
    expect(lit.map((b) => b.getAttribute("aria-label"))).toEqual([holding!.title]);
    expect(lit[0].className).toContain("text-primary");
  });

  it("highlights Learning on the docs", async () => {
    nav.pathname = "/docs/features";
    const container = await render();
    expect(button(container, "Learning").getAttribute("aria-current")).toBe("true");
    expect(LEARNING_SECTION_ID).toBe("learning");
  });

  it("highlights Research on My Outlines (/reason-editor)", async () => {
    nav.pathname = "/reason-editor";
    const container = await render();
    expect(button(container, "Research").getAttribute("aria-current")).toBe("true");
  });

  it("marks the current link in an open flyout", async () => {
    nav.pathname = "/tournament";
    const container = await render();
    await enter(button(container, "Debates"));
    const current = flyout(container, "Debates")!.querySelectorAll('a[aria-current="page"]');
    expect([...current].map((a) => a.getAttribute("href"))).toEqual(["/tournament"]);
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
