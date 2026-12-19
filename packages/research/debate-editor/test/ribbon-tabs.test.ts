/**
 * Word-style ribbon tab switching: panels stay in the DOM; only `hidden` flips.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import {
  RIBBON_TAB_IDS,
  initRibbonTabs,
  selectRibbonTab,
  syncRibbonHeight,
} from "../src/editor/ribbon-tabs.js";

function mountRibbon(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  document.body.appendChild(host);
  return host;
}

afterEach(() => {
  document.body.replaceChildren();
  try {
    localStorage.removeItem("dec-ribbon-tab");
  } catch {
    /* ignore */
  }
});

describe("initRibbonTabs", () => {
  it("selects Home by default and hides the other panels", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    for (const id of RIBBON_TAB_IDS) {
      const panel = host.querySelector(`[data-ribbon-panel="${id}"]`)!;
      expect(panel.hasAttribute("hidden"), id).toBe(id !== "home");
    }
    expect(host.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("restores the last selected tab from localStorage", () => {
    localStorage.setItem("dec-ribbon-tab", "speech");
    const host = mountRibbon();
    initRibbonTabs(host);
    expect(host.querySelector('[data-ribbon-panel="speech"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector('[data-ribbon-tab="speech"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("switches tabs on click and keeps every control mounted", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    host.querySelector<HTMLElement>('[data-ribbon-tab="format"]')!.click();
    expect(host.querySelector('[data-ribbon-panel="format"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector("#style-pocket-btn")).not.toBeNull();
    expect(host.querySelector("#undo-btn")).not.toBeNull();
    expect(localStorage.getItem("dec-ribbon-tab")).toBe("format");
  });

  it("moves selection with arrow keys", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    const tablist = host.querySelector("#ribbon-tabs")!;
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(host.querySelector('[data-ribbon-tab="insert"]')?.getAttribute("aria-selected")).toBe("true");
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(host.querySelector('[data-ribbon-tab="tools"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("selectRibbonTab is a no-op-safe imperative API", () => {
    const host = mountRibbon();
    selectRibbonTab("view", host);
    expect(host.querySelector('[data-ribbon-panel="view"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector('[data-ribbon-tab="view"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("writes the painted ribbon height onto the editor root", () => {
    const host = mountRibbon();
    host.classList.add("dec-cardmirror-root");
    const ribbon = host.querySelector<HTMLElement>("#ribbon")!;
    ribbon.getBoundingClientRect = () =>
      ({ height: 188, width: 800, top: 0, left: 0, bottom: 188, right: 800, x: 0, y: 0, toJSON() {} }) as DOMRect;
    syncRibbonHeight(host);
    expect(host.style.getPropertyValue("--ribbon-height")).toBe("188px");
  });
});
