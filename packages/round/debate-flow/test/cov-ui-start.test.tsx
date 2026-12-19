// @vitest-environment jsdom
/**
 * Start-screen pieces: `useRecentFlows` (resolves, prunes, tolerates corrupt
 * files) and `MigrationDialog` (prompt, folder choice, move, dismiss).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const fsCtl = vi.hoisted(() => {
    const files = new Map<string, string>();
    const fs = {
        files,
        recents: null as string | null,
        locations: vi.fn(async () => ({ flowsDir: "/home/me/flows", home: "/home/me" })),
        readFlow: vi.fn(async (p: string) => (files.has(p) ? { text: files.get(p)!, mtimeMs: 1 } : null)),
        readRecents: vi.fn(async () => fs.recents),
        writeRecents: vi.fn(async (text: string) => {
            fs.recents = text;
        }),
        pickDirectory: vi.fn(async (): Promise<string | null> => "/mnt/rounds"),
    };
    return fs;
});
vi.mock("../src/lib/persistence/flowFs", () => ({ getFlowFs: async () => fsCtl }));

const idb = vi.hoisted(() => ({
    countLegacyFlows: vi.fn(async () => 0),
    markMigrationSettled: vi.fn(),
    migrateFromIndexedDb: vi.fn(async (): Promise<{ moved: number; flowsDir: string } | null> => null),
}));
vi.mock("../src/lib/persistence/migrateIdb", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...idb,
}));

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import MigrationDialog from "../src/components/start/MigrationDialog";
import { useRecentFlows, type RecentFlows } from "../src/components/start/useRecentFlows";
import { makeFlowRound } from "../src/lib/model/flow";
import { serializeFlow } from "../src/lib/persistence/flowFile";
import { serializeRecents } from "../src/lib/persistence/recents";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { click, flush, mount, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    fsCtl.files.clear();
    fsCtl.recents = null;
    idb.countLegacyFlows.mockResolvedValue(0);
    idb.migrateFromIndexedDb.mockResolvedValue(null);
    useFlowStore.setState(useFlowStore.getInitialState(), true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

function scouted(aff: string, neg: string, extra: Record<string, string> = {}) {
    const round = makeFlowRound({});
    round.scouting.affSchool = aff;
    round.scouting.negSchool = neg;
    round.scouting.aff = {
        first: { first: "Ann", last: "Aa" },
        second: { first: "Bob", last: "Bb" },
    } as never;
    round.scouting.neg = {
        first: { first: "Cy", last: "Cc" },
        second: { first: "Di", last: "Dd" },
    } as never;
    Object.assign(round.scouting, extra);
    round.updatedAt = 5000;
    return round;
}

describe("useRecentFlows", () => {
    let latest: RecentFlows | undefined;
    function Probe() {
        latest = useRecentFlows();
        return null;
    }

    it("starts as null while loading, then resolves labels from the files", async () => {
        const round = scouted("Harvard", "Yale", { tournament: "TOC", round: "R3" });
        fsCtl.files.set("/home/me/flows/a.ebb", serializeFlow(round));
        fsCtl.files.set("/home/me/flows/plain.ebb", serializeFlow(makeFlowRound({})));
        fsCtl.recents = serializeRecents([
            { path: "/home/me/flows/a.ebb", openedAt: 10 },
            { path: "/home/me/flows/plain.ebb", openedAt: 20 },
        ]);
        mounted = await mount(<Probe />);
        await flush();
        const entries = latest!.entries!;
        expect(entries).toHaveLength(2);
        expect(entries[0].label).toContain(" vs ");
        expect(entries[0].detail).toBe("TOC R3");
        expect(entries[0].display).toBe("~/flows/a.ebb");
        expect(entries[0].updatedAt).toBe(5000);
        expect(entries[1].label).toBe("plain");
        expect(entries[1].detail).toBe("");
    });

    it("prunes vanished files from the recents list", async () => {
        fsCtl.files.set("/f/keep.ebb", serializeFlow(makeFlowRound({})));
        fsCtl.recents = serializeRecents([
            { path: "/f/gone.ebb", openedAt: 1 },
            { path: "/f/keep.ebb", openedAt: 2 },
        ]);
        mounted = await mount(<Probe />);
        await flush();
        expect(latest!.entries!.map((e) => e.path)).toEqual(["/f/keep.ebb"]);
        expect(fsCtl.writeRecents).toHaveBeenCalledTimes(1);
        expect(JSON.parse(fsCtl.recents!).flows.map((f: { path: string }) => f.path)).toEqual(["/f/keep.ebb"]);
    });

    it("keeps a row for a file that exists but will not parse", async () => {
        fsCtl.files.set("/f/bad.ebb", "{not json");
        fsCtl.recents = serializeRecents([{ path: "/f/bad.ebb", openedAt: 77 }]);
        mounted = await mount(<Probe />);
        await flush();
        expect(latest!.entries).toEqual([
            { path: "/f/bad.ebb", label: "bad", detail: "", display: "/f/bad.ebb", updatedAt: 77 },
        ]);
        expect(fsCtl.writeRecents).not.toHaveBeenCalled();
    });

    it("only shows the first few and refresh re-reads the list", async () => {
        const paths = Array.from({ length: 9 }, (_, i) => `/f/${i}.ebb`);
        for (const p of paths) fsCtl.files.set(p, serializeFlow(makeFlowRound({})));
        fsCtl.recents = serializeRecents(paths.map((path, i) => ({ path, openedAt: i })));
        mounted = await mount(<Probe />);
        await flush();
        expect(latest!.entries).toHaveLength(6);
        expect(fsCtl.writeRecents).not.toHaveBeenCalled();

        fsCtl.files.delete("/f/0.ebb");
        await flush(() => latest!.refresh());
        await flush();
        expect(latest!.entries!.map((e) => e.path)).not.toContain("/f/0.ebb");
        expect(fsCtl.writeRecents).toHaveBeenCalledTimes(1);
        // Entries past the shown window were never checked, so they survive.
        expect(JSON.parse(fsCtl.recents!).flows).toHaveLength(8);
    });

    it("resolves to an empty list when nothing was opened yet", async () => {
        mounted = await mount(<Probe />);
        await flush();
        expect(latest!.entries).toEqual([]);
    });
});

describe("MigrationDialog", () => {
    it("settles silently and shows nothing when there is nothing to move", async () => {
        mounted = await mount(<MigrationDialog onMigrated={vi.fn()} />);
        await flush();
        expect(idb.markMigrationSettled).toHaveBeenCalledTimes(1);
        expect($("migration-dialog")).toBeNull();
    });

    it("prompts with the count and the default folder, singular for one flow", async () => {
        idb.countLegacyFlows.mockResolvedValue(1);
        mounted = await mount(<MigrationDialog onMigrated={vi.fn()} />);
        await flush();
        expect($("migration-dialog")!.textContent).toContain("Move 1 flow into files?");
        expect($("migration-target")!.textContent).toBe("/home/me/flows");
        expect($("migration-move")!.textContent).toBe("Move flow");
        expect(idb.markMigrationSettled).not.toHaveBeenCalled();
    });

    it("moves the flows into the chosen folder, reports, and notifies the host", async () => {
        idb.countLegacyFlows.mockResolvedValue(3);
        idb.migrateFromIndexedDb.mockResolvedValue({ moved: 3, flowsDir: "/mnt/rounds" });
        const onMigrated = vi.fn();
        mounted = await mount(<MigrationDialog onMigrated={onMigrated} />);
        await flush();
        await click($("migration-choose-folder")!);
        expect(useFlowStore.getState().flowsDir).toBe("/mnt/rounds");
        expect($("migration-target")!.textContent).toBe("/mnt/rounds");
        await click($("migration-move")!);
        expect(idb.migrateFromIndexedDb).toHaveBeenCalledWith("/mnt/rounds", fsCtl);
        expect(toast.success).toHaveBeenCalledWith("Moved 3 flows to /mnt/rounds");
        expect(onMigrated).toHaveBeenCalledTimes(1);
        expect($("migration-dialog")).toBeNull();
    });

    it("uses the singular noun in the success toast", async () => {
        idb.countLegacyFlows.mockResolvedValue(1);
        idb.migrateFromIndexedDb.mockResolvedValue({ moved: 1, flowsDir: "/d" });
        mounted = await mount(<MigrationDialog onMigrated={vi.fn()} />);
        await flush();
        await click($("migration-move")!);
        expect(toast.success).toHaveBeenCalledWith("Moved 1 flow to /d");
    });

    it("reports a failed move and stays open for another try", async () => {
        idb.countLegacyFlows.mockResolvedValue(2);
        idb.migrateFromIndexedDb.mockRejectedValue(new Error("disk full"));
        const onMigrated = vi.fn();
        mounted = await mount(<MigrationDialog onMigrated={onMigrated} />);
        await flush();
        await click($("migration-move")!);
        expect(toast.error).toHaveBeenCalledWith("disk full");
        expect(onMigrated).not.toHaveBeenCalled();
        expect($("migration-dialog")).not.toBeNull();
        expect(($("migration-move") as HTMLButtonElement).disabled).toBe(false);
    });

    it("keeps the folder when the picker is cancelled, and toasts a picker error", async () => {
        idb.countLegacyFlows.mockResolvedValue(2);
        mounted = await mount(<MigrationDialog onMigrated={vi.fn()} />);
        await flush();
        fsCtl.pickDirectory.mockResolvedValueOnce(null);
        await click($("migration-choose-folder")!);
        expect(useFlowStore.getState().flowsDir).toBeNull();
        fsCtl.pickDirectory.mockRejectedValueOnce(new Error("nope"));
        await click($("migration-choose-folder")!);
        expect(toast.error).toHaveBeenCalledWith("nope");
    });

    it("Not now dismisses the prompt without moving anything", async () => {
        idb.countLegacyFlows.mockResolvedValue(2);
        mounted = await mount(<MigrationDialog onMigrated={vi.fn()} />);
        await flush();
        await click($("migration-later")!);
        expect($("migration-dialog")).toBeNull();
        expect(idb.migrateFromIndexedDb).not.toHaveBeenCalled();
    });
});
