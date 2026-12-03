import { describe, expect, it } from "vitest";
import {
  cleanDocsEditText,
  describeDocsEditWait,
  docsEditDraftStorageKey,
  isDocsEditStatus,
  parseDocsEditSuggestion,
} from "../lib/docs-edit-suggestions";

const base = {
  page: "/docs/features/history",
  title: "History",
  original: "# History\n\nOriginal body text for this page.",
  proposed: "# History\n\nProposed body text for this page with edits.",
};

describe("parseDocsEditSuggestion", () => {
  it("accepts a valid suggestion and cleans text", () => {
    const parsed = parseDocsEditSuggestion({
      ...base,
      proposed: "  Proposed\r\nbody\u0000text  ",
      note: "  please review  ",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        page: "/docs/features/history",
        title: "History",
        original: base.original,
        proposed: "Proposed\nbodytext",
        note: "please review",
      },
    });
  });

  it("rewrites legacy /docs/journal paths", () => {
    const parsed = parseDocsEditSuggestion({
      ...base,
      page: "/docs/journal/synergy-slayer/intro",
      proposed: "Changed text that is long enough.",
      original: "Original text that is long enough.",
    });
    expect(parsed.ok && parsed.value.page).toBe("/journal/synergy-slayer/intro");
  });

  it("rejects unchanged text, bad pages, and empty proposed", () => {
    expect(parseDocsEditSuggestion({ ...base, proposed: base.original }).ok).toBe(false);
    expect(parseDocsEditSuggestion({ ...base, page: "/admin" }).ok).toBe(false);
    expect(parseDocsEditSuggestion({ ...base, proposed: "" }).ok).toBe(false);
  });

  it("treats a filled honeypot as a soft success path", () => {
    const parsed = parseDocsEditSuggestion({ ...base, website: "http://bot.example" });
    expect(parsed).toMatchObject({ ok: false, honeypot: true });
  });
});

describe("docs-edit helpers", () => {
  it("recognises statuses and draft keys", () => {
    expect(isDocsEditStatus("pending")).toBe(true);
    expect(isDocsEditStatus("nope")).toBe(false);
    expect(docsEditDraftStorageKey("/docs/journal/x")).toBe("docs-suggest-edit-draft:/journal/x");
    expect(cleanDocsEditText("a\r\nb\u0007c")).toBe("a\nbc");
    expect(describeDocsEditWait(30)).toBe("in a minute");
    expect(describeDocsEditWait(3600)).toBe("in 1 hour");
  });
});
