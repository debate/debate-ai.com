import { describe, expect, it } from "vite-plus/test";

import { modelCol } from "../src/lib/grid/colSpace";
import { openSpanOps, replaceSpanOps } from "../src/lib/collab/spanOps";

const col = modelCol(2);

describe("replaceSpanOps", () => {
    it("emits nothing for an empty run", () => {
        expect(replaceSpanOps("s", col, 3, [])).toEqual([]);
    });

    it("removes the old cells at one index, inserts at one index, then writes each text by row", () => {
        const ops = replaceSpanOps("s", col, 3, ["a", null, "c"]);
        expect(ops.map((o) => o.kind)).toEqual([
            "removeCell",
            "removeCell",
            "removeCell",
            "insertCell",
            "insertCell",
            "insertCell",
            "cellText",
            "cellText",
            "cellText",
        ]);
        expect(ops.slice(0, 6).every((o) => "row" in o && o.row === 3)).toBe(true);
        expect(ops.slice(6)).toEqual([
            { kind: "cellText", sheetId: "s", col, row: 3, text: "a" },
            { kind: "cellText", sheetId: "s", col, row: 4, text: null },
            { kind: "cellText", sheetId: "s", col, row: 5, text: "c" },
        ]);
    });
});

describe("openSpanOps", () => {
    it("opens `count` blank rows, all naming the same index", () => {
        expect(openSpanOps("s", col, 5, 2)).toEqual([
            { kind: "insertCell", sheetId: "s", col, row: 5 },
            { kind: "insertCell", sheetId: "s", col, row: 5 },
        ]);
    });

    it("emits nothing for a zero or negative count", () => {
        expect(openSpanOps("s", col, 5, 0)).toEqual([]);
        expect(openSpanOps("s", col, 5, -3)).toEqual([]);
    });
});
