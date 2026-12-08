/**
 * The editor's command chrome: upstream Debate Editor's toolbar as ONE
 * scrolling strip (not paged into tabs) laid out as one compact row of
 * controls, with the dropdown menu bar's categories above it covering
 * every command group.
 *
 * The `RIBBON_GROUPS` exhaustiveness guard is asserted at module load by
 * `menu-bar-categories.ts` itself; importing the module here exercises it.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MENU_BAR_CATEGORIES, isMenuBarCategoryPopulated } from "../src/react/menu-bar-categories.js";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups.js";

function ribbon(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  return host;
}

describe("toolbar strip", () => {
  it("is one horizontally scrolling strip with no tab row", () => {
    const host = ribbon();
    expect(host.querySelector("[role='tablist']")).toBeNull();
    expect(host.querySelector("#ribbon-tabs")).toBeNull();
    const header = host.querySelector("#ribbon");
    // The header's only child is the strip; every panel lives inside it.
    expect([...(header?.children ?? [])].map((el) => el.id)).toEqual(["ribbon-strip"]);
  });

  it("keeps upstream's panels in the strip", () => {
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of [
      "undo-redo-stack",
      "file-stack",
      "speech-stack",
      "quickcards-stack",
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

  it("leaves out the Table / image / superscript / subscript / strikethrough group", () => {
    // Removed on purpose; the commands stay reachable from the Insert and
    // Format menus in the menu bar.
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const id of ["format-menu-panel", "table-menu-btn", "insert-image-btn", "superscript-btn", "subscript-btn", "strikethrough-btn"]) {
      expect(strip.querySelector(`#${id}`), `#${id} should not be in the strip`).toBeNull();
    }
  });
});

describe("one-row toolbar", () => {
  const left = () => ribbon().querySelector<HTMLElement>("#ribbon-strip > .ribbon-left")!;

  it("packs every panel into one .ribbon-left row beside the doc-name chip", () => {
    const host = ribbon();
    const strip = host.querySelector("#ribbon-strip")!;
    expect(strip.querySelectorAll(":scope > .ribbon-rows")).toHaveLength(0);
    expect(strip.querySelectorAll(":scope > .ribbon-row")).toHaveLength(0);
    expect(strip.querySelector(":scope > .ribbon-left")).not.toBeNull();
    expect(strip.querySelector(":scope > #timer-panel")).not.toBeNull();
    expect(strip.querySelector(":scope > .ribbon-center #doc-name-chip")).not.toBeNull();
  });

  it("keeps every toolbar control inside the one row", () => {
    const host = ribbon();
    const all = [...host.querySelectorAll("#ribbon button, #ribbon input")].filter((el) => el.id);
    const inLeft = [...left().querySelectorAll("button, input")].filter((el) => el.id);
    const outside = all.filter((el) => !el.closest(".ribbon-left") && el.closest("#timer-panel") === null);
    expect(outside.map((el) => el.id)).toEqual([]);
    expect(new Set(inLeft.map((el) => el.id)).size).toBe(inLeft.length);
    expect(inLeft.length).toBe(all.length);
  });

  it("keeps logical groups whole on the one row in left-to-right order", () => {
    const ids = [...left().children].map((el) => el.id || el.className);
    expect(ids).toEqual([
      "formatting-panel",
      "cite-panel",
      "undo-redo-stack",
      "file-stack",
      "speech-stack",
      "quickcards-stack",
      "color-panel",
      "doc-menu-panel",
      "numbering-panel",
      "doc-ops-panel",
      "view-ops-panel",
      "comments-ops-panel",
      "custom-ribbon-panel",
      expect.stringContaining("ribbon-right"),
    ]);
    expect(left().querySelector(".ribbon-right #timer-toggle-btn")).not.toBeNull();
  });

  it("puts download/file controls on the same row as Doc/Card and colour tools", () => {
    const row = left();
    expect(row.querySelector("#export-btn")).not.toBeNull();
    expect(row.querySelector("#doc-menu-btn")).not.toBeNull();
    expect(row.querySelector("#card-menu-btn")).not.toBeNull();
    expect(row.querySelector("#fontcolor-btn")).not.toBeNull();
    expect(row.querySelector("#num-role-btn")).not.toBeNull();
    expect(row.querySelector("#read-mode-btn")).not.toBeNull();
    expect(row.querySelector("#comments-toggle-btn")).not.toBeNull();
  });
});

describe("style section", () => {
  const left = () => ribbon().querySelector(".ribbon-left")!;
  const ids = (panel: string) =>
    [...left().querySelectorAll(`#${panel} button`)].map((b) => `${b.id}:${b.textContent}`);

  it("lists the structural styles in DOM order on the one row", () => {
    expect(ids("formatting-panel")).toEqual([
      "style-pocket-btn:Pocket",
      "style-tag-btn:Tag",
      "style-hat-btn:Hat",
      "style-block-btn:Block",
      "style-analytic-btn:Analytic",
      "style-undertag-btn:Undertag",
    ]);
  });

  it("lists the inline marks in DOM order on the one row", () => {
    expect(ids("cite-panel")).toEqual([
      "cite-btn:Cite",
      "underline-btn:Underline",
      "emphasis-btn:Emphasis",
      "normal-btn:Clear",
    ]);
  });

  it("keeps the engine's per-style classes the previews hang off", () => {
    for (const style of ["pocket", "tag", "hat", "block", "analytic", "undertag", "cite", "underline", "emphasis", "normal"]) {
      expect(left().querySelector(`.formatting-panel-btn.formatting-panel-${style}`), style).not.toBeNull();
    }
  });

  it("sizes each style label as a compact row-high button", () => {
    for (const b of left().querySelectorAll<HTMLButtonElement>(".formatting-panel-btn")) {
      const classes = b.className.split(/\s+/);
      expect(classes, `#${b.id}`).toEqual(expect.arrayContaining(["h-7"]));
      expect(classes, `#${b.id}`).not.toContain("h-full");
      expect(classes, `#${b.id}`).not.toContain("w-full");
    }
  });
});

describe("compact buttons", () => {
  it("drops the 2rem shadcn sizes for 1.75rem controls", () => {
    const strip = ribbon().querySelector("#ribbon-strip")!;
    for (const b of strip.querySelectorAll<HTMLButtonElement>("button")) {
      const classes = b.className.split(/\s+/);
      expect(classes, `#${b.id}`).not.toContain("size-8");
      expect(classes, `#${b.id}`).not.toContain("h-8");
      expect(
        classes.some((c) => ["h-7", "h-full", "size-7"].includes(c)),
        `#${b.id} height`,
      ).toBe(true);
    }
  });

  it("keeps icon buttons square at the compact size", () => {
    const host = ribbon();
    for (const id of ["undo-btn", "open-btn", "qc-search-btn", "comments-add-btn", "reference-btn"]) {
      const classes = host.querySelector(`#${id}`)!.className.split(/\s+/);
      expect(classes, id).toContain("size-7");
    }
  });
});

describe("one-row toolbar stylesheet", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../overlay/editor/ribbon-shadcn.css"), "utf8");
  const containment = readFileSync(resolve(import.meta.dirname, "../overlay/editor/embed-containment.css"), "utf8");

  it("sizes the ribbon for one 1.75rem row plus padding and the overflow scrollbar", () => {
    expect(css).toMatch(/--ribbon-height:\s*2\.75rem/);
    expect(css).not.toMatch(/--ribbon-height:\s*4\.5rem/);
  });

  it("packs .ribbon-left and keeps the doc-name chip from soaking leftover width", () => {
    expect(css).toMatch(/\.ribbon-left\s*\{[^}]*flex:\s*0 1 auto/);
    expect(css).toMatch(/\.ribbon-left\s*\{[^}]*width:\s*max-content/);
    expect(css).toMatch(/\.ribbon-left\s*\{[^}]*justify-content:\s*flex-start/);
    expect(css).toMatch(/\.ribbon-center\s*\{[^}]*flex:\s*0 1 auto/);
    expect(css).toMatch(/\.ribbon-strip\s*\{[^}]*padding-inline:\s*1rem/);
    expect(containment).toMatch(/\.ribbon-center\s*\{[^}]*flex:\s*0 1 auto/);
  });

  it("lays style and cite panels out as single-row icon grids", () => {
    const generic = /:is\(([^)]*)\)\s*\{[^}]*grid-auto-columns:\s*max-content/.exec(css);
    expect(generic?.[1]).toBeDefined();
    expect(generic![1]).toContain("ribbon-formatting-panel");
    expect(generic![1]).toContain("ribbon-cite-panel");
    expect(css).not.toMatch(/grid-template-rows:\s*repeat\(2,/);
    expect(css).not.toMatch(/\.ribbon-format-section/);
    expect(css).not.toMatch(/\.ribbon-rows\b/);
    expect(css).not.toMatch(/\.ribbon-row\b/);
  });

  it("keeps a thin divider before Cite without stacked gutters", () => {
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*padding-left:\s*0\.25rem/);
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*margin-left:\s*0/);
  });

  it("draws every label in the style it applies, gated on the preview setting", () => {
    const rule = (style: string, panel: string) =>
      new RegExp(`\\.${panel}\\.style-preview \\.formatting-panel-${style}\\[[^{]*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule("pocket", "ribbon-formatting-panel")).toMatch(/border-width:\s*2px/);
    expect(rule("hat", "ribbon-formatting-panel")).toMatch(/underline double/);
    expect(rule("block", "ribbon-formatting-panel")).toMatch(/text-decoration:\s*underline/);
    expect(rule("analytic", "ribbon-formatting-panel")).toMatch(/color:\s*var\(--pmd-color-analytic\)/);
    expect(rule("undertag", "ribbon-formatting-panel")).toMatch(/color:\s*var\(--pmd-color-undertag\)/);
    expect(css).toMatch(/\.pmd-undertag-italic #ribbon[^{]*formatting-panel-undertag[^{]*\{[^}]*font-style:\s*italic/);
    expect(rule("cite", "ribbon-cite-panel")).toMatch(/font-weight:\s*700/);
    expect(rule("underline", "ribbon-cite-panel")).toMatch(/text-decoration:\s*underline/);
    expect(rule("emphasis", "ribbon-cite-panel")).toMatch(/text-decoration:\s*underline/);
    expect(css).toMatch(/\.pmd-emphasis-bold #ribbon[^{]*formatting-panel-emphasis[^{]*\{[^}]*font-weight:\s*700/);
    expect(css).toMatch(/\.pmd-emphasis-box #ribbon[^{]*formatting-panel-emphasis[^{]*\{[^}]*border-color:/);
    expect(rule("normal", "ribbon-cite-panel")).toBe("");
  });

  it("keeps the pressed state visible on the style buttons", () => {
    expect(css).toMatch(/\.formatting-panel-btn\[aria-pressed="true"\][^{]*\{[^}]*background:/);
  });

  it("has no stacked-row ribbon layout rules", () => {
    for (const sheet of [css, containment]) {
      expect(sheet).not.toMatch(/\.ribbon-rows\b/);
      expect(sheet).not.toMatch(/\.ribbon-row-1\b/);
      expect(sheet).not.toMatch(/\.ribbon-row-2\b/);
    }
  });

  it("keeps narrow embeds scrolling the whole strip", () => {
    expect(containment).toMatch(/\.dec-cardmirror-embed \.ribbon-strip\s*\{[^}]*overflow-x:\s*auto/);
  });
});

describe("menu bar categories", () => {
  it("places every ribbon group in exactly one dropdown", () => {
    const placed = MENU_BAR_CATEGORIES.flatMap((c) => c.groupTitles);
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual(RIBBON_GROUPS.map((g) => g.title).sort());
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
