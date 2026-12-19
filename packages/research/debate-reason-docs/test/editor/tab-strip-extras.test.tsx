/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { EditorTabStrip, type EditorTabStripProps } from "../../src/editor/EditorTabStrip";
import type { ReasonDocument } from "../../src/docs/types";
import { allByText, cleanup, click, installDomShims, keyDown, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const docs = [1, 2].map(
  (id) => ({ id, title: `Doc ${id}`, content: "", format: "html", parentId: null, isFolder: false, updatedAt: 0 }) as ReasonDocument,
);

function props(overrides: Partial<EditorTabStripProps> = {}): EditorTabStripProps {
  return {
    documents: docs,
    openTabs: [1, 2],
    activeId: 1,
    canReopen: false,
    onSelect: vi.fn(),
    onClose: vi.fn(),
    onCloseOthers: vi.fn(),
    onCloseToRight: vi.fn(),
    onCloseAll: vi.fn(),
    onReopen: vi.fn(),
    ...overrides,
  };
}

const tab = (title: string) => allByText(title, "[role=tab]")[0]!;

describe("EditorTabStrip keyboard and naming", () => {
  it("selects a tab with Enter or Space but not with other keys", () => {
    const p = props();
    mount(<EditorTabStrip {...p} />);
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    tab("Doc 2").dispatchEvent(enter);
    expect(p.onSelect).toHaveBeenCalledWith(2);
    expect(enter.defaultPrevented).toBe(true);
    keyDown(tab("Doc 1"), " ");
    expect(p.onSelect).toHaveBeenLastCalledWith(1);
    const before = (p.onSelect as ReturnType<typeof vi.fn>).mock.calls.length;
    keyDown(tab("Doc 2"), "a");
    expect((p.onSelect as ReturnType<typeof vi.fn>).mock.calls.length).toBe(before);
  });

  it("titles tabs through tabTitle when given, and 'Untitled' for an unknown or blank document", () => {
    mount(<EditorTabStrip {...props({ openTabs: [1, 2, 9], tabTitle: (id) => (id === 1 ? "Custom" : "") })} />);
    expect(tab("Custom")).toBeDefined();
    cleanup();
    mount(<EditorTabStrip {...props({ openTabs: [9], documents: [{ ...docs[0], id: 3, title: "" }] })} />);
    expect(document.querySelector("[role=tab]")!.textContent).toContain("Untitled");
  });

  it("uses the singular for one suspended tab and selects it from the menu", () => {
    const p = props({ suspendedTabs: [2] });
    mount(<EditorTabStrip {...p} />);
    const trigger = document.querySelector<HTMLElement>("button[aria-label='1 suspended tab']")!;
    expect(trigger).not.toBeNull();
    keyDown(trigger, "Enter");
    click(allByText("Doc 2", "[role=menuitem]")[0]);
    expect(p.onSelect).toHaveBeenCalledWith(2);
  });

  it("uses the plural for several suspended tabs", () => {
    mount(<EditorTabStrip {...props({ suspendedTabs: [1, 2] })} />);
    expect(document.querySelector("button[aria-label='2 suspended tabs']")).not.toBeNull();
  });
});
