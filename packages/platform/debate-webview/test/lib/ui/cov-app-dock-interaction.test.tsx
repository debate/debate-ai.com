/** @vitest-environment jsdom */
/**
 * @fileoverview The Dock's pointer behavior: magnification follows the cursor
 * on fine pointers only, resets on leave, re-measures on resize/scroll in one
 * frame, and DockItem renders an anchor or a keyboard-operable button.
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { Dock, DockIcon, DockItem, DockLabel } from "../../../src/lib/ui/layout/dock";
import { click, cleanup, installDomShims, keyDown, mount } from "../../helpers/dom";

let fine = true;
let mediaListeners: Array<() => void> = [];
const rafCallbacks: FrameRequestCallback[] = [];
const rectSpy = vi.fn();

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

beforeEach(() => {
  installDomShims();
  fine = true;
  mediaListeners = [];
  rafCallbacks.length = 0;
  rectSpy.mockClear();
  installMatchMedia();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => rafCallbacks.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  // Slot n sits at x = n * 50, 40px wide, so its centre is n * 50 + 20.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    rectSpy();
    const parent = this.parentElement;
    const slot = parent ? [...parent.children].indexOf(this) : 0;
    return { left: slot * 50, width: 40, right: slot * 50 + 40, top: 0, bottom: 40, height: 40, x: 0, y: 0, toJSON() {} } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function dockWith(count = 3, dockProps: Record<string, unknown> = {}) {
  return (
    <Dock {...dockProps}>
      {Array.from({ length: count }, (_, i) => (
        <DockIcon key={i}>
          <span>{i}</span>
        </DockIcon>
      ))}
    </Dock>
  );
}

const dockEl = () => document.querySelector<HTMLElement>("[data-no-icon-hover]")!;
const scales = () =>
  [...dockEl().children].map((slot) => (slot.firstElementChild as HTMLElement).style.transform);

function enter() {
  act(() => {
    dockEl().dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
  });
}
function moveTo(clientX: number) {
  act(() => {
    dockEl().dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX }));
  });
}
function leave() {
  act(() => {
    dockEl().dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
  });
}
function scaleOf(transform: string) {
  const match = /scale\(([\d.]+)\)/.exec(transform);
  return match ? Number(match[1]) : 1;
}

describe("Dock magnification", () => {
  it("rests every icon at scale 1 before the cursor arrives", () => {
    mount(dockWith());
    expect(scales()).toEqual(["none", "none", "none"]);
  });

  it("magnifies the icon under the cursor most and falls off with distance", () => {
    mount(dockWith(3, { iconSize: 40, magnification: 60, distance: 100 }));
    enter();
    moveTo(70);
    const [a, b, c] = scales().map(scaleOf);
    expect(b).toBeCloseTo(1.5, 5);
    expect(a).toBeLessThan(b);
    expect(a).toBeCloseTo(1 + 0.5 * (1 - 50 / 100), 5);
    expect(c).toBeCloseTo(a, 5);
  });

  it("caps magnification at 1.6x the resting size", () => {
    mount(dockWith(1, { iconSize: 40, magnification: 400 }));
    enter();
    moveTo(20);
    expect(scaleOf(scales()[0])).toBeCloseTo(1.6, 5);
  });

  it("never shrinks an icon below its resting size", () => {
    mount(dockWith(1, { iconSize: 40, magnification: 10 }));
    enter();
    moveTo(20);
    expect(scales()[0]).toBe("none");
  });

  it("returns icons to rest when the cursor leaves", () => {
    mount(dockWith());
    enter();
    moveTo(70);
    expect(scales()).not.toContain("none");
    leave();
    expect(scales()).toEqual(["none", "none", "none"]);
  });

  it("leaves icons still for a coarse pointer", () => {
    fine = false;
    mount(dockWith());
    enter();
    moveTo(70);
    expect(scales()).toEqual(["none", "none", "none"]);
  });

  it("follows a pointer capability change", () => {
    fine = false;
    mount(dockWith());
    fine = true;
    act(() => mediaListeners.forEach((l) => l()));
    enter();
    moveTo(70);
    expect(scales()).not.toContain("none");
  });

  it("sizes each hit area at the icon size, independent of magnification", () => {
    mount(dockWith(1, { iconSize: 32 }));
    const slot = dockEl().firstElementChild as HTMLElement;
    expect(slot.style.width).toBe("32px");
    enter();
    moveTo(16);
    expect(slot.style.width).toBe("32px");
  });

  it("re-measures once on entry rather than on every pointer sample", () => {
    mount(dockWith(2));
    enter();
    const afterEnter = rectSpy.mock.calls.length;
    moveTo(10);
    moveTo(20);
    moveTo(30);
    expect(rectSpy.mock.calls.length).toBe(afterEnter);
  });

  it("batches resize and scroll re-measures into one animation frame", () => {
    mount(dockWith(2));
    const before = rectSpy.mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("scroll"));
      document.body.dispatchEvent(new Event("scroll"));
    });
    expect(rafCallbacks).toHaveLength(1);
    act(() => rafCallbacks.shift()!(0));
    expect(rectSpy.mock.calls.length).toBe(before + 2);
  });

  it("stops listening for layout changes once the last dock unmounts", () => {
    const view = mount(dockWith(1));
    view.unmount();
    rafCallbacks.length = 0;
    window.dispatchEvent(new Event("resize"));
    expect(rafCallbacks).toHaveLength(0);
  });

  it("aligns children by direction", () => {
    const view = mount(dockWith(1, { direction: "top" }));
    expect(dockEl().className).toContain("items-start");
    view.rerender(dockWith(1, { direction: "middle" }));
    expect(dockEl().className).toContain("items-center");
    view.rerender(dockWith(1));
    expect(dockEl().className).toContain("items-end");
  });

  it("passes non-element children through untouched", () => {
    mount(
      <Dock>
        text-child
        <DockIcon>
          <span>x</span>
        </DockIcon>
      </Dock>,
    );
    expect(dockEl().textContent).toContain("text-child");
  });
});

describe("DockItem", () => {
  it("renders an anchor with the click handler when given an href", () => {
    const onClick = vi.fn((e: React.MouseEvent) => e.preventDefault());
    mount(
      <Dock>
        <DockItem href="/videos" onClick={onClick} aria-label="Videos">
          <DockIcon>
            <span>V</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    const link = document.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/videos");
    expect(link.getAttribute("aria-label")).toBe("Videos");
    click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders a keyboard-operable button role without an href, activating on Enter and Space only", () => {
    const onClick = vi.fn();
    mount(
      <Dock>
        <DockItem onClick={onClick}>
          <DockIcon>
            <span>M</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    const item = document.querySelector<HTMLElement>("[role=button]")!;
    expect(item.tabIndex).toBe(0);
    click(item);
    keyDown(item, "Enter");
    keyDown(item, " ");
    keyDown(item, "a");
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("tolerates a keyboard activation with no click handler", () => {
    mount(
      <Dock>
        <DockItem>
          <DockIcon>
            <span>M</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    expect(() => keyDown(document.querySelector("[role=button]")!, "Enter")).not.toThrow();
  });

  it("hands the dock's sizing to its icon and leaves other children alone", () => {
    mount(
      <Dock iconSize={30}>
        <DockItem>
          <DockLabel>Label</DockLabel>
          <DockIcon>
            <span>I</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    const item = document.querySelector("[role=button]")!;
    expect(item.textContent).toContain("Label");
    const slot = [...item.children].find((c) => (c as HTMLElement).style.width)!;
    expect((slot as HTMLElement).style.width).toBe("30px");
  });

  it("wraps the item in a tooltip trigger when a tooltip is named", () => {
    mount(
      <Dock>
        <DockItem tooltip="Videos" href="/videos">
          <DockIcon>
            <span>V</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    expect(document.querySelector("a")!.getAttribute("data-state")).toBe("closed");
  });

  it("skips the tooltip wrapper for an empty tooltip", () => {
    mount(
      <Dock>
        <DockItem tooltip="" href="/videos">
          <DockIcon>
            <span>V</span>
          </DockIcon>
        </DockItem>
      </Dock>,
    );
    expect(document.querySelector("a")!.hasAttribute("data-state")).toBe(false);
  });
});
