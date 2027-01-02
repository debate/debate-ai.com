import { describe, expect, it } from "vite-plus/test";

import type { CoachMaterial } from "../src/coach/team-coach-materials";
import { hasSameContent, isSameMaterial, pickCoachMaterial } from "../src/state/coachMaterialMerge";

const base: CoachMaterial = { id: "m", kind: "camp_material", title: "T", tags: ["k"], text: "Body" };
const approvedAt = (reviewedAt: number): CoachMaterial => ({ ...base, status: "approved", reviewedAt });
const neither = { synced: false, edited: false };

describe("comparing copies", () => {
  it("ignores the row's updatedAt", () => {
    expect(isSameMaterial(base, { ...base, updatedAt: "2026-01-01" } as CoachMaterial)).toBe(true);
    expect(isSameMaterial(base, approvedAt(1))).toBe(false);
  });

  it("compares content without the review, and a missing topic as an empty one", () => {
    expect(hasSameContent(base, { ...approvedAt(1), topic: "" })).toBe(true);
    expect(hasSameContent(base, { ...base, tags: [] })).toBe(false);
  });
});

describe("pickCoachMaterial", () => {
  const rewritten = { ...base, text: "Rewritten" };

  it.each([
    ["equal copies", base, base, neither, "same"],
    ["a synced copy, whatever its review", approvedAt(9), base, { synced: true, edited: false }, "account"],
    ["a later review here", approvedAt(9), approvedAt(5), neither, "local"],
    ["a later review in the account", approvedAt(5), approvedAt(9), neither, "account"],
    ["an edit already in the account, reviewed there since", base, approvedAt(5), { synced: false, edited: true }, "account"],
    ["an unsent edit", rewritten, base, { synced: false, edited: true }, "local"],
    ["an unsent review of text changed since", approvedAt(9), rewritten, neither, "account"],
    ["a copy of unknown age", rewritten, base, neither, "account"],
  ] as const)("%s", (_case, local, account, state, expected) => {
    expect(pickCoachMaterial(local, account, state)).toBe(expected);
  });
});
