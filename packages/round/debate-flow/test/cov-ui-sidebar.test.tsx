// @vitest-environment jsdom
/**
 * `Sidebar` — adding sheets (bulk count), selecting, shift-range selection,
 * rename, delete-with-undo, collapse, and the drag-reorder gesture contract
 * (the block a grabbed row carries gathers on release).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const motion = vi.hoisted(() => ({
    onReorder: null as null | ((ids: string[]) => void),
    items: new Map<string, { start?: () => void; end?: () => void }>(),
}));
vi.mock("motion/react", async (importOriginal) => {
    const actual = await importOriginal<object>();
    return {
        ...actual,
        LazyMotion: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        Reorder: {
            Group: ({ children, onReorder }: { children: React.ReactNode; onReorder: (ids: string[]) => void }) => {
                motion.onReorder = onReorder;
                return <div data-testid="reorder-group">{children}</div>;
            },
            Item: ({
                children,
                value,
                onDragStart,
                onDragEnd,
            }: {
                children: React.ReactNode;
                value: string;
                onDragStart?: () => void;
                onDragEnd?: () => void;
            }) => {
                motion.items.set(value, { start: onDragStart, end: onDragEnd });
                return <div data-testid={`item-${value}`}>{children}</div>;
            },
        },
    };
});

vi.mock("../src/components/collab/share/InviteChip", () => ({ default: () => <i data-testid="invite-chip" /> }));
vi.mock("../src/components/collab/share/SessionChip", () => ({ default: () => <i data-testid="session-chip" /> }));
vi.mock("../src/components/collab/share/ShareButton", () => ({ default: () => <i data-testid="share-button" /> }));

const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const hot = vi.hoisted(() => ({ focusActiveHot: vi.fn() }));
vi.mock("../src/lib/grid/hotInstance", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    focusActiveHot: hot.focusActiveHot,
}));

import Sidebar from "../src/components/flow/Sidebar";
import { makeFlowRound, sortedSheets } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { click, flush, key, mount, typeInto, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const state = () => useFlowStore.getState();
const must = <T extends Element = HTMLElement>(c: ParentNode, id: string): T => {
    const el = c.querySelector<T>(`[data-testid="${id}"]`);
    if (!el) throw new Error(`missing ${id}`);
    return el;
};
const flowSheets = () => sortedSheets(state().round!).filter((s) => s.kind !== "cx");
const titles = () => flowSheets().map((s) => s.title);

async function show() {
    mounted = await mount(<Sidebar />);
    return mounted.container;
}

async function clickWith(el: Element, init: MouseEventInit) {
    await flush(() => {
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
    });
}

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    motion.items.clear();
    useFlowStore.setState(useFlowStore.getInitialState(), true);
    state().loadRound(makeFlowRound({}), { docPath: "/flows/r.ebb" });
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("rendering", () => {
    it("renders nothing without a round", async () => {
        useFlowStore.setState({ round: null });
        const c = await show();
        expect(c.querySelector("[data-testid=sidebar]")).toBeNull();
    });

    it("lists flow sheets and pins the cx sheet separately", async () => {
        const c = await show();
        expect(must(c, "sheets-section-label").textContent).toBe("Sheets");
        for (const s of flowSheets()) expect(must(c, `sheet-${s.id}`).textContent).toContain(s.title);
        expect(c.textContent).toContain("CX");
    });

    it("marks the focused sheet as current", async () => {
        const c = await show();
        const first = flowSheets()[0];
        await flush(() => state().setActiveSheet(first.id));
        expect(must(c, `sheet-${first.id}`).getAttribute("aria-current")).toBe("true");
    });
});

describe("adding sheets", () => {
    it("adds one sheet per side click by default", async () => {
        const c = await show();
        const before = flowSheets().length;
        await click(must(c, "add-neg"));
        expect(flowSheets()).toHaveLength(before + 1);
        expect(flowSheets().filter((s) => s.group === "neg")).toHaveLength(1);
    });

    it("fans out to the typed bulk count and treats junk as one", async () => {
        const c = await show();
        const before = flowSheets().length;
        await typeInto(must<HTMLInputElement>(c, "bulk-add-count"), "3");
        await click(must(c, "add-aff"));
        expect(flowSheets()).toHaveLength(before + 3);

        await typeInto(must<HTMLInputElement>(c, "bulk-add-count"), "-5");
        await click(must(c, "add-neg"));
        expect(flowSheets()).toHaveLength(before + 4);
    });
});

describe("cx sheet", () => {
    it("clicking the pinned CX row focuses it", async () => {
        const c = await show();
        const cx = state().round!.sheets.find((s) => s.kind === "cx")!;
        await click(must(c, "cx-sheet-row"));
        expect(state().activeSheetId).toBe(cx.id);
        expect(must(c, "cx-sheet-row").getAttribute("aria-current")).toBe("true");
    });
});

describe("selection", () => {
    async function threeSheets() {
        await flush(() => state().addSheets([{ group: "aff" }, { group: "neg" }]));
        const c = await show();
        return { c, sheets: flowSheets() };
    }

    it("a plain click moves the active sheet", async () => {
        const { c, sheets } = await threeSheets();
        await click(must(c, `sheet-${sheets[1].id}`));
        expect(state().activeSheetId).toBe(sheets[1].id);
    });

    it("ignores a click that finishes a drag past the slop", async () => {
        const { c, sheets } = await threeSheets();
        const before = state().activeSheetId;
        const row = must(c, `sheet-${sheets[2].id}`);
        await flush(() => {
            row.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }));
        });
        await clickWith(row, { clientX: 0, clientY: 40 });
        expect(state().activeSheetId).toBe(before);
    });

    it("shift-click paints a range from the focused sheet without switching sheets", async () => {
        const { c, sheets } = await threeSheets();
        await flush(() => state().setActiveSheet(sheets[0].id));
        await clickWith(must(c, `sheet-${sheets[2].id}`), { shiftKey: true });
        expect(state().sheetRange).toEqual({ anchor: sheets[0].id, head: sheets[2].id });
        expect(state().activeSheetId).toBe(sheets[0].id);
        expect(must(c, "sheets-section-label").textContent).toBe("3 selected");
        expect(must(c, `sheet-${sheets[1].id}`).dataset.selected).toBe("true");
    });

    it("selects with Enter and Space", async () => {
        const { c, sheets } = await threeSheets();
        await key(must(c, `sheet-${sheets[1].id}`), { key: "Enter" });
        expect(state().activeSheetId).toBe(sheets[1].id);
        await key(must(c, `sheet-${sheets[2].id}`), { key: " " });
        expect(state().activeSheetId).toBe(sheets[2].id);
    });
});

describe("renaming", () => {
    it("double-click starts renaming; Enter commits the trimmed title and refocuses the grid", async () => {
        const [sheet] = flowSheets();
        const c = await show();
        await flush(() => {
            must(c, `sheet-${sheet.id}`).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        });
        expect(state().renamingSheetId).toBe(sheet.id);
        const input = must<HTMLInputElement>(c, `rename-input-${sheet.id}`);
        await typeInto(input, "  1AC  ");
        await key(input, { key: "Enter" });
        expect(titles()[0]).toBe("1AC");
        expect(state().renamingSheetId).toBeNull();
        expect(hot.focusActiveHot).toHaveBeenCalled();
    });

    it("keeps the old title for a blank name", async () => {
        const [sheet] = flowSheets();
        await flush(() => state().setRenamingSheet(sheet.id));
        const c = await show();
        const input = must<HTMLInputElement>(c, `rename-input-${sheet.id}`);
        await typeInto(input, "   ");
        await key(input, { key: "Enter" });
        expect(titles()[0]).toBe(sheet.title);
    });

    it("Escape cancels without renaming", async () => {
        const [sheet] = flowSheets();
        await flush(() => state().setRenamingSheet(sheet.id));
        const c = await show();
        const input = must<HTMLInputElement>(c, `rename-input-${sheet.id}`);
        await typeInto(input, "Nope");
        await key(input, { key: "Escape" });
        expect(state().renamingSheetId).toBeNull();
        expect(titles()[0]).toBe(sheet.title);
    });

    it("focuses and selects the field on the second animation frame", async () => {
        const [sheet] = flowSheets();
        await flush(() => state().setRenamingSheet(sheet.id));
        const c = await show();
        const input = must<HTMLInputElement>(c, `rename-input-${sheet.id}`);
        await flush(() => new Promise((r) => setTimeout(r, 80)));
        expect(document.activeElement).toBe(input);
    });
});

describe("deleting", () => {
    it("removes the sheet and offers an Undo toast that restores it", async () => {
        await flush(() => state().addSheets([{ group: "neg", title: "Keep me" }]));
        const sheets = flowSheets();
        const target = sheets[sheets.length - 1];
        const c = await show();
        await click(must(c, `delete-sheet-${target.id}`));
        expect(flowSheets().map((s) => s.id)).not.toContain(target.id);
        expect(toast).toHaveBeenCalledTimes(1);
        const [message, opts] = toast.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
        expect(message).toContain("Keep me");
        expect(opts.action.label).toBe("Undo");
        await flush(() => opts.action.onClick());
        expect(flowSheets().map((s) => s.id)).toContain(target.id);
    });
});

describe("collapse", () => {
    it("collapses to a rail with an expand button and floating chips", async () => {
        const c = await show();
        await click(must(c, "sidebar").querySelector("[aria-label='Collapse sidebar']")!);
        expect(state().sidebarCollapsed).toBe(true);
        expect(c.querySelector("[data-testid=sheets-section-label]")).toBeNull();
        expect(c.querySelector("[data-testid=share-button]")).not.toBeNull();
        await click(must(c, "sidebar").querySelector("[aria-label='Expand sidebar']")!);
        expect(state().sidebarCollapsed).toBe(false);
        expect(c.querySelector("[data-testid=sheets-section-label]")).not.toBeNull();
    });
});

describe("drag reorder", () => {
    async function four() {
        await flush(() => state().addSheets([{ group: "aff" }, { group: "aff" }, { group: "aff" }]));
        const c = await show();
        return { c, ids: flowSheets().map((s) => s.id) };
    }

    it("commits every proposed ordering as it arrives", async () => {
        const { ids } = await four();
        const next = [ids[1], ids[0], ...ids.slice(2)];
        await flush(() => motion.onReorder!(next));
        expect(flowSheets().map((s) => s.id)).toEqual(next);
    });

    it("clears the range when a drag starts outside it", async () => {
        const { ids } = await four();
        await flush(() => state().setSheetRange({ anchor: ids[0], head: ids[1] }));
        await flush(() => motion.items.get(ids[3])!.start!());
        await flush(() => motion.onReorder!([ids[3], ...ids.slice(0, 3)]));
        expect(state().sheetRange).toBeNull();
    });

    it("gathers a dragged range block at the released row", async () => {
        const { ids } = await four();
        await flush(() => state().setSheetRange({ anchor: ids[0], head: ids[1] }));
        await flush(() => motion.items.get(ids[0])!.start!());
        // Motion moved only the grabbed row to the end.
        await flush(() => motion.onReorder!([ids[1], ids[2], ids[3], ids[0]]));
        expect(state().sheetRange).not.toBeNull();
        await flush(() => motion.items.get(ids[0])!.end!());
        const order = flowSheets().map((s) => s.id);
        expect(order.indexOf(ids[1]) - order.indexOf(ids[0])).toBe(1);
        expect(order).toHaveLength(4);
    });

    it("a drop with no block leaves the live order alone", async () => {
        const { ids } = await four();
        await flush(() => motion.items.get(ids[0])!.start!());
        const next = [ids[1], ids[2], ids[3], ids[0]];
        await flush(() => motion.onReorder!(next));
        await flush(() => motion.items.get(ids[0])!.end!());
        expect(flowSheets().map((s) => s.id)).toEqual(next);
    });
});
