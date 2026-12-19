import { vi } from "vite-plus/test";

import { FakeHot } from "./fakeHot";

type Cell = string | null;

interface Settings {
    data?: Cell[][];
    colHeaders?: unknown;
    nestedHeaders?: unknown;
    [key: string]: unknown;
}

/**
 * `FakeHot` grown to what HotGrid asks of a live Handsontable: settings
 * updates that replace the data, an editor, a shortcut manager, selection
 * with a moving edge, and write sources recorded for assertions.
 */
export class GridHot extends FakeHot {
    settings: Settings = {};
    writes: { changes: [number, number, Cell][]; source: unknown }[] = [];
    alters: { action: string; at: number; amount: number; source: unknown }[] = [];
    removedShortcuts: string[][] = [];
    editor = {
        open: false,
        isOpened: () => this.editor.open,
        finishEditing: vi.fn(),
        fullEdit: false,
        isInFullEditMode: () => this.editor.fullEdit,
    };
    undoRedoPlugin = { doneActions: [] as object[], undoneActions: [] as object[] };
    plugin = { clear: vi.fn() };
    selectCalls: unknown[][] = [];
    selectCellsCalls: unknown[][] = [];
    refreshDimensions = vi.fn();
    animate = vi.fn();
    rootElement = document.createElement("div");
    input = document.createElement("textarea");
    selection = {
        setRangeEnd: vi.fn((coords: { row: number; col: number }) => {
            if (this.sel) this.sel = [this.sel[0], this.sel[1], coords.row, coords.col];
        }),
    };
    props: Record<string, any> = {};
    batched = 0;

    constructor() {
        super(1, 1);
        this.data = [];
        this.input.className = "handsontableInput";
        this.rootElement.append(this.input);
    }

    get undoRedo() {
        return this.undoRedoPlugin;
    }

    countCols() {
        return this.data[0]?.length ?? 0;
    }

    getData() {
        return this.data.map((r) => [...r]);
    }

    getDataAtCol(c: number) {
        return this.data.map((r) => r[c]);
    }

    batch<T>(fn: () => T): T {
        this.batched++;
        return fn();
    }

    updateSettings(next: Settings) {
        this.settings = { ...this.settings, ...next };
        if (next.data) this.data = next.data;
    }

    setDataAtCell(changes: readonly (readonly [number, number, Cell])[] | any, source?: unknown) {
        this.writes.push({ changes: changes as [number, number, Cell][], source });
        for (const [r, c, v] of changes as [number, number, Cell][]) {
            if (this.data[r]) this.data[r][c] = v;
        }
    }

    alter = vi.fn((action: string, at: number, amount = 1, source?: unknown) => {
        this.alters.push({ action, at, amount, source });
        if (action === "insert_row_below") {
            const cols = this.countCols();
            this.data.splice(at + 1, 0, ...Array.from({ length: amount }, () => Array.from({ length: cols }, () => null as Cell)));
        }
    });

    getShortcutManager() {
        return {
            getContext: () => ({
                removeShortcutsByKeys: (keys: string[]) => {
                    this.removedShortcuts.push(keys);
                },
            }),
        };
    }

    getActiveEditor() {
        return this.editor;
    }

    getPlugin(_name?: string) {
        return this.plugin as never;
    }

    selectCell = vi.fn((r: number, c: number, r2 = r, c2 = c, scroll?: boolean) => {
        this.selectCalls.push([r, c, r2, c2, scroll]);
        this.sel = [r, c, r2, c2];
        return true;
    });

    selectCells = vi.fn((ranges: [number, number, number, number][]) => {
        this.selectCellsCalls.push(ranges as unknown as unknown[]);
        const [r1, c1, r2, c2] = ranges[0];
        this.sel = [r1, c1, r2, c2];
        return true;
    });

    _createCellCoords(row: number, col: number) {
        return { row, col };
    }

    getCell(_r: number, _c: number) {
        return { animate: this.animate };
    }

    getSelectedRangeLast() {
        const base = super.getSelectedRangeLast();
        if (!base || !this.sel) return base;
        return { ...base, to: { row: this.sel[2], col: this.sel[3] } };
    }

    /** Loads rows as the grid's data, as `updateSettings({ data })` would. */
    load(rows: Cell[][]) {
        this.data = rows.map((r) => [...r]);
    }

    /** A selection with the given anchor and optional moving edge. */
    pick(r: number, c: number, r2 = r, c2 = c) {
        this.sel = [r, c, r2, c2];
    }

    /** The `className` cell meta, as the grid decorates it. */
    cls(r: number, c: number): string {
        return (this.getCellMeta(r, c).className as string | undefined) ?? "";
    }
}
