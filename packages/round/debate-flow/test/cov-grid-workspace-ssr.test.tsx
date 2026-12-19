// @vitest-environment jsdom
/**
 * The server build swaps the browser-only grid and RFD drawer for empty
 * stand-ins, so prerendering never pulls Handsontable or CodeMirror in.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.hoisted(() => {
    (import.meta.env as { SSR: boolean }).SSR = true;
});

const loaded = vi.hoisted(() => ({ grid: vi.fn(), drawer: vi.fn() }));
vi.mock("../src/components/flow/HotGrid", () => {
    loaded.grid();
    return { default: () => <div data-testid="real-grid" /> };
});
vi.mock("../src/components/flow/RfdDrawer", () => {
    loaded.drawer();
    return { default: () => <div data-testid="real-drawer" /> };
});
vi.mock("../src/lib/keymap/useKeymap", () => ({ useKeymap: vi.fn() }));
vi.mock("../src/components/flow/Sidebar", () => ({ default: () => null }));
vi.mock("../src/components/flow/InfoPanel", () => ({ default: () => null }));
vi.mock("../src/components/flow/PrintView", () => ({ default: () => null }));
vi.mock("../src/components/flow/header/RoundHeader", () => ({ default: () => null }));
vi.mock("../src/components/palette/SearchPalette", () => ({ default: () => null }));
vi.mock("../src/components/palette/KeybindingsCheatsheet", () => ({ default: () => null }));

import Workspace from "../src/components/flow/Workspace";
import { makeFlowRound } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("Workspace in the server build", () => {
    it("renders the pane chrome with empty stand-ins and never loads the heavy modules", async () => {
        const round = makeFlowRound({ event: "policy" });
        const sheet = round.sheets.find((s) => s.kind === "flow")!;
        useFlowStore.setState({ round, activeSheetId: sheet.id, splitSheetId: null, rfdOpen: true });
        mounted = await mount(<Workspace />);
        await flush();
        await flush();
        expect(document.querySelector("[data-testid=pane-1]")).not.toBeNull();
        expect(document.querySelector("[data-testid=real-grid]")).toBeNull();
        expect(document.querySelector("[data-testid=real-drawer]")).toBeNull();
        expect(loaded.grid).not.toHaveBeenCalled();
        expect(loaded.drawer).not.toHaveBeenCalled();
    });
});
