/**
 * Debate-ribbon flyouts: screenshot menus mapped onto existing ribbon
 * commands, with icon + title + description rows.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_FLYOUTS, installRibbonMenus } from "../src/editor/ribbon-menus.js";
import { RIBBON_COMMAND_IDS } from "../src/editor/ribbon-commands.js";
import { VERBATIM_ICON } from "../src/editor/ribbon-verbatim-icons.js";

const engine = vi.hoisted(() => ({ runRibbon: vi.fn() }));
vi.mock("../src/editor/index.js", () => engine);

function mount(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  document.body.appendChild(host);
  return host;
}

afterEach(() => {
  document.body.replaceChildren();
  engine.runRibbon.mockReset();
});

describe("Verbatim flyout catalog", () => {
  it("only lists commands the engine already registers", () => {
    const known = new Set<string>(RIBBON_COMMAND_IDS);
    for (const flyout of RIBBON_FLYOUTS) {
      for (const item of flyout.items) {
        expect(known.has(item.command), `${item.id} → ${item.command}`).toBe(true);
      }
    }
  });

  it("mounts every flyout trigger and row from the catalog", () => {
    const host = mount();
    for (const flyout of RIBBON_FLYOUTS) {
      expect(host.querySelector(`#${flyout.triggerId}`), flyout.triggerId).not.toBeNull();
      const menu = host.querySelector(`#${flyout.menuId}`);
      expect(menu, flyout.menuId).not.toBeNull();
      expect(menu?.hasAttribute("hidden")).toBe(true);
      for (const item of flyout.items) {
        const row = host.querySelector(`#${item.id}`);
        expect(row?.getAttribute("data-ribbon-command"), item.id).toBe(item.command);
        expect(row?.querySelector(".ribbon-flyout-title")?.textContent).toBe(item.title);
        expect(row?.querySelector(".ribbon-flyout-desc")?.textContent).toBe(item.description);
      }
    }
  });

  it("reuses debate-icons editor glyphs on the Debate ribbon", () => {
    const host = mount();
    expect(host.querySelector("#underline-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.underlineToggle);
    expect(host.querySelector("#tubs-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.tub);
    expect(host.querySelector("#warrants-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.warrant);
    expect(host.querySelector("#normal-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.normal);
    expect(host.querySelector("#heading-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.heading);
    expect(host.querySelector("#cite-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.cite);
    expect(host.querySelector("#condense-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.returns);
    expect(host.querySelector("#speech-home-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.readSpeech);
    expect(host.querySelector("#windows-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.sideBySide);
    expect(host.querySelector("#formatting-highlight-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.highlight);
    expect(host.querySelector("#format-fixes-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.save);
    // Page Header and Update TOC left the Debate ribbon (f4dc40141).
    expect(host.querySelector("#page-header-btn")).toBeNull();
    expect(host.querySelector("#update-toc-btn")).toBeNull();
    expect(host.querySelector("#show-quality-btn")).toBeNull();
    expect(host.querySelector("#find-btn .ribbon-verbatim-icon")?.getAttribute("src")).toBe(VERBATIM_ICON.fileSearch);
    expect(host.querySelector("#highlight-btn .ribbon-highlight-ab")?.textContent).toBe("ab");
    expect(host.querySelector("#highlight-btn")?.closest("[data-ribbon-panel]")?.getAttribute("data-ribbon-panel")).toBe(
      "standard",
    );
    expect(host.querySelector("#highlight-btn")?.closest(".ribbon-group")?.querySelector(".ribbon-group-label")?.textContent).toBe(
      "Standard",
    );
  });
});

describe("installRibbonMenus", () => {
  it("opens a flyout and runs the row's existing command", async () => {
    const host = mount();
    const stop = installRibbonMenus(host);
    host.querySelector<HTMLButtonElement>("#paste-menu-btn")!.click();
    const menu = host.querySelector<HTMLElement>("#paste-flyout")!;
    expect(menu.hidden).toBe(false);
    expect(menu.style.position).toBe("fixed");
    host.querySelector<HTMLButtonElement>("#paste-cmd-condensed-btn")!.click();
    await vi.waitFor(() => {
      expect(engine.runRibbon).toHaveBeenCalledWith("pasteCondensed");
    });
    expect(menu.hidden).toBe(true);
    stop();
  });

  it("opens a split button's menu on right-click (Main hides the chevrons)", () => {
    const host = mount();
    const stop = installRibbonMenus(host);
    const heading = host.querySelector<HTMLButtonElement>("#heading-btn")!;
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    heading.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const menu = host.querySelector<HTMLElement>("#heading-flyout")!;
    expect(menu.hidden).toBe(false);
    expect(host.querySelector("#heading-menu-btn")!.getAttribute("aria-expanded")).toBe("true");
    expect(engine.runRibbon).not.toHaveBeenCalled();
    heading.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(menu.hidden).toBe(true);
    stop();
  });

  it("runs Heading as the existing Block style command", async () => {
    const host = mount();
    const stop = installRibbonMenus(host);
    host.querySelector<HTMLButtonElement>("#heading-btn")!.click();
    await vi.waitFor(() => {
      expect(engine.runRibbon).toHaveBeenCalledWith("setBlock");
    });
    stop();
  });

  it("opens the existing font-size picker from the Standard Font button", async () => {
    const host = mount();
    const stop = installRibbonMenus(host);
    host.querySelector<HTMLButtonElement>("#font-dialog-btn")!.click();
    await vi.waitFor(() => {
      expect(engine.runRibbon).toHaveBeenCalledWith("openFontSizePicker");
    });
    stop();
  });
});
