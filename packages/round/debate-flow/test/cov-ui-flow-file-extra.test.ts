import { describe, expect, it } from "vite-plus/test";

import { emptyScouting, makeFlowRound, type FlowRound } from "../src/lib/model/flow";
import {
    MAX_FLOW_BYTES,
    MAX_FLOW_TEXT_CHARS,
    checkRound,
    holdsCellMeta,
    holdsScouting,
    parseFlowFile,
    serializeFlow,
} from "../src/lib/persistence/flowFile";

function roundWith(patch: (r: FlowRound) => void): FlowRound {
    const r = makeFlowRound({});
    patch(r);
    return r;
}

const bad = (patch: (r: FlowRound) => void) => () => checkRound(roundWith(patch), "round");

describe("scouting decision fields", () => {
    it("accepts a decision with a vote, an RFD and a note per peer", () => {
        const scouting = { ...emptyScouting(), decision: { vote: "aff", rfd: "x", peerNotes: { peer1: "note" } } };
        expect(holdsScouting(scouting)).toBe(true);
    });

    it("refuses a peer note that is not text, and peerNotes that is not a record", () => {
        const base = emptyScouting();
        expect(holdsScouting({ ...base, decision: { peerNotes: { peer1: 5 } } })).toBe(false);
        expect(holdsScouting({ ...base, decision: { peerNotes: "notes" } })).toBe(false);
        expect(holdsScouting({ ...base, decision: { rfd: 4 } })).toBe(false);
    });

    it("refuses optional tournament fields that are not text", () => {
        expect(holdsScouting({ ...emptyScouting(), judge: 3 })).toBe(false);
        expect(holdsScouting({ ...emptyScouting(), tournament: "TOC", round: "R1", date: "2026-01-01" })).toBe(true);
    });

    it("names the path of a bad peer note when checking a whole round", () => {
        expect(
            bad((r) => {
                (r.scouting as { decision?: unknown }).decision = { peerNotes: { abc: 1 } };
            }),
        ).toThrow("round.scouting.decision.peerNotes.abc");
    });
});

describe("cell metadata", () => {
    it("accepts an answers pointer and a source reference", () => {
        expect(
            holdsCellMeta({
                answers: { sheetId: "s", row: 1, col: 2 },
                source: { app: "debate-editor", token: "t", key: "k", title: "Card" },
            }),
        ).toBe(true);
    });

    it("refuses an answers pointer with a missing sheet or non-numeric position", () => {
        expect(holdsCellMeta({ answers: { row: 1, col: 2 } })).toBe(false);
        expect(holdsCellMeta({ answers: { sheetId: "s", row: "1", col: 2 } })).toBe(false);
        expect(holdsCellMeta({ answers: { sheetId: "s", row: 1, col: Infinity } })).toBe(false);
    });

    it("refuses a source missing its token, key or app, or with a non-text title", () => {
        const source = { app: "a", token: "t", key: "k" };
        expect(holdsCellMeta({ source })).toBe(true);
        for (const field of ["app", "token", "key"] as const) {
            expect(holdsCellMeta({ source: { ...source, [field]: undefined } })).toBe(false);
        }
        expect(holdsCellMeta({ source: { ...source, title: 9 } })).toBe(false);
    });

    it("names the path of a bad decoration inside a sheet", () => {
        expect(
            bad((r) => {
                r.sheets[0].meta = { "0,0": { source: { app: "a", token: 1, key: "k" } } } as never;
            }),
        ).toThrow('sheets[0].meta["0,0"].source.token');
    });
});

describe("size ceilings", () => {
    it("refuses to read text longer than the parse cap before parsing it", () => {
        expect(() => parseFlowFile("x".repeat(MAX_FLOW_TEXT_CHARS + 1))).toThrow(/too large/);
    });

    it("refuses to write a file past the byte cap, counting bytes rather than characters", () => {
        // Two bytes a character: half the characters of the cap is already over it.
        const wide = "é".repeat(Math.floor(MAX_FLOW_BYTES / 2) + 1024);
        expect(wide.length).toBeLessThan(MAX_FLOW_BYTES);
        const round = roundWith((r) => {
            r.sheets[0].data = [[wide]];
        });
        expect(() => serializeFlow(round)).toThrow(/bytes a flow file holds/);
        // Serializing a 64 MB round can pass the default 5s on a busy CI runner.
    }, 30_000);
});
