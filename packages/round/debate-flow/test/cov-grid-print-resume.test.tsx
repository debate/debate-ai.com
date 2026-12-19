// @vitest-environment jsdom
/**
 * PrintView (every sheet as a static table, then the RFD sections) and
 * ResumeFlow (resume the last flow or open a fresh one, with a retry path).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const session = vi.hoisted(() => ({
    resolveResumePath: vi.fn<() => Promise<string | null>>(),
    createFlowFile: vi.fn<(round: unknown) => Promise<string>>(),
}));
vi.mock("../src/lib/persistence/flowSession", () => session);

const nav = vi.hoisted(() => ({ navigateToFlow: vi.fn() }));
vi.mock("../src/lib/commands/flowNav", () => nav);

const files = vi.hoisted(() => ({ openFlowFromPicker: vi.fn(async () => {}) }));
vi.mock("../src/lib/commands/fileCommands", () => files);

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import PrintView from "../src/components/flow/PrintView";
import ResumeFlow from "../src/components/flow/ResumeFlow";
import { makeFlowRound, type FlowRound } from "../src/lib/model/flow";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { button, click, flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (testid: string) => document.querySelector<HTMLElement>(`[data-testid=${testid}]`);

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("PrintView", () => {
    let round: FlowRound;
    beforeEach(() => {
        round = makeFlowRound({ event: "policy" });
        useFlowStore.setState({ round, contacts: {} });
    });

    it("renders nothing without a round", async () => {
        useFlowStore.setState({ round: null });
        mounted = await mount(<PrintView />);
        expect($("print-view")).toBeNull();
    });

    it("prints a table per sheet in sheet order, titled with the sheet", async () => {
        const flow = round.sheets.find((s) => s.kind === "flow")!;
        round.sheets = [
            { ...flow, id: "late", title: "Later", order: 9 },
            flow,
            { ...flow, id: "early", title: "Earliest", order: -5 },
        ];
        useFlowStore.setState({ round: { ...round } });
        mounted = await mount(<PrintView />);
        const titles = Array.from(document.querySelectorAll("[data-testid^=print-sheet-title-]")).map((h) => h.textContent);
        expect(titles).toEqual(["Earliest", flow.title, "Later"]);
        expect(document.querySelectorAll("table")).toHaveLength(3);
    });

    it("headers a flow sheet with its speech columns and trims trailing empty rows", async () => {
        const sheet = round.sheets.find((s) => s.kind === "flow")!;
        sheet.data = [
            ["1AC case", "1NC off"],
            [null, "answer"],
            [null, null],
            ["", ""],
        ];
        mounted = await mount(<PrintView />);
        const table = $(`print-sheet-title-${sheet.id}`)!.parentElement!.querySelector("table")!;
        const heads = Array.from(table.querySelectorAll("th")).map((th) => th.textContent);
        expect(heads.slice(0, 3)).toEqual(["1AC", "1NC", "2AC"]);
        const rows = Array.from(table.querySelectorAll("tbody tr"));
        expect(rows).toHaveLength(2);
        expect(Array.from(rows[0].querySelectorAll("td")).slice(0, 2).map((td) => td.textContent)).toEqual(["1AC case", "1NC off"]);
        expect(rows[1].querySelectorAll("td")[0].textContent).toBe("");
        expect(rows[1].querySelectorAll("td")[1].textContent).toBe("answer");
    });

    it("carries a cell's decorations onto its td", async () => {
        const sheet = round.sheets.find((s) => s.kind === "flow")!;
        sheet.data = [["bold text", "plain"]];
        sheet.meta = { "0,0": { bold: true, highlight: true } };
        mounted = await mount(<PrintView />);
        const tds = $(`print-sheet-title-${sheet.id}`)!.parentElement!.querySelectorAll("tbody td");
        expect(tds[0].className).toBe("flow-bold flow-highlight");
        expect(tds[1].className).toBe("");
    });

    it("prefixes cross-ex headers with their period and widens past the derived columns", async () => {
        const cx = round.sheets.find((s) => s.kind === "cx")!;
        cx.data = [["q"]];
        mounted = await mount(<PrintView />);
        const section = $(`print-sheet-title-${cx.id}`)!.parentElement!;
        const heads = Array.from(section.querySelectorAll("th")).map((th) => th.textContent!);
        expect(heads.length).toBeGreaterThan(0);
        expect(heads.every((h) => h.includes(" "))).toBe(true);
    });

    it("keeps overflow text that outruns the derived columns, under a blank header", async () => {
        const sheet = round.sheets.find((s) => s.kind === "flow")!;
        const derived = 8;
        sheet.data = [Array.from({ length: derived + 3 }, (_, i) => `c${i}`)];
        mounted = await mount(<PrintView />);
        const table = $(`print-sheet-title-${sheet.id}`)!.parentElement!.querySelector("table")!;
        const heads = Array.from(table.querySelectorAll("th")).map((th) => th.textContent);
        const cells = Array.from(table.querySelectorAll("tbody td")).map((td) => td.textContent);
        expect(heads).toHaveLength(cells.length);
        expect(cells.at(-1)).toBe(`c${derived + 2}`);
        expect(heads.at(-1)).toBe("");
    });

    it("omits the RFD section when no one wrote reasons", async () => {
        mounted = await mount(<PrintView />);
        expect($("print-rfd")).toBeNull();
    });

    it("prints the owner's RFD then each authored peer note under its own label", async () => {
        const A = "a".repeat(64);
        const B = "b".repeat(64);
        round.scouting = {
            ...round.scouting,
            decision: { rfd: "**Aff** wins", peerNotes: { [B]: "second *note*", [A]: "first note", blank: "  " } },
        };
        useFlowStore.setState({
            round: { ...round },
            contacts: { [A]: { endpointId: A, name: "Alice" } } as never,
        });
        mounted = await mount(<PrintView />);
        const rfd = $("print-rfd")!;
        expect(rfd.querySelector("h2")!.textContent).toBe("RFD");
        expect(rfd.querySelector("strong")!.textContent).toBe("Aff");
        const notes = Array.from(document.querySelectorAll("[data-testid=print-rfd-peer-note]"));
        expect(notes.map((n) => n.querySelector("h3")!.textContent)).toEqual(["Alice", B.slice(0, 8)]);
        expect(notes[1].querySelector("em")!.textContent).toBe("note");
    });

    it("prints peer notes even when the owner wrote none", async () => {
        const A = "a".repeat(64);
        round.scouting = { ...round.scouting, decision: { rfd: "   ", peerNotes: { [A]: "only theirs" } } };
        useFlowStore.setState({ round: { ...round } });
        mounted = await mount(<PrintView />);
        const rfd = $("print-rfd")!;
        expect(rfd.querySelectorAll("h2")).toHaveLength(1);
        expect(rfd.querySelectorAll("[data-testid=print-rfd-peer-note]")).toHaveLength(1);
    });
});

describe("ResumeFlow", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("shows the loading skeleton while it resolves, then reopens the last flow", async () => {
        session.resolveResumePath.mockResolvedValue("/flows/last.ebb");
        mounted = await mount(<ResumeFlow />);
        expect($("editor-loading")).not.toBeNull();
        expect(nav.navigateToFlow).toHaveBeenCalledWith("/flows/last.ebb");
        expect(session.createFlowFile).not.toHaveBeenCalled();
    });

    it("creates a fresh flow when there is none to resume", async () => {
        session.resolveResumePath.mockResolvedValue(null);
        session.createFlowFile.mockResolvedValue("/flows/new.ebb");
        mounted = await mount(<ResumeFlow />);
        expect(session.createFlowFile).toHaveBeenCalledTimes(1);
        const created = session.createFlowFile.mock.calls[0][0] as FlowRound;
        expect(created.sheets.length).toBeGreaterThan(0);
        expect(nav.navigateToFlow).toHaveBeenCalledWith("/flows/new.ebb", { isNew: true });
    });

    it("reports a failure, offers retry and open, and retries to success", async () => {
        session.resolveResumePath.mockRejectedValueOnce(new Error("disk gone"));
        mounted = await mount(<ResumeFlow />);
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("disk gone"));
        expect(mounted.container.textContent).toContain("Could not open a flow.");
        expect(nav.navigateToFlow).not.toHaveBeenCalled();

        await click(button(mounted.container, "Open a flow"));
        expect(files.openFlowFromPicker).toHaveBeenCalledTimes(1);

        session.resolveResumePath.mockResolvedValue("/flows/back.ebb");
        await click(button(mounted.container, "Try again"));
        expect(nav.navigateToFlow).toHaveBeenCalledWith("/flows/back.ebb");
        expect($("editor-loading")).not.toBeNull();
    });

    it("falls back to a generic message for a failure with no text", async () => {
        session.resolveResumePath.mockRejectedValueOnce("");
        mounted = await mount(<ResumeFlow />);
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Could not open a flow"));
    });

    it("does not navigate after unmounting mid-resolve", async () => {
        let resolve!: (p: string | null) => void;
        session.resolveResumePath.mockReturnValue(new Promise((r) => (resolve = r)));
        mounted = await mount(<ResumeFlow />);
        await mounted.unmount();
        mounted = undefined;
        await flush(() => resolve("/flows/late.ebb"));
        expect(nav.navigateToFlow).not.toHaveBeenCalled();
    });

    it("does not toast a failure that lands after unmount", async () => {
        let reject!: (e: Error) => void;
        session.resolveResumePath.mockReturnValue(new Promise((_, r) => (reject = r)));
        mounted = await mount(<ResumeFlow />);
        await mounted.unmount();
        mounted = undefined;
        await flush(() => reject(new Error("late")));
        expect(toast.error).not.toHaveBeenCalled();
    });
});
