/** @vitest-environment jsdom */
/**
 * @fileoverview The My Files tree's drag-and-drop, menu and naming behaviour
 * that a static render cannot reach: dragging rows, drops from the desktop and
 * the topic catalogue, the Sell action and untitled rows.
 */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { FileTree } from "../../src/docs/file-manager/FileTree";
import type { ReasonDocument } from "../../src/docs/types";
import { allByText, bodyText, cleanup, click, installDomShims, keyDown, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const doc = (overrides: Partial<ReasonDocument>): ReasonDocument =>
  ({ id: 1, title: "Doc", content: "", format: "html", parentId: null, isFolder: false, updatedAt: 0, ...overrides }) as ReasonDocument;

const DOCS = [
  doc({ id: 1, title: "Case" }),
  doc({ id: 2, title: "Folder", isFolder: true }),
  doc({ id: 3, title: "", parentId: 2 }),
];

function handlers() {
  return {
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onMove: vi.fn(),
    onUpload: vi.fn(),
    onImportTopic: vi.fn(),
    onSell: vi.fn(),
  };
}

function dnd(type: string, data: { id?: number; topicId?: number; files?: File[] } = {}) {
  const setData = vi.fn();
  const event = new Event(type, { bubbles: true, cancelable: true });
  const dataTransfer = {
    files: data.files ?? [],
    effectAllowed: "",
    setData,
    getData: (key: string) =>
      key === "text/reason-document-id" && data.id ? String(data.id) : key === "text/topic-starter-id" && data.topicId ? String(data.topicId) : "",
  };
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  return { event, dataTransfer, setData };
}

const row = (title: string) => allByText(title, "span.flex-1").at(-1)!.parentElement as HTMLElement;
const menuItem = (text: string) => allByText(text, "[role=menuitem]")[0];

describe("FileTree interactions", () => {
  it("labels an untitled row and its actions button 'Untitled'", () => {
    mount(<FileTree documents={DOCS} activeId={null} {...handlers()} />);
    expect(bodyText()).toContain("Untitled");
    expect(document.querySelector("button[aria-label='Actions for Untitled']")).not.toBeNull();
    expect(row("Untitled").title).toContain("Untitled");
  });

  it("starts a drag by tagging the row's id as a copy-or-move payload", () => {
    mount(<FileTree documents={DOCS} activeId={null} {...handlers()} />);
    const { event, setData, dataTransfer } = dnd("dragstart");
    act(() => void row("Case").dispatchEvent(event));
    expect(setData).toHaveBeenCalledWith("text/reason-document-id", "1");
    expect(dataTransfer.effectAllowed).toBe("copyMove");
  });

  it("highlights a folder under a drag, clears on leave, and ignores files as targets", () => {
    mount(<FileTree documents={DOCS} activeId={null} {...handlers()} />);
    const folder = row("Folder");
    const over = dnd("dragover").event;
    act(() => void folder.dispatchEvent(over));
    expect(over.defaultPrevented).toBe(true);
    expect(folder.className).toContain("ring-primary");
    const enter = dnd("dragenter").event;
    act(() => void folder.dispatchEvent(enter));
    expect(enter.defaultPrevented).toBe(true);
    act(() => void folder.dispatchEvent(dnd("dragleave").event));
    expect(folder.className).not.toContain("ring-primary");

    const file = row("Case");
    const fileEnter = dnd("dragenter").event;
    act(() => void file.dispatchEvent(fileEnter));
    expect(fileEnter.defaultPrevented).toBe(false);
  });

  it("highlights the whole tree while dragging over empty space", () => {
    mount(<FileTree documents={DOCS} activeId={null} {...handlers()} />);
    const tree = document.querySelector<HTMLElement>("[data-testid=file-tree]")!;
    act(() => void tree.dispatchEvent(dnd("dragover").event));
    expect(tree.className).toContain("ring-primary");
    act(() => void tree.dispatchEvent(dnd("dragleave").event));
    expect(tree.className).not.toContain("ring-primary");
  });

  it("saves a copy of a topic starter dropped on a folder, or beside a file", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    act(() => void row("Folder").dispatchEvent(dnd("drop", { topicId: 40 }).event));
    expect(h.onImportTopic).toHaveBeenLastCalledWith(40, 2);
    act(() => void row("Untitled").dispatchEvent(dnd("drop", { topicId: 41 }).event));
    expect(h.onImportTopic).toHaveBeenLastCalledWith(41, 2);
    act(() => void row("Case").dispatchEvent(dnd("drop", { topicId: 42 }).event));
    expect(h.onImportTopic).toHaveBeenLastCalledWith(42, null);
    expect(h.onMove).not.toHaveBeenCalled();
  });

  it("does nothing for a drop that carries neither files nor a row", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    act(() => void row("Folder").dispatchEvent(dnd("drop").event));
    expect(h.onMove).not.toHaveBeenCalled();
    expect(h.onUpload).not.toHaveBeenCalled();
    expect(h.onImportTopic).not.toHaveBeenCalled();
  });

  it("offers Sell from the row menu for files only", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    keyDown(document.querySelector("button[aria-label='Actions for Case']")!, "Enter");
    click(menuItem("Sell…"));
    expect(h.onSell).toHaveBeenCalledWith(1);
    keyDown(document.querySelector("button[aria-label='Actions for Folder']")!, "Enter");
    expect(menuItem("Sell…")).toBeUndefined();
  });

  it("keeps clicks on the actions button and menu from selecting the row", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    click(document.querySelector("button[aria-label='Actions for Case']")!);
    expect(h.onSelect).not.toHaveBeenCalled();
    keyDown(document.querySelector("button[aria-label='Actions for Case']")!, "Enter");
    const content = document.querySelector<HTMLElement>("[role=menu]")!;
    click(content);
    expect(h.onSelect).not.toHaveBeenCalled();
  });
});
