/**
 * `changedRange` for multi-transaction dispatch — structural + mark steps.
 */

import { describe, expect, it } from 'vite-plus/test';
import { EditorState, TextSelection } from 'prosemirror-state';
import { schema } from '../src/schema/index.js';
import { changedRange } from '../src/editor/transaction-utils.js';

function para(text: string) {
  return schema.nodes['paragraph']!.create(null, schema.text(text));
}

describe('changedRange (transaction-utils)', () => {
  it('returns null when nothing changed the doc', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hi')]);
    const state = EditorState.create({ doc });
    const tr = state.tr.setSelection(TextSelection.create(doc, 1));
    expect(changedRange([tr])).toBeNull();
  });

  it('covers a replace/insert structural step', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hello')]);
    const state = EditorState.create({ doc });
    const tr = state.tr.insertText('X', 2);
    const range = changedRange([tr]);
    expect(range).not.toBeNull();
    expect(range!.from).toBeLessThanOrEqual(2);
    expect(range!.to).toBeGreaterThanOrEqual(2);
  });

  it('covers mark-only steps that leave StepMap empty', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('hello')]);
    const state = EditorState.create({ doc });
    const bold = schema.marks['bold']!;
    const tr = state.tr.addMark(1, 6, bold.create());
    const range = changedRange([tr]);
    expect(range).toEqual({ from: 1, to: 6 });
  });

  it('unions ranges across multiple transactions', () => {
    const doc = schema.nodes['doc']!.createChecked(null, [para('abcdef')]);
    const state = EditorState.create({ doc });
    const tr1 = state.tr.insertText('1', 1);
    const mid = state.apply(tr1);
    const tr2 = mid.tr.addMark(4, 6, schema.marks['italic']!.create());
    const range = changedRange([tr1, tr2]);
    expect(range).not.toBeNull();
    expect(range!.from).toBeLessThanOrEqual(1);
    expect(range!.to).toBeGreaterThanOrEqual(6);
  });
});
