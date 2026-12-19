/**
 * Standard-ribbon paragraph commands: font family, alignment, lists,
 * and indent.
 */

import { describe, expect, it } from "vite-plus/test";
import { EditorState, TextSelection } from "prosemirror-state";
import type { Command } from "prosemirror-state";
import { schema } from "../src/schema/index.js";
import {
  fontFamilyAtSelection,
  indentSelection,
  outdentSelection,
  setFontFamily,
  setLineSpacing,
  setParagraphAlign,
  toggleList,
} from "../src/editor/paragraph-format.js";
import { listMarkerDecorations } from "../src/editor/list-marker-plugin.js";

function paragraph(text: string) {
  return schema.nodes["paragraph"]!.create(null, text ? schema.text(text) : []);
}

function stateWith(text: string): EditorState {
  const doc = schema.nodes["doc"]!.createChecked(null, [paragraph(text)]);
  const state = EditorState.create({ doc });
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1, text.length + 1)));
}

function apply(state: EditorState, command: Command): EditorState {
  let next = state;
  const ok = command(state, (tr) => {
    next = state.apply(tr);
  });
  expect(ok).toBe(true);
  return next;
}

describe("paragraph format commands", () => {
  it("paints a font_family mark and reports it for the font menu", () => {
    const next = apply(stateWith("Alpha"), setFontFamily("Georgia"));
    const mark = next.doc.firstChild!.firstChild!.marks.find((item) => item.type.name === "font_family");
    expect(mark?.attrs["name"]).toBe("Georgia");
    expect(fontFamilyAtSelection(next, "Times New Roman")).toBe("Georgia");
    const partial = next.apply(next.tr.setSelection(TextSelection.create(next.doc, 1, 3)));
    expect(fontFamilyAtSelection(partial, "Times New Roman")).toBe("Georgia");
    const caret = next.apply(next.tr.setSelection(TextSelection.create(next.doc, next.doc.content.size - 1)));
    expect(fontFamilyAtSelection(caret, "Times New Roman")).toBe("Georgia");
    const [, attrs] = schema.marks["font_family"]!.spec.toDOM!(mark!, false) as [string, Record<string, string>];
    expect(attrs["style"]).toContain("Georgia");
  });

  it("centers the selected paragraph", () => {
    const next = apply(stateWith("Alpha"), setParagraphAlign("center"));
    expect(next.doc.firstChild!.attrs["alignment"]).toBe("center");
    const [, attrs] = next.doc.firstChild!.type.spec.toDOM!(next.doc.firstChild!) as [string, Record<string, string>];
    expect(attrs["style"]).toContain("text-align: center");
  });

  it("turns the selection into a numbered list and numbers the marker", () => {
    const next = apply(stateWith("Alpha"), toggleList("ordered", "decimal"));
    expect(next.doc.firstChild!.attrs["listKind"]).toBe("ordered");
    const deco = listMarkerDecorations(next.doc).find()[0] as unknown as { type: { attrs: Record<string, string> } };
    expect(deco.type.attrs["data-list-marker"]).toBe("1.");
  });

  it("sets double line spacing and paints it on the paragraph", () => {
    const next = apply(stateWith("Alpha"), setLineSpacing(2));
    expect(next.doc.firstChild!.attrs["spacing"]).toEqual({ "w:line": "480", "w:lineRule": "auto" });
    const [, attrs] = next.doc.firstChild!.type.spec.toDOM!(next.doc.firstChild!) as [string, Record<string, string>];
    expect(attrs["style"]).toContain("line-height: 2");
  });

  it("indents and outdents a plain paragraph", () => {
    const indented = apply(stateWith("Alpha"), indentSelection());
    expect(indented.doc.firstChild!.attrs["indent"]).toBe(720);
    const restored = apply(indented, outdentSelection());
    expect(restored.doc.firstChild!.attrs["indent"]).toBe(0);
  });
});
