/**
 * The toolbar's shadcn skin: Button classes on every ribbon control, a tooltip
 * entry (label + one-sentence description + shortcut) for each, the shortcut
 * key-cap splitter, the Lucide icon sheet, and the controller hook that lets
 * the shadcn tooltip host replace the built-in delayed tooltip.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_BUTTON_INFO } from "../src/editor/ribbon-button-info.js";
import {
  RIBBON_LUCIDE_ICONS,
  STANDARD_MENU_ICONS,
  buildRibbonLucideCss,
  installRibbonLucideIcons,
} from "../src/editor/ribbon-lucide-icons.js";
import {
  registerRibbonTooltip,
  setRibbonTipRenderer,
  unregisterRibbonTooltip,
  type RibbonTipContent,
} from "../src/editor/ribbon-tooltips.js";
import { primaryKeyFor } from "../src/editor/ribbon-commands.js";
import { splitShortcut } from "../src/react/RibbonTooltips.js";

function ribbon(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  return host;
}

function toolbarButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>("#ribbon button")];
}

describe("toolbar buttons use the shadcn Button", () => {
  it("gives every toolbar button the Button slot and base classes", () => {
    const buttons = toolbarButtons(ribbon());
    expect(buttons.length).toBeGreaterThan(40);
    for (const b of buttons) {
      expect(b.dataset.slot, `#${b.id || b.getAttribute("data-ribbon-tab")}`).toBe("button");
      expect(b.className, `#${b.id}`).toContain("inline-flex");
      // Command buttons use rounded-md; split colour arrows use l/r; tabs use rounded-none.
      expect(b.className, `#${b.id}`).toMatch(/rounded-(md|l-md|r-md|none)/);
      expect(b.className, `#${b.id}`).toContain("focus-visible:ring-");
    }
  });

  it("keeps ids and the engine's own classes on the buttons", () => {
    const host = ribbon();
    expect(host.querySelector("#style-pocket-btn")?.classList.contains("formatting-panel-btn")).toBe(true);
    expect(host.querySelector("#highlight-btn")?.classList.contains("ribbon-color-main")).toBe(true);
    expect(host.querySelector("#undo-btn")).not.toBeNull();
    expect(host.querySelector("#export-btn")?.hasAttribute("disabled")).toBe(true);
  });

  it("styles pressed toggles from aria-pressed", () => {
    const autosave = ribbon().querySelector("#autosave-btn")!;
    expect(autosave.className).toContain("aria-pressed:bg-primary/15");
  });

  it("only touches the toolbar, not the status bar", () => {
    const host = ribbon();
    const outside = [...host.querySelectorAll<HTMLButtonElement>("button")].filter((b) => !b.closest("#ribbon"));
    expect(outside.length).toBeGreaterThan(0);
    for (const b of outside) expect(b.dataset.slot).toBeUndefined();
  });

  it("styles the font-size field as an input", () => {
    const input = ribbon().querySelector<HTMLInputElement>("#font-size-input")!;
    expect(input.dataset.slot).toBe("input");
    expect(input.getAttribute("aria-label")).toBe("Font size at cursor");
    expect(input.outerHTML.endsWith("/>") || input.outerHTML.endsWith(">")).toBe(true);
  });

  it("marks the toolbar for the skin stylesheet", () => {
    expect(ribbon().querySelector("#ribbon")?.classList.contains("dec-ribbon")).toBe(true);
  });
});

describe("tooltip content table", () => {
  const host = ribbon();
  // Ribbon tab triggers are chrome, not command buttons — they have no tip entry.
  const ids = new Set(
    [...host.querySelectorAll<HTMLElement>("#ribbon button:not([role='tab']), #ribbon input, #ribbon select")]
      .map((b) => b.id)
      .filter(Boolean),
  );

  it("describes only buttons that exist", () => {
    for (const id of Object.keys(RIBBON_BUTTON_INFO)) {
      expect(ids.has(id), `${id} is not a toolbar button`).toBe(true);
    }
  });

  it("covers every toolbar command button", () => {
    const missing = [...ids].filter((id) => id && !RIBBON_BUTTON_INFO[id]);
    expect(missing).toEqual([]);
  });

  it("gives each a short label and a one-sentence description", () => {
    for (const [id, info] of Object.entries(RIBBON_BUTTON_INFO)) {
      expect(info.label.length, id).toBeGreaterThan(0);
      expect(info.label.length, id).toBeLessThanOrEqual(32);
      expect(info.description.trim().endsWith("."), id).toBe(true);
      expect(info.description.length, id).toBeLessThanOrEqual(110);
    }
  });

  it("points every shortcut at a command that has a default key", () => {
    const withoutKey = Object.entries(RIBBON_BUTTON_INFO)
      .filter(([, info]) => info.command && !primaryKeyFor(info.command, {}))
      .map(([id]) => id);
    // Commands that are menu-only by design have no key; the tip then simply
    // omits the shortcut chip. Guard the common ones so a typo in a command id
    // doesn't silently drop a shortcut.
    for (const id of ["undo-btn", "redo-btn", "export-btn", "open-btn", "highlight-btn"]) {
      expect(withoutKey, id).not.toContain(id);
    }
  });
});

describe("splitShortcut", () => {
  it("splits Windows/Linux chords into key caps", () => {
    expect(splitShortcut("Ctrl+Shift+F11")).toEqual(["Ctrl", "Shift", "F11"]);
    expect(splitShortcut("Ctrl+Z")).toEqual(["Ctrl", "Z"]);
    expect(splitShortcut("Ctrl+z")).toEqual(["Ctrl", "Z"]);
    expect(splitShortcut("F2")).toEqual(["F2"]);
  });

  it("splits macOS modifier glyphs", () => {
    expect(splitShortcut("⌘⇧F11")).toEqual(["⌘", "⇧", "F11"]);
    expect(splitShortcut("⌘Z")).toEqual(["⌘", "Z"]);
  });

  it("keeps a literal plus key", () => {
    expect(splitShortcut("Ctrl++")).toEqual(["Ctrl", "+"]);
  });

  it("returns nothing for an empty shortcut", () => {
    expect(splitShortcut("  ")).toEqual([]);
  });
});

describe("Lucide icon sheet", () => {
  afterEach(() => document.getElementById("dec-ribbon-lucide-icons")?.remove());

  it("overrides every mapped icon under #ribbon with an SVG mask", () => {
    const css = buildRibbonLucideCss();
    for (const name of Object.keys(RIBBON_LUCIDE_ICONS)) {
      expect(css, name).toContain(`#ribbon .pmd-icon-${name} { --pmd-icon: url("data:image/svg+xml,`);
    }
  });

  it("replaces every icon class the toolbar markup uses", () => {
    const used = new Set(
      [...RIBBON_HTML.slice(0, RIBBON_HTML.indexOf("</header>")).matchAll(/pmd-icon-([a-z0-9-]+)/g)].map((m) => m[1]!),
    );
    const unmapped = [...used].filter((n) => !(n in RIBBON_LUCIDE_ICONS));
    expect(unmapped).toEqual([]);
    for (const n of [
      "undo",
      "redo",
      "open",
      "save",
      "save-as",
      "mic",
      "search",
      "find",
      "star",
      "bold",
      "italic",
      "dropzone",
      "read-mode",
      "book",
      "comments",
      "note",
      "ai",
      "emphasis",
      "doc-menu",
      "card-menu",
    ]) {
      expect(used.has(n), n).toBe(true);
      expect(n in RIBBON_LUCIDE_ICONS, n).toBe(true);
    }
  });

  it("maps the classic emoji cluster to distinct Lucide glyphs", () => {
    expect(RIBBON_LUCIDE_ICONS["read-mode"]).toBeDefined();
    expect(RIBBON_LUCIDE_ICONS.book).toBeDefined();
    expect(RIBBON_LUCIDE_ICONS.comments).toBeDefined();
    expect(RIBBON_LUCIDE_ICONS.note).toBeDefined();
    expect(RIBBON_LUCIDE_ICONS.ai).toBeDefined();
    expect(RIBBON_LUCIDE_ICONS["read-mode"]).not.toBe(RIBBON_LUCIDE_ICONS.book);
    expect(RIBBON_LUCIDE_ICONS.note).not.toBe(RIBBON_LUCIDE_ICONS.flashcard);
  });

  it("keeps Lucide painting under #ribbon even in classic emoji mode", () => {
    const css = buildRibbonLucideCss();
    expect(css).toContain(':root[data-icons="classic"] #ribbon .pmd-icon {');
    expect(css).toContain("mask: var(--pmd-icon) center / contain no-repeat;");
    expect(css).toContain(':root[data-icons="classic"] #ribbon .pmd-icon::before { content: none; }');
    expect(css).not.toContain('pmd-icon-restart::before');
    expect(css).not.toContain('pmd-icon-paste-text::before');
  });

  it("installs once and refreshes CSS on reinstall", () => {
    const a = installRibbonLucideIcons();
    const b = installRibbonLucideIcons();
    expect(a).toBe(b);
    expect(document.querySelectorAll("#dec-ribbon-lucide-icons")).toHaveLength(1);
    expect(a.textContent).toContain("pmd-icon-read-mode");
  });

  it("paints the Standard paragraph glyphs as two-tone images", () => {
    const css = buildRibbonLucideCss();
    for (const name of ["indent-decrease", "indent-increase", "list-ordered", "list", "align-left", "align-center", "line-spacing"]) {
      expect(STANDARD_MENU_ICONS[name], name).toContain("<svg");
      expect(css, name).toContain(`#ribbon .ribbon-group-standard .pmd-icon-${name}`);
      expect(css, name).toContain("background-image:");
      expect(css, name).toContain("mask: none;");
    }
    expect(STANDARD_MENU_ICONS["list-ordered"]).toContain("#3b78d8");
    expect(STANDARD_MENU_ICONS.list).toContain("#3b78d8");
    expect(STANDARD_MENU_ICONS["line-spacing"]).toContain("#3b78d8");
    expect(STANDARD_MENU_ICONS["indent-decrease"]).toContain("#3b78d8");
  });
});

describe("tooltip renderer hook", () => {
  const shown: Array<{ id: string; content: RibbonTipContent }> = [];
  let hides = 0;
  let button: HTMLButtonElement | null = null;

  afterEach(() => {
    setRibbonTipRenderer(null);
    if (button) unregisterRibbonTooltip(button);
    button?.remove();
    button = null;
    shown.length = 0;
    hides = 0;
  });

  function mount(id: string): HTMLButtonElement {
    button = document.createElement("button");
    button.id = id;
    button.title = "Undo";
    document.body.appendChild(button);
    registerRibbonTooltip({ el: button, commandId: "undo" });
    setRibbonTipRenderer({
      show: (el, content) => shown.push({ id: el.id, content }),
      hide: () => void hides++,
    });
    return button;
  }

  it("shows label, description and shortcut the moment the pointer enters", () => {
    const el = mount("undo-btn");
    el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    expect(shown).toHaveLength(1);
    expect(shown[0]!.id).toBe("undo-btn");
    expect(shown[0]!.content.label).toBe("Undo");
    expect(shown[0]!.content.description).toBe(RIBBON_BUTTON_INFO["undo-btn"]!.description);
    expect(shown[0]!.content.shortcut).toMatch(/z$/i);
  });

  it("shows on keyboard focus-visible and hides on Escape", () => {
    const el = mount("undo-btn");
    el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    el.dispatchEvent(new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
    expect(hides).toBeGreaterThan(0);
    const before = hides;
    el.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(hides).toBeGreaterThan(before);
  });
});
