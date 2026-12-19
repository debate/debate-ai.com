// @vitest-environment jsdom
/**
 * The workspace shell: one pane per sheet, a second pane in split mode, the
 * empty state, and the lazily loaded RFD drawer. The heavy children (grid,
 * sidebar, palettes, drawer) are stubbed so only the layout logic is under test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const keymap = vi.hoisted(() => ({ useKeymap: vi.fn() }));
vi.mock("../src/lib/keymap/useKeymap", () => keymap);

const grids = vi.hoisted(() => ({ mounts: [] as string[], unmounts: [] as string[] }));
vi.mock("../src/components/flow/HotGrid", async () => {
    const React = await import("react");
    return {
        default: ({ sheetId, pane }: { sheetId: string; pane: number }) => {
            React.useEffect(() => {
                grids.mounts.push(`${pane}:${sheetId}`);
                return () => void grids.unmounts.push(`${pane}:${sheetId}`);
            }, [pane, sheetId]);
            return <div data-testid={`grid-${pane}`} data-sheet={sheetId} />;
        },
    };
});
vi.mock("../src/components/flow/RfdDrawer", () => ({ default: () => <div data-testid="rfd-stub" /> }));
vi.mock("../src/components/flow/Sidebar", () => ({ default: () => <aside data-testid="sidebar-stub" /> }));
vi.mock("../src/components/flow/InfoPanel", () => ({ default: () => <div data-testid="info-stub" /> }));
vi.mock("../src/components/flow/PrintView", () => ({ default: () => <div data-testid="print-stub" /> }));
vi.mock("../src/components/flow/header/RoundHeader", () => ({ default: () => <header data-testid="header-stub" /> }));
vi.mock("../src/components/palette/SearchPalette", () => ({ default: () => <div data-testid="search-stub" /> }));
vi.mock("../src/components/palette/KeybindingsCheatsheet", () => ({ default: () => <div data-testid="cheat-stub" /> }));

import Workspace from "../src/components/flow/Workspace";
import { makeFlowRound, type FlowRound } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
let round: FlowRound;
const $ = (testid: string) => document.querySelector<HTMLElement>(`[data-testid=${testid}]`);
const flowSheets = () => round.sheets.filter((s) => s.kind === "flow");

beforeEach(async () => {
    vi.clearAllMocks();
    grids.mounts.length = 0;
    grids.unmounts.length = 0;
    round = makeFlowRound({ event: "policy" });
    round.sheets.push({ ...flowSheets()[0], id: "neg-1", title: "1NC", group: "neg", order: 1 });
    useFlowStore.setState({
        round,
        activeSheetId: flowSheets()[0].id,
        splitSheetId: null,
        focusedPane: 1,
        rfdOpen: false,
    });
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("Workspace", () => {
    it("installs the keymap and lays out the chrome around the active sheet's grid", async () => {
        mounted = await mount(<Workspace />);
        expect(keymap.useKeymap).toHaveBeenCalled();
        for (const id of ["header-stub", "sidebar-stub", "search-stub", "info-stub", "cheat-stub", "print-stub"]) {
            expect($(id)).not.toBeNull();
        }
        expect($("grid-1")!.dataset.sheet).toBe(flowSheets()[0].id);
        expect($("pane-1")!.textContent).toContain(flowSheets()[0].title);
        expect($("pane-2")).toBeNull();
        expect($("workspace-content")!.className).toContain("no-print");
    });

    it("shows the empty state, naming both sides, when no sheet is selected", async () => {
        useFlowStore.setState({ activeSheetId: null });
        mounted = await mount(<Workspace />);
        expect($("pane-1")).toBeNull();
        expect($("grid-1")).toBeNull();
        const text = $("workspace-content")!.textContent!;
        expect(text).toContain("No sheet selected");
        expect(text).toContain("+ Aff");
        expect(text).toContain("+ Neg");
    });

    it("uses the event's own side labels in the empty state", async () => {
        useFlowStore.setState({ activeSheetId: null, round: { ...round, event: "parli" } });
        mounted = await mount(<Workspace />);
        const text = $("workspace-content")!.textContent!;
        expect(text).toContain("No sheet selected");
        expect(text).toContain("+ Gov");
        expect(text).toContain("+ Opp");
        expect(text).not.toContain("+ Aff");
    });

    it("adds a second pane in split mode without remounting the first grid", async () => {
        mounted = await mount(<Workspace />);
        const mountsBefore = grids.mounts.length;
        await flush(() => useFlowStore.setState({ splitSheetId: "neg-1" }));
        expect($("pane-2")).not.toBeNull();
        expect($("grid-2")!.dataset.sheet).toBe("neg-1");
        expect($("pane-1")!.contains($("grid-1"))).toBe(true);
        expect(grids.unmounts).toEqual([]);
        expect(grids.mounts.length).toBe(mountsBefore + 1);
        expect($("pane-1")!.textContent).toContain("Tab 1");
        expect($("pane-2")!.textContent).toContain("Tab 2");
        expect($("pane-2")!.textContent).toContain("1NC");
    });

    it("tears the second grid down when split closes", async () => {
        useFlowStore.setState({ splitSheetId: "neg-1" });
        mounted = await mount(<Workspace />);
        await flush(() => useFlowStore.setState({ splitSheetId: null }));
        expect($("pane-2")).toBeNull();
        expect(grids.unmounts).toEqual(["2:neg-1"]);
        expect($("pane-1")!.textContent).not.toContain("Tab 1");
    });

    it("titles a pane with an empty string for a sheet the round no longer holds", async () => {
        useFlowStore.setState({ splitSheetId: "ghost" });
        mounted = await mount(<Workspace />);
        expect($("pane-2")).not.toBeNull();
        expect($("grid-2")!.dataset.sheet).toBe("ghost");
    });

    it("loads the RFD drawer only while it is open", async () => {
        mounted = await mount(<Workspace />);
        expect($("rfd-stub")).toBeNull();
        await flush(() => useFlowStore.setState({ rfdOpen: true }));
        await flush();
        expect($("rfd-stub")).not.toBeNull();
        await flush(() => useFlowStore.setState({ rfdOpen: false }));
        expect($("rfd-stub")).toBeNull();
    });

    it("renders no drawer without a round even when rfdOpen is set", async () => {
        useFlowStore.setState({ rfdOpen: true, round: null, activeSheetId: null });
        mounted = await mount(<Workspace />);
        await flush();
        expect($("rfd-stub")).toBeNull();
    });
});
