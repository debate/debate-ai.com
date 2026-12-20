/**
 * Standard-ribbon paragraph commands: selection font, alignment, lists,
 * indent, and the Paragraph / Page dialogs.
 *
 * These are ProseMirror commands. The ribbon calls them through
 * `getActiveView()` because they are not part of the upstream
 * `RibbonCommandId` catalog.
 */

import type { Command, EditorState } from "prosemirror-state";
import type { Node as PMNode } from "prosemirror-model";
import { schema } from "../schema/index.js";

export const FONT_CHOICES = [
  "Georgia",
  "Times New Roman",
  "Calibri",
  "Cambria",
  "Arial",
  "Arial Narrow",
] as const;

export type ParagraphAlign = "left" | "center" | "right" | "justify";
export type ListKind = "bullet" | "ordered" | "multilevel";

const FORMATTABLE = new Set([
  "paragraph",
  "pocket",
  "hat",
  "block",
  "tag",
  "analytic",
  "undertag",
  "cite_paragraph",
  "card_body",
]);

const INDENT_STEP_DXA = 720;

interface Hit {
  pos: number;
  node: PMNode;
}

function touchedBlocks(doc: PMNode, from: number, to: number): Hit[] {
  const hits: Hit[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!FORMATTABLE.has(node.type.name)) return true;
    hits.push({ pos, node });
    return false;
  });
  return hits;
}

function cleanFontName(name: string): string {
  return name.replace(/["\\]/g, "").trim();
}

/** Apply or clear a `font_family` mark on the selection. */
export function setFontFamily(name: string | null): Command {
  return (state, dispatch) => {
    const type = schema.marks["font_family"];
    if (!type) return false;
    const { from, to, empty } = state.selection;
    if (empty) {
      if (!dispatch) return true;
      const current = state.storedMarks ?? state.selection.$from.marks();
      const without = current.filter((mark) => mark.type !== type);
      const next = name ? type.create({ name: cleanFontName(name) }).addToSet(without) : without;
      dispatch(state.tr.setStoredMarks(next));
      return true;
    }
    if (!dispatch) return true;
    const tr = state.tr;
    tr.removeMark(from, to, type);
    if (name) tr.addMark(from, to, type.create({ name: cleanFontName(name) }));
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** Font shown in the Standard menu: the selection mark, else the body font. */
export function fontFamilyAtSelection(state: EditorState, bodyFont: string): string {
  const type = schema.marks["font_family"];
  if (!type) return bodyFont;
  if (!state.selection.empty) {
    let found: string | null = null;
    let mixed = false;
    state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
      if (!node.isText) return;
      const mark = node.marks.find((item) => item.type === type);
      const name = mark ? String(mark.attrs["name"] ?? "") : "";
      if (found == null) found = name;
      else if (found !== name) mixed = true;
    });
    if (!mixed && found) return found;
    if (!mixed && found === "") return bodyFont;
  }
  const marks = state.storedMarks ?? state.selection.$from.marks();
  const mark = marks.find((item) => item.type === type);
  const name = mark ? String(mark.attrs["name"] ?? "") : "";
  if (name) return name;
  // A caret parked on a mark boundary reports no font even when the run
  // beside it is marked. Read that neighbouring text so the menu keeps
  // the family the user just applied.
  const $from = state.selection.$from;
  const beside = $from.nodeBefore ?? $from.nodeAfter;
  const besideMark = beside?.marks.find((item) => item.type === type);
  const besideName = besideMark ? String(besideMark.attrs["name"] ?? "") : "";
  return besideName || bodyFont;
}

export function setParagraphAlign(align: ParagraphAlign): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    if (!dispatch) return true;
    let tr = state.tr;
    for (const { pos, node } of hits) {
      tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, alignment: align });
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

export function toggleList(kind: ListKind, style: string | null = null): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    const turningOff = hits.every((hit) => hit.node.attrs["listKind"] === kind && (style == null || hit.node.attrs["listStyle"] === style));
    if (!dispatch) return true;
    let tr = state.tr;
    for (const { pos, node } of hits) {
      tr = tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        listKind: turningOff ? null : kind,
        listLevel: turningOff ? 0 : Number(node.attrs["listLevel"] ?? 0),
        listStyle: turningOff ? null : style,
      });
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** Ribbon indent: deepen a list, otherwise add one tab stop. */
export function indentSelection(): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    if (!dispatch) return true;
    let tr = state.tr;
    for (const { pos, node } of hits) {
      if (node.attrs["listKind"]) {
        const level = Math.min(8, Number(node.attrs["listLevel"] ?? 0) + 1);
        tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, listLevel: level });
      } else {
        const indent = Number(node.attrs["indent"] ?? 0) + INDENT_STEP_DXA;
        tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent });
      }
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** Ribbon outdent: lift a list level, then clear the list, else reduce indent. */
export function outdentSelection(): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    const can = hits.some((hit) => hit.node.attrs["listKind"] || Number(hit.node.attrs["indent"] ?? 0) > 0);
    if (!can) return false;
    if (!dispatch) return true;
    let tr = state.tr;
    for (const { pos, node } of hits) {
      if (node.attrs["listKind"]) {
        const level = Number(node.attrs["listLevel"] ?? 0);
        if (level > 0) tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, listLevel: level - 1 });
        else tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, listKind: null, listLevel: 0, listStyle: null });
      } else {
        const indent = Math.max(0, Number(node.attrs["indent"] ?? 0) - INDENT_STEP_DXA);
        tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent });
      }
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** Set line spacing on the selected paragraphs. `multiple` is 1, 1.5, or 2. */
export function setLineSpacing(multiple: number): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    if (!dispatch) return true;
    const line = String(Math.round(multiple * 240));
    let tr = state.tr;
    for (const { pos, node } of hits) {
      const previous = node.attrs['spacing'];
      const spacing = {
        ...(previous && typeof previous === 'object' ? previous as Record<string, string> : {}),
        'w:line': line,
        'w:lineRule': 'auto',
      };
      tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, spacing });
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

export function setParagraphIndent(dxa: number): Command {
  return (state, dispatch) => {
    const hits = touchedBlocks(state.doc, state.selection.from, state.selection.to);
    if (hits.length === 0) return false;
    if (!dispatch) return true;
    let tr = state.tr;
    const indent = Math.max(0, Math.round(dxa));
    for (const { pos, node } of hits) {
      tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent });
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

function editorSurfaces(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("#editor .ProseMirror, .pmd-pane-editor .ProseMirror")];
}

export interface PageSetup {
  size: "letter" | "a4";
  marginIn: number;
}

let pageSetup: PageSetup = { size: "letter", marginIn: 1 };

export function currentPageSetup(): PageSetup {
  return pageSetup;
}

/** Apply paper size and margins to the editor page. */
export function applyPageSetup(next: PageSetup): void {
  pageSetup = next;
  const width = next.size === "a4" ? "8.27in" : "8.5in";
  const margin = `${next.marginIn}in`;
  for (const surface of editorSurfaces()) {
    surface.style.maxWidth = width;
    surface.style.marginInline = "auto";
    surface.style.padding = margin;
    surface.style.boxSizing = "border-box";
    surface.dataset["pageSize"] = next.size;
  }
}

function closeDialog(id: string): void {
  document.getElementById(id)?.remove();
}

function openDialog(id: string, title: string, body: HTMLElement, onApply: () => void): void {
  closeDialog(id);
  const dialog = document.createElement("div");
  dialog.id = id;
  dialog.className = "ribbon-format-dialog";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", title);
  const heading = document.createElement("strong");
  heading.textContent = title;
  const actions = document.createElement("div");
  actions.className = "ribbon-format-dialog-actions";
  const apply = document.createElement("button");
  apply.type = "button";
  apply.textContent = "Apply";
  apply.addEventListener("click", () => {
    onApply();
    closeDialog(id);
  });
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => closeDialog(id));
  actions.append(apply, cancel);
  dialog.append(heading, body, actions);
  document.body.appendChild(dialog);
}

/** Paragraph dialog: alignment and left indent for the selection. */
export function openParagraphDialog(run: (command: Command) => void, state: EditorState | null): void {
  const body = document.createElement("div");
  const align = document.createElement("select");
  align.id = "paragraph-dialog-align";
  for (const value of ["left", "center", "right", "justify"] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value[0]!.toUpperCase() + value.slice(1);
    align.appendChild(option);
  }
  const indent = document.createElement("input");
  indent.id = "paragraph-dialog-indent";
  indent.type = "number";
  indent.min = "0";
  indent.step = "0.5";
  indent.value = "0";
  if (state) {
    const hit = touchedBlocks(state.doc, state.selection.from, state.selection.to)[0];
    const currentAlign = hit?.node.attrs["alignment"];
    if (currentAlign === "left" || currentAlign === "center" || currentAlign === "right" || currentAlign === "justify") {
      align.value = currentAlign;
    }
    const dxa = Number(hit?.node.attrs["indent"] ?? 0);
    indent.value = String(dxa / 1440);
  }
  body.append("Alignment ", align, " Left indent (in) ", indent);
  openDialog("paragraph-format-dialog", "Paragraph", body, () => {
    run(setParagraphAlign(align.value as ParagraphAlign));
    run(setParagraphIndent(Number(indent.value) * 1440));
  });
}

/** Page dialog: paper size and margins for the editor page. */
export function openPageDialog(): void {
  const body = document.createElement("div");
  const size = document.createElement("select");
  size.id = "page-dialog-size";
  for (const [value, label] of [["letter", "Letter"], ["a4", "A4"]] as const) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    size.appendChild(option);
  }
  size.value = pageSetup.size;
  const margin = document.createElement("input");
  margin.id = "page-dialog-margin";
  margin.type = "number";
  margin.min = "0.25";
  margin.step = "0.25";
  margin.value = String(pageSetup.marginIn);
  body.append("Paper ", size, " Margin (in) ", margin);
  openDialog("page-setup-dialog", "Page", body, () => {
    applyPageSetup({
      size: size.value === "a4" ? "a4" : "letter",
      marginIn: Math.max(0.25, Number(margin.value) || 1),
    });
  });
}
