// @vitest-environment jsdom
/**
 * HotGrid: the per-pane Handsontable host. The wrapper component is replaced
 * with one that hands the test a rich fake grid and the exact props HotGrid
 * passed it, so the hooks, renderers and key handlers run against real store,
 * replica, presence and move-session state without a real Handsontable.
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GridHot } from "./helpers/cov-grid-hot";

const reg = vi.hoisted(() => ({ hots: [] as unknown[] }));
vi.mock("@handsontable/react-wrapper", async () => {
    const React = await import("react");
    const { GridHot: Hot } = await import("./helpers/cov-grid-hot");
    const HotTable = React.forwardRef<unknown, Record<string, unknown>>((props, ref) => {
        const hot = React.useRef<InstanceType<typeof Hot> | null>(null);
        if (!hot.current) {
            hot.current = new Hot();
            reg.hots.push(hot.current);
        }
        hot.current.props = props;
        React.useImperativeHandle(ref, () => ({ hotInstance: hot.current }), []);
        return <div data-testid="ht-stub" />;
    });
    return { HotTable };
});
vi.mock("handsontable/registry", () => ({ registerAllModules: vi.fn() }));

const cmd = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("../src/lib/commands/commands", () => cmd);

import HotGrid, { applyMeta, collectMeta } from "../src/components/flow/HotGrid";
import { createClock } from "../src/lib/collab/stamp";
import { applyOp, type CollabOp } from "../src/lib/collab/ops";
import { clearReplica, getReplica, replaceReplicaDoc, seedReplica } from "../src/lib/collab/replica";
import { liveCells } from "../src/lib/collab/doc";
import { modelCol } from "../src/lib/grid/colSpace";
import { getActiveHot, getActiveSheetId, getActiveSpacers, setActiveHot } from "../src/lib/grid/hotInstance";
import { attachMetaUndo, onRedoStackChange, onUndoStackChange, resetMetaUndo } from "../src/lib/grid/metaUndo";
import { beginMove, revertMove, isMovingIn } from "../src/lib/grid/moveSession";
import {
    setClaimHandler,
    setCursorHandler,
    setPresences,
    type HeldCell,
} from "../src/lib/grid/presenceBridge";
import { applyRemote } from "../src/lib/grid/remoteBridge";
import { REMOTE_WRITE, STRUCTURED_WRITE } from "../src/lib/grid/staleSource";
import type { CollabDoc } from "../src/lib/collab/types";
import type { Presence } from "../src/lib/collab/presence";
import { makeFlowRound, type FlowRound, type FlowSheet } from "../src/lib/model/flow";
import { useCollabStore } from "../src/lib/store/useCollabStore";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { flush, mount, type Mounted } from "./helpers/mount";

type Props = Record<string, (...args: any[]) => any> & Record<string, any>;

const PEER = "p".repeat(64);
const NOW = 1_700_000_000_000;

let mounted: Mounted | undefined;
let round: FlowRound;
let flow: FlowSheet;
let neg: FlowSheet;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

const props = (hot: GridHot) => hot.props as Props;
const lastHot = () => reg.hots.at(-1) as GridHot;
const sheetOf = (id: string) => useFlowStore.getState().round!.sheets.find((s) => s.id === id)!;
const runFrames = async () => {
    const cbs = [...frames.values()];
    frames.clear();
    await act(async () => {
        for (const cb of cbs) cb(0);
    });
};

function key(init: Partial<KeyboardEvent> & { key: string }) {
    const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    const stop = vi.spyOn(e, "stopImmediatePropagation");
    return { e, stop };
}

/** The result of beforeKeyDown for an event, plus whether it was swallowed. */
function press(hot: GridHot, init: Partial<KeyboardEvent> & { key: string }) {
    const { e, stop } = key(init);
    const result = props(hot).beforeKeyDown.call(undefined, e);
    return { result, prevented: e.defaultPrevented, stopped: stop.mock.calls.length > 0 };
}

async function mountGrid(sheetId = flow.id, pane: 1 | 2 = 1): Promise<GridHot> {
    mounted = await mount(<HotGrid sheetId={sheetId} pane={pane} />);
    return lastHot();
}

beforeEach(() => {
    reg.hots.length = 0;
    cmd.executeCommand.mockClear();
    frames = new Map();
    nextFrame = 1;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
        frames.set(nextFrame, cb);
        return nextFrame++;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => void frames.delete(id));

    round = makeFlowRound({ event: "policy" });
    flow = round.sheets.find((s) => s.kind === "flow")!;
    flow.data = [
        ["1AC case", "1NC off", null],
        [null, "answer", "2AC"],
    ];
    neg = { ...flow, id: "neg-1", title: "1NC", group: "neg", order: 1, startSpeechId: "1nc", data: [["n0", "n1"]], meta: {} };
    round.sheets.push(neg);
    useFlowStore.setState({
        round,
        activeSheetId: flow.id,
        splitSheetId: null,
        focusedPane: 1,
        alignSpeeches: false,
        appendEdit: true,
        insertPaste: false,
        scrollZoom: true,
        collabShowViewers: true,
        gridZoom: 1,
        revealTarget: null,
        speechTarget: null,
        keymapOverrides: {},
        contacts: {},
    });
    useCollabStore.setState({ selfRole: "editor" });
    seedReplica(round, "me");
    setPresences([]);
    setClaimHandler(null);
    setCursorHandler(null);
    resetMetaUndo();
});

afterEach(async () => {
    if (isMovingIn(getActiveHot() as never)) revertMove();
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
    clearReplica();
    setActiveHot(null, null, null, 0);
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("collectMeta", () => {
    it("reads decorations off the grid keyed by model column, skipping the pad", () => {
        const hot = new GridHot();
        hot.load([
            ["pad", "a", "b"],
            [null, "c", "d"],
        ]);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        hot.setCellMeta(0, 1, "className", "flow-bold flow-highlight");
        hot.setCellMeta(1, 2, "className", "flow-card");
        expect(collectMeta(hot, 1)).toEqual({
            "0,0": { bold: true, highlight: true },
            "1,1": { card: true },
        });
        expect(collectMeta(hot, 0)["0,0"]).toEqual({ bold: true });
    });

    it("keeps provenance on filled cells and drops it from blank ones", () => {
        const hot = new GridHot();
        hot.load([["text", ""], [null, "x"]]);
        const source = { token: "t", title: "Doc" };
        hot.setCellMeta(0, 0, "source", source);
        hot.setCellMeta(0, 1, "source", source);
        hot.setCellMeta(1, 0, "source", source);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        expect(collectMeta(hot)).toEqual({ "0,0": { bold: true, source } });
    });
});

describe("applyMeta", () => {
    it("clears the outgoing sheet's keyed decorations and injects the incoming ones", () => {
        const hot = new GridHot();
        hot.load([["a", "b"], ["c", "d"]]);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        hot.setCellMeta(1, 1, "className", "flow-card");
        applyMeta(hot, { "1,0": { highlight: true, source: { token: "s", title: "T" } as never } }, { "0,0": { bold: true }, "1,1": { card: true } });
        expect(hot.cls(0, 0)).toBe("");
        expect(hot.cls(1, 1)).toBe("");
        expect(hot.cls(1, 0)).toBe("flow-highlight");
        expect(hot.getCellMeta(1, 0).source).toMatchObject({ token: "s" });
    });

    it("leaves a key both sheets share to the inject pass when the pad is unchanged", () => {
        const hot = new GridHot();
        hot.load([["a"]]);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        hot.setCellMeta.bind(hot);
        applyMeta(hot, { "0,0": { bold: true } }, { "0,0": { bold: true } });
        expect(hot.cls(0, 0)).toBe("flow-bold");
    });

    it("sweeps a key off the old column when the pad changed under it", () => {
        const hot = new GridHot();
        hot.load([["p", "a", "b"]]);
        hot.setCellMeta(0, 1, "className", "flow-bold");
        applyMeta(hot, { "0,0": { bold: true } }, { "0,0": { bold: true } }, 2, 1);
        expect(hot.cls(0, 1)).toBe("");
        expect(hot.cls(0, 2)).toBe("flow-bold");
    });

    it("scans the whole grid when the outgoing sheet is gone", () => {
        const hot = new GridHot();
        hot.load([["a", "b"], ["c", "d"]]);
        hot.setCellMeta(1, 0, "className", "flow-bold");
        hot.setCellMeta(0, 1, "className", "unrelated-class");
        hot.setCellMeta(1, 1, "source", { token: "t" });
        applyMeta(hot, {}, null);
        expect(hot.cls(1, 0)).toBe("");
        expect(hot.cls(0, 1)).toBe("unrelated-class");
        expect(hot.getCellMeta(1, 1).source).toBeUndefined();
    });

    it("skips keys that are not row,col", () => {
        const hot = new GridHot();
        hot.load([["a"]]);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        applyMeta(hot, { "x,y": { bold: true }, "0": { bold: true } } as never, { "bad": { bold: true } } as never);
        expect(hot.cls(0, 0)).toBe("flow-bold");
        expect(hot.getCellMeta(0, 0).source).toBeUndefined();
    });
});

describe("loading a sheet", () => {
    it("pads the data, sets headers, selects the first cell and reveals the grid", async () => {
        const hot = await mountGrid();
        const data = hot.settings.data!;
        expect(data.length).toBe(250);
        expect(data[0].slice(0, 3)).toEqual(["1AC case", "1NC off", null]);
        expect(hot.settings.colHeaders).toEqual(["1AC", "1NC", "2AC", "Block", "1AR", "2NR", "2AR"]);
        expect(hot.selectCalls.at(-1)).toEqual([0, 0, 0, 0, undefined]);
        expect(document.querySelector<HTMLElement>("[data-testid=hot-grid]")!.style.opacity).toBe("1");
        expect(getActiveHot()).toBe(hot);
        expect(getActiveSheetId()).toBe(flow.id);
        expect(getActiveSpacers()).toBe(0);
    });

    it("strips the grid's own undo/redo shortcuts so the app keymap owns them", async () => {
        const hot = await mountGrid();
        expect(hot.removedShortcuts).toEqual([
            ["control/meta", "z"],
            ["control/meta", "shift", "z"],
        ]);
    });

    it("injects stored decorations and provenance as cell meta", async () => {
        flow.meta = { "0,1": { bold: true, source: { token: "tok", title: "Doc" } as never } };
        const hot = await mountGrid();
        expect(hot.cls(0, 1)).toBe("flow-bold");
        expect(hot.getCellMeta(0, 1).source).toMatchObject({ token: "tok" });
    });

    it("gives a cross-ex sheet a period tier of nested headers", async () => {
        const cx = round.sheets.find((s) => s.kind === "cx")!;
        const hot = await mountGrid(cx.id);
        expect(hot.settings.colHeaders).toBe(true);
        const tiers = hot.settings.nestedHeaders as unknown[][];
        expect(tiers).toHaveLength(2);
        expect(tiers[0][0]).toMatchObject({ label: "1AC CX", colspan: 2 });
    });

    it("keeps storage wider than the derived columns instead of truncating it", async () => {
        flow.data = [Array.from({ length: 9 }, (_, i) => `c${i}`)];
        const hot = await mountGrid();
        expect(hot.settings.data![0]).toHaveLength(9);
        expect((hot.settings.colHeaders as string[]).slice(7)).toEqual(["", ""]);
    });

    it("does nothing for a sheet the round does not hold", async () => {
        const hot = await mountGrid("ghost");
        expect(hot.settings.data).toBeUndefined();
        expect(document.querySelector<HTMLElement>("[data-testid=hot-grid]")!.style.opacity).toBe("0");
    });

    it("clears the active grid registration on unmount", async () => {
        const hot = await mountGrid();
        expect(getActiveHot()).toBe(hot);
        await mounted!.unmount();
        mounted = undefined;
        expect(getActiveHot()).toBeNull();
    });

    it("switches sheets in place: finishes the open editor, clears the old decorations and remembers the cursor", async () => {
        flow.meta = { "1,1": { bold: true } };
        const hot = await mountGrid();
        hot.pick(1, 2);
        await mounted!.rerender(<HotGrid sheetId={neg.id} pane={1} />);
        expect(hot.editor.finishEditing).toHaveBeenCalled();
        expect(hot.cls(1, 1)).toBe("");
        expect(hot.settings.data![0].slice(0, 2)).toEqual(["n0", "n1"]);
        expect(hot.selectCalls.at(-1)).toEqual([0, 0, 0, 0, undefined]);
        expect(getActiveSheetId()).toBe(neg.id);
        await mounted!.rerender(<HotGrid sheetId={flow.id} pane={1} />);
        expect(hot.selectCalls.at(-1)).toEqual([1, 2, 1, 2, undefined]);
        expect(hot.cls(1, 1)).toBe("flow-bold");
    });

    it("reverts a move left open on the sheet that is being swapped out", async () => {
        const hot = await mountGrid();
        hot.load(hot.settings.data!);
        beginMove(hot as never, { startRow: 0, endRow: 0, startCol: 0, endCol: 0 });
        expect(isMovingIn(hot as never)).toBe(true);
        await mounted!.rerender(<HotGrid sheetId={neg.id} pane={1} />);
        expect(isMovingIn(hot as never)).toBe(false);
    });
});

describe("aligned pane (spacers)", () => {
    beforeEach(() => {
        useFlowStore.setState({ alignSpeeches: true });
    });

    it("pads the grid with one inert column per speech the sheet does not show", async () => {
        const hot = await mountGrid(neg.id);
        expect(getActiveSpacers()).toBe(1);
        expect(hot.settings.data![0].slice(0, 3)).toEqual([null, "n0", "n1"]);
        expect(hot.settings.colHeaders).toEqual(["1AC", "1NC", "2AC", "Block", "1AR", "2NR", "2AR"]);
        expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
    });

    it("saves only the sheet's own columns, shifted back past the pad", async () => {
        const hot = await mountGrid(neg.id);
        hot.setDataAtCell([[0, 2, "edited"]]);
        props(hot).afterChange([[0, 2, "n1", "edited"]], "edit");
        expect(sheetOf(neg.id).data[0].slice(0, 2)).toEqual(["n0", "edited"]);
    });

    it("marks the pad read-only and nothing else", async () => {
        const hot = await mountGrid(neg.id);
        expect(props(hot).cells(0, 0)).toEqual({ readOnly: true });
        expect(props(hot).cells(0, 1)).toEqual({ readOnly: false });
    });

    it("renders the pad as scenery and the rest as cells", async () => {
        const hot = await mountGrid(neg.id);
        const pad = document.createElement("td");
        pad.dataset.peer = "X";
        props(hot).afterRenderer(pad, 0, 0, 0, null, {});
        expect(pad.classList.contains("cell-spacer")).toBe(true);
        expect(pad.classList.contains("cell-aff")).toBe(true);
        expect(pad.dataset.peer).toBeUndefined();
        const cell = document.createElement("td");
        props(hot).afterRenderer(cell, 0, 1, 1, "n0", {});
        expect(cell.classList.contains("cell-spacer")).toBe(false);
        expect(cell.classList.contains("cell-neg")).toBe(true);
    });

    it("dims the pad headers and tints the rest by side", async () => {
        const hot = await mountGrid(neg.id);
        const th0 = document.createElement("th");
        props(hot).afterGetColHeader(0, th0, 0);
        expect([...th0.classList]).toEqual(["hd-spacer", "hd-aff"]);
        const th1 = document.createElement("th");
        props(hot).afterGetColHeader(1, th1, 0);
        expect([...th1.classList]).toEqual(["hd-neg"]);
    });

    it("sends a click or drag into the pad to the first real column", async () => {
        const hot = await mountGrid(neg.id);
        const down = { row: 3, col: 0 };
        props(hot).beforeOnCellMouseDown({}, down);
        expect(down.col).toBe(1);
        const over = { row: -1, col: 0 };
        props(hot).beforeOnCellMouseOver({}, over);
        expect(over.col).toBe(1);
        const real = { row: 3, col: 4 };
        props(hot).beforeOnCellMouseDown({}, real);
        props(hot).beforeOnCellMouseOver({}, real);
        expect(real.col).toBe(4);
        const header = { row: 0, col: -1 };
        props(hot).beforeOnCellMouseDown({}, header);
        expect(header.col).toBe(-1);
    });

    it("reports no claim for a cursor parked in the pad", async () => {
        const hot = await mountGrid(neg.id);
        const cursor = vi.fn<(c: HeldCell) => void>();
        setCursorHandler(cursor);
        hot.pick(0, 0);
        props(hot).afterSelectionEnd();
        expect(cursor).not.toHaveBeenCalled();
        hot.pick(2, 2);
        props(hot).afterSelectionEnd();
        expect(cursor).toHaveBeenCalledWith({ sheetId: neg.id, col: modelCol(1), row: 2 });
    });

    it("drops a change aimed at the pad instead of putting a ghost cell on the wire", async () => {
        const hot = await mountGrid(neg.id);
        props(hot).afterChange([[0, 0, null, "ghost"]], "edit");
        const col0 = liveCells(getReplica()!.sheets[neg.id], 0);
        expect(col0.map((c) => c.text)).toEqual(["n0"]);
    });

    it("keeps the cursor off the pad: Shift+Tab and ArrowLeft at the first column are refused", async () => {
        const hot = await mountGrid(neg.id);
        hot.pick(2, 1);
        expect(press(hot, { key: "Tab", shiftKey: true })).toMatchObject({ result: false, prevented: true, stopped: true });
        expect(press(hot, { key: "ArrowLeft" })).toMatchObject({ result: false, prevented: true });
        hot.pick(2, 2);
        expect(press(hot, { key: "ArrowLeft" }).result).toBeUndefined();
    });

    it("answers Shift+ArrowLeft by the range's moving edge, not the anchor", async () => {
        const hot = await mountGrid(neg.id);
        hot.pick(2, 3, 2, 1);
        expect(press(hot, { key: "ArrowLeft", shiftKey: true }).result).toBe(false);
        hot.pick(2, 1, 2, 3);
        expect(press(hot, { key: "ArrowLeft", shiftKey: true }).result).toBeUndefined();
        hot.pick(2, 3, 2, 3);
        expect(press(hot, { key: "ArrowLeft", shiftKey: true }).result).toBeUndefined();
    });

    it("sends Home to the first real column, and Ctrl+Home to the top of it", async () => {
        const hot = await mountGrid(neg.id);
        hot.pick(5, 3);
        expect(press(hot, { key: "Home" })).toMatchObject({ result: false, prevented: true });
        expect(hot.selectCalls.at(-1)).toEqual([5, 1, 5, 1, undefined]);
        press(hot, { key: "Home", ctrlKey: true });
        expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
        hot.pick(-1, 3);
        press(hot, { key: "Home" });
        expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
    });

    it("extends the range to the first real column on Shift+Home", async () => {
        const hot = await mountGrid(neg.id);
        hot.pick(4, 2, 4, 5);
        press(hot, { key: "Home", shiftKey: true });
        expect(hot.selection.setRangeEnd).toHaveBeenCalledWith({ row: 4, col: 1 });
    });

    it("selects all cells but not the pad on Ctrl+A and Ctrl+Shift+Space", async () => {
        const hot = await mountGrid(neg.id);
        hot.pick(3, 3);
        const a = press(hot, { key: "a", ctrlKey: true });
        expect(a).toMatchObject({ result: false, prevented: true });
        expect(hot.selectCalls.at(-1)).toEqual([0, 1, hot.countRows() - 1, hot.countCols() - 1, false]);
        hot.selectCalls.length = 0;
        press(hot, { key: "A", metaKey: true });
        expect(hot.selectCalls).toHaveLength(1);
        press(hot, { key: " ", ctrlKey: true, shiftKey: true });
        expect(hot.selectCalls).toHaveLength(2);
        hot.selectCalls.length = 0;
        press(hot, { key: "a", ctrlKey: true, shiftKey: true });
        expect(hot.selectCalls).toHaveLength(0);
    });

    it("clears undo history when the pad changes under the same sheet", async () => {
        const hot = await mountGrid(neg.id);
        hot.plugin.clear.mockClear();
        await act(async () => useFlowStore.setState({ alignSpeeches: false }));
        expect(hot.plugin.clear).toHaveBeenCalledTimes(1);
        expect(getActiveSpacers()).toBe(0);
        expect(hot.settings.data![0].slice(0, 2)).toEqual(["n0", "n1"]);
    });
});

describe("renderers", () => {
    it("tints a cell by its column's side", async () => {
        const hot = await mountGrid();
        const aff = document.createElement("td");
        const negTd = document.createElement("td");
        props(hot).afterRenderer(aff, 0, 0, 0, "x", {});
        props(hot).afterRenderer(negTd, 0, 1, 1, "x", {});
        expect(aff.classList.contains("cell-aff")).toBe(true);
        expect(negTd.classList.contains("cell-neg")).toBe(true);
    });

    it("draws a rail on a linked cell, but not on a blank one", async () => {
        const hot = await mountGrid();
        const filled = document.createElement("td");
        props(hot).afterRenderer(filled, 0, 0, 0, "text", { source: { token: "t" } });
        expect(filled.classList.contains("cell-linked")).toBe(true);
        for (const blank of [null, undefined, ""]) {
            const td = document.createElement("td");
            props(hot).afterRenderer(td, 0, 0, 0, blank, { source: { token: "t" } });
            expect(td.classList.contains("cell-linked")).toBe(false);
        }
        const typed = document.createElement("td");
        props(hot).afterRenderer(typed, 0, 0, 0, "text", {});
        expect(typed.classList.contains("cell-linked")).toBe(false);
    });

    it("tints the cells of the block being moved", async () => {
        const hot = await mountGrid();
        beginMove(hot as never, { startRow: 1, endRow: 1, startCol: 1, endCol: 1 });
        const inside = document.createElement("td");
        const outside = document.createElement("td");
        props(hot).afterRenderer(inside, 1, 1, 1, "answer", {});
        props(hot).afterRenderer(outside, 0, 1, 1, "x", {});
        expect(inside.classList.contains("cell-moving")).toBe(true);
        expect(outside.classList.contains("cell-moving")).toBe(false);
    });

    describe("peer presence", () => {
        const presence = (over: Partial<Presence> = {}): Presence => ({
            endpointId: PEER,
            sheetId: flow.id,
            col: modelCol(1),
            row: 0,
            heldAt: Date.now(),
            editing: false,
            readOnly: false,
            ...over,
        });
        beforeEach(() => {
            useFlowStore.setState({
                contacts: { [PEER]: { endpointId: PEER, name: "zora" } } as never,
            });
        });

        it("marks a cell a peer is on, with their initial", async () => {
            const hot = await mountGrid();
            setPresences([presence()]);
            const td = document.createElement("td");
            props(hot).afterRenderer(td, 0, 1, 1, "x", {});
            expect(td.classList.contains("ebb-peer")).toBe(true);
            expect(td.classList.contains("ebb-locked")).toBe(false);
            expect(td.dataset.peer).toBe("Z");
        });

        it("marks a cell a peer is editing harder", async () => {
            const hot = await mountGrid();
            setPresences([presence({ editing: true })]);
            const td = document.createElement("td");
            props(hot).afterRenderer(td, 0, 1, 1, "x", {});
            expect(td.classList.contains("ebb-locked")).toBe(true);
        });

        it("wipes a stale badge from a reused td once the peer moves on", async () => {
            const hot = await mountGrid();
            setPresences([presence()]);
            const td = document.createElement("td");
            props(hot).afterRenderer(td, 0, 1, 1, "x", {});
            setPresences([presence({ row: 5 })]);
            props(hot).afterRenderer(td, 0, 1, 1, "x", {});
            expect(td.dataset.peer).toBeUndefined();
        });

        it("ignores peers on other sheets and, when viewers are off, read-only ones", async () => {
            const hot = await mountGrid();
            setPresences([presence({ sheetId: "elsewhere" })]);
            const a = document.createElement("td");
            props(hot).afterRenderer(a, 0, 1, 1, "x", {});
            expect(a.classList.contains("ebb-peer")).toBe(false);

            setPresences([presence({ readOnly: true })]);
            const b = document.createElement("td");
            props(hot).afterRenderer(b, 0, 1, 1, "x", {});
            expect(b.classList.contains("ebb-peer")).toBe(true);
            await act(async () => useFlowStore.setState({ collabShowViewers: false }));
            const c = document.createElement("td");
            props(hot).afterRenderer(c, 0, 1, 1, "x", {});
            expect(c.classList.contains("ebb-peer")).toBe(false);
        });

        it("repaints when the presence table changes and when viewers are toggled", async () => {
            const hot = await mountGrid();
            hot.render.mockClear();
            await act(async () => setPresences([presence()]));
            expect(hot.render).toHaveBeenCalledTimes(1);
            await act(async () => useFlowStore.setState({ collabShowViewers: false }));
            expect(hot.render).toHaveBeenCalledTimes(2);
        });
    });

    it("styles headers: neutral bold period tier on cross-ex, side colors on the leaves", async () => {
        const cx = round.sheets.find((s) => s.kind === "cx")!;
        const hot = await mountGrid(cx.id);
        const tier = document.createElement("th");
        props(hot).afterGetColHeader(0, tier, 0);
        expect([...tier.classList]).toEqual(["hd-group"]);
        const leaf = document.createElement("th");
        props(hot).afterGetColHeader(0, leaf, 1);
        expect([...leaf.classList]).toEqual(["hd-neg"]);
        const corner = document.createElement("th");
        props(hot).afterGetColHeader(-1, corner, 1);
        expect(corner.classList.length).toBe(0);
    });
});

describe("edits", () => {
    it("ignores load passes and remote writes", async () => {
        const hot = await mountGrid();
        const before = useFlowStore.getState().round;
        props(hot).afterChange(null, "loadData");
        props(hot).afterChange([[0, 0, "a", "z"]], REMOTE_WRITE);
        expect(useFlowStore.getState().round).toBe(before);
    });

    it("mirrors a typed cell into the replica and snapshots the grid into the store", async () => {
        const hot = await mountGrid();
        hot.data[0][0] = "typed";
        props(hot).afterChange([[0, 0, "1AC case", "typed"]], "edit");
        expect(liveCells(getReplica()!.sheets[flow.id], 0)[0].text).toBe("typed");
        expect(sheetOf(flow.id).data[0]).toEqual(["typed", "1NC off", null, null, null, null, null]);
        expect(sheetOf(flow.id).data).toHaveLength(2);
    });

    it("records an emptied cell as a null text", async () => {
        const hot = await mountGrid();
        hot.data[0][0] = null;
        props(hot).afterChange([[0, 0, "1AC case", null]], "edit");
        expect(liveCells(getReplica()!.sheets[flow.id], 0)[0].text).toBeNull();
    });

    it("breaks the provenance of a cell the edit emptied and repaints", async () => {
        flow.meta = { "0,0": { source: { token: "tok", title: "T" } as never } };
        const hot = await mountGrid();
        hot.data[0][0] = "";
        props(hot).afterChange([[0, 0, "1AC case", ""]], "edit");
        expect(hot.getCellMeta(0, 0).source).toBeUndefined();
        expect(hot.render).toHaveBeenCalled();
    });

    it("leaves provenance alone for a structured write, and does not replicate it", async () => {
        flow.meta = { "0,0": { source: { token: "tok", title: "T" } as never } };
        const hot = await mountGrid();
        hot.data[0][0] = "";
        props(hot).afterChange([[0, 0, "1AC case", ""]], STRUCTURED_WRITE);
        expect(hot.getCellMeta(0, 0).source).toMatchObject({ token: "tok" });
        expect(liveCells(getReplica()!.sheets[flow.id], 0)[0].text).toBe("1AC case");
    });

    it("skips a change whose column is not numeric", async () => {
        const hot = await mountGrid();
        props(hot).afterChange([[0, "name", "a", "b"]], "edit");
        expect(liveCells(getReplica()!.sheets[flow.id], 0)[0].text).toBe("1AC case");
    });

    it("mirrors row inserts and removals as ops, except Handsontable's own", async () => {
        const hot = await mountGrid();
        const height = () => liveCells(getReplica()!.sheets[flow.id], 0).length;
        const start = height();
        props(hot).afterCreateRow(1, 2, "ContextMenu.rowBelow");
        expect(height()).toBe(start + 2);
        props(hot).afterCreateRow(1, 1, "auto");
        expect(height()).toBe(start + 2);
        props(hot).afterCreateRow(1, 1, REMOTE_WRITE);
        expect(height()).toBe(start + 2);
        props(hot).afterRemoveRow(1, 2, [], "ContextMenu.removeRow");
        expect(height()).toBe(start);
        props(hot).afterRemoveRow(0, 1, [], REMOTE_WRITE);
        expect(height()).toBe(start);
    });
});

describe("editing claims", () => {
    it("claims the cell on begin-edit and turns off text assistance", async () => {
        const hot = await mountGrid();
        const claim = vi.fn<(c: HeldCell) => void>();
        setClaimHandler(claim);
        props(hot).afterBeginEditing(1, 2);
        expect(claim).toHaveBeenCalledWith({ sheetId: flow.id, col: modelCol(2), row: 1 });
        expect(hot.input.getAttribute("autocorrect")).toBe("off");
        expect(hot.input.spellcheck).toBe(false);
    });

    it("seeds a fast edit with the cell's text so the key appends", async () => {
        const hot = await mountGrid();
        hot.data[0][0] = "1AC case";
        props(hot).afterBeginEditing(0, 0);
        expect(hot.input.value).toBe("1AC case");
        expect(hot.input.selectionStart).toBe(8);
    });

    it("leaves a full-edit open, an empty cell, and append-off alone", async () => {
        const hot = await mountGrid();
        hot.editor.fullEdit = true;
        props(hot).afterBeginEditing(0, 0);
        expect(hot.input.value).toBe("");
        hot.editor.fullEdit = false;
        props(hot).afterBeginEditing(1, 0);
        expect(hot.input.value).toBe("");
        await act(async () => useFlowStore.setState({ appendEdit: false }));
        props(hot).afterBeginEditing(0, 0);
        expect(hot.input.value).toBe("");
    });

    it("does not claim a pad cell", async () => {
        useFlowStore.setState({ alignSpeeches: true });
        const hot = await mountGrid(neg.id);
        const claim = vi.fn();
        setClaimHandler(claim);
        props(hot).afterBeginEditing(0, 0);
        expect(claim).not.toHaveBeenCalled();
    });

    it("releases both claims when the pane goes away", async () => {
        await mountGrid();
        const claim = vi.fn();
        const cursor = vi.fn();
        setClaimHandler(claim);
        setCursorHandler(cursor);
        await mounted!.unmount();
        mounted = undefined;
        expect(claim).toHaveBeenCalledWith(null);
        expect(cursor).toHaveBeenCalledWith(null);
    });
});

describe("selection", () => {
    it("publishes the cursor in model coordinates and registers the grid as active", async () => {
        const hot = await mountGrid();
        const cursor = vi.fn();
        setCursorHandler(cursor);
        setActiveHot(null, null, null, 0);
        hot.pick(1, 2);
        props(hot).afterSelectionEnd();
        expect(cursor).toHaveBeenCalledWith({ sheetId: flow.id, col: modelCol(2), row: 1 });
        expect(getActiveHot()).toBe(hot);
    });

    it("says nothing when there is no selection", async () => {
        const hot = await mountGrid();
        const cursor = vi.fn();
        setCursorHandler(cursor);
        hot.sel = null;
        props(hot).afterSelectionEnd();
        expect(cursor).not.toHaveBeenCalled();
    });
});

describe("paste", () => {
    beforeEach(() => {
        useFlowStore.setState({ insertPaste: true });
    });

    it("chooses shift-down paste mode when insert-paste is on and overwrite otherwise", async () => {
        const hot = await mountGrid();
        expect(props(hot).copyPaste).toEqual({ pasteMode: "shift_down" });
        await act(async () => useFlowStore.setState({ insertPaste: false }));
        expect(props(hot).copyPaste).toEqual({ pasteMode: "overwrite" });
    });

    it("opens rows in the pasted columns before the text lands, then re-lays the displaced decorations", async () => {
        flow.data = [["a", "b"], ["c", "d"], ["e", "f"]];
        flow.meta = { "1,0": { bold: true } };
        const hot = await mountGrid();
        hot.pick(1, 0);
        const heightOf = (col: number) => liveCells(getReplica()!.sheets[flow.id], col).length;
        const col0 = heightOf(0);
        const col1 = heightOf(1);
        const col2 = heightOf(2);
        props(hot).beforePaste([["x", "y"]]);
        expect(heightOf(0)).toBe(col0 + 1);
        expect(heightOf(1)).toBe(col1 + 1);
        expect(heightOf(2)).toBe(col2);

        props(hot).afterPaste();
        expect(hot.render).toHaveBeenCalled();
        expect(hot.cls(1, 0)).toBe("");
        expect(hot.cls(2, 0)).toBe("flow-bold");
        expect(sheetOf(flow.id).meta["2,0"]).toEqual({ bold: true });
        expect(sheetOf(flow.id).meta["1,0"]).toBeUndefined();
    });

    it("repeats the clipboard block over a taller, wider selection", async () => {
        const hot = await mountGrid();
        hot.pick(0, 0, 3, 2);
        const col2Before = liveCells(getReplica()!.sheets[flow.id], 2).length;
        props(hot).beforePaste([["only"]]);
        expect(liveCells(getReplica()!.sheets[flow.id], 2).length).toBe(col2Before + 4);
    });

    it("does nothing with insert-paste off, an empty clipboard or no selection", async () => {
        const hot = await mountGrid();
        const heights = () => Object.keys(getReplica()!.sheets[flow.id].cells).length;
        const n = heights();
        hot.pick(0, 0);
        props(hot).beforePaste([]);
        hot.sel = null;
        props(hot).beforePaste([["x"]]);
        await act(async () => useFlowStore.setState({ insertPaste: false }));
        hot.pick(0, 0);
        props(hot).beforePaste([["x"]]);
        expect(heights()).toBe(n);
        hot.render.mockClear();
        props(hot).afterPaste();
        expect(hot.render).not.toHaveBeenCalled();
    });

    it("does not open rows for the pad columns of a paste that starts there", async () => {
        useFlowStore.setState({ alignSpeeches: true });
        const hot = await mountGrid(neg.id);
        hot.pick(0, 0);
        const height = (col: number) => liveCells(getReplica()!.sheets[neg.id], col).length;
        const [c0, c1] = [height(0), height(1)];
        props(hot).beforePaste([["p", "q"]]);
        expect(height(0)).toBe(c0 + 1);
        expect(height(1)).toBe(c1);
    });
});

describe("undo / redo", () => {
    it("blocks undo pushes while a move preview is live", async () => {
        const hot = await mountGrid();
        expect(props(hot).beforeUndoStackChange()).toBeUndefined();
        beginMove(hot as never, { startRow: 0, endRow: 0, startCol: 0, endCol: 0 });
        expect(props(hot).beforeUndoStackChange()).toBe(false);
    });

    it("restores decorations after Handsontable's undo and redo, and snapshots", async () => {
        const hot = await mountGrid();
        const action = {};
        onUndoStackChange([], [action]);
        hot.setCellMeta(0, 0, "className", "flow-bold");
        attachMetaUndo({ cols: [0], before: [], after: [[0, 0, "flow-bold"]] });
        props(hot).afterUndoStackChange([], [action]);
        props(hot).afterRedoStackChange([], [action]);
        onRedoStackChange([], [action]);
        props(hot).afterUndo();
        expect(hot.cls(0, 0)).toBe("");
        expect(hot.render).toHaveBeenCalled();
        expect(sheetOf(flow.id).meta["0,0"]).toBeUndefined();

        onUndoStackChange([], [action]);
        props(hot).afterRedo();
        expect(hot.cls(0, 0)).toBe("flow-bold");
        expect(sheetOf(flow.id).meta["0,0"]).toEqual({ bold: true });
    });

    it("does nothing when no decoration snapshot belongs to the action", async () => {
        const hot = await mountGrid();
        resetMetaUndo();
        hot.render.mockClear();
        props(hot).afterUndo();
        props(hot).afterRedo();
        expect(hot.render).not.toHaveBeenCalled();
    });
});

describe("keyboard", () => {
    describe("editor open", () => {
        it("leaves every key to the editor", async () => {
            const hot = await mountGrid();
            hot.editor.open = true;
            const out = press(hot, { key: "a" });
            expect(out).toEqual({ result: undefined, prevented: false, stopped: false });
            expect(press(hot, { key: "ArrowDown", ctrlKey: true }).result).toBeUndefined();
        });
    });

    describe("move mode", () => {
        let hot: GridHot;
        beforeEach(async () => {
            flow.data = [["a0"], ["a1"], [null], ["a3"], [null], [null], ["a6"]];
            hot = await mountGrid();
            hot.load(hot.settings.data!);
            hot.pick(1, 0);
            beginMove(hot as never, { startRow: 1, endRow: 1, startCol: 0, endCol: 0 });
        });

        it("swallows ordinary keys", () => {
            expect(press(hot, { key: "x" })).toEqual({ result: false, prevented: true, stopped: true });
            expect(press(hot, { key: "ArrowLeft" }).result).toBe(false);
        });

        it("nudges the block with the arrows and redraws its selection", () => {
            press(hot, { key: "ArrowDown" });
            expect(hot.data[2][0]).toBe("a1");
            expect(hot.selectCellsCalls.at(-1)).toEqual([[2, 0, 2, 0]]);
            expect(hot.render).toHaveBeenCalled();
            press(hot, { key: "ArrowUp" });
            expect(hot.data[1][0]).toBe("a1");
        });

        it("lands against the next filled cell on Ctrl+Arrow", () => {
            press(hot, { key: "ArrowDown", ctrlKey: true });
            expect(movingBlockStart()).toBe(3);
            expect(hot.data[2][0]).toBe("a3");
            press(hot, { key: "ArrowUp", metaKey: true });
            expect(movingBlockStart()).toBeLessThan(3);
        });

        const movingBlockStart = () => hot.data.findIndex((r) => r[0] === "a1");

        it("reverts on Escape", () => {
            press(hot, { key: "ArrowDown" });
            press(hot, { key: "Escape" });
            expect(isMovingIn(hot as never)).toBe(false);
            expect(hot.data[1][0]).toBe("a1");
            expect(hot.data[2][0]).toBeNull();
        });

        it("commits on Enter: one batch, a store snapshot, and span ops for the peers", () => {
            press(hot, { key: "ArrowDown" });
            const batches = hot.batched;
            press(hot, { key: "Enter" });
            expect(isMovingIn(hot as never)).toBe(false);
            expect(hot.batched).toBe(batches + 1);
            const replica = liveCells(getReplica()!.sheets[flow.id], 0).map((c) => c.text);
            expect(replica[2]).toBe("a1");
            expect(replica[1]).toBeNull();
            expect(sheetOf(flow.id).data[2][0]).toBe("a1");
        });
    });

    describe("bound commands", () => {
        it("runs a command bound to Ctrl+Arrow instead of jumping the cursor", async () => {
            useFlowStore.setState({ keymapOverrides: { "view.zoomIn": "Ctrl+ArrowUp" } });
            const hot = await mountGrid();
            hot.pick(1, 1);
            hot.selectCalls.length = 0;
            expect(press(hot, { key: "ArrowUp", ctrlKey: true })).toMatchObject({ result: false, prevented: true, stopped: true });
            expect(cmd.executeCommand).toHaveBeenCalledWith("view.zoomIn");
            expect(hot.selectCalls).toHaveLength(0);
        });

        it("runs a bare-key command without letting the grid fast-edit", async () => {
            useFlowStore.setState({ keymapOverrides: { "help.open": "F9" } });
            const hot = await mountGrid();
            const out = press(hot, { key: "F9" });
            expect(cmd.executeCommand).toHaveBeenCalledWith("help.open");
            expect(out).toMatchObject({ prevented: true, stopped: true, result: undefined });
        });

        it("lets an unbound Ctrl chord through to the window keymap", async () => {
            const hot = await mountGrid();
            const out = press(hot, { key: "q", ctrlKey: true });
            expect(cmd.executeCommand).not.toHaveBeenCalled();
            expect(out).toEqual({ result: undefined, prevented: false, stopped: false });
        });
    });

    describe("a cell a peer is editing", () => {
        const holding = (over: Partial<Presence> = {}): Presence => ({
            endpointId: PEER,
            sheetId: flow.id,
            col: modelCol(1),
            row: 1,
            heldAt: Date.now(),
            editing: true,
            readOnly: false,
            ...over,
        });
        beforeEach(() => {
            useFlowStore.setState({ contacts: { [PEER]: { endpointId: PEER, name: "Zora" } } as never });
        });

        it("refuses printable and editing keys and names the holder", async () => {
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
            vi.setSystemTime(NOW);
            const hot = await mountGrid();
            setPresences([holding({ heldAt: NOW })]);
            hot.pick(1, 1);
            for (const k of ["x", "Backspace", "Delete", "F2"]) {
                act(() => {
                    expect(press(hot, { key: k })).toMatchObject({ result: false, prevented: true, stopped: true });
                });
            }
            expect(document.querySelector("[data-testid=lock-hint]")!.textContent).toBe("Zora is editing this cell");
        });

        it("clears the hint after two seconds, and a later refusal restarts the clock", async () => {
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
            vi.setSystemTime(NOW);
            const hot = await mountGrid();
            setPresences([holding({ heldAt: NOW })]);
            hot.pick(1, 1);
            act(() => void press(hot, { key: "x" }));
            act(() => void vi.advanceTimersByTime(1_500));
            setPresences([holding({ heldAt: Date.now() })]);
            act(() => void press(hot, { key: "y" }));
            act(() => void vi.advanceTimersByTime(1_500));
            expect(document.querySelector("[data-testid=lock-hint]")).not.toBeNull();
            act(() => void vi.advanceTimersByTime(600));
            expect(document.querySelector("[data-testid=lock-hint]")).toBeNull();
        });

        it("lets navigation through, and a modified key, and a cell nobody holds", async () => {
            const hot = await mountGrid();
            setPresences([holding()]);
            hot.pick(1, 1);
            expect(press(hot, { key: "ArrowRight" }).result).toBeUndefined();
            expect(press(hot, { key: "x", ctrlKey: true }).result).toBeUndefined();
            hot.pick(0, 0);
            expect(press(hot, { key: "x" }).result).toBeUndefined();
            expect(document.querySelector("[data-testid=lock-hint]")).toBeNull();
        });

        it("does not block a peer who is only parked on the cell", async () => {
            const hot = await mountGrid();
            setPresences([holding({ editing: false })]);
            hot.pick(1, 1);
            expect(press(hot, { key: "x" }).result).toBeUndefined();
        });

        it("still runs a command bound to a bare key on a held cell", async () => {
            useFlowStore.setState({ keymapOverrides: { "help.open": "F9" } });
            const hot = await mountGrid();
            setPresences([holding()]);
            hot.pick(1, 1);
            press(hot, { key: "F9" });
            expect(cmd.executeCommand).toHaveBeenCalledWith("help.open");
        });

        it("cancels the pending hint timer on unmount", async () => {
            vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
            vi.setSystemTime(NOW);
            const hot = await mountGrid();
            setPresences([holding({ heldAt: NOW })]);
            hot.pick(1, 1);
            act(() => void press(hot, { key: "x" }));
            expect(vi.getTimerCount()).toBe(1);
            await mounted!.unmount();
            mounted = undefined;
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    describe("Ctrl/Meta+Arrow jumps", () => {
        let hot: GridHot;
        beforeEach(async () => {
            flow.data = [
                ["a", "b", null, "d"],
                ["e", null, null, "h"],
                [null, null, null, null],
                ["i", "j", "k", null],
            ];
            hot = await mountGrid();
            hot.load(hot.settings.data!);
        });

        it("rides a filled run to its end", () => {
            hot.pick(0, 0);
            expect(press(hot, { key: "ArrowRight", ctrlKey: true })).toMatchObject({ result: false, prevented: true });
            expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
            hot.pick(3, 0);
            press(hot, { key: "ArrowRight", metaKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([3, 2, 3, 2, undefined]);
        });

        it("skips empties to the next filled cell", () => {
            hot.pick(0, 1);
            press(hot, { key: "ArrowRight", ctrlKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([0, 3, 0, 3, undefined]);
        });

        it("stops at the sheet edge when nothing filled remains", () => {
            hot.pick(3, 2);
            press(hot, { key: "ArrowRight", ctrlKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([3, 6, 3, 6, undefined]);
            hot.pick(0, 0);
            press(hot, { key: "ArrowDown", ctrlKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([1, 0, 1, 0, undefined]);
            press(hot, { key: "ArrowDown", ctrlKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([3, 0, 3, 0, undefined]);
        });

        it("does not move off the edge", () => {
            hot.pick(0, 0);
            hot.selectCalls.length = 0;
            press(hot, { key: "ArrowUp", ctrlKey: true });
            press(hot, { key: "ArrowLeft", ctrlKey: true });
            expect(hot.selectCalls.at(-1)).toEqual([0, 0, 0, 0, undefined]);
        });

        it("extends the range from its moving edge on Shift", () => {
            hot.pick(0, 0, 0, 1);
            press(hot, { key: "ArrowRight", ctrlKey: true, shiftKey: true });
            expect(hot.selection.setRangeEnd).toHaveBeenCalledWith({ row: 0, col: 3 });
        });

        it("refuses to jump with no selection", () => {
            hot.sel = null;
            expect(press(hot, { key: "ArrowRight", ctrlKey: true })).toMatchObject({ result: false, prevented: true });
        });
    });
});

describe("remote changes", () => {
    const apply = (op: CollabOp, actor = "peer"): { before: CollabDoc; after: CollabDoc } => {
        const before = getReplica()!;
        const after = applyOp(before, op, { actor, clock: createClock(actor) });
        replaceReplicaDoc(after);
        return { before, after };
    };

    it("writes a partner's text onto the grid as a remote write, without recording it", async () => {
        const hot = await mountGrid();
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "partner" });
        await act(async () => applyRemote(before, after));
        expect(hot.data[0][1]).toBe("partner");
        expect(hot.writes.at(-1)).toMatchObject({ changes: [[0, 1, "partner"]], source: REMOTE_WRITE });
    });

    it("adds rows first when the partner wrote past the bottom", async () => {
        const hot = await mountGrid();
        hot.load([["a", "b", null], ["c", "d", "e"]]);
        const op = (doc: CollabDoc, o: CollabOp) => applyOp(doc, o, { actor: "peer", clock: createClock("peer") });
        const before = getReplica()!;
        let after = before;
        for (let i = 0; i < 3; i++) after = op(after, { kind: "insertRow", sheetId: flow.id, row: 0 });
        const tallest = Math.max(...[0, 1, 2].map((c) => liveCells(after.sheets[flow.id], c).length));
        expect(tallest).toBeGreaterThan(hot.countRows());
        replaceReplicaDoc(after);
        await act(async () => applyRemote(before, after));
        expect(hot.alters).toEqual([
            { action: "insert_row_below", at: 1, amount: tallest - 2, source: REMOTE_WRITE },
        ]);
        expect(hot.countRows()).toBe(tallest);
    });

    it("converts the partner's model column to the pane's pad", async () => {
        useFlowStore.setState({ alignSpeeches: true });
        const hot = await mountGrid(neg.id);
        const { before, after } = apply({ kind: "cellText", sheetId: neg.id, col: 1, row: 0, text: "shifted" });
        await act(async () => applyRemote(before, after));
        expect(hot.data[0][2]).toBe("shifted");
    });

    it("marks a partner's decoration through cell meta", async () => {
        const hot = await mountGrid();
        const { before, after } = apply({ kind: "cellMeta", sheetId: flow.id, col: 0, row: 0, meta: { bold: true } });
        await act(async () => applyRemote(before, after));
        expect(hot.cls(0, 0)).toBe("flow-bold");
    });

    it("moves the cursor with its cell when a partner inserts a row above it, never scrolling", async () => {
        const hot = await mountGrid();
        hot.pick(1, 1);
        const { before, after } = apply({ kind: "insertRow", sheetId: flow.id, row: 0 });
        await act(async () => applyRemote(before, after));
        expect(hot.selectCalls.at(-1)).toEqual([2, 1, 2, 1, false]);
    });

    it("rebases the undo stacks for a structural change", async () => {
        const hot = await mountGrid();
        hot.pick(1, 1);
        hot.undoRedoPlugin.doneActions.push({ actionType: "change", changes: [[1, 1, "a", "b"]] });
        const { before, after } = apply({ kind: "insertRow", sheetId: flow.id, row: 0 });
        await act(async () => applyRemote(before, after));
        const action = hot.undoRedoPlugin.doneActions[0] as { changes: [number, number][] };
        expect(action.changes[0][0]).toBe(2);
    });

    it("holds back the cell under an open editor and writes it once the editor is gone", async () => {
        const hot = await mountGrid();
        hot.pick(0, 1);
        hot.editor.open = true;
        setActiveHot(hot as never, null, flow.id, 0);
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "while typing" });
        await act(async () => applyRemote(before, after));
        expect(hot.data[0][1]).toBe("1NC off");

        props(hot).afterSelectionEnd();
        expect(hot.data[0][1]).toBe("1NC off");

        hot.editor.open = false;
        props(hot).afterSelectionEnd();
        expect(hot.data[0][1]).toBe("while typing");
        expect(hot.writes.at(-1)!.source).toBe(REMOTE_WRITE);
    });

    it("flushes a held cell before the grid is read back into the store", async () => {
        const hot = await mountGrid();
        hot.pick(0, 1);
        hot.editor.open = true;
        setActiveHot(hot as never, null, flow.id, 0);
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "theirs" });
        await act(async () => applyRemote(before, after));
        hot.editor.open = false;
        props(hot).afterChange([[2, 0, null, "x"]], "edit");
        expect(sheetOf(flow.id).data[0][1]).toBe("theirs");
    });

    it("drops a held cell whose row a partner deleted meanwhile", async () => {
        const hot = await mountGrid();
        hot.pick(1, 2);
        hot.editor.open = true;
        setActiveHot(hot as never, null, flow.id, 0);
        const first = apply({ kind: "cellText", sheetId: flow.id, col: 2, row: 1, text: "held" });
        await act(async () => applyRemote(first.before, first.after));
        const second = {
            before: first.after,
            after: applyOp(first.after, { kind: "removeCell", sheetId: flow.id, col: 2, row: 1 }, { actor: "peer", clock: createClock("peer") }),
        };
        replaceReplicaDoc(second.after);
        await act(async () => applyRemote(second.before, second.after));
        hot.editor.open = false;
        const writesBefore = hot.writes.length;
        props(hot).afterSelectionEnd();

        expect(hot.writes.some((w, i) => i >= writesBefore && w.changes.some(([, , t]) => t === "held"))).toBe(false);
    });

    it("forgets a held cell that belonged to a sheet the pane has since left", async () => {
        const hot = await mountGrid();
        hot.pick(0, 1);
        hot.editor.open = true;
        setActiveHot(hot as never, null, flow.id, 0);
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "old sheet" });
        await act(async () => applyRemote(before, after));
        hot.editor.open = false;
        await mounted!.rerender(<HotGrid sheetId={neg.id} pane={1} />);
        const before2 = hot.writes.length;
        props(hot).afterSelectionEnd();
        expect(hot.writes.length).toBe(before2);
    });

    it("does not touch the grid for a sheet the partner removed from under the viewer", async () => {
        const hot = await mountGrid();
        hot.pick(0, 0);
        const { before, after } = apply({ kind: "removeSheet", sheetId: flow.id });
        const writes = hot.writes.length;
        await act(async () => applyRemote(before, after));
        expect(hot.writes.length).toBe(writes);
    });

    it("ignores a merge that arrives with no sheet bound", async () => {
        const hot = await mountGrid("ghost");
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "x" });
        await act(async () => applyRemote(before, after));
        expect(hot.writes).toHaveLength(0);
    });

    it("unregisters its handler on unmount", async () => {
        const hot = await mountGrid();
        const { before, after } = apply({ kind: "cellText", sheetId: flow.id, col: 1, row: 0, text: "late" });
        await mounted!.unmount();
        mounted = undefined;
        applyRemote(before, after);
        expect(hot.writes).toHaveLength(0);
    });

    it("plans a remote apply as if nothing were selected when the cursor is in the pad", async () => {
        useFlowStore.setState({ alignSpeeches: true });
        const hot = await mountGrid(neg.id);
        hot.pick(0, 0);
        const { before, after } = apply({ kind: "insertRow", sheetId: neg.id, row: 0 });
        await act(async () => applyRemote(before, after));
        expect(hot.selectCalls.at(-1)![4]).toBeUndefined();
    });
});

describe("view and focus effects", () => {
    it("re-measures the grid when the zoom changes and scales the wrapper", async () => {
        const hot = await mountGrid();
        hot.refreshDimensions.mockClear();
        await act(async () => useFlowStore.setState({ gridZoom: 1.5 }));
        expect(hot.refreshDimensions).toHaveBeenCalledTimes(1);
        const zoomEl = document.querySelector<HTMLElement>("[data-testid=grid-zoom]")!;
        expect(zoomEl.style.zoom).toBe("1.5");
    });

    describe("Mod+scroll zoom", () => {
        const wheel = (init: WheelEventInit) => {
            const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
            document.querySelector("[data-testid=hot-grid]")!.dispatchEvent(e);
            return e;
        };

        it("zooms in on Ctrl+wheel up and out on Meta+wheel down, and swallows the gesture", async () => {
            await mountGrid();
            const up = wheel({ ctrlKey: true, deltaY: -10 });
            expect(up.defaultPrevented).toBe(true);
            expect(useFlowStore.getState().gridZoom).toBeCloseTo(1.1, 5);
            wheel({ metaKey: true, deltaY: 10 });
            wheel({ metaKey: true, deltaY: 10 });
            expect(useFlowStore.getState().gridZoom).toBeCloseTo(0.9, 5);
        });

        it("leaves a plain wheel to scroll the grid", async () => {
            await mountGrid();
            const e = wheel({ deltaY: -10 });
            expect(e.defaultPrevented).toBe(false);
            expect(useFlowStore.getState().gridZoom).toBe(1);
        });

        it("goes inert, not to the browser's page zoom, when scroll zoom is off", async () => {
            useFlowStore.setState({ scrollZoom: false });
            await mountGrid();
            const e = wheel({ ctrlKey: true, deltaY: -10 });
            expect(e.defaultPrevented).toBe(true);
            expect(useFlowStore.getState().gridZoom).toBe(1);
        });
    });

    describe("split panes", () => {
        it("marks an unfocused pane blurred and does not own the active grid", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1 });
            setActiveHot(null, null, null, 0);
            const hot = await mountGrid(neg.id, 2);
            expect(document.querySelector("[data-testid=hot-grid]")!.className).toContain("ht-blurred");
            expect(getActiveHot()).not.toBe(hot);
        });

        it("claims the active grid and its DOM focus when focus moves to it", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1 });
            const hot = await mountGrid(neg.id, 2);
            hot.pick(1, 1);
            hot.selectCalls.length = 0;
            await act(async () => useFlowStore.setState({ focusedPane: 2 }));
            expect(getActiveHot()).toBe(hot);
            expect(document.querySelector("[data-testid=hot-grid]")!.className).not.toContain("ht-blurred");
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([1, 1, 1, 1, undefined]);
        });

        it("falls back to the first cell, past any pad, when the pane has no selection", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1, alignSpeeches: true });
            const hot = await mountGrid(neg.id, 2);
            hot.sel = null;
            hot.selectCalls.length = 0;
            await act(async () => useFlowStore.setState({ focusedPane: 2 }));
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
        });

        it("cancels the pending focus frame if the pane goes away first", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1 });
            const hot = await mountGrid(neg.id, 2);
            hot.selectCalls.length = 0;
            await act(async () => useFlowStore.setState({ focusedPane: 2 }));
            await mounted!.unmount();
            mounted = undefined;
            await runFrames();
            expect(hot.selectCalls).toHaveLength(0);
        });

        it("focuses this pane when its selection ends", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1 });
            const hot = await mountGrid(neg.id, 2);
            hot.pick(0, 0);
            props(hot).afterSelectionEnd();
            expect(useFlowStore.getState().focusedPane).toBe(2);
        });
    });

    describe("search jump", () => {
        it("selects the target cell on the next frame and flashes it", async () => {
            const hot = await mountGrid();
            await act(async () => useFlowStore.getState().revealCell(flow.id, 1, 2));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([1, 2, 1, 2, undefined]);
            expect(hot.animate).toHaveBeenCalledTimes(1);
            expect(hot.animate.mock.calls[0][1]).toMatchObject({ duration: 600 });
        });

        it("lands past the pad on an aligned sheet", async () => {
            useFlowStore.setState({ alignSpeeches: true });
            const hot = await mountGrid(neg.id);
            await act(async () => useFlowStore.setState({ revealTarget: { sheetId: neg.id, row: 0, col: 0 } }));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
        });

        it("ignores a target on another sheet", async () => {
            const hot = await mountGrid();
            await act(async () => useFlowStore.setState({ revealTarget: { sheetId: neg.id, row: 0, col: 0 } }));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls).toHaveLength(0);
        });
    });

    describe("speech switch", () => {
        it("seeds every sheet's cursor and selects the speech's column on the focused pane", async () => {
            const hot = await mountGrid();
            await act(async () => useFlowStore.setState({ speechTarget: { speechId: "2ac" } }));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([0, 2, 0, 2, undefined]);
            await mounted!.rerender(<HotGrid sheetId={neg.id} pane={1} />);
            expect(hot.selectCalls.at(-1)).toEqual([0, 1, 0, 1, undefined]);
        });

        it("only seeds a pane that is not focused", async () => {
            useFlowStore.setState({ splitSheetId: neg.id, focusedPane: 1 });
            const hot = await mountGrid(neg.id, 2);
            await act(async () => useFlowStore.setState({ speechTarget: { speechId: "2ar" } }));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls).toHaveLength(0);
        });

        it("falls back to the first column for a speech the sheet does not carry", async () => {
            const hot = await mountGrid(neg.id);
            await act(async () => useFlowStore.setState({ speechTarget: { speechId: "1ac" } }));
            hot.selectCalls.length = 0;
            await runFrames();
            expect(hot.selectCalls.at(-1)).toEqual([0, 0, 0, 0, undefined]);
        });
    });
});

describe("viewers", () => {
    it("makes the whole pane read-only and removes the context menu", async () => {
        useCollabStore.setState({ selfRole: "viewer" });
        const hot = await mountGrid();
        expect(props(hot).readOnly).toBe(true);
        expect(props(hot).contextMenu).toBe(false);
        expect(props(hot).cells(3, 3)).toEqual({ readOnly: true });
    });

    it("gives an editor the flow context menu and editable cells", async () => {
        const hot = await mountGrid();
        expect(props(hot).readOnly).toBe(false);
        expect(props(hot).contextMenu).toContain("row_above");
        expect(props(hot).cells(3, 3)).toEqual({ readOnly: false });
    });
});

describe("misc wiring", () => {
    it("hands Handsontable data and headers only through the sheet effect, not as props", async () => {
        const hot = await mountGrid();
        expect(props(hot).data).toBeUndefined();
        expect(props(hot).colHeaders).toBeUndefined();
        expect(props(hot).minSpareRows).toBe(1);
        expect(props(hot).colWidths).toBe(280);
    });
});
