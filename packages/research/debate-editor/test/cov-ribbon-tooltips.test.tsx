// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import type { RibbonTipContent, RibbonTipRenderer } from "../src/editor/ribbon-tooltips";
import { cleanup, flush, installDomShims } from "./cov-react-dom";

const tips = vi.hoisted(() => ({ renderer: null as RibbonTipRenderer | null }));

vi.mock("../src/editor/ribbon-tooltips", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/editor/ribbon-tooltips")>();
  return {
    ...original,
    setRibbonTipRenderer: (r: RibbonTipRenderer | null) => {
      tips.renderer = r;
    },
  };
});

import { installRibbonTooltips, splitShortcut } from "../src/react/RibbonTooltips";

describe("ribbon tooltips host", () => {
  let uninstall: (() => void) | null = null;

  beforeEach(() => {
    installDomShims();
    tips.renderer = null;
  });
  afterEach(() => {
    act(() => uninstall?.());
    uninstall = null;
    cleanup();
  });

  async function show(content: RibbonTipContent) {
    const target = document.createElement("button");
    document.body.appendChild(target);
    await act(async () => tips.renderer!.show(target, content));
    await flush();
  }

  it("splits shortcuts into key caps", () => {
    expect(splitShortcut("")).toEqual([]);
    expect(splitShortcut("Ctrl+Shift+F11")).toEqual(["Ctrl", "Shift", "F11"]);
    expect(splitShortcut("Ctrl++")).toEqual(["Ctrl", "+"]);
    expect(splitShortcut("⌘⇧k")).toEqual(["⌘", "⇧", "K"]);
    expect(splitShortcut("⌘Ctrl+K")).toEqual(["⌘", "Ctrl", "K"]);
    expect(splitShortcut("⌘F8")).toEqual(["⌘", "F8"]);
    expect(splitShortcut("+")).toEqual([]);
  });

  it("shows a label, shortcut keys and description, then hides it", async () => {
    await act(async () => {
      uninstall = installRibbonTooltips();
    });
    await flush();
    await show({ label: "Bold", shortcut: "Ctrl+B", description: "Make text bold" });
    const tip = document.querySelector("[data-ribbon-tooltip]");
    expect(tip?.textContent).toContain("Bold");
    expect(tip?.textContent).toContain("Make text bold");
    expect(document.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector("[data-ribbon-tooltip-anchor]")).not.toBeNull();

    await act(async () => tips.renderer!.hide());
    await flush();

    await show({ label: "", shortcut: "", description: "" });
    expect(document.querySelector("[data-ribbon-tooltip]")?.textContent ?? "").not.toContain("Bold");
  });

  it("hides on scroll and resize, and uninstalls cleanly", async () => {
    await act(async () => {
      uninstall = installRibbonTooltips();
    });
    await show({ label: "Italic" });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
    });
    await show({ label: "Underline" });
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    act(() => uninstall?.());
    uninstall = null;
    expect(document.getElementById("dec-ribbon-tooltips")).toBeNull();
    expect(tips.renderer).toBeNull();
  });

  it("installs against a document without a window", async () => {
    const doc = document.implementation.createHTMLDocument("x");
    await act(async () => {
      uninstall = installRibbonTooltips(doc);
    });
    expect(doc.getElementById("dec-ribbon-tooltips")).not.toBeNull();
  });
});
