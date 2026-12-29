// @vitest-environment jsdom
/**
 * Exhaustive MenuBar coverage: every populated category opens with its
 * ribbon-group sections, every available command in those sections runs
 * through `runRibbon`, and Plugins / Read aloud / empty-host gates behave.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MenuBar } from "../src/react/MenuBar";
import { HIDDEN_GROUP_TITLES, MENU_BAR_CATEGORIES, isMenuBarCategoryPopulated } from "../src/react/menu-bar-categories";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups";
import { isRibbonCommandAvailable } from "../src/editor/ribbon-availability";
import { commandLabelFor } from "../src/editor/ribbon-commands";
import {
  installPluginRegistry,
  registerPluginDefinition,
  resetPluginRegistryForTests,
} from "../src/editor/plugin-registry";
import { cleanup, click, flush, installDomShims, mount, pointerDown, waitFor } from "./cov-react-dom";

const engine = vi.hoisted(() => ({ runRibbon: vi.fn() }));
const reader = vi.hoisted(() => ({ reading: false, toggle: vi.fn() }));

vi.mock("../src/editor/index.js", () => engine);
vi.mock("../src/editor/card-hover-actions.js", () => ({
  READ_DOCUMENT_CHANGE_EVENT: "pmd-read-document-change",
  isReadingDocumentAloud: () => reader.reading,
  toggleReadDocumentAloud: reader.toggle,
}));

const triggers = () =>
  [...document.querySelectorAll<HTMLElement>('[aria-label="Editor commands"] [role=menuitem]')];
const trigger = (title: string) => {
  const el = triggers().find((t) => t.textContent === title);
  if (!el) throw new Error(`Menu trigger "${title}" not found; have: ${triggers().map((t) => t.textContent).join(", ")}`);
  return el;
};
const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role=menuitem]")];
const menuText = () => document.querySelector("[role=menu]")?.textContent ?? "";

async function closeMenus(): Promise<void> {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await flush(2);
}

async function openMenu(title: string): Promise<void> {
  // Close any open Radix menu first — switching triggers in jsdom can leave
  // the previous content mounted with "Loading…" and stall waitFor.
  await closeMenus();
  pointerDown(trigger(title));
  await flush();
  await waitFor(() => !menuText().includes("Loading…") && menuItems().length > 0, 10_000);
}

function availableCommandsFor(groupTitle: string): string[] {
  const group = RIBBON_GROUPS.find((g) => g.title === groupTitle);
  return (group?.commands ?? []).filter((id) => isRibbonCommandAvailable(id));
}

function populatedCategories() {
  return MENU_BAR_CATEGORIES.filter(isMenuBarCategoryPopulated);
}

beforeEach(() => {
  installDomShims();
  engine.runRibbon.mockReset();
  reader.toggle.mockReset();
  reader.reading = false;
  resetPluginRegistryForTests();
});
afterEach(() => {
  cleanup();
  resetPluginRegistryForTests();
  document.querySelectorAll(".pmd-pill-tray, .pmd-doc-menu").forEach((el) => el.remove());
});

describe("MenuBar every category", () => {
  it("lists every populated category trigger in MENU_BAR_CATEGORIES order", async () => {
    mount(<MenuBar />);
    await flush();
    const expected = populatedCategories().map((c) => c.title);
    expect(triggers().map((t) => t.textContent)).toEqual(expected);
  });

  it(
    "opens each category with its group section titles and available command labels",
    async () => {
      mount(<MenuBar />);
      await flush();

      for (const category of populatedCategories()) {
        await openMenu(category.title);
        const text = menuText();

        if (category.includesReadAloud) {
          expect(text).toContain("Read aloud");
          expect(menuItems().some((el) => el.textContent === "Read whole document aloud")).toBe(true);
        }

        for (const groupTitle of category.groupTitles) {
          const cmds = availableCommandsFor(groupTitle);
          if (cmds.length === 0) continue;
          expect(text, `${category.title} → ${groupTitle}`).toContain(groupTitle);
          for (const id of cmds) {
            const label = commandLabelFor(id);
            expect(
              menuItems().some((el) => el.textContent?.startsWith(label)),
              `${category.title} / ${groupTitle} / ${id} (${label})`,
            ).toBe(true);
          }
        }
      }
    },
    60_000,
  );

  it(
    "runs every available ribbon command from the menu bar",
    async () => {
      mount(<MenuBar />);
      await flush();

      const seen = new Set<string>();
      for (const category of populatedCategories()) {
        for (const groupTitle of category.groupTitles) {
          for (const id of availableCommandsFor(groupTitle)) {
            engine.runRibbon.mockClear();
            await openMenu(category.title);
            const label = commandLabelFor(id);
            const item = menuItems().find((el) => el.textContent?.startsWith(label));
            expect(item, `${category.title}: ${id}`).toBeTruthy();
            click(item!);
            await flush();
            expect(engine.runRibbon).toHaveBeenCalledWith(id);
            seen.add(id);
          }
        }
      }

      const allAvailable = new Set(
        RIBBON_GROUPS.filter((g) => !HIDDEN_GROUP_TITLES.includes(g.title))
          .flatMap((g) => g.commands)
          .filter((id) => isRibbonCommandAvailable(id)),
      );
      expect([...allAvailable].sort()).toEqual([...seen].sort());
    },
    180_000,
  );
});

describe("MenuBar Plugins category", () => {
  it("stays off the bar until a plugin registers a command", async () => {
    mount(<MenuBar />);
    await flush();
    expect(triggers().map((t) => t.textContent)).not.toContain("Plugins");
  });

  it("lists registered plugin commands and runs them", async () => {
    installPluginRegistry(() => ({}) as never);
    const registered = registerPluginDefinition({
      id: "demo",
      name: "Demo Plugin",
      apiVersion: 1,
      commands: [{ id: "demo.hello", label: "Say hello", run: () => undefined }],
    });
    expect(registered).toEqual({ ok: true });

    mount(<MenuBar />);
    await flush();
    // Availability is recomputed on pointer/focus of the bar.
    const bar = document.querySelector<HTMLElement>('[aria-label="Editor commands"]')!;
    bar.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await flush();

    expect(triggers().map((t) => t.textContent)).toContain("Plugins");
    await openMenu("Plugins");
    expect(menuText()).toContain("Demo Plugin");
    const item = menuItems().find((el) => el.textContent?.startsWith("Say hello"));
    expect(item).toBeTruthy();
    click(item!);
    await flush();
    expect(engine.runRibbon).toHaveBeenCalledWith("demo.hello");
  });
});

describe("MenuBar Format and Insert reach strip-removed commands", () => {
  it("exposes strikethrough / superscript / subscript from Format", async () => {
    mount(<MenuBar />);
    await flush();
    await openMenu("Format");
    for (const id of ["toggleStrikethrough", "toggleSuperscript", "toggleSubscript"] as const) {
      if (!isRibbonCommandAvailable(id)) continue;
      expect(menuItems().some((el) => el.textContent?.startsWith(commandLabelFor(id)))).toBe(true);
    }
  });

  it(
    "exposes table and image commands from Tools / Edit",
    async () => {
      mount(<MenuBar />);
      await flush();
      await openMenu("Tools");
      expect(menuItems().some((el) => el.textContent?.startsWith(commandLabelFor("insertTable")))).toBe(true);

      await openMenu("Edit");
      expect(menuItems().some((el) => el.textContent?.startsWith(commandLabelFor("insertImage")))).toBe(true);
    },
    30_000,
  );
});
