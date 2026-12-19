/**
 * Incremental decoration helpers — changed ranges + top-level expand.
 */

import { describe, expect, it } from 'vite-plus/test';
import { EditorState } from 'prosemirror-state';
import { schema, newHeadingId } from '../src/schema/index.js';
import { changedRange, expandToTopLevel } from '../src/editor/decoration-range.js';

function para(text: string) {
  return schema.nodes['paragraph']!.create(null, schema.text(text));
}

function card(tagText: string, body: string) {
  return schema.nodes['card']!.createChecked(null, [
    schema.nodes['tag']!.create({ id: newHeadingId() }, schema.text(tagText)),
    schema.nodes['card_body']!.create(null, schema.text(body)),
  ]);
}

describe('changedRange (decoration-range)', () => {
  it('returns null for a selection-only transaction', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hi')]);
    const state = EditorState.create({ doc });
    const tr = state.tr; // no steps
    expect(changedRange(tr)).toBeNull();
  });

  it('picks up structural replace ranges', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hello')]);
    const state = EditorState.create({ doc });
    const tr = state.tr.insertText('Z', 3);
    const range = changedRange(tr);
    expect(range).not.toBeNull();
    expect(range!.from).toBeLessThanOrEqual(3);
    expect(range!.to).toBeGreaterThanOrEqual(3);
  });

  it('picks up mark-only steps via the steps scan', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hello')]);
    const state = EditorState.create({ doc });
    const tr = state.tr.addMark(1, 6, schema.marks['bold']!.create());
    expect(changedRange(tr)).toEqual({ from: 1, to: 6 });
  });
});

describe('expandToTopLevel', () => {
  it('expands a range inside a card to that card only', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [
      card('A', 'body a'),
      card('B', 'body b'),
    ]);
    // Position inside first card's body text
    let bodyPos = -1;
    doc.descendants((node, pos) => {
      if (bodyPos < 0 && node.isText && node.text === 'body a') bodyPos = pos;
      return true;
    });
    const expanded = expandToTopLevel(doc, bodyPos + 1, bodyPos + 2);
    expect(expanded.from).toBe(0);
    expect(expanded.to).toBe(doc.firstChild!.nodeSize);
  });

  it('spans multiple top-level children when the range crosses them', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [
      card('A', 'aaa'),
      card('B', 'bbb'),
    ]);
    const aSize = doc.firstChild!.nodeSize;
    const expanded = expandToTopLevel(doc, 2, aSize + 2);
    expect(expanded.from).toBe(0);
    expect(expanded.to).toBe(doc.content.size);
  });

  it('clamps out-of-bounds positions', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('x')]);
    const expanded = expandToTopLevel(doc, -10, 999);
    expect(expanded.from).toBe(0);
    expect(expanded.to).toBe(doc.content.size);
  });
});
