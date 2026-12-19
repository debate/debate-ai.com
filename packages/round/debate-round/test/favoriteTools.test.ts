import { describe, expect, it } from "vite-plus/test";
import {
  applyFavoriteToolOp,
  DEFAULT_FAVORITE_TOOLS,
  filterKnownFavoriteTools,
  isValidFavoriteToolsList,
  isValidToolHref,
  MAX_FAVORITE_TOOLS,
  normalizeFavoriteToolOpPatch,
  normalizeFavoriteToolsPatch,
  parseFavoriteTools,
  serializeFavoriteTools,
} from "../src/state/favoriteTools";

describe("isValidToolHref", () => {
  it.each(["/tools", "/reason-editor", "/coaching/leaderboard", "/a/b/c-d"])(
    "accepts a well-formed in-app path %p",
    (href) => {
      expect(isValidToolHref(href)).toBe(true);
    },
  );

  it.each(["/research?section=programs", "/research?section=ai-coach", "/practice/debates?section=drills"])(
    "accepts a catalog section tool %p (one ?section=<slug>)",
    (href) => {
      expect(isValidToolHref(href)).toBe(true);
    },
  );

  it.each([
    "/research?section=",
    "/research?section=Programs",
    "/research?section=-x",
    "/research?section=programs&x=1",
    "/research?section=programs#top",
    "/research?tab=programs",
    "/research?section=a?section=b",
    "/research/?section=programs",
    "?section=programs",
  ])("rejects any other query shape %p", (href) => {
    expect(isValidToolHref(href)).toBe(false);
  });

  it.each([
    "not-a-path",
    "",
    "/",
    "/Tools",
    "//tools",
    "/tools/",
    "/tools?x=1",
    "/tools#frag",
    "https://example.com/tools",
    "javascript:alert(1)",
    null,
    undefined,
    5,
    "/" + "a".repeat(200),
  ])("rejects a malformed/non-string value %p", (value) => {
    expect(isValidToolHref(value)).toBe(false);
  });
});

describe("isValidFavoriteToolsList", () => {
  it("accepts an empty list", () => {
    expect(isValidFavoriteToolsList([])).toBe(true);
  });

  it("accepts a list of valid, unique hrefs", () => {
    expect(isValidFavoriteToolsList(["/tools", "/practice/drills", "/coaching/leaderboard"])).toBe(true);
  });

  it("rejects a list containing an invalid href", () => {
    expect(isValidFavoriteToolsList(["/tools", "not-a-path"])).toBe(false);
  });

  it("rejects a list with duplicate hrefs", () => {
    expect(isValidFavoriteToolsList(["/tools", "/tools"])).toBe(false);
  });

  it("rejects a list longer than MAX_FAVORITE_TOOLS", () => {
    const tooMany = Array.from({ length: MAX_FAVORITE_TOOLS + 1 }, (_, i) => `/tool-${i}`);
    expect(isValidFavoriteToolsList(tooMany)).toBe(false);
  });

  it("accepts a list exactly at MAX_FAVORITE_TOOLS", () => {
    const atLimit = Array.from({ length: MAX_FAVORITE_TOOLS }, (_, i) => `/tool-${i}`);
    expect(isValidFavoriteToolsList(atLimit)).toBe(true);
  });

  it.each([null, undefined, "not-an-array", 5, {}])("rejects a non-array value %p", (value) => {
    expect(isValidFavoriteToolsList(value)).toBe(false);
  });
});

describe("normalizeFavoriteToolsPatch", () => {
  it("accepts a valid patch", () => {
    const result = normalizeFavoriteToolsPatch({ favoriteTools: ["/tools", "/practice/drills"] });
    expect(result).toEqual({ valid: { favoriteTools: ["/tools", "/practice/drills"] }, errors: [] });
  });

  it("ignores unknown fields", () => {
    const result = normalizeFavoriteToolsPatch({ favoriteTools: ["/tools"], debateStyle: 1 });
    expect(result.valid).toEqual({ favoriteTools: ["/tools"] });
    expect(result.errors).toEqual([]);
  });

  it("reports an error for an invalid favoriteTools value", () => {
    const result = normalizeFavoriteToolsPatch({ favoriteTools: ["not-a-path"] });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("reports an error for a non-array favoriteTools value", () => {
    const result = normalizeFavoriteToolsPatch({ favoriteTools: "not-an-array" });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it.each([null, undefined, "not an object", 5, ["array"]])("rejects a non-object body %p", (body) => {
    const result = normalizeFavoriteToolsPatch(body);
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("returns no valid fields and no errors for an empty object", () => {
    expect(normalizeFavoriteToolsPatch({})).toEqual({ valid: {}, errors: [] });
  });
});

describe("serializeFavoriteTools / parseFavoriteTools", () => {
  it("serializes an empty list to null", () => {
    expect(serializeFavoriteTools([])).toBeNull();
  });

  it("round-trips a non-empty list through serialize/parse", () => {
    const list = ["/tools", "/practice/drills", "/coaching/leaderboard"];
    expect(parseFavoriteTools(serializeFavoriteTools(list))).toEqual(list);
  });

  it.each([null, undefined, ""])("parses a null/undefined/empty raw value as an empty list %p", (raw) => {
    expect(parseFavoriteTools(raw)).toEqual([]);
  });

  it("parses malformed JSON as an empty list rather than throwing", () => {
    expect(parseFavoriteTools("{not json")).toEqual([]);
  });

  it("parses a well-formed JSON value that isn't a valid favorites list as an empty list", () => {
    expect(parseFavoriteTools(JSON.stringify(["not-a-path"]))).toEqual([]);
    expect(parseFavoriteTools(JSON.stringify({ not: "an array" }))).toEqual([]);
  });
});

describe("filterKnownFavoriteTools", () => {
  it("keeps every favorite that's still in validHrefs", () => {
    const favorites = ["/tools", "/practice/drills"];
    expect(filterKnownFavoriteTools(favorites, ["/tools", "/practice/drills", "/coaching/rankings"])).toEqual(favorites);
  });

  it("drops a favorite no longer present in validHrefs", () => {
    expect(filterKnownFavoriteTools(["/tools", "/renamed-tool", "/practice/drills"], ["/tools", "/practice/drills"])).toEqual([
      "/tools",
      "/practice/drills",
    ]);
  });

  it("drops every favorite when none are in validHrefs", () => {
    expect(filterKnownFavoriteTools(["/gone", "/also-gone"], ["/tools"])).toEqual([]);
  });

  it("returns an empty list unchanged", () => {
    expect(filterKnownFavoriteTools([], ["/tools"])).toEqual([]);
  });

  it("preserves original order", () => {
    expect(filterKnownFavoriteTools(["/c", "/a", "/b"], ["/a", "/b", "/c"])).toEqual(["/c", "/a", "/b"]);
  });

  it("returns the same array reference when nothing is pruned", () => {
    const favorites = ["/tools", "/practice/drills"];
    expect(filterKnownFavoriteTools(favorites, ["/tools", "/practice/drills"])).toBe(favorites);
  });
});

describe("DEFAULT_FAVORITE_TOOLS", () => {
  it("is itself a valid payload", () => {
    expect(isValidFavoriteToolsList(DEFAULT_FAVORITE_TOOLS.favoriteTools)).toBe(true);
  });
});

describe("normalizeFavoriteToolOpPatch", () => {
  it("accepts a valid addFavoriteTool op", () => {
    expect(normalizeFavoriteToolOpPatch({ addFavoriteTool: "/tools" })).toEqual({
      valid: { addFavoriteTool: "/tools" },
      errors: [],
    });
  });

  it("accepts a valid removeFavoriteTool op", () => {
    expect(normalizeFavoriteToolOpPatch({ removeFavoriteTool: "/tools" })).toEqual({
      valid: { removeFavoriteTool: "/tools" },
      errors: [],
    });
  });

  it("returns no valid op and no errors for an empty object", () => {
    expect(normalizeFavoriteToolOpPatch({})).toEqual({ valid: {}, errors: [] });
  });

  it("ignores unrelated fields alongside a valid op", () => {
    const result = normalizeFavoriteToolOpPatch({ addFavoriteTool: "/tools", debateStyle: 1 });
    expect(result).toEqual({ valid: { addFavoriteTool: "/tools" }, errors: [] });
  });

  it("rejects a malformed addFavoriteTool value", () => {
    const result = normalizeFavoriteToolOpPatch({ addFavoriteTool: "not-a-path" });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a malformed removeFavoriteTool value", () => {
    const result = normalizeFavoriteToolOpPatch({ removeFavoriteTool: 5 });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a request carrying both addFavoriteTool and removeFavoriteTool", () => {
    const result = normalizeFavoriteToolOpPatch({ addFavoriteTool: "/tools", removeFavoriteTool: "/practice/drills" });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it.each([null, undefined, "not an object", 5, ["array"]])("rejects a non-object body %p", (body) => {
    const result = normalizeFavoriteToolOpPatch(body);
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("accepts a valid removeFavoriteTools batch", () => {
    expect(normalizeFavoriteToolOpPatch({ removeFavoriteTools: ["/tools", "/practice/drills"] })).toEqual({
      valid: { removeFavoriteTools: ["/tools", "/practice/drills"] },
      errors: [],
    });
  });

  it("accepts an empty removeFavoriteTools batch", () => {
    expect(normalizeFavoriteToolOpPatch({ removeFavoriteTools: [] })).toEqual({
      valid: { removeFavoriteTools: [] },
      errors: [],
    });
  });

  it("rejects a removeFavoriteTools batch containing a malformed href", () => {
    const result = normalizeFavoriteToolOpPatch({ removeFavoriteTools: ["/tools", "not-a-path"] });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a non-array removeFavoriteTools value", () => {
    const result = normalizeFavoriteToolOpPatch({ removeFavoriteTools: "/tools" });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a removeFavoriteTools batch longer than MAX_FAVORITE_TOOLS", () => {
    const tooMany = Array.from({ length: MAX_FAVORITE_TOOLS + 1 }, (_, i) => `/tool-${i}`);
    const result = normalizeFavoriteToolOpPatch({ removeFavoriteTools: tooMany });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a request carrying both removeFavoriteTool and removeFavoriteTools", () => {
    const result = normalizeFavoriteToolOpPatch({ removeFavoriteTool: "/tools", removeFavoriteTools: ["/practice/drills"] });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });

  it("rejects a request carrying both addFavoriteTool and removeFavoriteTools", () => {
    const result = normalizeFavoriteToolOpPatch({ addFavoriteTool: "/tools", removeFavoriteTools: ["/practice/drills"] });
    expect(result.valid).toEqual({});
    expect(result.errors).toHaveLength(1);
  });
});

describe("applyFavoriteToolOp", () => {
  it("appends a new href on addFavoriteTool", () => {
    expect(applyFavoriteToolOp(["/tools"], { addFavoriteTool: "/practice/drills" })).toEqual(["/tools", "/practice/drills"]);
  });

  it("is idempotent when adding an already-favorited href", () => {
    const current = ["/tools", "/practice/drills"];
    expect(applyFavoriteToolOp(current, { addFavoriteTool: "/tools" })).toBe(current);
  });

  it("does not add past MAX_FAVORITE_TOOLS", () => {
    const current = Array.from({ length: MAX_FAVORITE_TOOLS }, (_, i) => `/tool-${i}`);
    expect(applyFavoriteToolOp(current, { addFavoriteTool: "/one-too-many" })).toBe(current);
  });

  it("removes a matching href on removeFavoriteTool", () => {
    expect(applyFavoriteToolOp(["/tools", "/practice/drills"], { removeFavoriteTool: "/tools" })).toEqual(["/practice/drills"]);
  });

  it("is idempotent when removing an absent href", () => {
    const current = ["/tools", "/practice/drills"];
    expect(applyFavoriteToolOp(current, { removeFavoriteTool: "/coaching/rankings" })).toBe(current);
  });

  it("returns the current list unchanged for an empty op", () => {
    const current = ["/tools"];
    expect(applyFavoriteToolOp(current, {})).toBe(current);
  });

  it("resolves two different concurrent add ops onto the same starting list without dropping either", () => {
    // The scenario this op-based approach exists to fix: two tabs read the
    // same starting list and each add a different tool. Applied against the
    // *server's* current value one at a time (rather than each tab PUTting
    // its own whole-list copy), both additions survive.
    const starting = ["/tools"];
    const afterTabA = applyFavoriteToolOp(starting, { addFavoriteTool: "/practice/drills" });
    const afterTabB = applyFavoriteToolOp(afterTabA, { addFavoriteTool: "/coaching/rankings" });
    expect(afterTabB).toEqual(["/tools", "/practice/drills", "/coaching/rankings"]);
  });

  it("removes every matching href on removeFavoriteTools", () => {
    expect(applyFavoriteToolOp(["/tools", "/practice/drills", "/coaching/rankings"], { removeFavoriteTools: ["/tools", "/coaching/rankings"] })).toEqual(
      ["/practice/drills"],
    );
  });

  it("is idempotent when removeFavoriteTools names only absent hrefs", () => {
    const current = ["/tools", "/practice/drills"];
    expect(applyFavoriteToolOp(current, { removeFavoriteTools: ["/gone", "/also-gone"] })).toBe(current);
  });

  it("returns the current list unchanged for an empty removeFavoriteTools batch", () => {
    const current = ["/tools", "/practice/drills"];
    expect(applyFavoriteToolOp(current, { removeFavoriteTools: [] })).toBe(current);
  });

  it("drops only the hrefs named in removeFavoriteTools, keeping the rest and their order", () => {
    const current = ["/a", "/b", "/c", "/d"];
    expect(applyFavoriteToolOp(current, { removeFavoriteTools: ["/b", "/d"] })).toEqual(["/a", "/c"]);
  });

  it("resolves a concurrent add and a batch prune onto the same starting list without one undoing the other", () => {
    // Mirrors the "two different concurrent add ops" case above, but for the
    // race this batch op exists to fix: one tab stars a new tool while
    // another tab's `pruneUnknown` bulk-cleanup lands. Applied against the
    // server's current value one at a time, the addition survives the prune
    // (since the newly-added href isn't one of the ones being pruned).
    const starting = ["/tools", "/stale-tool"];
    const afterAdd = applyFavoriteToolOp(starting, { addFavoriteTool: "/practice/drills" });
    const afterPrune = applyFavoriteToolOp(afterAdd, { removeFavoriteTools: ["/stale-tool"] });
    expect(afterPrune).toEqual(["/tools", "/practice/drills"]);
  });
});

describe("section tools (?section=) as favorites", () => {
  const href = "/research?section=ai-coach";

  it("is accepted as an add op by the /api/settings validator and round-trips through the column", () => {
    expect(normalizeFavoriteToolOpPatch({ addFavoriteTool: href })).toEqual({
      valid: { addFavoriteTool: href },
      errors: [],
    });
    const stored = serializeFavoriteTools(applyFavoriteToolOp(["/rank"], { addFavoriteTool: href }));
    expect(parseFavoriteTools(stored)).toEqual(["/rank", href]);
  });

  it("still refuses an add op carrying any other query", () => {
    expect(normalizeFavoriteToolOpPatch({ addFavoriteTool: "/research?section=ai-coach&x=1" }).valid).toEqual({});
  });
});
