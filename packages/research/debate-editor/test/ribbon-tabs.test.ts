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
  it("selects Debate by default and hides the other panels", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    for (const id of RIBBON_TAB_IDS) {
      const panel = host.querySelector(`[data-ribbon-panel="${id}"]`)!;
      expect(panel.hasAttribute("hidden"), id).toBe(id !== "home");
    }
    expect(host.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-ribbon-tab="home"]')?.textContent).toBe("Debate");
  });

  it("restores the last selected tab from localStorage", () => {
    localStorage.setItem("dec-ribbon-tab", "standard");
    const host = mountRibbon();
    initRibbonTabs(host);
    expect(host.querySelector('[data-ribbon-panel="standard"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector('[data-ribbon-tab="standard"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("opens Debate for a tab id saved by the old six-tab ribbon or the removed More tab", () => {
    localStorage.setItem("dec-ribbon-tab", "speech");
    const host = mountRibbon();
    initRibbonTabs(host);
    expect(host.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
    localStorage.setItem("dec-ribbon-tab", "more");
    const again = mountRibbon();
    initRibbonTabs(again);
    expect(again.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("switches tabs on click and keeps every control mounted", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    host.querySelector<HTMLElement>('[data-ribbon-tab="standard"]')!.click();
    expect(host.querySelector('[data-ribbon-panel="standard"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector("#style-pocket-btn")).not.toBeNull();
    expect(host.querySelector("#undo-btn")).not.toBeNull();
    expect(localStorage.getItem("dec-ribbon-tab")).toBe("standard");
  });

  it("moves selection with arrow keys", () => {
    const host = mountRibbon();
    initRibbonTabs(host);
    const tablist = host.querySelector("#ribbon-tabs")!;
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(host.querySelector('[data-ribbon-tab="standard"]')?.getAttribute("aria-selected")).toBe("true");
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(host.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(host.querySelector('[data-ribbon-tab="home"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("selectRibbonTab is a no-op-safe imperative API", () => {
    const host = mountRibbon();
    selectRibbonTab("standard", host);
    expect(host.querySelector('[data-ribbon-panel="standard"]')?.hasAttribute("hidden")).toBe(false);
    expect(host.querySelector('[data-ribbon-tab="standard"]')?.getAttribute("aria-selected")).toBe("true");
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
