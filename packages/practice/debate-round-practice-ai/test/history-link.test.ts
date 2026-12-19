/** @fileoverview The `?debate=<id>` deep link into Debate History. */
import { describe, expect, it } from "vite-plus/test";
import {
  DEBATE_LINK_MAX_OLDER_PAGES,
  buildDebateHistoryHref,
  debateLinkLookup,
  parseDebateHistoryParam,
} from "../src/ui/history-link";

describe("debate history deep link", () => {
  it("round-trips an id through build and parse", () => {
    const href = buildDebateHistoryHref(42);
    expect(href).toBe("/practice/versus-ai?debate=42");
    expect(parseDebateHistoryParam(href.slice(href.indexOf("?")))).toBe("42");
  });

  it("returns null when the param is absent or empty", () => {
    expect(parseDebateHistoryParam("")).toBeNull();
    expect(parseDebateHistoryParam("?other=1")).toBeNull();
    expect(parseDebateHistoryParam("?debate=")).toBeNull();
  });

  it("rejects ids that are not plain tokens", () => {
    expect(parseDebateHistoryParam("?debate=<script>")).toBeNull();
    expect(parseDebateHistoryParam(`?debate=${"a".repeat(65)}`)).toBeNull();
  });

  it("encodes unsafe characters when building", () => {
    expect(buildDebateHistoryHref("a b")).toBe("/practice/versus-ai?debate=a%20b");
  });
});

describe("debateLinkLookup", () => {
  const base = { linkedId: "7", loadedIds: ["9", "8"], hasOlder: true, olderPagesLoaded: 0 };

  it("is none without a link or before the first page", () => {
    expect(debateLinkLookup({ ...base, linkedId: null })).toBe("none");
    expect(debateLinkLookup({ ...base, linkedId: "" })).toBe("none");
    expect(debateLinkLookup({ ...base, loadedIds: null })).toBe("none");
  });

  it("is found once the round is loaded, even with older pages left", () => {
    expect(debateLinkLookup({ ...base, loadedIds: ["9", "7"] })).toBe("found");
  });

  it("keeps searching while older pages remain and the budget isn't spent", () => {
    expect(debateLinkLookup(base)).toBe("searching");
    expect(debateLinkLookup({ ...base, olderPagesLoaded: DEBATE_LINK_MAX_OLDER_PAGES - 1 })).toBe("searching");
  });

  it("stops at the page budget", () => {
    expect(debateLinkLookup({ ...base, olderPagesLoaded: DEBATE_LINK_MAX_OLDER_PAGES })).toBe("notLoaded");
    expect(debateLinkLookup({ ...base, olderPagesLoaded: 2, maxOlderPages: 2 })).toBe("notLoaded");
  });

  it("is missing when every round is loaded and none matches", () => {
    expect(debateLinkLookup({ ...base, hasOlder: false })).toBe("missing");
    expect(debateLinkLookup({ ...base, loadedIds: [], hasOlder: false })).toBe("missing");
  });
});
