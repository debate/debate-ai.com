import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { schema } from "../src/schema";
import { collectHeadings, type HeadingEntry } from "../src/editor/headings";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  html: vi.fn(),
  text: vi.fn(),
}));

vi.mock("../src/editor/toast", () => ({ showToast: mocks.toast }));
vi.mock("../src/editor/clipboard-write", () => ({
  CLIPBOARD_BUSY_MESSAGE: "busy message",
  writeClipboardHtml: mocks.html,
  writeClipboardText: mocks.text,
}));

import {
  collectHighlightedText,
  collectSectionCards,
  copyNavSection,
  formatSectionCopy,
  isSectionCopyEntry,
  NAV_SECTION_COPY_LABELS,
} from "../src/editor/nav-section-copy";

const hl = () => schema.marks.highlight!.create({ color: "yellow" });

function card(tag: string, body: [string, boolean][], withTag = true) {
  const kids = [];
  if (withTag) kids.push(schema.nodes.tag!.create(null, schema.text(tag)));
  kids.push(schema.nodes.cite_paragraph!.create(null, schema.text("Doe 21")));
  kids.push(schema.nodes.card_body!.create(null, body.map(([t, lit]) => schema.text(t, lit ? [hl()] : []))));
  return schema.nodes.card!.create(null, kids);
}

const doc = schema.nodes.doc!.create(null, [
  schema.nodes.block!.create(null, schema.text("Section")),
  card("One", [["alpha", true]]),
  card("Two", [["beta", true]]),
  schema.nodes.block!.create(null, schema.text("Empty")),
]);
const headings = collectHeadings(doc);
const section = headings.find((h) => h.text === "Section")!;
const empty = headings.find((h) => h.text === "Empty")!;

describe("nav section copy extras", () => {
  beforeEach(() => {
    mocks.toast.mockClear();
    mocks.html.mockReset();
    mocks.text.mockReset();
  });

  it("offers a copy button for pocket, hat and block rows that are not windowed", () => {
    const base = { text: "x", pos: 0, level: 1, id: null, cite: null, zonePos: null } as const;
    expect(isSectionCopyEntry({ ...base, type: "pocket" } as HeadingEntry)).toBe(true);
    expect(isSectionCopyEntry({ ...base, type: "hat" } as HeadingEntry)).toBe(true);
    expect(isSectionCopyEntry({ ...base, type: "block" } as HeadingEntry)).toBe(true);
    expect(isSectionCopyEntry({ ...base, type: "tag" } as HeadingEntry)).toBe(false);
    expect(isSectionCopyEntry({ ...base, type: "block", windowed: true } as HeadingEntry)).toBe(false);
  });

  it("joins highlighted runs across plain text and paragraphs", () => {
    const body = schema.nodes.card!.create(null, [
      schema.nodes.tag!.create(null, schema.text("T")),
      schema.nodes.card_body!.create(null, [schema.text("a", [hl()]), schema.text("b", [hl()]), schema.text("gap"), schema.text("c ", [hl()])]),
      schema.nodes.card_body!.create(null, [schema.text("d", [hl()])]),
    ]);
    expect(collectHighlightedText(body)).toBe("ab c d");
  });

  it("returns no cards for a heading without a range and handles a tagless card", () => {
    const ghost = { ...section, pos: doc.content.size } as HeadingEntry;
    expect(collectSectionCards(doc, ghost)).toEqual([]);
    const tagless = schema.nodes.doc!.create(null, [
      schema.nodes.block!.create(null, schema.text("S")),
      schema.nodes.card!.create(null, [schema.nodes.cite_paragraph!.create(null, schema.text("Doe 21")), schema.nodes.card_body!.create(null, schema.text("body", [hl()]))]),
    ]);
    const entry = collectHeadings(tagless)[0]!;
    expect(collectSectionCards(tagless, entry)[0]!.tag).toBe("");
  });

  it("formats blank pieces away and escapes html", () => {
    const cards = [
      { tag: "A <b> & c", cite: "", highlighted: "" },
      { tag: "", cite: "Doe 21", highlighted: "x > y" },
      { tag: "", cite: "", highlighted: "" },
    ];
    expect(formatSectionCopy(cards, "tags")).toEqual({ text: "A <b> & c", html: "<p>A &lt;b&gt; &amp; c</p>" });
    const full = formatSectionCopy(cards, "full");
    expect(full.text).toBe("A <b> & c\n\nDoe 21\nx > y");
    expect(full.html).toBe("<p><b>A &lt;b&gt; &amp; c</b></p><p></p><p><b>Doe 21</b></p><p>x &gt; y</p><p></p>");
  });

  it("toasts when the section has no cards", async () => {
    await copyNavSection(doc, empty, "tags");
    expect(mocks.toast).toHaveBeenCalledWith("No cards under this heading.");
    expect(mocks.text).not.toHaveBeenCalled();
  });

  it("copies tags as text and cards as html, toasting the count", async () => {
    mocks.text.mockResolvedValue(true);
    mocks.html.mockResolvedValue(true);
    await copyNavSection(doc, section, "tags");
    expect(mocks.text).toHaveBeenCalledWith("One\nTwo");
    expect(mocks.toast).toHaveBeenLastCalledWith("Copied 2 tags");
    await copyNavSection(doc, section, "full");
    expect(mocks.html).toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenLastCalledWith("Copied 2 cards (tags, cites & highlighting)");

    const single = schema.nodes.doc!.create(null, [schema.nodes.block!.create(null, schema.text("S")), card("Only", [["z", true]])]);
    const entry = collectHeadings(single)[0]!;
    await copyNavSection(single, entry, "tags");
    expect(mocks.toast).toHaveBeenLastCalledWith("Copied 1 tag");
    await copyNavSection(single, entry, "full");
    expect(mocks.toast).toHaveBeenLastCalledWith("Copied 1 card (tags, cites & highlighting)");
  });

  it("toasts the busy message when the clipboard refuses", async () => {
    mocks.text.mockResolvedValue(false);
    mocks.html.mockResolvedValue(false);
    await copyNavSection(doc, section, "tags");
    expect(mocks.toast).toHaveBeenLastCalledWith("busy message");
    await copyNavSection(doc, section, "full");
    expect(mocks.toast).toHaveBeenLastCalledWith("busy message");
    expect(NAV_SECTION_COPY_LABELS.tags).toBe("Copy all tags");
  });
});
