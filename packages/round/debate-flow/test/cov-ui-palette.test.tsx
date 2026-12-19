// @vitest-environment jsdom
/**
 * `SearchPalette` (cell search, ">" command mode, keyboard navigation,
 * paging) and `KeybindingsCheatsheet`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const cmd = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("../src/lib/commands/commands", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    executeCommand: cmd.executeCommand,
}));

const desk = vi.hoisted(() => ({ on: false }));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isDesktop: () => desk.on,
}));

import KeybindingsCheatsheet from "../src/components/palette/KeybindingsCheatsheet";
import SearchPalette from "../src/components/palette/SearchPalette";
import { makeFlowRound } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { click, flush, key, mount, typeInto, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const input = () => $("search-palette-input") as HTMLInputElement;
const rowTexts = () => Array.from(document.querySelectorAll("[role=option]")).map((r) => r.textContent ?? "");
const state = () => useFlowStore.getState();

function loadRound() {
    const round = makeFlowRound({ event: "policy" });
    const sheet = round.sheets.find((s) => s.kind !== "cx")!;
    sheet.title = "Econ DA";
    sheet.data = [
        ["growth good", null],
        [null, "warming answer"],
        ["alpha warming card", ""],
    ];
    sheet.meta = { "2,0": { card: true } };
    state().loadRound(round, { docPath: "/flows/r.ebb" });
    return { round, sheet };
}

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    desk.on = false;
    useFlowStore.setState(useFlowStore.getInitialState(), true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("SearchPalette", () => {
    it("renders nothing while closed", async () => {
        mounted = await mount(<SearchPalette />);
        expect($("search-palette")).toBeNull();
    });

    it("lists filled cells and narrows by query with multi-token AND", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        expect(rowTexts()).toHaveLength(3);
        await typeInto(input(), "warming");
        expect(rowTexts()).toHaveLength(2);
        await typeInto(input(), "warming alpha");
        expect(rowTexts()).toHaveLength(1);
        expect(rowTexts()[0]).toContain("Econ DA · Card");
        await typeInto(input(), "nothing-matches-this");
        expect(document.body.textContent).toContain("No results");
    });

    it("Enter jumps to the selected cell and closes", async () => {
        const { sheet } = loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        await typeInto(input(), "warming answer");
        await key($("search-palette")!, { key: "Enter" });
        expect(state().revealTarget).toMatchObject({ sheetId: sheet.id, row: 1, col: 1 });
        expect(state().quickSwitcherOpen).toBe(false);
    });

    it("arrow keys and ctrl+n/p move the selection, clamped at both ends", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        const selected = () => rowTexts().findIndex((_, i) => $(`sp-row-${i}`)!.getAttribute("aria-selected") === "true");
        const panel = $("search-palette")!;
        expect(selected()).toBe(0);
        await key(panel, { key: "ArrowUp" });
        expect(selected()).toBe(0);
        await key(panel, { key: "ArrowDown" });
        await key(panel, { key: "n", ctrlKey: true });
        expect(selected()).toBe(2);
        await key(panel, { key: "ArrowDown" });
        expect(selected()).toBe(2);
        await key(panel, { key: "p", ctrlKey: true });
        expect(selected()).toBe(1);
    });

    it("hovering a row selects it and clicking runs it", async () => {
        const { sheet } = loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        await flush(() => {
            $("sp-row-2")!.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
        });
        expect($("sp-row-2")!.getAttribute("aria-selected")).toBe("true");
        await click($("sp-row-2")!);
        expect(state().revealTarget?.sheetId).toBe(sheet.id);
        expect(state().quickSwitcherOpen).toBe(false);
    });

    it("Escape closes without running anything", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        await key($("search-palette")!, { key: "Escape" });
        expect(state().quickSwitcherOpen).toBe(false);
        expect(state().revealTarget).toBeNull();
    });

    it("shows no cells when no round is open", async () => {
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        expect(rowTexts()).toHaveLength(0);
        expect(document.body.textContent).toContain("No results");
        await key($("search-palette")!, { key: "Enter" });
        expect(state().quickSwitcherOpen).toBe(true);
    });

    it("opens in command mode from a '>' seed and runs the chosen command", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true, ">"));
        expect(input().value).toBe(">");
        expect(input().placeholder).toBe("Run a command…");
        expect(rowTexts().length).toBeGreaterThan(5);
        await typeInto(input(), ">toggle sidebar");
        expect(rowTexts().length).toBeGreaterThan(0);
        await key($("search-palette")!, { key: "Enter" });
        expect(cmd.executeCommand).toHaveBeenCalledTimes(1);
        expect(cmd.executeCommand.mock.calls[0][0]).toBe("sidebar.toggle");
        expect(state().quickSwitcherOpen).toBe(false);
    });

    it("lists speeches as commands that switch the speech", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true, ">"));
        await typeInto(input(), ">1ac");
        const idx = rowTexts().findIndex((t) => /1AC/i.test(t));
        expect(idx).toBeGreaterThanOrEqual(0);
        await click($(`sp-row-${idx}`)!);
        expect(state().speechTarget).not.toBeNull();
        expect(cmd.executeCommand).not.toHaveBeenCalled();
    });

    it("hides Swap order for events whose speaking order is fixed, and reports no matches", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true, ">"));
        await typeInto(input(), ">swap");
        expect(rowTexts().some((t) => /swap/i.test(t))).toBe(false);
        await typeInto(input(), ">zzzzqqq");
        expect(document.body.textContent).toContain("No commands");
    });

    it("pages long result lists with a show-more control", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true, ">"));
        expect(rowTexts()).toHaveLength(12);
        const more = $("sp-show-more")!;
        expect(more.textContent).toMatch(/Showing 12 of \d+/);
        await click(more);
        expect(rowTexts().length).toBeGreaterThan(12);
    });

    it("re-seeds when reopened in another mode while already open", async () => {
        loadRound();
        mounted = await mount(<SearchPalette />);
        await flush(() => state().setQuickSwitcherOpen(true));
        await typeInto(input(), "warming");
        await flush(() => state().setQuickSwitcherOpen(true, ">"));
        expect(input().value).toBe(">");
    });
});

describe("KeybindingsCheatsheet", () => {
    it("renders nothing visible while closed", async () => {
        mounted = await mount(<KeybindingsCheatsheet />);
        expect($("cheatsheet-panel")).toBeNull();
    });

    it("lists fixed and bound shortcuts and links the docs", async () => {
        mounted = await mount(<KeybindingsCheatsheet />);
        await flush(() => state().setCheatsheetOpen(true));
        const panel = $("cheatsheet-panel")!;
        expect(panel.textContent).toContain("Keyboard shortcuts");
        expect(panel.textContent).toContain("Start screen (fixed)");
        expect(panel.textContent).toContain("Jump to sheet 1-9");
        expect(panel.textContent).toContain("Undo");
        expect(panel.textContent).not.toContain("Debate Editor");
        expect($("cheatsheet-guide-link")!.getAttribute("href")).toMatch(/^https:\/\//);
    });

    it("shows the Debate Editor group only on desktop with the integration on", async () => {
        desk.on = true;
        mounted = await mount(<KeybindingsCheatsheet />);
        await flush(() => {
            state().setCardmirrorEnabled(true);
            state().setCheatsheetOpen(true);
        });
        expect($("cheatsheet-panel")!.textContent).toContain("Debate Editor");
        await flush(() => state().setCardmirrorEnabled(false));
        expect($("cheatsheet-panel")!.textContent).not.toContain("Debate Editor");
    });

    it("closes on the ? key", async () => {
        mounted = await mount(<KeybindingsCheatsheet />);
        await flush(() => state().setCheatsheetOpen(true));
        await key($("cheatsheet-panel")!, { key: "?" });
        expect(state().cheatsheetOpen).toBe(false);
    });
});
