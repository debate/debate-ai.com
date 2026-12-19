import { describe, expect, it } from "vite-plus/test";
import { bareCode, groupCode, looksLikeCode } from "../src/lib/collab/codeText";
import { isForeignSource } from "../src/lib/collab/foreignSource";

describe("bareCode", () => {
    it("strips dashes and whitespace and uppercases", () => {
        expect(bareCode(" abcd-efgh ")).toBe("ABCDEFGH");
        expect(bareCode("ab cd\tef\ngh")).toBe("ABCDEFGH");
        expect(bareCode("")).toBe("");
    });
});

describe("groupCode", () => {
    it("splits a full code into two groups of four", () => {
        expect(groupCode("abcdefgh")).toBe("ABCD-EFGH");
        expect(groupCode("ABCD-EFGH")).toBe("ABCD-EFGH");
    });

    it("leaves partial or overlong input ungrouped", () => {
        expect(groupCode("abc")).toBe("ABC");
        expect(groupCode("abcdefghj")).toBe("ABCDEFGHJ");
        expect(groupCode("")).toBe("");
    });
});

describe("looksLikeCode", () => {
    it("accepts eight Crockford characters in any case or spacing", () => {
        expect(looksLikeCode("0123-4567")).toBe(true);
        expect(looksLikeCode("abcd efgh")).toBe(true);
        expect(looksLikeCode("VWXY-Z012")).toBe(true);
    });

    it.each(["I", "L", "O", "U"])("rejects the ambiguous letter %s", (c) => {
        expect(looksLikeCode(`${c}BCDEFGH`)).toBe(false);
        expect(looksLikeCode(`ABCDEFG${c.toLowerCase()}`)).toBe(false);
    });

    it("rejects wrong lengths and punctuation", () => {
        expect(looksLikeCode("")).toBe(false);
        expect(looksLikeCode("ABCDEFG")).toBe(false);
        expect(looksLikeCode("ABCDEFGHJ")).toBe(false);
        expect(looksLikeCode("ABCD_EFG")).toBe(false);
        expect(looksLikeCode("ABCD!EFG")).toBe(false);
    });
});

describe("isForeignSource", () => {
    it("is false with no owner or an empty owner", () => {
        expect(isForeignSource(null, "me")).toBe(false);
        expect(isForeignSource("", "me")).toBe(false);
    });

    it("is false for this machine's own id and true for any other", () => {
        expect(isForeignSource("me", "me")).toBe(false);
        expect(isForeignSource("peer", "me")).toBe(true);
        expect(isForeignSource("ME", "me")).toBe(true);
    });
});
