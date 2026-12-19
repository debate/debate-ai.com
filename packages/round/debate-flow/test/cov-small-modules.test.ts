// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const m = vi.hoisted(() => ({
    desktop: { value: false },
    openUrl: vi.fn(),
    toastError: vi.fn(),
    listen: vi.fn(),
    label: { value: "main" },
}));

vi.mock("../src/lib/update/adapter", () => ({ isDesktop: () => m.desktop.value }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: m.openUrl }));
vi.mock("sonner", () => ({ toast: { error: m.toastError } }));
vi.mock("@tauri-apps/api/event", () => ({ listen: m.listen }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
    getCurrentWebviewWindow: () => ({ label: m.label.value }),
}));

import { adoptReplicaActor, clearReplica, driftedSheetIds, getReplica, healReplica, recordOp, replicaActor, replicaRoundId, resyncSheet, seedReplica, setLocalChangeListener } from "../src/lib/collab/replica";
import { lossMessage } from "../src/lib/collab/lossReport";
import { dropSelfNote, incomingDoc, LOCAL_RFD_PATH, outgoingDoc, peerNotePath } from "../src/lib/collab/rfdSync";
import { createSidecarFs } from "../src/lib/collab/sidecarFsMemory";
import { getSidecarFs, setSidecarFs } from "../src/lib/collab/sidecarFs";
import { seedDoc } from "../src/lib/collab/doc";
import { ORIGIN_STAMP } from "../src/lib/collab/stamp";
import type { CollabDoc, Register } from "../src/lib/collab/types";
import { applyFlowFont } from "../src/lib/fonts/applyFlowFont";
import { fontCssVar } from "../src/lib/fonts/registry";
import { makeFlowRound, makeFlowSheet } from "../src/lib/model/flow";
import { openExternal } from "../src/lib/openExternal";
import { setEbbThemeScope } from "../src/lib/theme/themeScope";
import { DEFAULT_UPDATE_CONFIG } from "../src/lib/update/types";
import { loadUpdateConfig, saveUpdateConfig } from "../src/lib/update/settings";
import { listenHere } from "../src/lib/windowEvents";

beforeEach(() => {
    m.desktop.value = false;
    m.openUrl.mockReset();
    m.toastError.mockReset();
    m.listen.mockReset();
    m.label.value = "main";
});

describe("openExternal", () => {
    it("leaves the anchor alone in a browser", () => {
        const event = { preventDefault: vi.fn() };
        openExternal(event, "https://debate-ai.com");
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(m.openUrl).not.toHaveBeenCalled();
    });

    it("hands the URL to the system opener on the desktop", async () => {
        m.desktop.value = true;
        m.openUrl.mockResolvedValue(undefined);
        const event = { preventDefault: vi.fn() };
        openExternal(event, "https://debate-ai.com/help");
        expect(event.preventDefault).toHaveBeenCalledOnce();
        await vi.waitFor(() => expect(m.openUrl).toHaveBeenCalledWith("https://debate-ai.com/help"));
        expect(m.toastError).not.toHaveBeenCalled();
    });

    it("reports an out-of-scope URL instead of dropping the rejection", async () => {
        m.desktop.value = true;
        m.openUrl.mockRejectedValue(new Error("not allowed by scope"));
        openExternal({ preventDefault: () => {} }, "https://elsewhere.test");
        await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledOnce());
        expect(String(m.toastError.mock.calls[0][0])).toContain("not allowed by scope");
    });

    it("falls back to naming the link when the rejection has no message", async () => {
        m.desktop.value = true;
        m.openUrl.mockRejectedValue(undefined);
        openExternal({ preventDefault: () => {} }, "https://elsewhere.test");
        await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledOnce());
        expect(String(m.toastError.mock.calls[0][0])).toContain("https://elsewhere.test");
    });
});

describe("listenHere", () => {
    it("targets this window's label and unwraps the payload", async () => {
        m.label.value = "win-7";
        const unlisten = vi.fn();
        m.listen.mockResolvedValue(unlisten);
        const handler = vi.fn();

        const stop = await listenHere<{ n: number }>("menu", handler);

        const [event, wrapped, options] = m.listen.mock.calls[0];
        expect(event).toBe("menu");
        expect(options).toEqual({ target: "win-7" });
        wrapped({ payload: { n: 3 } });
        expect(handler).toHaveBeenCalledWith({ n: 3 });

        expect(unlisten).not.toHaveBeenCalled();
        stop();
        expect(unlisten).toHaveBeenCalledOnce();
    });
});

describe("lossMessage", () => {
    const contacts = { alice: { name: "Alice" } };
    const cell = (over: Partial<Parameters<typeof lossMessage>[1][number]> = {}) => ({
        sheetId: "s",
        col: 0,
        rank: "a",
        text: "our evidence",
        writtenBy: "me",
        deletedBy: "alice",
        ...over,
    });

    it("is silent when nothing of ours was buried", () => {
        expect(lossMessage(contacts, [], "me")).toBeNull();
        expect(lossMessage(contacts, [cell({ writtenBy: "bob" })], "me")).toBeNull();
        expect(lossMessage(contacts, [cell({ text: "" })], "me")).toBeNull();
    });

    it("quotes a single lost cell, naming the partner", () => {
        expect(lossMessage(contacts, [cell()], "me")).toBe('Alice deleted a row over your "our evidence"');
    });

    it("counts file-seeded cells as ours and shortens long quotes", () => {
        const long = "x".repeat(60);
        const msg = lossMessage(contacts, [cell({ writtenBy: "", text: long })], "me");
        expect(msg).toBe(`Alice deleted a row over your "${"x".repeat(37)}..."`);
    });

    it("summarizes several lost cells and falls back to a short id for strangers", () => {
        const msg = lossMessage(
            contacts,
            [cell({ deletedBy: "0123456789abcdef" }), cell({ writtenBy: "" }), cell({ writtenBy: "bob" })],
            "me",
        );
        expect(msg).toBe("01234567 deleted a row over 2 of your cells");
    });
});

describe("rfdSync", () => {
    const reg = (value: string): Register => ({ value, stamp: ORIGIN_STAMP });
    const docWith = (round: Record<string, Register>): CollabDoc => ({
        ...seedDoc(makeFlowRound()),
        round,
    });

    it("renames my local notes to my peer path on the way out", () => {
        const doc = docWith({ [LOCAL_RFD_PATH]: reg("mine"), other: reg("x") });
        const out = outgoingDoc(doc, "me");
        expect(out.round[LOCAL_RFD_PATH]).toBeUndefined();
        expect(out.round[peerNotePath("me")]).toEqual(reg("mine"));
        expect(out.round.other).toEqual(reg("x"));
    });

    it("sends the document unchanged when there are no local notes", () => {
        const doc = docWith({ other: reg("x") });
        expect(outgoingDoc(doc, "me")).toBe(doc);
    });

    it("drops an echo of my own note and nothing else", () => {
        const doc = docWith({ [peerNotePath("me")]: reg("echo"), [peerNotePath("you")]: reg("theirs") });
        const out = dropSelfNote(doc, "me");
        expect(Object.keys(out.round)).toEqual([peerNotePath("you")]);
        const clean = docWith({ a: reg("1") });
        expect(dropSelfNote(clean, "me")).toBe(clean);
    });

    it("accepts only the sender's own notes and never a local rfd", () => {
        const doc = docWith({
            [LOCAL_RFD_PATH]: reg("sneaky"),
            [peerNotePath("me")]: reg("echo"),
            [peerNotePath("sender")]: reg("honest"),
            [peerNotePath("judge")]: reg("forged"),
            keep: reg("ok"),
        });
        const out = incomingDoc(doc, "me", "sender");
        expect(Object.keys(out.round).sort()).toEqual(["keep", peerNotePath("sender")].sort());
    });
});

describe("in-memory sidecar", () => {
    afterEach(() => setSidecarFs(null));

    it("reads null for an unknown round and returns what was written", async () => {
        const fs = createSidecarFs();
        expect(await fs.read("r1")).toBeNull();
        await fs.write("r1", "doc");
        await fs.write("r2", "other");
        await fs.write("r1", "doc2");
        expect(await fs.read("r1")).toBe("doc2");
        expect(await fs.read("r2")).toBe("other");
        expect(await createSidecarFs().read("r1")).toBeNull();
    });

    it("resolves the browser adapter once and caches it", async () => {
        setSidecarFs(null);
        const first = await getSidecarFs();
        await first.write("r", "t");
        expect(await (await getSidecarFs()).read("r")).toBe("t");
    });
});

describe("applyFlowFont", () => {
    afterEach(() => setEbbThemeScope(null));

    it("writes the font variable on the theme scope element", () => {
        const scope = document.createElement("div");
        setEbbThemeScope(scope);
        applyFlowFont("plex-mono");
        expect(scope.style.getPropertyValue("--font-flow")).toBe(fontCssVar("plex-mono"));
    });

    it("defaults to the document element", () => {
        applyFlowFont("plex-mono");
        expect(document.documentElement.style.getPropertyValue("--font-flow")).toBe(fontCssVar("plex-mono"));
        document.documentElement.style.removeProperty("--font-flow");
    });
});

describe("update settings persistence", () => {
    beforeEach(() => window.localStorage.clear());

    it("defaults when nothing is stored", () => {
        expect(loadUpdateConfig()).toEqual(DEFAULT_UPDATE_CONFIG);
    });

    it("round-trips a saved config", () => {
        saveUpdateConfig({ autoCheckEnabled: true });
        expect(loadUpdateConfig()).toEqual({ autoCheckEnabled: true });
    });

    it("merges a partial record over the defaults", () => {
        window.localStorage.setItem("df-update-settings", "{}");
        expect(loadUpdateConfig()).toEqual(DEFAULT_UPDATE_CONFIG);
    });

    it("treats corrupt storage as defaults", () => {
        window.localStorage.setItem("df-update-settings", "{not json");
        expect(loadUpdateConfig()).toEqual(DEFAULT_UPDATE_CONFIG);
    });

    it("swallows a storage that refuses writes", () => {
        const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("quota");
        });
        expect(() => saveUpdateConfig({ autoCheckEnabled: true })).not.toThrow();
        spy.mockRestore();
    });
});

describe("replica", () => {
    afterEach(() => {
        clearReplica();
        setLocalChangeListener(null);
    });

    it("is inert with no round open", () => {
        const round = makeFlowRound();
        const changed = vi.fn();
        setLocalChangeListener(changed);
        expect(getReplica()).toBeNull();
        expect(replicaRoundId()).toBeNull();
        expect(replicaActor()).toBe("");
        recordOp({ type: "noop" } as never);
        resyncSheet(round.sheets[0] ?? makeFlowSheet({ title: "x", group: "aff", order: 0 }));
        adoptReplicaActor("me");
        expect(driftedSheetIds(round)).toEqual([]);
        expect(changed).not.toHaveBeenCalled();
    });

    it("reports a sheet that no longer matches the store and heals it solo", () => {
        const round = makeFlowRound();
        seedReplica(round);
        expect(replicaRoundId()).toBe(round.id);
        expect(driftedSheetIds(round)).toEqual([]);

        const drifted = {
            ...round,
            sheets: [
                { ...round.sheets[0], data: [["edited outside the op path"]] },
                ...round.sheets.slice(1),
            ],
        };
        expect(driftedSheetIds(drifted)).toEqual([round.sheets[0].id]);
        expect(healReplica(drifted)).toEqual([round.sheets[0].id]);
        expect(driftedSheetIds(drifted)).toEqual([]);
    });

    it("counts a store sheet the replica never had as drift", () => {
        const round = makeFlowRound();
        seedReplica(round);
        const extra = makeFlowSheet({ title: "New", group: "aff", order: 99 });
        expect(driftedSheetIds({ ...round, sheets: [...round.sheets, extra] })).toContain(extra.id);
    });

    it("refuses to repair while a session is listening, and notifies on resync", () => {
        const round = makeFlowRound();
        seedReplica(round);
        const changed = vi.fn();
        setLocalChangeListener(changed);
        const drifted = {
            ...round,
            sheets: [{ ...round.sheets[0], data: [["x"]] }, ...round.sheets.slice(1)],
        };
        expect(healReplica(drifted)).toEqual([]);
        expect(driftedSheetIds(drifted)).toEqual([round.sheets[0].id]);

        resyncSheet(drifted.sheets[0]);
        expect(changed).toHaveBeenCalledOnce();
        expect(driftedSheetIds(drifted)).toEqual([]);
    });

    it("keeps the document but changes the actor on adoption", () => {
        const round = makeFlowRound();
        seedReplica(round);
        const before = getReplica();
        adoptReplicaActor("me");
        expect(replicaActor()).toBe("me");
        expect(getReplica()).toBe(before);
        adoptReplicaActor("me");
        expect(replicaActor()).toBe("me");
    });
});
