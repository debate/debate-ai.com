/** @vitest-environment jsdom */
/**
 * @fileoverview `ResizableSidebarLayout` mounted: restoring and persisting the
 * dragged width, the hide/show choice and its shortcut, and the page-local
 * collapse of `autoCollapse` pages. The resizable-panels library is replaced
 * with a fake that exposes its imperative panel API and `onResize` callback.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useRef } from "react";

import { click, flush, mount, type Mounted } from "./helpers/mount";

const panel = vi.hoisted(() => ({
  api: {
    resize: vi.fn(),
    collapse: vi.fn(),
    expand: vi.fn(),
    isCollapsed: vi.fn(() => false),
  },
  props: {} as Record<string, unknown>,
}));
const sound = vi.hoisted(() => ({ playUISoundEffect: vi.fn() }));

vi.mock("react-resizable-panels", () => ({
  Group: ({ children, className }: { children: unknown; className?: string }) => (
    <div data-testid="group" className={className}>
      {children as never}
    </div>
  ),
  Panel: (props: Record<string, unknown> & { id: string; children: unknown }) => {
    if (props.id === "app-sidebar") panel.props = props;
    return <div data-panel={props.id}>{props.children as never}</div>;
  },
  Separator: (props: { "aria-label": string }) => <div role="separator" aria-label={props["aria-label"]} />,
  usePanelRef: () => useRef(panel.api),
}));
vi.mock("@debate-ai/timer", () => sound);
vi.mock("../src/ui/layout/sidebar-icon-hover", () => ({ useSidebarIconHover: () => {} }));

import {
  ResizableSidebarLayout,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_WIDTH_KEY,
  clampedSidebarWidth,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
} from "../src/ui/layout/ResizableSidebarLayout";
import { SIDEBAR_COLLAPSED_KEY } from "../src/ui/layout/sidebar-collapse";

let mounted: Mounted | undefined;

async function render(props: Partial<React.ComponentProps<typeof ResizableSidebarLayout>> = {}) {
  mounted = await mount(
    <ResizableSidebarLayout sidebar={<nav>tree</nav>} footer={<span>account</span>} {...props}>
      <main>page</main>
    </ResizableSidebarLayout>,
  );
  return mounted.container;
}

const aside = (container: HTMLElement) => container.querySelector("aside")!;
const hideButton = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('button[aria-label="Hide sidebar"]');
const showTab = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('button[aria-label="Show sidebar"]');

function resize(size: number, prev: number | undefined) {
  (panel.props.onResize as (s: unknown, id: unknown, prev: unknown) => void)(
    { inPixels: size, asPercentage: 0 },
    "app-sidebar",
    prev === undefined ? undefined : { inPixels: prev, asPercentage: 0 },
  );
}

function pointer(type: string, init: { clientX?: number; pointerType?: string } = {}) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { clientX: init.clientX ?? 0, pointerType: init.pointerType ?? "mouse" });
  return event;
}

function key(init: KeyboardEventInit, target: EventTarget = window) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  panel.api.isCollapsed.mockReturnValue(false);
  panel.props = {};
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
});

describe("ResizableSidebarLayout width", () => {
  it("lays out the sidebar, footer, handle and page", async () => {
    const container = await render({ appChrome: true, className: "row", contentClassName: "content" });
    expect(aside(container).textContent).toContain("tree");
    expect(aside(container).textContent).toContain("account");
    expect(aside(container).hasAttribute("data-app-chrome")).toBe(true);
    // Docs CSS re-emits `.hidden` without `md:flex`; mobile-hide must not rely on `hidden`.
    expect(aside(container).className).toContain("flex");
    expect(aside(container).className).toContain("max-md:hidden");
    expect(aside(container).className.split(/\s+/)).not.toContain("hidden");
    expect(container.querySelector('[role="separator"]')).not.toBeNull();
    expect(container.querySelector("main")!.parentElement!.className).toContain("content");
    expect(container.querySelector('[data-testid="group"]')!.className).toContain("row");
    expect(panel.props.defaultSize).toBe(SIDEBAR_DEFAULT_WIDTH);
    // Column chrome matches Linear density (tighter than the old gap-4 / p-3 stack).
    const scrollColumn = aside(container).querySelector(".overflow-y-auto");
    expect(scrollColumn?.className).toContain("gap-1.5");
    expect(scrollColumn?.className).toContain("px-2");
    expect(scrollColumn?.className).toContain("py-2");
    expect(scrollColumn?.className.split(/\s+/)).not.toContain("gap-4");
    expect(scrollColumn?.className.split(/\s+/)).not.toContain("p-3");
  });

  it("restores the width the user last dragged to", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    await render();
    expect(panel.api.resize).toHaveBeenCalledWith(400);
  });

  it("keeps the default width when nothing valid is stored", async () => {
    await render();
    expect(panel.api.resize).not.toHaveBeenCalled();
    await mounted!.unmount();
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "garbage");
    await render();
    expect(panel.api.resize).not.toHaveBeenCalled();
  });

  it("survives a panel that is not registered yet", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    panel.api.resize.mockImplementationOnce(() => {
      throw new Error("not registered");
    });
    const container = await render();
    expect(aside(container)).toBeTruthy();
  });

  it("saves the rounded width after a drag", async () => {
    await render();
    await flush(() => resize(333.6, 280));
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("334");
  });

  it("ignores the first size report, which has nothing to compare with", async () => {
    await render();
    await flush(() => resize(300, undefined));
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
  });

  it("treats a drag down to nothing as hiding the sidebar, without overwriting the width", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    const container = await render();
    await flush(() => resize(0, 300));
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("400");
    expect(showTab(container)).not.toBeNull();
    await flush(() => resize(0, 0));
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
  });

  it("shows the sidebar again when it is dragged back out", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render();
    expect(showTab(container)).not.toBeNull();
    await flush(() => resize(250, 0));
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("250");
    expect(showTab(container)).toBeNull();
  });
});

describe("ResizableSidebarLayout hiding", () => {
  it("hides and shows through its buttons, driving the panel and sounding the change", async () => {
    const container = await render();
    expect(sound.playUISoundEffect).not.toHaveBeenCalled();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);

    await click(hideButton(container)!);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    expect(panel.api.collapse).toHaveBeenCalled();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(sound.playUISoundEffect).toHaveBeenLastCalledWith("popDown");

    panel.api.isCollapsed.mockReturnValue(true);
    await click(showTab(container)!);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
    expect(panel.api.expand).toHaveBeenCalled();
    expect(sound.playUISoundEffect).toHaveBeenLastCalledWith("popUpOn");
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
  });

  it("starts hidden, silently, when the choice was saved", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(panel.api.collapse).toHaveBeenCalled();
    expect(sound.playUISoundEffect).not.toHaveBeenCalled();
  });

  it("does not break when the panel is not registered with its group yet", async () => {
    panel.api.collapse.mockImplementation(() => {
      throw new Error("not registered");
    });
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    panel.api.collapse.mockReset();
  });

  it("toggles with Ctrl/Cmd+B", async () => {
    await render();
    const event = await (async () => {
      let pressed!: KeyboardEvent;
      await flush(() => {
        pressed = key({ key: "b", ctrlKey: true });
      });
      return pressed;
    })();
    expect(event.defaultPrevented).toBe(true);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    await flush(() => {
      key({ key: "B", metaKey: true });
    });
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
  });

  it("leaves Ctrl+B alone where it means bold, and for other combinations", async () => {
    const container = await render();
    const input = document.createElement("input");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    container.append(input, editable);
    await flush(() => {
      expect(key({ key: "b", ctrlKey: true }, input).defaultPrevented).toBe(false);
      expect(key({ key: "b", ctrlKey: true }, editable).defaultPrevented).toBe(false);
      expect(key({ key: "b" }).defaultPrevented).toBe(false);
      expect(key({ key: "b", ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
      expect(key({ key: "b", ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
      expect(key({ key: "x", ctrlKey: true }).defaultPrevented).toBe(false);
    });
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
  });

  it("does not reveal a hidden column when the pointer reaches the left edge", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);

    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 2 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    expect(showTab(container)).not.toBeNull();
  });
});

describe("ResizableSidebarLayout autoCollapse", () => {
  it("starts hidden whatever the app-wide choice, with no tab to show it", async () => {
    const container = await render({ autoCollapse: true });
    expect(panel.props.defaultSize).toBe(0);
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(showTab(container)).toBeNull();
    expect(panel.api.collapse).toHaveBeenCalled();
  });

  it("does not apply the stored width to a panel that mounted collapsed", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    await render({ autoCollapse: true });
    expect(panel.api.resize).not.toHaveBeenCalled();
  });

  it("pins open for this page only, restoring the stored width the first time", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    const container = await render({ autoCollapse: true });
    panel.api.isCollapsed.mockReturnValue(true);

    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(panel.api.expand).toHaveBeenCalled();
    expect(panel.api.resize).toHaveBeenCalledWith(400);
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();

    await click(hideButton(container)!);
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
  });

  it("toggles with Ctrl+B without touching the app-wide choice", async () => {
    const container = await render({ autoCollapse: true });
    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
  });

  it("follows the app-wide choice once the page stops asking to collapse", async () => {
    const container = await render({ autoCollapse: true });
    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
    await mounted!.rerender(
      <ResizableSidebarLayout sidebar={<nav>tree</nav>} autoCollapse={false}>
        <main>page</main>
      </ResizableSidebarLayout>,
    );
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
    expect(showTab(container)).toBeNull();
  });

  it("stays hidden when the pointer reaches the left edge", async () => {
    const container = await render({ autoCollapse: true });
    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 2 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);
    expect(showTab(container)).toBeNull();
  });
});

describe("ResizableSidebarLayout below md", () => {
  /** Stands in for the viewport: `setPhone` flips what the layout's media query matches. */
  function viewport(phone: boolean) {
    const state = { phone };
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(width < 48rem)" && state.phone }));
    return { setPhone: (next: boolean) => void (state.phone = next) };
  }

  it("makes the content panel fill the row in CSS, so the server's markup already does", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <ResizableSidebarLayout sidebar={<nav>tree</nav>}>
        <main>page</main>
      </ResizableSidebarLayout>,
    );
    const group = new DOMParser().parseFromString(html, "text/html").querySelector('[data-testid="group"]')!;
    const classes = group.className.split(/\s+/);
    expect(classes).toContain("max-md:[&>[data-panel]:first-child]:hidden!");
    expect(classes).toContain("max-md:[&>[data-panel]~[data-panel]]:grow!");
    // Nothing unprefixed: desktop sizing stays the library's.
    expect(classes.filter((name) => name.includes("grow") && !name.startsWith("max-md:"))).toEqual([]);
    const panels = [...group.children].filter((child) => child.hasAttribute("data-panel"));
    expect(panels.map((child) => child.getAttribute("data-panel"))).toEqual(["app-sidebar", "app-content"]);
  });

  it("renders the same markup on a phone as on the server", async () => {
    viewport(false);
    const desktop = (await render()).innerHTML;
    await mounted!.unmount();
    viewport(true);
    expect((await render()).innerHTML).toBe(desktop);
  });

  it("keeps the choice and the width when the window shrinks to a phone's and back", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    const screen = viewport(false);
    const container = await render();
    panel.api.resize.mockClear();

    screen.setPhone(true);
    await flush(() => resize(0, 400));
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);

    screen.setPhone(false);
    // The library fits the column to the row it finds, which is not a drag.
    await flush(() => resize(371, 0));
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("400");
    expect(panel.api.resize).not.toHaveBeenCalled();
    expect(panel.api.collapse).not.toHaveBeenCalled();
    expect(sound.playUISoundEffect).not.toHaveBeenCalled();

    await flush(() => resize(300, 371));
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("300");
  });

  it("keeps a hidden column hidden across the same trip", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const screen = viewport(false);
    const container = await render();
    screen.setPhone(true);
    await flush(() => resize(0, 0));
    screen.setPhone(false);
    await flush(() => resize(137, 0));
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(panel.api.collapse).toHaveBeenCalled();
  });

  it("applies the stored width once the panel is first drawn, not on a phone's row", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    const screen = viewport(true);
    await render();
    expect(panel.api.resize).not.toHaveBeenCalled();
    screen.setPhone(false);
    await flush(() => resize(137, undefined));
    expect(panel.api.resize).toHaveBeenCalledExactlyOnceWith(400);
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("400");
  });

  it("applies the stored width before hiding, so showing the column later opens it that wide", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const screen = viewport(true);
    await render();
    expect(panel.api.collapse).not.toHaveBeenCalled();
    screen.setPhone(false);
    await flush(() => resize(137, undefined));
    expect(panel.api.resize).toHaveBeenCalledExactlyOnceWith(400);
    expect(panel.api.collapse.mock.invocationCallOrder[0]).toBeGreaterThan(panel.api.resize.mock.invocationCallOrder[0]!);
  });

  it("holds a change made on a phone until the panel is drawn", async () => {
    const screen = viewport(false);
    await render();
    screen.setPhone(true);
    await flush(() => resize(0, 137));
    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(panel.api.collapse).not.toHaveBeenCalled();
    screen.setPhone(false);
    await flush(() => resize(137, 0));
    expect(panel.api.collapse).toHaveBeenCalled();
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("1");
  });

  it("leaves an autoCollapse page's column hidden and unsized", async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, "400");
    const screen = viewport(true);
    const container = await render({ autoCollapse: true });
    screen.setPhone(false);
    await flush(() => resize(0, undefined));
    expect(panel.api.resize).not.toHaveBeenCalled();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
  });

  it("survives a panel that is not registered when it is drawn again", async () => {
    const screen = viewport(true);
    const container = await render();
    screen.setPhone(false);
    panel.api.resize.mockImplementationOnce(() => {
      throw new Error("not registered");
    });
    await flush(() => resize(137, undefined));
    expect(aside(container)).toBeTruthy();
  });
});

describe("ResizableSidebarLayout rail", () => {
  it("draws no wrapper and no rail unless one is passed", async () => {
    const container = await render();
    expect(container.querySelector("[data-testid=rail]")).toBeNull();
    expect(container.firstElementChild?.getAttribute("data-testid")).toBe("group");
  });

  it("puts the rail to the left of the sidebar column", async () => {
    const container = await render({ rail: <nav data-testid="rail">rail</nav> });
    const wrapper = container.firstElementChild!;
    expect(wrapper.firstElementChild?.getAttribute("data-testid")).toBe("rail");
    expect(wrapper.lastElementChild?.getAttribute("data-testid")).toBe("group");
    expect(wrapper.lastElementChild?.className).toContain("flex-1");
  });

  it("keeps the wrapper, and so the page, when the rail goes away and comes back", async () => {
    const container = await render({ rail: <nav data-testid="rail">rail</nav> });
    const page = container.querySelector("main")!;
    const withRail = (rail: React.ReactNode) => (
      <ResizableSidebarLayout sidebar={<nav>tree</nav>} rail={rail}>
        <main>page</main>
      </ResizableSidebarLayout>
    );
    await mounted!.rerender(withRail(null));
    expect(container.querySelector("[data-testid=rail]")).toBeNull();
    expect(container.querySelector("main")).toBe(page);
    await mounted!.rerender(withRail(<nav data-testid="rail">rail</nav>));
    expect(container.querySelector("main")).toBe(page);
  });

  it("shows the tab for a hidden column beside the rail, not over it", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render({ rail: <nav>rail</nav> });
    const { SIDEBAR_RAIL_WIDTH } = await import("../src/ui/layout/sidebar-rail");
    expect(showTab(container)!.style.left).toBe(`${SIDEBAR_RAIL_WIDTH}px`);
    expect(showTab(container)!.className).not.toContain("left-0");
  });

  it("does not peek a hidden column from the rail's right edge", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render({ rail: <nav>rail</nav> });

    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 2 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);

    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 58 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);
    expect(showTab(container)).not.toBeNull();
  });
});

describe("ResizableSidebarLayout collapsedFooter", () => {
  const strip = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-sidebar-footer-strip]");

  it("keeps the account footer in a slim strip while an autoCollapse page's column is hidden", async () => {
    const container = await render({ autoCollapse: true, collapsedFooter: <span>compact-account</span> });
    expect(strip(container)).not.toBeNull();
    expect(strip(container)!.textContent).toContain("compact-account");
    expect(strip(container)!.className).toContain("w-14");
    expect(strip(container)!.className).toContain("flex");
    expect(strip(container)!.className).toContain("max-md:hidden");
    expect(strip(container)!.className.split(/\s+/)).not.toContain("hidden");
    expect(container.firstElementChild!.firstElementChild).toBe(strip(container));
  });

  it("shows the strip's own Show sidebar button instead of the floating tab, and it pins the column", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render({ collapsedFooter: <span>compact-account</span> });
    expect(showTab(container)!.parentElement).toBe(strip(container));
    expect(container.querySelectorAll('button[aria-label="Show sidebar"]')).toHaveLength(1);
    await click(showTab(container)!);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();
    expect(strip(container)).toBeNull();
    expect(aside(container).hasAttribute("data-collapsed")).toBe(false);
  });

  it("draws no strip while the column is open, so the full footer is the only one", async () => {
    const container = await render({ collapsedFooter: <span>compact-account</span> });
    expect(strip(container)).toBeNull();
    expect(aside(container).textContent).toContain("account");
    expect(container.textContent).not.toContain("compact-account");
  });

  it("keeps the page mounted as the strip comes and goes", async () => {
    const container = await render({ autoCollapse: true, collapsedFooter: <span>compact-account</span> });
    const page = container.querySelector("main")!;
    await flush(() => {
      key({ key: "b", ctrlKey: true });
    });
    expect(strip(container)).toBeNull();
    expect(container.querySelector("main")).toBe(page);
  });

  it("does not peek the hidden column from the strip's right edge", async () => {
    const container = await render({ autoCollapse: true, collapsedFooter: <span>compact-account</span> });

    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 2 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);

    await flush(() => document.dispatchEvent(pointer("pointermove", { clientX: 58 })));
    expect(aside(container).hasAttribute("data-collapsed")).toBe(true);
    expect(aside(container).hasAttribute("data-peek")).toBe(false);
    expect(strip(container)).not.toBeNull();
  });

  it("is ignored when there is a rail, which carries its own footer", async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "1");
    const container = await render({ rail: <nav>rail</nav>, collapsedFooter: <span>compact-account</span> });
    expect(strip(container)).toBeNull();
    expect(container.textContent).not.toContain("compact-account");
  });
});

describe("clampedSidebarWidth", () => {
  it("opens at the user's own width, clamped, or the default", () => {
    expect(SIDEBAR_DEFAULT_WIDTH).toBe(137);
    expect(clampedSidebarWidth(null)).toBe(SIDEBAR_DEFAULT_WIDTH);
    expect(clampedSidebarWidth(360)).toBe(360);
    expect(clampedSidebarWidth(10)).toBe(SIDEBAR_MIN_WIDTH);
    expect(clampedSidebarWidth(5000)).toBe(SIDEBAR_MAX_WIDTH);
  });
});
