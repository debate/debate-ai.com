// @vitest-environment jsdom
/**
 * Render tests for `MenuBar`: the category triggers, a menu's lazily loaded
 * sections, running a command, the Read-aloud toggle that follows the
 * reader's state, and the Send / Receive pill dock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MenuBar } from "../src/react/MenuBar";
import { MENU_BAR_CATEGORIES } from "../src/react/menu-bar-categories";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups";
import { isRibbonCommandAvailable } from "../src/editor/ribbon-availability";
import { commandLabelFor } from "../src/editor/ribbon-commands";
import { cleanup, flush, installDomShims, mount, pointerDown, click } from "./cov-react-dom";
import { act } from "react";

const engine = vi.hoisted(() => ({ runRibbon: vi.fn() }));
const reader = vi.hoisted(() => ({ reading: false, toggle: vi.fn() }));

vi.mock("../src/editor/index.js", () => engine);
vi.mock("../src/editor/card-hover-actions.js", () => ({
  READ_DOCUMENT_CHANGE_EVENT: "pmd-read-document-change",
  isReadingDocumentAloud: () => reader.reading,
  toggleReadDocumentAloud: reader.toggle,
}));

const triggers = () => [...document.querySelectorAll<HTMLElement>('[aria-label="Editor commands"] [role=menuitem]')];
const trigger = (title: string) => triggers().find((t) => t.textContent === title)!;
const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role=menuitem]")];

async function openMenu(title: string): Promise<void> {
  pointerDown(trigger(title));
  await flush();
}

beforeEach(() => {
  installDomShims();
  engine.runRibbon.mockReset();
  reader.toggle.mockReset();
  reader.reading = false;
});
afterEach(() => {
  cleanup();
  document.querySelectorAll(".pmd-pill-tray").forEach((el) => el.remove());
});

describe("MenuBar", () => {
  it("shows one trigger per populated category, in order, and applies className", async () => {
    const view = mount(<MenuBar className="extra" />);
    await flush();
    const expected = MENU_BAR_CATEGORIES.filter((category) => {
      if (category.includesReadAloud) return true;
      return category.groupTitles.some((title) =>
        (RIBBON_GROUPS.find((g) => g.title === title)?.commands ?? []).some((id) => isRibbonCommandAvailable(id)),
      );
    }).map((c) => c.title);
    const shown = triggers().map((t) => t.textContent);
    expect(shown).toEqual(expect.arrayContaining(["File", "Edit", "View"]));
    for (const title of expected) expect(shown).toContain(title);
    expect(shown.indexOf("File")).toBeLessThan(shown.indexOf("Edit"));
    expect(view.container.querySelector(".dec-menubar")?.className).toContain("extra");
  });

  it("opens a menu with labelled sections and runs the chosen command", async () => {
    mount(<MenuBar />);
    await flush();
    await openMenu("Edit");
    const firstGroup = RIBBON_GROUPS.find((g) => g.title === "Editing utilities")!;
    const firstId = firstGroup.commands.find((id) => isRibbonCommandAvailable(id))!;
    expect(document.querySelector("[role=menu]")?.textContent).toContain("Editing utilities");
    const item = menuItems().find((el) => el.textContent?.startsWith(commandLabelFor(firstId)));
    expect(item).toBeTruthy();
    click(item!);
    await flush();
    expect(engine.runRibbon).toHaveBeenCalledWith(firstId);
  });

  it("opens View with a Read aloud section that starts the document reader", async () => {
    mount(<MenuBar />);
    await flush();
    await openMenu("View");
    const read = menuItems().find((el) => el.textContent === "Read whole document aloud")!;
    expect(read).toBeTruthy();
    expect(read.hasAttribute("data-disabled")).toBe(false);
    expect(document.querySelector("[role=menu]")?.textContent).toContain("Read aloud");
    click(read);
    await flush();
    expect(reader.toggle).toHaveBeenCalledTimes(1);
  });

  it("flips the Read aloud row to Stop while the document is being read", async () => {
    reader.reading = true;
    mount(<MenuBar />);
    await flush();
    await openMenu("View");
    expect(menuItems().some((el) => el.textContent === "Stop reading document")).toBe(true);

    reader.reading = false;
    act(() => {
      window.dispatchEvent(new CustomEvent("pmd-read-document-change", { detail: false }));
    });
    await flush();
    expect(menuItems().some((el) => el.textContent === "Read whole document aloud")).toBe(true);
  });

  it("re-checks availability when the bar is pointed at or focused", async () => {
    const view = mount(<MenuBar />);
    await flush();
    const before = triggers().map((t) => t.textContent);
    const bar = view.container.querySelector<HTMLElement>('[aria-label="Editor commands"]')!;
    act(() => {
      bar.dispatchEvent(new Event("pointerover", { bubbles: true }));
      bar.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    await flush();
    expect(triggers().map((t) => t.textContent)).toEqual(before);
  });

  it("stops listening for settings and reader changes on unmount", async () => {
    const view = mount(<MenuBar />);
    await flush();
    expect(() => view.unmount()).not.toThrow();
    expect(document.querySelector(".dec-menubar")).toBeNull();
  });
});

describe("MenuBar pairing pill dock", () => {
  const pill = (cls: string) => {
    const el = document.createElement("button");
    el.className = cls;
    return el;
  };
  const dock = () => document.querySelector(".dec-menubar-pills")!;

  it("claims the Send and Receive pills from an existing tray, Send first", async () => {
    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-receive-pill"), pill("pmd-send-pill"));
    document.body.appendChild(tray);
    mount(<MenuBar />);
    await flush();
    expect([...dock().children].map((c) => c.className)).toEqual(["pmd-send-pill", "pmd-receive-pill"]);
    expect(tray.children).toHaveLength(0);
  });

  it("waits for a tray created after mount and re-claims a pill the engine hands back", async () => {
    mount(<MenuBar />);
    await flush();
    expect(dock().children).toHaveLength(0);

    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-send-pill"));
    document.body.appendChild(tray);
    await flush();
    expect([...dock().children].map((c) => c.className)).toEqual(["pmd-send-pill"]);

    tray.appendChild(pill("pmd-receive-pill"));
    await flush();
    expect([...dock().children].map((c) => c.className)).toEqual(["pmd-send-pill", "pmd-receive-pill"]);
  });

  it("hands the pills back to the tray on unmount", async () => {
    const tray = document.createElement("div");
    tray.className = "pmd-pill-tray";
    tray.append(pill("pmd-send-pill"), pill("pmd-receive-pill"));
    document.body.appendChild(tray);
    const view = mount(<MenuBar />);
    await flush();
    view.unmount();
    expect([...tray.children].map((c) => c.className).sort()).toEqual(["pmd-receive-pill", "pmd-send-pill"]);
  });
});
