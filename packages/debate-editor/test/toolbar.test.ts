/**
 * The editor's command chrome: upstream Debate Editor's toolbar as ONE
 * scrolling strip (not paged into tabs) laid out as two balanced rows of
 * compact buttons, with the dropdown menu bar's categories above it covering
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

/** A visible control as the eye counts it: a split button (colour / font-size
 *  main + arrow) is one control, and so is the font-size field with its arrow. */
function controlCount(row: Element): number {
  const buttons = [...row.querySelectorAll<HTMLElement>("button:not([hidden])")];
  const arrows = buttons.filter((b) => b.classList.contains("ribbon-color-arrow")).length;
  return buttons.length - arrows + row.querySelectorAll("input").length;
}

describe("two-row toolbar", () => {
  const rows = () => [...ribbon().querySelectorAll<HTMLElement>("#ribbon-strip > .ribbon-rows > .ribbon-row")];

  it("stacks exactly two rows inside the one scrolling strip", () => {
    const host = ribbon();
    const strip = host.querySelector("#ribbon-strip")!;
    const stacked = strip.querySelectorAll(":scope > .ribbon-rows");
    expect(stacked).toHaveLength(1);
    expect(rows().map((r) => r.classList.contains("ribbon-row-1") || r.classList.contains("ribbon-row-2"))).toEqual([true, true]);
    expect(rows()).toHaveLength(2);
    // The timer panel and doc-name chip stay siblings of the rows, so the rows scroll as a unit.
    expect(strip.querySelector(":scope > #timer-panel")).not.toBeNull();
    expect(strip.querySelector(":scope > .ribbon-center #doc-name-chip")).not.toBeNull();
  });

  it("keeps every toolbar control, each in exactly one row", () => {
    const host = ribbon();
    const all = [...host.querySelectorAll("#ribbon button, #ribbon input")].filter((el) => el.id);
    const inRows = rows().flatMap((r) => [...r.querySelectorAll("button, input")].filter((el) => el.id));
    const inFormat = [...host.querySelectorAll("#ribbon-strip > .ribbon-rows > .ribbon-format-section button")].filter((el) => el.id);
    const placed = [...inRows, ...inFormat];
    const outside = all.filter((el) => !el.closest(".ribbon-row, .ribbon-format-section") && el.closest("#timer-panel") === null);
    expect(outside.map((el) => el.id)).toEqual([]);
    expect(new Set(placed.map((el) => el.id)).size).toBe(placed.length);
    expect(placed.length).toBe(all.length);
  });

  it("keeps logical groups whole: each panel's buttons share one row", () => {
    const [one, two] = rows();
    for (const id of ["undo-redo-stack", "file-stack", "speech-stack", "quickcards-stack", "color-panel"]) {
      expect(one!.querySelector(`#${id}`), `#${id} belongs in row 1`).not.toBeNull();
    }
    for (const id of ["doc-menu-panel", "numbering-panel", "doc-ops-panel", "view-ops-panel", "comments-ops-panel", "custom-ribbon-panel"]) {
      expect(two!.querySelector(`#${id}`), `#${id} belongs in row 2`).not.toBeNull();
    }
    expect(two!.querySelector(".ribbon-right #timer-toggle-btn")).not.toBeNull();
  });

  it("keeps the two icon rows roughly even", () => {
    const [one, two] = rows();
    const a = controlCount(one!);
    const b = controlCount(two!);
    // Colour / font-size on row 1 (beside the spanning style grids) brings
    // the visible-control counts within a few of each other.
    expect(Math.abs(a - b)).toBeLessThanOrEqual(4);
    expect(Math.min(a, b)).toBeGreaterThanOrEqual(14);
  });

  it("puts the style grids in a section beside the rows, not inside either", () => {
    const host = ribbon();
    const section = host.querySelector("#ribbon-strip > .ribbon-rows > .ribbon-format-section")!;
    expect(section).not.toBeNull();
    expect([...section.children].map((el) => el.id)).toEqual(["formatting-panel", "cite-panel"]);
    for (const row of rows()) {
      expect(row.querySelector("#formatting-panel, #cite-panel")).toBeNull();
    }
  });
});

describe("style section", () => {
  const section = () => ribbon().querySelector(".ribbon-format-section")!;
  const ids = (panel: string) =>
    [...section().querySelectorAll(`#${panel} button`)].map((b) => `${b.id}:${b.textContent}`);

  it("deals the structural styles column by column into a 3 x 2 grid", () => {
    // grid-auto-flow: column over 3 columns -> Pk / Ht / An over Tg / Bl / Ut.
    expect(ids("formatting-panel")).toEqual([
      "style-pocket-btn:Pk",
      "style-tag-btn:Tg",
      "style-hat-btn:Ht",
      "style-block-btn:Bl",
      "style-analytic-btn:An",
      "style-undertag-btn:Ut",
    ]);
  });

  it("deals the inline marks column by column into a 2 x 2 grid", () => {
    // Ci / Em over Ul / Cl.
    expect(ids("cite-panel")).toEqual([
      "cite-btn:Ci",
      "underline-btn:Ul",
      "emphasis-btn:Em",
      "normal-btn:Cl",
    ]);
  });

  it("keeps the engine's per-style classes the previews hang off", () => {
    for (const style of ["pocket", "tag", "hat", "block", "analytic", "undertag", "cite", "underline", "emphasis", "normal"]) {
      expect(section().querySelector(`.formatting-panel-btn.formatting-panel-${style}`), style).not.toBeNull();
    }
  });

  it("fills each grid cell with a narrow, row-high button", () => {
    for (const b of section().querySelectorAll<HTMLButtonElement>("button")) {
      const classes = b.className.split(/\s+/);
      expect(classes, `#${b.id}`).toEqual(expect.arrayContaining(["h-full", "w-full", "min-w-0", "px-0.5"]));
      expect(classes, `#${b.id}`).not.toContain("h-7");
      expect(classes, `#${b.id}`).not.toContain("px-1.5");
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

describe("two-row toolbar stylesheet", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../overlay/editor/ribbon-shadcn.css"), "utf8");
  const containment = readFileSync(resolve(import.meta.dirname, "../overlay/editor/embed-containment.css"), "utf8");

  it("sizes the ribbon for two 1.75rem rows plus the overflow scrollbar", () => {
    expect(css).toMatch(/--ribbon-height:\s*4\.5rem/);
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*grid-auto-rows:\s*1\.75rem/);
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*grid-template-columns:\s*max-content minmax\(0,\s*1fr\)/);
  });

  it("grows the rows into leftover strip width while keeping icon groups compact", () => {
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*flex:\s*1 1 auto/);
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*width:\s*100%/);
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*grid-template-columns:\s*max-content minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.ribbon-row\s*\{[^}]*justify-content:\s*flex-start/);
    expect(css).toMatch(/\.ribbon-row\s*\{[^}]*width:\s*100%/);
    expect(css).not.toMatch(/\.ribbon-row\s*\{[^}]*justify-content:\s*space-between/);
    expect(css).toMatch(/\.ribbon-format-section\s*\{[^}]*justify-content:\s*flex-start/);
    expect(css).toMatch(/\.ribbon-center\s*\{[^}]*flex:\s*0 1 auto/);
    expect(css).toMatch(/\.ribbon-strip\s*\{[^}]*padding-inline:\s*1rem/);
    expect(containment).toMatch(/\.ribbon-center\s*\{[^}]*flex:\s*0 1 auto/);
  });

  it("lays the style section out as two grids spanning both rows", () => {
    expect(css).toMatch(/\.ribbon-rows\s*\{[^}]*grid-template-columns:\s*max-content minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.ribbon-format-section\s*\{[^}]*grid-row:\s*1 \/ span 2/);
    expect(css).toMatch(/\.ribbon-format-section\s*\{[^}]*grid-column:\s*1/);
    expect(css).toMatch(/\.ribbon-row\s*\{[^}]*grid-column:\s*2/);
    expect(css).toMatch(/\.ribbon-formatting-panel\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*max-content\)/);
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*max-content\)/);
    expect(css).toMatch(/grid-template-rows:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it("keeps a thin divider between Analytic/Undertag and Cite without stacked gutters", () => {
    expect(css).toMatch(/\.ribbon-format-section\s*\{[^}]*width:\s*max-content/);
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*padding-left:\s*0\.25rem/);
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*margin-left:\s*0/);
    expect(css).toMatch(/\.ribbon-cite-panel\s*\{[^}]*border-left:\s*1px solid/);
  });

  it("keeps the format/mark buttons narrow (two-letter codes, tight padding)", () => {
    expect(css).toMatch(/\.formatting-panel-btn\[[^{]*\{[^}]*min-width:\s*1\.35rem/);
    expect(css).toMatch(/\.formatting-panel-btn\[[^{]*\{[^}]*padding-inline:\s*0\.15rem/);
    expect(css).toMatch(/\.formatting-panel-btn\[[^{]*\{[^}]*font-size:\s*0\.6875rem/);
    expect(css).not.toMatch(/\.formatting-panel-btn\[[^{]*\{[^}]*min-width:\s*3\.75rem/);
  });

  it("no longer flattens the style grids into one row of the generic panel rule", () => {
    const generic = /:is\(([^)]*)\)\s*\{[^}]*grid-auto-columns:\s*max-content/.exec(css);
    expect(generic?.[1]).toBeDefined();
    expect(generic![1]).not.toContain("ribbon-formatting-panel");
    expect(generic![1]).not.toContain("ribbon-cite-panel");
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

  it("has no breakpoint that folds the rows back into one", () => {
    for (const sheet of [css, containment]) {
      expect(sheet).not.toMatch(/@media[^{]*\{[^@]*\.ribbon-rows?\b/);
      expect(sheet).not.toMatch(/\.ribbon-rows\b[^{]*\{[^}]*(display:\s*(contents|flex|block)|grid-auto-flow:\s*column)/);
    }
  });

  it("keeps narrow embeds scrolling the whole strip, rows together", () => {
    expect(containment).toMatch(/\.dec-cardmirror-embed \.ribbon-strip\s*\{[^}]*overflow-x:\s*auto/);
    expect(css).not.toMatch(/\.ribbon-row\s*\{[^}]*overflow/);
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
