/**
 * Unit tests for the Doc / Card / Table popup (`openDocMenu`): sections,
 * item clicks, toggle-close, Escape, outside pointerdown, and tooltip
 * registration for command-bearing rows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const tips = vi.hoisted(() => ({
  register: vi.fn(),
  unregister: vi.fn(),
}));
const overlay = vi.hoisted(() => ({ anyOpen: false }));

async function loadOpenDocMenu() {
  vi.resetModules();
  tips.register.mockReset();
  tips.unregister.mockReset();
  overlay.anyOpen = false;
  vi.doMock("../src/editor/ribbon-tooltips.js", () => ({
    registerRibbonTooltip: tips.register,
    unregisterRibbonTooltip: tips.unregister,
  }));
  vi.doMock("../src/editor/overlay-stack.js", () => ({
    isAnyOverlayOpen: () => overlay.anyOpen,
  }));
  return import("../src/editor/doc-menu-ui.js");
}

function sections(run = vi.fn()) {
  return [
    {
      title: "Cleanup",
      items: [
        { label: "Convert Analytics to Tags", commandId: "convertAnalyticsToTags" as const, run },
        { label: "Fix Formatting Gaps", commandId: "fixFormattingGaps" as const, run },
      ],
    },
    {
      title: "Select",
      items: [{ label: "Select Similar Formatting", commandId: "selectSimilar" as const, run }],
    },
  ];
}

function mockView() {
  return { focus: vi.fn() } as never;
}

afterEach(() => {
  document.querySelectorAll(".pmd-doc-menu").forEach((el) => el.remove());
  document.body.innerHTML = "";
  vi.doUnmock("../src/editor/ribbon-tooltips.js");
  vi.doUnmock("../src/editor/overlay-stack.js");
  vi.resetModules();
});

describe("openDocMenu", () => {
  it("renders section titles, separators, and item buttons under the anchor", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    Object.defineProperty(anchor, "getBoundingClientRect", {
      value: () => ({ bottom: 40, left: 12, top: 20, right: 80, width: 68, height: 20 }),
    });

    openDocMenu(anchor, mockView(), sections());

    const menu = document.querySelector<HTMLElement>(".pmd-doc-menu")!;
    expect(menu).not.toBeNull();
    expect([...menu.querySelectorAll(".pmd-doc-menu-section-title")].map((el) => el.textContent)).toEqual([
      "Cleanup",
      "Select",
    ]);
    expect(menu.querySelectorAll(".pmd-doc-menu-separator")).toHaveLength(1);
    expect([...menu.querySelectorAll(".pmd-doc-menu-item")].map((el) => el.textContent)).toEqual([
      "Convert Analytics to Tags",
      "Fix Formatting Gaps",
      "Select Similar Formatting",
    ]);
    expect(anchor.getAttribute("aria-expanded")).toBe("true");
    expect(menu.style.top).toBe("42px");
    expect(menu.style.left).toBe("12px");
  });

  it("registers a menuItem tooltip for each command-bearing row", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, mockView(), sections());
    expect(tips.register).toHaveBeenCalledTimes(3);
    expect(tips.register.mock.calls.map((c) => c[0].commandId).sort()).toEqual([
      "convertAnalyticsToTags",
      "fixFormattingGaps",
      "selectSimilar",
    ]);
    expect(tips.register.mock.calls.every((c) => c[0].kind === "menuItem")).toBe(true);
  });

  it("runs the item, focuses the view, closes the menu, and unregisters tips", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const run = vi.fn();
    const view = mockView() as { focus: ReturnType<typeof vi.fn> };
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, view as never, sections(run));

    const item = document.querySelector(".pmd-doc-menu-item") as HTMLButtonElement;
    item.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    item.click();

    expect(run).toHaveBeenCalledWith(view);
    expect(view.focus).toHaveBeenCalled();
    expect(document.querySelector(".pmd-doc-menu")).toBeNull();
    expect(tips.unregister).toHaveBeenCalled();
  });

  it("does not run an item when there is no editor view", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const run = vi.fn();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, null, sections(run));
    (document.querySelector(".pmd-doc-menu-item") as HTMLButtonElement).click();
    expect(run).not.toHaveBeenCalled();
    expect(document.querySelector(".pmd-doc-menu")).toBeNull();
  });

  it("toggles closed when opened again on the same anchor", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, mockView(), sections());
    expect(document.querySelectorAll(".pmd-doc-menu")).toHaveLength(1);
    openDocMenu(anchor, mockView(), sections());
    expect(document.querySelector(".pmd-doc-menu")).toBeNull();
  });

  it("closes on outside pointerdown and clears aria-expanded", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, mockView(), sections());
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(document.querySelector(".pmd-doc-menu")).toBeNull();
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
  });

  it("ignores pointerdown inside the menu or on the anchor", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, mockView(), sections());
    const menu = document.querySelector(".pmd-doc-menu")!;
    menu.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(document.querySelector(".pmd-doc-menu")).not.toBeNull();
    anchor.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(document.querySelector(".pmd-doc-menu")).not.toBeNull();
  });

  it("closes on Escape unless a modal overlay owns the keyboard", async () => {
    const { openDocMenu } = await loadOpenDocMenu();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    openDocMenu(anchor, mockView(), sections());

    overlay.anyOpen = true;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-doc-menu")).not.toBeNull();

    overlay.anyOpen = false;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-doc-menu")).toBeNull();
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
  });
});
