/**
 * Display-only list markers for paragraphs tagged by the Standard list
 * buttons. Numbers are computed from document order and are not stored.
 */

import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";

export const listMarkerKey = new PluginKey("debateListMarkers");

function alpha(n: number): string {
  let value = n;
  let out = "";
  while (value > 0) {
    value -= 1;
    out = String.fromCharCode(97 + (value % 26)) + out;
    value = Math.floor(value / 26);
  }
  return out || "a";
}

function roman(n: number): string {
  const table: [number, string][] = [
    [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let value = Math.max(1, n);
  let out = "";
  for (const [unit, glyph] of table) {
    while (value >= unit) {
      out += glyph;
      value -= unit;
    }
  }
  return out;
}

function markerFor(kind: string, style: string | null, level: number, index: number): string {
  if (kind === "bullet") {
    const chosen = style ?? (level % 3 === 0 ? "disc" : level % 3 === 1 ? "circle" : "square");
    if (chosen === "circle") return "◦";
    if (chosen === "square") return "▪";
    return "•";
  }
  const chosen = style ?? (kind === "multilevel" ? (level % 3 === 0 ? "decimal" : level % 3 === 1 ? "lower-alpha" : "lower-roman") : "decimal");
  if (chosen === "lower-alpha") return `${alpha(index)}.`;
  if (chosen === "lower-roman") return `${roman(index)}.`;
  return `${index}.`;
}

export function listMarkerDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  const counters = new Map<string, number>();
  doc.descendants((node, pos) => {
    const kind = node.attrs["listKind"] as string | null | undefined;
    if (!kind) {
      if (node.isTextblock) counters.clear();
      return true;
    }
    const level = Number(node.attrs["listLevel"] ?? 0);
    const key = `${kind}:${level}`;
    for (const existing of [...counters.keys()]) {
      const existingLevel = Number(existing.split(":")[1] ?? 0);
      if (existingLevel > level) counters.delete(existing);
    }
    const index = (counters.get(key) ?? 0) + 1;
    counters.set(key, index);
    const style = typeof node.attrs["listStyle"] === "string" ? node.attrs["listStyle"] : null;
    decorations.push(
      Decoration.node(pos, pos + node.nodeSize, {
        "data-list-marker": markerFor(kind, style, level, index),
      }),
    );
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

export function createListMarkerPlugin(): Plugin {
  return new Plugin({
    key: listMarkerKey,
    state: {
      init: (_config, state) => listMarkerDecorations(state.doc),
      apply: (tr, previous) => (tr.docChanged ? listMarkerDecorations(tr.doc) : previous.map(tr.mapping, tr.doc)),
    },
    props: {
      decorations(state) {
        return listMarkerKey.getState(state) as DecorationSet;
      },
    },
  });
}
