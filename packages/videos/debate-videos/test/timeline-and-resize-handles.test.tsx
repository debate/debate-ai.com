// @vitest-environment jsdom
/**
 * @fileoverview The year-rail Timeline (selection, keyboard stepping, the
 * edges of the range, centring the active pill) and the popout player's
 * resize handles.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

const { Timeline } = await import("../src/components/timeline/Timeline");
const { PlayerResizeHandles } = await import("../src/components/videos/player/PlayerResizeHandles");
const { mount, click, flush } = await import("./helpers/mount");

const items = [
  { key: "2024", label: "2024" },
  { key: "2025", label: "2025" },
  { key: "2026", label: "2026" },
];

let scrollTo: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollTo = vi.fn();
  Element.prototype.scrollTo = scrollTo as never;
});

afterEach(() => {
  document.body.innerHTML = "";
});

function renderTimeline(activeIndex: number, onActiveIndexChange = vi.fn(), entries = items) {
  return mount(
    createElement(Timeline, {
      items: entries,
      activeIndex,
      onActiveIndexChange,
      renderContent: (item, index) => createElement("p", { id: "pane" }, `pane ${item.label} #${index}`),
    }),
  ).then((mounted) => ({ ...mounted, onActiveIndexChange }));
}

const tabs = (container: HTMLElement) => Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
const key = (target: Element, name: string) =>
  flush(() => target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));

describe("Timeline", () => {
  it("renders nothing when the active index has no entry", async () => {
    expect((await renderTimeline(5)).container.innerHTML).toBe("");
    expect((await renderTimeline(0, vi.fn(), [])).container.innerHTML).toBe("");
  });

  it("shows the active entry's pane and marks only its pill selected and focusable", async () => {
    const { container } = await renderTimeline(1);
    expect(container.querySelector("#pane")!.textContent).toBe("pane 2025 #1");
    expect(tabs(container).map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(tabs(container).map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(container.querySelector('[role="tablist"]')!.getAttribute("aria-label")).toBe("Timeline");
  });

  it("selects the pill that was clicked", async () => {
    const { container, onActiveIndexChange } = await renderTimeline(0);
    await click(tabs(container)[2]);
    expect(onActiveIndexChange).toHaveBeenCalledWith(2);
  });

  it("steps with the arrow keys, swallowing the key so the page does not scroll", async () => {
    const { container, onActiveIndexChange } = await renderTimeline(1);
    const rail = container.querySelector('[role="tablist"]')!;

    const down = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    await flush(() => rail.dispatchEvent(down));
    expect(down.defaultPrevented).toBe(true);
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(2);

    await key(rail, "ArrowRight");
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(2);
    await key(rail, "ArrowUp");
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(0);
    await key(rail, "ArrowLeft");
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(0);
  });

  it("jumps to the ends with Home and End", async () => {
    const { container, onActiveIndexChange } = await renderTimeline(1);
    const rail = container.querySelector('[role="tablist"]')!;
    await key(rail, "End");
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(2);
    await key(rail, "Home");
    expect(onActiveIndexChange).toHaveBeenLastCalledWith(0);
  });

  it("does not step past either end, and ignores other keys", async () => {
    const first = await renderTimeline(0);
    await key(first.container.querySelector('[role="tablist"]')!, "ArrowUp");
    await key(first.container.querySelector('[role="tablist"]')!, "Home");
    expect(first.onActiveIndexChange).not.toHaveBeenCalled();

    const last = await renderTimeline(2);
    await key(last.container.querySelector('[role="tablist"]')!, "ArrowDown");
    await key(last.container.querySelector('[role="tablist"]')!, "End");
    expect(last.onActiveIndexChange).not.toHaveBeenCalled();

    const other = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    await flush(() => last.container.querySelector('[role="tablist"]')!.dispatchEvent(other));
    expect(other.defaultPrevented).toBe(false);
  });

  it("disables Previous on the first entry and Next on the last, and steps with them", async () => {
    const first = await renderTimeline(0);
    const prev = first.container.querySelector('button[aria-label="Previous"]') as HTMLButtonElement;
    const next = first.container.querySelector('button[aria-label="Next"]') as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    await click(next);
    expect(first.onActiveIndexChange).toHaveBeenCalledWith(1);

    const last = await renderTimeline(2);
    expect((last.container.querySelector('button[aria-label="Next"]') as HTMLButtonElement).disabled).toBe(true);
    await click(last.container.querySelector('button[aria-label="Previous"]')!);
    expect(last.onActiveIndexChange).toHaveBeenCalledWith(1);
  });

  it("moves focus to the pill it steps to", async () => {
    const { container } = await renderTimeline(0);
    await click(container.querySelector('button[aria-label="Next"]')!);
    expect(document.activeElement).toBe(tabs(container)[1]);
  });

  it("centres the active pill inside the rail itself rather than scrolling the page", async () => {
    const { container, rerender } = await renderTimeline(0);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
    scrollTo.mockClear();
    await rerender(
      createElement(Timeline, { items, activeIndex: 2, onActiveIndexChange: vi.fn(), renderContent: () => null, label: "Years" }),
    );
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="tablist"]')!.getAttribute("aria-label")).toBe("Years");
  });
});

describe("PlayerResizeHandles", () => {
  const handles = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("div > div")).filter((d) => d.className.includes("cursor-")) as HTMLElement[];

  it("starts a resize from the edge or corner that was grabbed", async () => {
    const startResize = vi.fn();
    const { container } = await mount(createElement(PlayerResizeHandles, { isResizing: false, startResize }));
    const [left, right, bottomLeft, bottomRight] = handles(container.parentElement!);
    expect([left, right, bottomLeft, bottomRight].every(Boolean)).toBe(true);

    const mouse = (el: HTMLElement, x: number, y: number) => {
      const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: x, clientY: y });
      return flush(() => el.dispatchEvent(event)).then(() => event);
    };
    expect((await mouse(left, 1, 2)).defaultPrevented).toBe(true);
    await mouse(right, 3, 4);
    await mouse(bottomLeft, 5, 6);
    await mouse(bottomRight, 7, 8);
    expect(startResize.mock.calls).toEqual([
      [1, 2, "left"],
      [3, 4, "right"],
      [5, 6, "bottom-left"],
      [7, 8, "bottom-right"],
    ]);
  });

  it("starts a resize from the first touch point", async () => {
    const startResize = vi.fn();
    const { container } = await mount(createElement(PlayerResizeHandles, { isResizing: false, startResize }));
    const edges = ["left", "right", "bottom-left", "bottom-right"];
    for (const [i, el] of handles(container.parentElement!).entries()) {
      const event = new Event("touchstart", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: [{ clientX: 10 + i, clientY: 20 + i }] });
      await flush(() => el.dispatchEvent(event));
      expect(startResize).toHaveBeenLastCalledWith(10 + i, 20 + i, edges[i]);
    }
  });

  it("covers the player with a shield while a resize is under way, so the iframe cannot swallow the drag", async () => {
    const idle = await mount(createElement(PlayerResizeHandles, { isResizing: false, startResize: vi.fn() }));
    expect(idle.container.querySelector(".inset-0")).toBeNull();
    const busy = await mount(createElement(PlayerResizeHandles, { isResizing: true, startResize: vi.fn() }));
    expect(busy.container.querySelector(".inset-0")).not.toBeNull();
  });
});
