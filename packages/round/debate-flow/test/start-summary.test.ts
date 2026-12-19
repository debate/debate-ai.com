import { describe, expect, it } from "vite-plus/test";
import { buildSummary, recentDetail, recentLabel, type RoundSummary } from "../src/lib/start/summary";
import type { Scouting } from "../src/lib/model/types";

const d = (first = "", last = "") => ({ first, last });
const scouting = (over: Partial<Scouting> = {}): Scouting => ({
    aff: { first: d(), second: d() },
    neg: { first: d(), second: d() },
    ...over,
});
const summary = (over: Partial<RoundSummary> = {}): RoundSummary => ({
    id: "r",
    createdAt: 1,
    updatedAt: 2,
    affTeam: "",
    negTeam: "",
    ...over,
});

describe("buildSummary", () => {
    it("leaves team codes empty for an unscouted round", () => {
        const s = buildSummary({ id: "x", createdAt: 1, updatedAt: 2, scouting: scouting() });
        expect(s).toMatchObject({ id: "x", createdAt: 1, updatedAt: 2, affTeam: "", negTeam: "" });
        expect(s.decision).toBeUndefined();
    });

    it("derives both team codes and copies the round metadata", () => {
        const s = buildSummary({
            id: "x",
            createdAt: 1,
            updatedAt: 2,
            scouting: scouting({
                affSchool: "Lincoln",
                negSchool: "Roosevelt",
                aff: { first: d("a", "Zed"), second: d("b", "Adams") },
                neg: { first: d("c", "Moore"), second: d() },
                tournament: "Nationals",
                round: "Finals",
                flight: "1",
                date: "2026-01-02",
                judge: "Smith",
            }),
        });
        expect(s.affTeam).toBe("Lincoln AZ");
        expect(s.negTeam).toBe("Roosevelt CM");
        expect(s).toMatchObject({ tournament: "Nationals", round: "Finals", flight: "1", date: "2026-01-02", judge: "Smith" });
    });

    it("treats a missing school as unscouted even when names exist", () => {
        const s = buildSummary({
            id: "x",
            createdAt: 0,
            updatedAt: 0,
            scouting: scouting({ aff: { first: d("a", "Zed"), second: d("b", "Adams") } }),
        });
        expect(s.affTeam).toBe("");
    });
});

describe("recentLabel", () => {
    it("falls back to the filename stem when the file did not parse", () => {
        expect(recentLabel(null, "/flows/semis.ebb")).toBe("semis");
        expect(recentLabel(null, "C:\\flows\\Semis.EBB")).toBe("Semis");
        expect(recentLabel(null, "plain")).toBe("plain");
    });

    it("shows the matchup when both teams are known", () => {
        expect(recentLabel(summary({ affTeam: "A XY", negTeam: "B ZW" }), "/f.ebb")).toBe("A XY vs B ZW");
    });

    it("shows whichever team is known, else the stem", () => {
        expect(recentLabel(summary({ affTeam: "A XY" }), "/f.ebb")).toBe("A XY");
        expect(recentLabel(summary({ negTeam: "B ZW" }), "/f.ebb")).toBe("B ZW");
        expect(recentLabel(summary(), "/dir/untitled.ebb")).toBe("untitled");
    });
});

describe("recentDetail", () => {
    it("is empty without a summary or metadata", () => {
        expect(recentDetail(null)).toBe("");
        expect(recentDetail(summary())).toBe("");
    });

    it("joins tournament and round, skipping blanks", () => {
        expect(recentDetail(summary({ tournament: "Nats", round: "R4" }))).toBe("Nats R4");
        expect(recentDetail(summary({ tournament: "Nats" }))).toBe("Nats");
        expect(recentDetail(summary({ tournament: "", round: "R4" }))).toBe("R4");
    });
});
