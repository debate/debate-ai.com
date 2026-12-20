/** @vitest-environment jsdom */
/**
 * @fileoverview The Topic Starters catalogue tree: the menu actions the
 * host can wire (copy, paste, move, rename, camp info), drag-and-drop and the
 * inline rename editor.
 */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { TopicStarterTree, type TopicStarterItem } from "../../src/docs/topic-starters/TopicStarterTree";
import { allByText, bodyText, change, cleanup, click, installDomShims, keyDown, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const ITEMS: TopicStarterItem[] = [
  { id: 1, title: "Energy", content: "", parentId: null, isFolder: true, tags: "[]" },
  { id: 2, title: "Solar", content: "", parentId: 1, isFolder: true, tags: "[]" },
  { id: 3, title: "Spending DA - DDI 2026 RS", content: "x", parentId: 2, isFolder: false, tags: '["da"]', updatedAt: "2026-03-14T00:00:00Z", author: "Ana" },
  { id: 4, title: "Loose", content: "y", parentId: null, isFolder: false, tags: "{}" },
  { id: 5, title: "Orphan", content: "y", parentId: 99, isFolder: false, tags: '[1,"x"]' },
];

const menuItem = (text: string) => {
  const found = allByText(text, "[role=menuitem]")[0];
  if (!found) throw new Error(`No menu item ${text}`);
  return found;
};
const actionsFor = (title: string) => document.querySelector<HTMLElement>(`button[aria-label='Actions for ${title}']`)!;
const rowDiv = (title: string) => allByText(title, "div.group").at(-1)!.querySelector<HTMLElement>("div")!;

function dnd(type: string, data: { id?: number; topicId?: number } = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      getData: (key: string) =>
        key === "text/reason-document-id" && data.id ? String(data.id) : key === "text/topic-starter-id" && data.topicId ? String(data.topicId) : "",
      setData: vi.fn(),
      effectAllowed: "",
    },
  });
  return event;
}

describe("TopicStarterTree menus", () => {
  it("offers the camp's info dialog for a file named after a camp", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onSaveCopy={() => {}} />);
    keyDown(actionsFor("Spending DA - DDI 2026 RS"), "Enter");
    click(menuItem("About DDI"));
    expect(bodyText()).toContain("Dartmouth Debate Institutes (DDI)");
  });

  it("copies a row, and pastes into a folder or beside a file", () => {
    const onCopy = vi.fn();
    const onPaste = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onCopy={onCopy} onPaste={onPaste} clipboardTitle="Old case" />);

    keyDown(actionsFor("Loose"), "Enter");
    click(menuItem("Copy"));
    expect(onCopy).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));

    keyDown(actionsFor("Energy"), "Enter");
    expect(menuItem("Paste").textContent).toContain("Old case");
    click(menuItem("Paste"));
    expect(onPaste).toHaveBeenLastCalledWith(1);

    keyDown(actionsFor("Spending DA - DDI 2026 RS"), "Enter");
    click(menuItem("Paste"));
    expect(onPaste).toHaveBeenLastCalledWith(2);
  });

  it("does not offer Paste with an empty clipboard", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onCopy={() => {}} onPaste={() => {}} clipboardTitle={null} />);
    keyDown(actionsFor("Loose"), "Enter");
    expect(allByText("Paste", "[role=menuitem]")).toHaveLength(0);
  });

  it("moves a row from the Move to submenu, labelling folders by path and disabling no-ops", () => {
    const onMove = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onMove={onMove} />);
    keyDown(actionsFor("Spending DA - DDI 2026 RS"), "Enter");
    keyDown(menuItem("Move to"), "ArrowRight");

    const labels = allByText(/^(Top level|Energy|Energy \/ Solar)$/, "[role=menuitem]").map((el) => el.textContent);
    expect(labels).toEqual(["Top level", "Energy", "Energy / Solar"]);
    expect(menuItem("Energy / Solar").getAttribute("aria-disabled")).toBe("true");
    expect(menuItem("Top level").hasAttribute("data-disabled")).toBe(false);
    click(menuItem("Top level"));
    expect(onMove).toHaveBeenCalledWith(3, null);
  });

  it("will not move a folder into its own subtree", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onMove={() => {}} />);
    keyDown(actionsFor("Energy"), "Enter");
    keyDown(menuItem("Move to"), "ArrowRight");
    expect(menuItem("Energy / Solar").hasAttribute("data-disabled")).toBe(true);
    expect(menuItem("Top level").hasAttribute("data-disabled")).toBe(true);
  });

  it("creates a folder, deletes, and opens a file from the menu", () => {
    const h = { onCreateFolder: vi.fn(), onDelete: vi.fn(), onSelect: vi.fn(), onEditCopy: vi.fn(), onCopyLink: vi.fn(), onSaveCopy: vi.fn() };
    mount(<TopicStarterTree items={ITEMS} {...h} />);
    keyDown(actionsFor("Energy"), "Enter");
    click(menuItem("New folder"));
    expect(h.onCreateFolder).toHaveBeenCalledWith(1);
    keyDown(actionsFor("Energy"), "Enter");
    expect(allByText("Edit a copy", "[role=menuitem]")).toHaveLength(0);
    expect(allByText("Open", "[role=menuitem]")).toHaveLength(0);
    click(menuItem("Save to my files"));
    expect(h.onSaveCopy).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));

    keyDown(actionsFor("Loose"), "Enter");
    click(menuItem("Open"));
    expect(h.onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));
    keyDown(actionsFor("Loose"), "Enter");
    click(menuItem("Edit a copy"));
    expect(h.onEditCopy).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));
    keyDown(actionsFor("Loose"), "Enter");
    click(menuItem("Copy link"));
    expect(h.onCopyLink).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));
  });

  it("shows the publisher and file details when hovering a row's title", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const row = document.querySelector<HTMLButtonElement>("button[title*='Publisher']")!;
    expect(row.title).toContain("Publisher:");
  });
});

describe("TopicStarterTree rename", () => {
  const setup = () => {
    const onRename = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onRename={onRename} />);
    keyDown(actionsFor("Loose"), "Enter");
    click(menuItem("Rename"));
    return { onRename, input: document.querySelector<HTMLInputElement>("input[aria-label='Rename Loose']")! };
  };

  it("commits a changed name on Enter", () => {
    const { onRename, input } = setup();
    expect(input.value).toBe("Loose");
    change(input, "  Renamed ");
    keyDown(input, "Enter");
    expect(onRename).toHaveBeenCalledWith(4, "Renamed");
    expect(document.querySelector("input[aria-label='Rename Loose']")).toBeNull();
  });

  it("commits on blur but ignores an unchanged name", () => {
    const { onRename, input } = setup();
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(onRename).not.toHaveBeenCalled();
    expect(document.querySelector("input[aria-label='Rename Loose']")).toBeNull();
  });

  it("cancels on Escape", () => {
    const { onRename, input } = setup();
    change(input, "Nope");
    keyDown(input, "Escape");
    expect(onRename).not.toHaveBeenCalled();
    expect(bodyText()).toContain("Loose");
  });

  it("renames a folder row in the editor", () => {
    const onRename = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onRename={onRename} />);
    keyDown(actionsFor("Energy"), "Enter");
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Rename Energy']")!;
    change(input, "Power");
    keyDown(input, "Enter");
    expect(onRename).toHaveBeenCalledWith(1, "Power");
  });
});

describe("TopicStarterTree drag and drop", () => {
  it("publishes a dragged file into the folder it is dropped on, and highlights the target", () => {
    const onPublish = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onPublish={onPublish} />);
    const folder = rowDiv("Energy");
    act(() => void folder.dispatchEvent(dnd("dragover")));
    expect(folder.className).toContain("ring-primary");
    act(() => void folder.dispatchEvent(dnd("dragleave")));
    expect(folder.className).not.toContain("ring-primary");
    act(() => void folder.dispatchEvent(dnd("drop", { id: 7 })));
    expect(onPublish).toHaveBeenCalledWith(7, 1);
  });

  it("drops on a file to publish beside it, and on the empty area for the top level", () => {
    const onPublish = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onPublish={onPublish} />);
    act(() => void rowDiv("Spending DA").dispatchEvent(dnd("drop", { id: 8 })));
    expect(onPublish).toHaveBeenLastCalledWith(8, 2);

    const area = document.querySelector<HTMLElement>(".overflow-auto")!;
    act(() => void area.dispatchEvent(dnd("dragover")));
    expect(area.className).toContain("ring-primary");
    act(() => void area.dispatchEvent(dnd("dragleave")));
    expect(area.className).not.toContain("ring-primary");
    act(() => void area.dispatchEvent(dnd("drop", { id: 9 })));
    expect(onPublish).toHaveBeenLastCalledWith(9, null);
  });

  it("moves a dragged catalogue row onto a folder but refuses a move into itself", () => {
    const onMove = vi.fn();
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} onMove={onMove} />);
    act(() => void rowDiv("Energy").dispatchEvent(dnd("drop", { topicId: 4 })));
    expect(onMove).toHaveBeenCalledWith(4, 1);
    act(() => void rowDiv("Solar").dispatchEvent(dnd("drop", { topicId: 1 })));
    act(() => void rowDiv("Energy").dispatchEvent(dnd("drop", { topicId: 777 })));
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("ignores drags over folders when the host accepts no drops", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const folder = rowDiv("Energy");
    const over = dnd("dragover");
    act(() => void folder.dispatchEvent(over));
    expect(over.defaultPrevented).toBe(false);
    const area = document.querySelector<HTMLElement>(".overflow-auto")!;
    const rootOver = dnd("dragover");
    act(() => void area.dispatchEvent(rootOver));
    expect(rootOver.defaultPrevented).toBe(false);
  });

  it("marks a dragged row as copy-only without move support and copy-move with it", () => {
    const view = mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const start = dnd("dragstart");
    act(() => void rowDiv("Loose").dispatchEvent(start));
    expect((start as unknown as { dataTransfer: { effectAllowed: string } }).dataTransfer.effectAllowed).toBe("copy");

    view.rerender(<TopicStarterTree items={ITEMS} onSelect={() => {}} onMove={() => {}} />);
    const start2 = dnd("dragstart");
    act(() => void rowDiv("Loose").dispatchEvent(start2));
    expect((start2 as unknown as { dataTransfer: { effectAllowed: string } }).dataTransfer.effectAllowed).toBe("copyMove");
  });

  it("only opens the context menu on rows that have actions", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => void rowDiv("Loose").dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("TopicStarterTree appearance", () => {
  it("drops folder icons, keeps chevrons and type badges, and nests with a guide", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const tree = document.body;
    expect(tree.querySelector("svg.lucide-folder")).toBeNull();
    expect(tree.querySelector("svg.lucide-chevron-down")).not.toBeNull();
    expect(tree.querySelector("[data-file-type]")).not.toBeNull();
    expect(tree.querySelectorAll("[data-testid=tree-indent-guide]").length).toBeGreaterThan(0);

    const energy = allByText("Energy", "span")[0];
    const solar = allByText("Solar", "span")[0];
    const file = allByText("Loose", "span")[0];
    expect(energy.className).toContain("font-bold");
    expect(energy.className).toContain("small-caps");
    expect(energy.className).toContain("text-[15px]");
    expect(solar.className).toContain("font-bold");
    expect(solar.className).toContain("small-caps");
    expect(solar.className).toContain("text-[13px]");
    expect(file.className).toContain("font-normal");
    expect(file.className).not.toContain("small-caps");

    const nested = allByText("Solar", "button")[0];
    expect(nested.style.paddingLeft).toBe("16px");
  });

  it("hides the guide when a folder is collapsed", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    const before = document.querySelectorAll("[data-testid=tree-indent-guide]").length;
    click(allByText("Energy", "button")[0]);
    expect(document.querySelectorAll("[data-testid=tree-indent-guide]").length).toBeLessThan(before);
    expect(bodyText()).not.toContain("Solar");
  });
});

describe("TopicStarterTree search", () => {
  it("narrows to matching rows while keeping their folders open", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    change(document.querySelector("input[placeholder='Search topic files']")!, "da spending");
    expect(bodyText()).toContain("Spending DA - DDI 2026 RS");
    expect(bodyText()).toContain("Energy");
    expect(bodyText()).not.toContain("Loose");
    expect(bodyText()).not.toContain("Orphan");
  });

  it("shows an orphaned row at the top level and tolerates malformed tags", () => {
    mount(<TopicStarterTree items={ITEMS} onSelect={() => {}} />);
    expect(bodyText()).toContain("Orphan");
    change(document.querySelector("input[placeholder='Search topic files']")!, "x");
    expect(bodyText()).toContain("Orphan");
  });
});
