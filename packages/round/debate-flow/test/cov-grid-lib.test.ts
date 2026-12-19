// @vitest-environment jsdom
/**
 * The small grid-layer modules: presence decoration, the right-click menu,
 * the active-grid registry, the presence and remote bridges, and the plain
 * text input helpers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const bridge = vi.hoisted(() => ({ jumpToSource: vi.fn(async () => {}) }));
vi.mock("../src/lib/bridge/commands", () => bridge);

const enabled = vi.hoisted(() => ({ live: true }));
vi.mock("../src/lib/bridge/enabled", () => ({ debateEditorLive: () => enabled.live }));

import type { Presence } from "../src/lib/collab/presence";
import { PRESENCE_TTL_MS } from "../src/lib/collab/presence";
import type { CollabDoc } from "../src/lib/collab/types";
import { modelCol } from "../src/lib/grid/colSpace";
import { FLOW_CONTEXT_MENU, JUMP_TO_SOURCE_ITEM, type MenuGrid } from "../src/lib/grid/contextMenu";
import {
    focusActiveHot,
    getActiveHot,
    getActiveSheetId,
    getActiveSpacers,
    notifyGridMutated,
    setActiveHot,
} from "../src/lib/grid/hotInstance";
import { disableTextAssistance, seedAppend } from "../src/lib/grid/plainTextInput";
import {
    claimCell,
    claimCursor,
    editingHere,
    getPresences,
    onPresenceChanged,
    setClaimHandler,
    setCursorHandler,
    setPresences,
} from "../src/lib/grid/presenceBridge";
import {
    LOCK_CLASS,
    lockLabel,
    PEER_CLASS,
    peerInitial,
    presenceOn,
} from "../src/lib/grid/presenceDecor";
import { applyRemote, setRemoteApply } from "../src/lib/grid/remoteBridge";

const peer = (over: Partial<Presence> = {}): Presence => ({
    endpointId: "a".repeat(64),
    sheetId: "s1",
    col: modelCol(1),
    row: 4,
    heldAt: 1_000,
    editing: false,
    readOnly: false,
    ...over,
});

describe("presenceDecor", () => {
    it("exposes distinct marker classes", () => {
        expect(PEER_CLASS).not.toBe(LOCK_CLASS);
    });

    it("finds the peer on a cell and nobody elsewhere", () => {
        const list = [peer()];
        expect(presenceOn(list, "s1", modelCol(1), 4, 1_000)?.endpointId).toBe("a".repeat(64));
        expect(presenceOn(list, "s1", modelCol(1), 5, 1_000)).toBeNull();
        expect(presenceOn(list, "s1", modelCol(0), 4, 1_000)).toBeNull();
        expect(presenceOn(list, "s2", modelCol(1), 4, 1_000)).toBeNull();
    });

    it("stops decorating once the entry outlives the TTL", () => {
        const list = [peer({ heldAt: 0 })];
        expect(presenceOn(list, "s1", modelCol(1), 4, PRESENCE_TTL_MS)).not.toBeNull();
        expect(presenceOn(list, "s1", modelCol(1), 4, PRESENCE_TTL_MS + 1)).toBeNull();
    });

    it("hides a viewer's marker only when viewers are turned off", () => {
        const list = [peer({ readOnly: true })];
        expect(presenceOn(list, "s1", modelCol(1), 4, 1_000)).not.toBeNull();
        expect(presenceOn(list, "s1", modelCol(1), 4, 1_000, false)).toBeNull();
        const writer = [peer({ readOnly: false })];
        expect(presenceOn(writer, "s1", modelCol(1), 4, 1_000, false)).not.toBeNull();
    });

    it("badges a peer by the first letter or digit of their name, uppercased", () => {
        expect(peerInitial("alice")).toBe("A");
        expect(peerInitial("  --bob")).toBe("B");
        expect(peerInitial("7th Seat")).toBe("7");
        expect(peerInitial("élodie")).toBe("É");
        expect(peerInitial("日本")).toBe("日");
    });

    it("falls back to a bullet when the name has no letter or digit", () => {
        expect(peerInitial("")).toBe("*");
        expect(peerInitial("!!! ---")).toBe("*");
    });

    it("names the holder of a cell only while their editor is open", () => {
        const nameOf = (id: string) => `name:${id.slice(0, 2)}`;
        const editing = [peer({ editing: true })];
        expect(lockLabel(editing, "s1", modelCol(1), 4, 1_000, nameOf)).toBe("name:aa");
        const parked = [peer({ editing: false })];
        expect(lockLabel(parked, "s1", modelCol(1), 4, 1_000, nameOf)).toBeNull();
        expect(lockLabel(editing, "s1", modelCol(1), 4, 1_000 + PRESENCE_TTL_MS + 1, nameOf)).toBeNull();
        expect(lockLabel(editing, "s1", modelCol(2), 4, 1_000, nameOf)).toBeNull();
    });
});

describe("FLOW_CONTEXT_MENU", () => {
    const grid = (selection: [number, number, number, number] | undefined, source?: unknown): MenuGrid => ({
        getSelectedLast: () => selection,
        getCellMeta: () => ({ source }),
    });

    beforeEach(() => {
        enabled.live = true;
        bridge.jumpToSource.mockClear();
    });

    it("lists the row items then the jump item", () => {
        expect(FLOW_CONTEXT_MENU.slice(0, 4)).toEqual(["row_above", "row_below", "remove_row", "---------"]);
        expect(FLOW_CONTEXT_MENU[4]).toBe(JUMP_TO_SOURCE_ITEM);
    });

    it("hides the jump item when the Debate Editor integration is off", () => {
        enabled.live = false;
        const g = grid([0, 0, 0, 0], { token: "t" });
        expect(JUMP_TO_SOURCE_ITEM.hidden.call(g)).toBe(true);
    });

    it("hides the jump item on a cell typed here or with no selection", () => {
        expect(JUMP_TO_SOURCE_ITEM.hidden.call(grid([0, 0, 0, 0], undefined))).toBe(true);
        expect(JUMP_TO_SOURCE_ITEM.hidden.call(grid(undefined))).toBe(true);
    });

    it("shows the jump item on a cell that carries a source and jumps to it", () => {
        const source = { token: "tok", title: "Doc" };
        const g = grid([2, 3, 2, 3], source);
        expect(JUMP_TO_SOURCE_ITEM.hidden.call(g)).toBe(false);
        JUMP_TO_SOURCE_ITEM.callback.call(g);
        expect(bridge.jumpToSource).toHaveBeenCalledWith(source);
    });

    it("hands the jump a null source when nothing is selected", () => {
        JUMP_TO_SOURCE_ITEM.callback.call(grid(undefined));
        expect(bridge.jumpToSource).toHaveBeenCalledWith(null);
    });
});

describe("hotInstance registry", () => {
    afterEach(() => setActiveHot(null, null, null, 0));

    it("publishes the grid, its sheet, its pad and the mutation callback together", () => {
        const mutated = vi.fn();
        const hot = {} as never;
        setActiveHot(hot, mutated, "s9", 3);
        expect(getActiveHot()).toBe(hot);
        expect(getActiveSheetId()).toBe("s9");
        expect(getActiveSpacers()).toBe(3);
        notifyGridMutated();
        expect(mutated).toHaveBeenCalledTimes(1);
    });

    it("tolerates a notify with nothing registered", () => {
        setActiveHot(null, null, null, 0);
        expect(() => notifyGridMutated()).not.toThrow();
        expect(getActiveHot()).toBeNull();
    });

    it("refuses to focus when no grid is mounted", () => {
        expect(focusActiveHot()).toBe(false);
    });

    it("re-selects the remembered cell, or the first real column past the pad", () => {
        const selectCell = vi.fn();
        let sel: [number, number, number, number] | undefined = [5, 4, 5, 4];
        const hot = { getSelectedLast: () => sel, selectCell } as never;
        setActiveHot(hot, null, "s", 2);
        expect(focusActiveHot()).toBe(true);
        expect(selectCell).toHaveBeenLastCalledWith(5, 4);
        sel = undefined;
        expect(focusActiveHot()).toBe(true);
        expect(selectCell).toHaveBeenLastCalledWith(0, 2);
    });
});

describe("presenceBridge", () => {
    afterEach(() => {
        setPresences([]);
        setClaimHandler(null);
        setCursorHandler(null);
        setActiveHot(null, null, null, 0);
    });

    it("stores the table, notifies every subscriber and drops only the caller on unsubscribe", () => {
        const a = vi.fn();
        const b = vi.fn();
        const offA = onPresenceChanged(a);
        onPresenceChanged(b);
        const table = [peer()];
        setPresences(table);
        expect(getPresences()).toBe(table);
        expect(a).toHaveBeenCalledTimes(1);
        expect(b).toHaveBeenCalledTimes(1);
        offA();
        setPresences([]);
        expect(a).toHaveBeenCalledTimes(1);
        expect(b).toHaveBeenCalledTimes(2);
    });

    it("keeps one shared identity for every empty table", () => {
        setPresences([peer()]);
        setPresences([]);
        const first = getPresences();
        setPresences([]);
        expect(getPresences()).toBe(first);
        expect(first).toHaveLength(0);
    });

    it("routes claims and cursors to the registered session and is silent without one", () => {
        expect(() => claimCell(null)).not.toThrow();
        expect(() => claimCursor(null)).not.toThrow();
        const claim = vi.fn();
        const cursor = vi.fn();
        setClaimHandler(claim);
        setCursorHandler(cursor);
        const cell = { sheetId: "s", col: modelCol(2), row: 1 };
        claimCell(cell);
        claimCursor(cell);
        claimCell(null);
        expect(claim.mock.calls).toEqual([[cell], [null]]);
        expect(cursor.mock.calls).toEqual([[cell]]);
    });

    it("answers editingHere from the active grid's editor", () => {
        expect(editingHere()).toBe(false);
        let opened = true;
        const hot = { getActiveEditor: () => ({ isOpened: () => opened }) } as never;
        setActiveHot(hot, null, "s", 0);
        expect(editingHere()).toBe(true);
        opened = false;
        expect(editingHere()).toBe(false);
        setActiveHot({ getActiveEditor: () => undefined } as never, null, "s", 0);
        expect(editingHere()).toBe(false);
    });
});

describe("remoteBridge", () => {
    afterEach(() => setRemoteApply(null));

    it("hands a merge to the registered grid and is a no-op with none", () => {
        const before = { id: "b" } as unknown as CollabDoc;
        const after = { id: "a" } as unknown as CollabDoc;
        expect(() => applyRemote(before, after)).not.toThrow();
        const handler = vi.fn();
        setRemoteApply(handler);
        applyRemote(before, after);
        expect(handler).toHaveBeenCalledWith(before, after);
        setRemoteApply(null);
        applyRemote(before, after);
        expect(handler).toHaveBeenCalledTimes(1);
    });
});

describe("plainTextInput", () => {
    it("turns off every kind of text assistance", () => {
        const input = document.createElement("textarea");
        input.spellcheck = true;
        disableTextAssistance(input);
        expect(input.getAttribute("autocorrect")).toBe("off");
        expect(input.getAttribute("autocapitalize")).toBe("off");
        expect(input.getAttribute("autocomplete")).toBe("off");
        expect(input.spellcheck).toBe(false);
    });

    it("seeds the editor with the cell's text and parks the caret at the end", () => {
        const input = document.createElement("textarea");
        document.body.append(input);
        seedAppend(input, "Link turn");
        expect(input.value).toBe("Link turn");
        expect(input.selectionStart).toBe(9);
        expect(input.selectionEnd).toBe(9);
        input.remove();
    });
});
