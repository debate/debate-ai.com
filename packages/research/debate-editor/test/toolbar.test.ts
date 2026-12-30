/**
 * The editor's command chrome: a Microsoft Word-style ribbon — tablist
 * (Debate / Standard) above labeled two-row
 * groups — with the dropdown menu bar's categories covering every
 * command group.
 *
 * The `RIBBON_GROUPS` exhaustiveness guard is asserted at module load by
 * `menu-bar-categories.ts` itself; importing the module here exercises it.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { HIDDEN_GROUP_TITLES, MENU_BAR_CATEGORIES, isMenuBarCategoryPopulated } from "../src/react/menu-bar-categories.js";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups.js";
import {
  RIBBON_TAB_IDS,
  RIBBON_TAB_LABELS,
  initRibbonTabs,
  selectRibbonTab,
} from "../src/editor/ribbon-tabs.js";

function ribbon(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  return host;
}

describe("Word-style ribbon tabs", () => {
  it("has two tabs: Debate and Standard", () => {
    expect([...RIBBON_TAB_IDS]).toEqual(["home", "standard"]);
    expect(RIBBON_TAB_IDS.map((id) => RIBBON_TAB_LABELS[id])).toEqual(["Debate", "Standard"]);
  });

  it("puts the five Speech controls at the end of Debate after Reading", () => {
    const home = ribbon().querySelector("[data-ribbon-panel='home']")!;
    const labels = [...home.querySelectorAll(":scope > .ribbon-group > .ribbon-group-label")].map((el) => el.textContent);
    expect(labels.indexOf("Reading")).toBeGreaterThan(-1);
    expect(labels.indexOf("Speech")).toBe(labels.indexOf("Reading") + 1);
    expect(labels.at(-1)).toBe("Custom");
    expect([...home.querySelectorAll("#speech-stack button")].map((b) => b.id)).toEqual([
      "speech-new-btn",
      "speech-mark-btn",
      "speech-send-cursor-btn",
      "speech-send-end-btn",
      "send-dropzone-btn",
    ]);
    expect([...home.querySelectorAll("#comments-view-panel button")].map((b) => b.id)).toEqual([
      "comments-toggle-btn",
      "ask-ai-btn",
    ]);
    expect(home.querySelector(".ribbon-tools-hint")).toBeNull();
    expect(home.querySelector("#quickcards-stack")).toBeNull();
    expect(home.querySelector("#qc-search-btn")).toBeNull();
    expect(home.querySelector("#qc-add-btn")).toBeNull();
    expect(ribbon().querySelector("[data-ribbon-panel='more']")).toBeNull();
    expect(ribbon().querySelector('[data-ribbon-tab="more"]')).toBeNull();
  });

  it("exposes a tablist with the product tab set", () => {
    const host = ribbon();
    const tablist = host.querySelector("#ribbon-tabs[role='tablist']");
    expect(tablist).not.toBeNull();
    const tabs = [...tablist!.querySelectorAll<HTMLElement>("[role='tab'][data-ribbon-tab]")];
    expect(tabs.map((t) => t.getAttribute("data-ribbon-tab"))).toEqual([...RIBBON_TAB_IDS]);
    expect(tabs.map((t) => t.textContent)).toEqual(RIBBON_TAB_IDS.map((id) => RIBBON_TAB_LABELS[id]));
  });

  it("keeps the tab bar and strip as the ribbon header's children", () => {
    const header = ribbon().querySelector("#ribbon");
    expect([...(header?.children ?? [])].map((el) => el.id)).toEqual(["ribbon-tabbar", "ribbon-strip"]);
  });

  it("puts Debate and Standard before the File menu dropdown", () => {
    const tabbar = ribbon().querySelector("#ribbon-tabbar")!;
    expect([...tabbar.children].map((el) => el.id)).toEqual([
      "ribbon-tabs",
      "ribbon-command-menus",
      "ribbon-pairing-dock",
    ]);
    const tabs = tabbar.querySelector("#ribbon-tabs")!;
    const menus = tabbar.querySelector("#ribbon-command-menus")!;
    expect(tabs.compareDocumentPosition(menus) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("pages panels into tabpanels that stay in the DOM when hidden", () => {
    const host = ribbon();
    const panels = [...host.querySelectorAll<HTMLElement>("#ribbon-strip [role='tabpanel'][data-ribbon-panel]")];
    expect(panels.map((p) => p.getAttribute("data-ribbon-panel"))).toEqual([...RIBBON_TAB_IDS]);
    // Markup starts on Debate: only that panel is visible.
    expect(panels.filter((p) => !p.hasAttribute("hidden")).map((p) => p.getAttribute("data-ribbon-panel"))).toEqual([
      "home",
    ]);
  });

  it("switches the visible tabpanel without removing controls", () => {
    const host = ribbon();
    document.body.appendChild(host);
    initRibbonTabs(host);
    selectRibbonTab("standard", host);
    const home = host.querySelector<HTMLElement>("[data-ribbon-panel='home']")!;
    const standard = host.querySelector<HTMLElement>("[data-ribbon-panel='standard']")!;
    expect(standard.hasAttribute("hidden")).toBe(false);
    expect(home.hasAttribute("hidden")).toBe(true);
    expect(home.querySelector("#undo-btn")).not.toBeNull();
    expect(home.querySelector("#style-pocket-btn")).not.toBeNull();
    expect(home.querySelector("#qc-add-btn")).toBeNull();
    expect(standard.querySelector("#font-family-select")).not.toBeNull();
    selectRibbonTab("home", host);
    expect(home.querySelector("#windows-btn")).not.toBeNull();
    expect(home.querySelector("#font-family-select")).toBeNull();
    host.remove();
  });
});

describe("toolbar strip", () => {
  it("keeps upstream's panels in the strip", () => {
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of [
      "undo-redo-stack",
      "edit-stack",
      "speech-stack",
      "formatting-panel",
      "cite-panel",
      "color-panel",
      "doc-menu-panel",
      "numbering-panel",
      "doc-ops-panel",
      "view-ops-panel",
    ]) {
      expect(strip.querySelector(`#${id}`), `#${id} is missing from the strip`).not.toBeNull();
    }
  });

  it("docks Send/Receive on the ribbon tab bar, just under the Tools menu", () => {
    const host = ribbon();
    const dock = host.querySelector("#ribbon-pairing-dock");
    expect(dock?.closest("#ribbon-tabbar")).not.toBeNull();
    expect(dock?.closest("#ribbon-strip")).toBeNull();
    expect(dock?.closest("[data-ribbon-panel]")).toBeNull();
    expect(host.querySelector("#ribbon-strip #ribbon-pairing-dock")).toBeNull();
  });

  it("leaves the File group and its five buttons off the ribbon", () => {
    // Open / New / Save / Save as / Autosave stay on the File menu and
    // keyboard shortcuts; the strip no longer shows that labeled group.
    const strip = ribbon().querySelector("#ribbon-strip")!;
    expect(strip.querySelector("#file-stack")).toBeNull();
    for (const id of ["open-btn", "new-btn", "export-btn", "save-as-btn", "autosave-btn"]) {
      expect(strip.querySelector(`#${id}`), `#${id} should not be in the strip`).toBeNull();
    }
    const labels = [...strip.querySelectorAll(".ribbon-group-label")].map((el) => el.textContent);
    expect(labels).not.toContain("File");
  });

  it("leaves Quick Cards off the ribbon", () => {
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of ["quickcards-stack", "qc-search-btn", "qc-tagpicker-btn", "qc-manage-btn", "qc-add-btn"]) {
      expect(strip.querySelector(`#${id}`), `#${id} should not be in the strip`).toBeNull();
    }
    expect(strip.textContent).not.toContain("Quick Cards");
  });

  it("leaves out the Table / image / superscript / subscript / strikethrough group", () => {
    // Removed on purpose; the commands stay reachable from the Insert and
    // Format menus in the menu bar.
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of ["format-menu-panel", "table-menu-btn", "insert-image-btn", "superscript-btn", "subscript-btn", "strikethrough-btn"]) {
      expect(strip.querySelector(`#${id}`), `#${id} should not be in the strip`).toBeNull();
    }
  });

  it("lays the Standard group out as the classic Font, Paragraph, and dialog rows", () => {
    const host = ribbon();
    const standard = host.querySelector(".ribbon-group-standard")!;
    expect(standard.querySelector(".ribbon-group-label")?.textContent).toBe("Standard");
    const rows = [...standard.querySelectorAll(".ribbon-standard-row")];
    expect(rows).toHaveLength(3);
    expect(rows[0]!.getAttribute("aria-label")).toBe("Font");
    const fontOrder = [
      "font-family-select",
      "font-size-input",
      "font-size-picker-btn",
      "outdent-btn",
      "indent-btn",
      "ordered-list-btn",
      "ordered-list-menu-btn",
    ];
    const fontEls = fontOrder.map((id) => rows[0]!.querySelector(`#${id}`));
    expect(fontEls.every(Boolean)).toBe(true);
    for (let i = 1; i < fontEls.length; i++) {
      expect(fontEls[i - 1]!.compareDocumentPosition(fontEls[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(rows[0]!.querySelector("#font-family-select")?.textContent).toContain("Georgia");
    expect(rows[0]!.querySelector<HTMLSelectElement>("#font-family-select")?.value).toBe("Georgia");
    expect(rows[0]!.querySelector<HTMLInputElement>("#font-size-input")?.value).toBe("11");
    expect(rows[0]!.querySelector("#shading-btn")).toBeNull();
    expect(rows[0]!.querySelector("#font-size-up-btn")).toBeNull();
    expect(rows[1]!.getAttribute("aria-label")).toBe("Paragraph");
    const paragraphOrder = [
      "bold-btn",
      "italic-btn",
      "standard-underline-btn",
      "highlight-btn",
      "highlight-picker-btn",
      "fontcolor-btn",
      "fontcolor-picker-btn",
      "line-spacing-btn",
      "line-spacing-menu-btn",
      "align-left-btn",
      "align-center-btn",
      "bullet-list-btn",
      "bullet-list-menu-btn",
    ];
    const paragraphEls = paragraphOrder.map((id) => rows[1]!.querySelector(`#${id}`));
    expect(paragraphEls.every(Boolean)).toBe(true);
    for (let i = 1; i < paragraphEls.length; i++) {
      expect(paragraphEls[i - 1]!.compareDocumentPosition(paragraphEls[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(rows[2]!.querySelector("#font-dialog-btn")).not.toBeNull();
    expect(rows[2]!.querySelector("#paragraph-dialog-btn")).not.toBeNull();
    expect(rows[2]!.querySelector("#page-dialog-btn")).not.toBeNull();
    expect(rows[2]!.querySelector("#style-dialog-btn")).not.toBeNull();
    expect(rows[2]!.querySelector("#paragraph-launcher-btn")).toBeNull();
    expect(rows[1]!.querySelector("#highlight-btn")?.textContent).toContain("ab");
    expect(rows[1]!.querySelector("#bold-btn")?.getAttribute("aria-pressed")).toBe("false");
    expect(rows[1]!.querySelector("#italic-btn")?.getAttribute("aria-pressed")).toBe("false");
    expect(host.querySelector("#fontcolor-btn")?.closest("[data-ribbon-panel]")?.getAttribute("data-ribbon-panel")).toBe(
      "standard",
    );
    expect(host.querySelector("#fontcolor-btn")?.closest(".ribbon-group-standard")).not.toBeNull();
    expect(host.querySelector("#shading-btn")?.closest("[data-ribbon-panel]")?.getAttribute("data-ribbon-panel")).toBe(
      "home",
    );
    expect(host.querySelector("#font-size-up-btn")?.closest("[data-ribbon-panel]")?.getAttribute("data-ribbon-panel")).toBe(
      "home",
    );
  });

  it("leaves the timer and flashcard controls off the ribbon", () => {
    // Removed from Debate on purpose; the timer panel and flashcard
    // commands stay reachable from the menu bar and keyboard shortcuts.
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of ["timer-toggle-btn", "manage-flashcards-btn", "create-flashcard-btn"]) {
      expect(strip.querySelector(`#${id}`), `#${id} should not be in the strip`).toBeNull();
    }
    expect(ribbon().querySelector("#timer-panel")).toBeNull();
    expect(strip.textContent).not.toMatch(/Debate Timer|Flashcards|New card/);
  });
});

/** Icon-only buttons are named by `aria-label`, or by `title` until the tooltip controller swaps it for one. */
const accessibleName = (btn: Element) => btn.getAttribute("aria-label") ?? btn.getAttribute("title") ?? "";

describe("icon-only command buttons", () => {
  it("puts an icon, an accessible name and no text label on ribbon command buttons", () => {
    const host = ribbon();
    for (const id of [
      "undo-btn",
      "speech-new-btn",
      "cite-btn",
      "read-mode-btn",
    ]) {
      const btn = host.querySelector(`#${id}`)!;
      expect(btn.querySelector(".pmd-icon, .ribbon-verbatim-icon"), id).not.toBeNull();
      expect(btn.querySelector(".ribbon-btn-label"), id).toBeNull();
      expect(accessibleName(btn).trim(), id).not.toBe("");
    }
  });

  it("draws something on, and names, every command button", () => {
    const buttons = [...ribbon().querySelectorAll("#ribbon-strip .ribbon-cmd-btn")];
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      const visible = btn.querySelector(".pmd-icon, .ribbon-verbatim-icon") ?? btn.textContent?.trim();
      expect(visible, btn.id).toBeTruthy();
      expect(accessibleName(btn).trim(), btn.id).not.toBe("");
    }
  });

  it("labels structural styles as CardMirror-style name buttons, not two-letter codes", () => {
    const host = ribbon();
    for (const [id, label] of [
      ["style-pocket-btn", "Pocket"],
      ["style-hat-btn", "Hat"],
      ["style-analytic-btn", "Analytic"],
      ["style-tag-btn", "Tag"],
      ["style-block-btn", "Block"],
      ["style-undertag-btn", "Undertag"],
    ] as const) {
      const btn = host.querySelector(`#${id}`)!;
      expect(btn.textContent?.trim(), id).toBe(label);
      expect(btn.querySelector(".pmd-icon"), id).toBeNull();
      expect(btn.classList.contains("ribbon-cmd-btn"), id).toBe(false);
    }
    expect(accessibleName(host.querySelector("#cite-btn")!)).toBe("Create Cite");
    expect(accessibleName(host.querySelector("#normal-btn")!)).toBe("Normal");
  });

  it("places each major panel on the expected tab", () => {
    const host = ribbon();
    const panelOf = (id: string) => host.querySelector(`#${id}`)?.closest<HTMLElement>("[data-ribbon-panel]")?.getAttribute("data-ribbon-panel");
    expect(panelOf("undo-redo-stack")).toBe("home");
    const homeLabels = [...host.querySelectorAll<HTMLElement>("[data-ribbon-panel='home'] > .ribbon-group > .ribbon-group-label")].map(
      (el) => el.textContent,
    );
    // Groups that exist only on the ribbon (nothing in a Debate menu) follow Main.
    expect(homeLabels).toEqual([
      "Paperless",
      "Main",
      "Clipboard",
      "Comments",
      "Size and shading",
      "Document",
      "Numbering",
      "Styles",
      "Reading",
      "Speech",
      "Custom",
    ]);
    expect([...host.querySelectorAll("#comments-ops-panel button")].map((b) => b.id)).toEqual(["comments-add-btn", "add-note-btn"]);
    expect(panelOf("comments-ops-panel")).toBe("home");
    expect(host.querySelector("[data-ribbon-panel='home'] .ribbon-group-standard")).toBeNull();
    expect(host.querySelector("[data-ribbon-panel='standard'] .ribbon-group-standard")).not.toBeNull();
    expect(host.querySelector('[data-ribbon-tab="home"]')?.textContent).toBe("Debate");
    const mainGroup = host.querySelector("[data-ribbon-panel='home'] .ribbon-group-home-main")!;
    expect(mainGroup.querySelector(".ribbon-group-label")?.textContent).toBe("Main");
    expect([...mainGroup.querySelectorAll(":scope > .ribbon-group-controls > .ribbon-home-cluster")].map((el) => el.getAttribute("aria-label"))).toEqual([
      "Paste",
      "Formatting",
      "Advanced",
      "File Search",
    ]);
    const searchGroup = host.querySelector("[data-ribbon-panel='home'] .ribbon-group-search")!;
    expect(searchGroup.closest(".ribbon-group-home-main")).toBe(mainGroup);
    expect(searchGroup.querySelector(".ribbon-group-label")).toBeNull();
    expect([...searchGroup.querySelectorAll(".ribbon-search-caption")].map((el) => el.textContent)).toEqual([
      "File Search",
    ]);
    expect(searchGroup.querySelector("#find-btn")?.classList.contains("ribbon-file-search-btn")).toBe(true);
    expect(host.querySelector("#tubs-btn")).not.toBeNull();
    expect(host.querySelector("#warrants-btn")).not.toBeNull();

    expect(host.querySelector("#show-quality-btn")).toBeNull();
    expect(host.querySelector("#show-quality-menu-btn")).toBeNull();
    expect(host.querySelector("#show-quality-flyout")).toBeNull();
    expect(host.querySelector(".ribbon-quality-stars")).toBeNull();
    expect(host.textContent).not.toContain("Show Quality");
    expect(host.querySelector("#cite-btn")?.closest(".ribbon-group")?.querySelector(".ribbon-group-label")?.textContent).toBe(
      "Main",
    );
    expect(host.querySelector("#underline-btn")?.closest(".ribbon-group")?.querySelector(".ribbon-group-label")?.textContent).toBe(
      "Main",
    );
    expect(host.querySelector("#cite-btn")?.closest(".ribbon-home-cluster")?.getAttribute("aria-label")).toBe("Paste");
    expect(host.querySelector("#underline-btn")?.closest(".ribbon-home-cluster")?.getAttribute("aria-label")).toBe("Formatting");
    expect(host.querySelector("#warrants-btn")?.closest(".ribbon-home-cluster")?.getAttribute("aria-label")).toBe("Advanced");
    expect(panelOf("color-panel")).toBe("standard");
    expect(panelOf("numbering-panel")).toBe("home");
    expect(panelOf("formatting-panel")).toBe("home");
    expect(panelOf("cite-panel")).toBe("home");
    expect(panelOf("speech-stack")).toBe("home");
    expect(panelOf("view-ops-panel")).toBe("home");
    expect(panelOf("doc-menu-panel")).toBe("home");
    expect(panelOf("custom-ribbon-panel")).toBe("home");
    expect(panelOf("comments-view-panel")).toBe("home");
    expect(panelOf("highlight-btn")).toBe("standard");
    expect(panelOf("find-btn")).toBe("home");
    expect(host.querySelector("#highlight-btn")?.closest(".ribbon-group-standard")).not.toBeNull();
  });
});

describe("style section", () => {
  const section = () => ribbon().querySelector(".ribbon-group-styles, #formatting-panel")!.closest(".ribbon-tab-panel")!;
  const styleIds = () =>
    [...section().querySelectorAll("#formatting-panel button")].map((b) => `${b.id}:${b.textContent?.trim()}`);
  const ids = (panel: string) =>
    [...ribbon().querySelectorAll(`#${panel} button`)].map((b) => `${b.id}:${b.querySelector(".ribbon-btn-label")?.textContent}`);

  it("keeps structural styles in document order for the engine", () => {
    expect(styleIds()).toEqual([
      "style-pocket-btn:Pocket",
      "style-tag-btn:Tag",
      "style-hat-btn:Hat",
      "style-block-btn:Block",
      "style-analytic-btn:Analytic",
      "style-undertag-btn:Undertag",
    ]);
  });

  it("keeps inline marks in document order for the engine", () => {
    expect(
      [...ribbon().querySelectorAll("#cite-panel .formatting-panel-btn")].map(
        (b) => `${b.id}:${accessibleName(b)}`,
      ),
    ).toEqual(["normal-btn:Normal"]);
    expect(ribbon().querySelector("#emphasis-btn")).toBeNull();
    expect(
      [...ribbon().querySelectorAll("#heading-flyout .ribbon-flyout-item")].map(
        (b) => b.getAttribute("data-ribbon-command"),
      ),
    ).toEqual(["setPocket", "setHat", "setBlock", "setTag", "setAnalytic", "setUndertag", "applyEmphasis"]);
    expect(ribbon().querySelector("#cite-btn")?.closest("[data-ribbon-panel='home']")).not.toBeNull();
    expect(ribbon().querySelector("#underline-btn")?.closest(".ribbon-group-marks")).not.toBeNull();
  });

  it("promotes frequent menu actions onto the ribbon as named icons", () => {
    const host = ribbon();
    for (const [id, label] of [
      ["find-btn", "File Search"],
      ["condense-btn", "Remove Returns"],
      ["send-dropzone-btn", "Send to dropzone"],
    ] as const) {
      const btn = host.querySelector(`#${id}`)!;
      expect(btn.querySelector(".pmd-icon, .ribbon-verbatim-icon"), id).not.toBeNull();
      expect(accessibleName(btn), id).toBe(label);
    }
    for (const id of ["bold-btn", "italic-btn"]) {
      const btn = host.querySelector(`#${id}`)!;
      expect(btn.querySelector(".pmd-icon"), id).not.toBeNull();
      expect(btn.closest(".ribbon-group-standard"), id).not.toBeNull();
    }
  });

  it("keeps the engine's per-style classes the previews hang off", () => {
    const host = ribbon();
    for (const style of ["pocket", "tag", "hat", "block", "analytic", "undertag", "cite", "underline", "normal"]) {
      expect(host.querySelector(`.formatting-panel-btn.formatting-panel-${style}`), style).not.toBeNull();
    }
  });
});

describe("Word-style ribbon stylesheet", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../overlay/editor/ribbon-shadcn.css"), "utf8");
  const containment = readFileSync(resolve(import.meta.dirname, "../overlay/editor/embed-containment.css"), "utf8");

  it("sizes the ribbon for the tab bar plus a large labeled icon row", () => {
    expect(css).toMatch(/--ribbon-height:\s*9\.5rem/);
    expect(css).toMatch(/--dec-chrome-icon-size:\s*1\.75rem/);
    expect(css).toMatch(/\.ribbon-tab-panel\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.ribbon-tabbar\s*\{/);
    expect(css).toMatch(/\.ribbon-tab-panel\s*\{/);
    expect(css).toMatch(/\.ribbon-group\s*\{[^}]*flex:\s*0 0 auto/);
    expect(css).toMatch(/\.ribbon-group-label\s*\{/);
    expect(css).toMatch(/\.ribbon-group-home-main > \.ribbon-group-controls\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/\.ribbon-home-cluster:not\(\.ribbon-group-search\)\s*\{[^}]*grid-template-rows:\s*repeat\(2,/);
    expect(css).toMatch(/\.ribbon-btn-label\s*\{/);
    expect(css).toMatch(/\.ribbon-cmd-btn\[[^{]*\{[^}]*min-height:\s*3\.6rem/);
    expect(css).toMatch(/\.ribbon-verbatim-icon\s*\{[^}]*width:\s*1\.75rem/);
    expect(css).toMatch(/\.ribbon-file-search-btn\[[^{]*\{[^}]*border:\s*0/);
    expect(css).not.toMatch(/\.ribbon-file-search \.ribbon-cmd-btn\[[^{]*\{[^}]*min-width:\s*7\.25rem/);
    expect(css).toMatch(/\.ribbon-split-stack\s*\{[^}]*flex-direction:\s*column/);
    expect(css).toMatch(/\.ribbon-pairing-dock\s*\{/);
    expect(css).toMatch(/\.ribbon-flyout\s*\{/);
    expect(css).toMatch(/\.ribbon-verbatim-icon\s*\{/);
    expect(css).toMatch(/\.ribbon-command-menus button\s*\{[^}]*width:\s*auto/);
    expect(css).toMatch(/\.ribbon-command-menus button\s*\{[^}]*min-width:\s*max-content/);
    expect(css).toMatch(/\.ribbon-tabbar\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.ribbon-command-menus\s*\{[^}]*flex:\s*0 1 auto/);
    expect(css).not.toMatch(/#file-stack/);
  });

  it("stacks icon above label on command buttons", () => {
    expect(css).toMatch(/\.ribbon-cmd-btn\[[^{]*\{[^}]*flex-direction:\s*column/);
  });

  it("lays structural styles out as a CardMirror 3×2 labeled grid", () => {
    expect(css).toMatch(/\.ribbon-group-styles \.ribbon-formatting-panel\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/\.ribbon-group-styles \.ribbon-formatting-panel\s*\{[^}]*grid-template-columns:\s*repeat\(3,/);
    expect(css).toMatch(/\.ribbon-group-styles \.ribbon-formatting-panel\s*\{[^}]*grid-auto-flow:\s*column/);
  });

  it("draws every label in the style it applies, gated on the preview setting", () => {
    expect(css).toMatch(/\.formatting-panel-pocket\[[^{]*\{[^}]*border-width:\s*2px/);
    expect(css).toMatch(/\.formatting-panel-hat\s*\{[^}]*underline double/);
    expect(css).toMatch(/\.formatting-panel-block\s*\{[^}]*text-decoration:\s*underline/);
    expect(css).toMatch(/\.formatting-panel-analytic\s*\{[^}]*color:\s*var\(--pmd-color-analytic\)/);
    expect(css).toMatch(/\.formatting-panel-undertag\s*\{[^}]*color:\s*var\(--pmd-color-undertag\)/);
    expect(css).toMatch(/\.pmd-undertag-italic #ribbon[^{]*formatting-panel-undertag[^{]*\{[^}]*font-style:\s*italic/);
    expect(css).toMatch(/\.formatting-panel-cite \.ribbon-btn-label\s*\{[^}]*font-weight:\s*700/);
    expect(css).toMatch(/\.formatting-panel-underline \.ribbon-btn-label\s*\{[^}]*text-decoration:\s*underline/);
    expect(css).toMatch(/\.formatting-panel-emphasis \.ribbon-btn-label\s*\{[^}]*text-decoration:\s*underline/);
    expect(css).toMatch(/\.pmd-emphasis-bold #ribbon[^{]*formatting-panel-emphasis[^{]*ribbon-btn-label[^{]*\{[^}]*font-weight:\s*700/);
    expect(css).toMatch(/\.pmd-emphasis-box #ribbon[^{]*formatting-panel-emphasis\[[^{]*\{[^}]*border-color:/);
  });

  it("keeps the pressed state visible on the style buttons", () => {
    expect(css).toMatch(/\.ribbon-cmd-btn\[aria-pressed="true"\][^{]*\{[^}]*background:/);
  });

  it("keeps narrow embeds scrolling the whole strip", () => {
    expect(containment).toMatch(/\.dec-cardmirror-embed \.ribbon-strip\s*\{[^}]*overflow-x:\s*auto/);
    expect(containment).toMatch(/\.ribbon-center\s*\{[^}]*flex:\s*0 1 auto/);
  });

  it("paints ribbon chrome from the plain shadcn theme, with no Word-style effects", () => {
    // Ribbon on the theme's card surface, nav sidebar on its sidebar palette.
    expect(css).toMatch(/--dec-chrome-bg:\s*var\(--card, var\(--background\)\)/);
    expect(css).toMatch(/\.pmd-nav-panel\s*\{[^}]*--pmd-c-bg:\s*var\(--sidebar, var\(--background\)\)/);
    expect(css).toMatch(/\.pmd-nav-panel\s*\{[^}]*--pmd-c-hover:\s*var\(--sidebar-accent/);
    expect(css).toMatch(/--dec-chrome-border:\s*var\(--border\)/);
    // No coloured Word File tab, underlined tabs, or tinted tab band.
    expect(css).not.toMatch(/\.dec-menubar-file[^{]*\{[^}]*background:\s*var\(--primary\)/);
    expect(css).not.toMatch(/border-bottom-color:\s*var\(--primary\)/);
    expect(css).toMatch(/\.ribbon-tabs\s*\{[^}]*background:\s*var\(--muted\)/);
    expect(css).toMatch(/\.ribbon-tabs\s*\{[^}]*flex:\s*0 0 auto/);
    expect(css).toMatch(/\.ribbon-tabs\s*\{[^}]*min-width:\s*max-content/);
    expect(css).toMatch(/\.ribbon-cmd-btn[^{]*:hover[^{]*\{[^}]*background:\s*var\(--accent\)/);
    expect(css).not.toMatch(/#2b579a/);
    expect(css).not.toMatch(/#f3f3f3/);
    expect(css).not.toMatch(/#d0d0d0/);
    const engine = readFileSync(resolve(import.meta.dirname, "../src/editor/style.css"), "utf8");
    expect(engine).toMatch(/--pmd-c-accent:\s*var\(--primary\)/);
    expect(engine).toMatch(/--pmd-c-hover:\s*var\(--accent\)/);
    expect(engine).not.toMatch(/--pmd-c-accent:\s*#2563eb/);
  });
});

describe("menu bar categories", () => {
  it("places every ribbon group in exactly one dropdown", () => {
    const placed = MENU_BAR_CATEGORIES.flatMap((c) => c.groupTitles);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed, ...HIDDEN_GROUP_TITLES].sort()).toEqual(RIBBON_GROUPS.map((g) => g.title).sort());
  });

  it("keeps the timer and the Insert menu off the toolbar", () => {
    expect(HIDDEN_GROUP_TITLES).toEqual(["Timer"]);
    expect(MENU_BAR_CATEGORIES.map((c) => c.title)).not.toContain("Insert");
    expect(MENU_BAR_CATEGORIES.find((c) => c.title === "Tools")?.groupTitles).toContain("Table");
  });

  it("gives every category a unique title and something to list", () => {
    const titles = MENU_BAR_CATEGORIES.map((c) => c.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const c of MENU_BAR_CATEGORIES) {
      expect(c.groupTitles.length > 0 || c.includesPluginCommands, c.title).toBeTruthy();
    }
  });

  it("shows the everyday menus and hides Plugins until a plugin registers", () => {
    const shown = MENU_BAR_CATEGORIES.filter(isMenuBarCategoryPopulated).map((c) => c.title);
    expect(shown).toEqual(expect.arrayContaining(["File", "Card", "Edit", "Format", "View"]));
    expect(shown).not.toContain("Plugins");
    expect(shown).not.toContain("Workspace");
  });
});

describe("Main group and removed Chrome group", () => {
  it("drops Round Mode and Keyboard shortcuts but keeps the hidden settings button", () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    expect(host.querySelector("#reference-btn")).toBeNull();
    expect(host.querySelector(".ribbon-right-grid")).toBeNull();
    expect(host.querySelector('[aria-label="Chrome"]')).toBeNull();
    const settings = host.querySelector<HTMLElement>("#settings-btn");
    expect(settings).not.toBeNull();
    expect(settings!.closest("[hidden]")).not.toBeNull();
  });

  it("keeps every Main menu reachable after the chevrons are hidden", () => {
    const host = document.createElement("div");
    host.innerHTML = RIBBON_HTML;
    const main = host.querySelector<HTMLElement>('.ribbon-group-home-main')!;
    const stacks = [...main.querySelectorAll<HTMLElement>(".ribbon-split-stack")];
    expect(stacks.length).toBeGreaterThan(0);
    for (const stack of stacks) {
      const trigger = stack.querySelector<HTMLElement>(":scope > .ribbon-split > .ribbon-flyout-trigger");
      const menuId = trigger?.getAttribute("data-ribbon-flyout");
      expect(menuId && host.querySelector(`#${menuId}`), stack.innerHTML.slice(0, 60)).toBeTruthy();
    }
  });
});
