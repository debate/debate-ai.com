/**
 * Deterministic document repair (`src/doc-repair.ts`): ragged tables,
 * excluded-mark co-presence, and container first-child violations —
 * states externally built content can carry but local editing cannot
 * produce. The pass must be idempotent and leave valid docs untouched.
 */

import { describe, it, expect } from 'vite-plus/test';
import { EditorState } from 'prosemirror-state';
import type { Node as PMNode } from 'prosemirror-model';
import { schema } from '../src/schema/index.js';
import { buildDocRepairTr, buildMarkRepairTr, repairDoc } from '../src/doc-repair.js';

const n = schema.nodes;
const m = schema.marks;

function para(text: string) {
  return n['paragraph']!.create(null, schema.text(text));
}
function cell(text: string) {
  return n['table_cell']!.create(null, [para(text)]);
}
function row(...cells: ReturnType<typeof cell>[]) {
  return n['table_row']!.create(null, cells);
}
function rowWidths(doc: PMNode): number[][] {
  const shapes: number[][] = [];
  doc.descendants((node) => {
    if (node.type.name !== 'table') return true;
    const widths: number[] = [];
    node.forEach((r) => {
      let w = 0;
      r.forEach((c) => { w += (c.attrs['colspan'] as number) ?? 1; });
      widths.push(w);
    });
    shapes.push(widths);
    return false;
  });
  return shapes;
}

describe('table repair', () => {
  it('pads ragged rows to a rectangle, idempotently', () => {
    const table = n['table']!.create(null, [
      row(cell('a'), cell('b'), cell('c')),
      row(cell('d')),
      row(cell('e'), cell('f')),
    ]);
    const doc = n['doc']!.create(null, [table]);
    const repaired = repairDoc(doc);
    expect(rowWidths(repaired)).toEqual([[3, 3, 3]]);
    expect(() => repaired.check()).not.toThrow();
    // Cell content survives the padding.
    for (const text of ['a', 'b', 'c', 'd', 'e', 'f']) {
      expect(repaired.textContent).toContain(text);
    }
    expect(repairDoc(repaired)).toBe(repaired);
  });
});

describe('excluded-mark sweep', () => {
  it('keeps the earlier-declared mark of a co-present pair', () => {
    // Node construction skips Mark.addToSet, so both marks of an
    // `excludes` pair can co-exist until repaired.
    const text = schema.text('shouty', [m['bold']!.create(), m['bold_off']!.create()]);
    const doc = n['doc']!.create(null, [n['paragraph']!.create(null, text)]);
    const repaired = repairDoc(doc);
    const marks = repaired.child(0).firstChild!.marks.map((x) => x.type.name);
    expect(marks).toContain('bold');
    expect(marks).not.toContain('bold_off');
    expect(repairDoc(repaired)).toBe(repaired);
  });
});

describe('container first-child repair', () => {
  it('inserts the missing tag so the card satisfies its content expression', () => {
    const card = n['card']!.create(null, [
      n['card_body']!.create(null, schema.text('evidence text')),
    ]);
    const doc = n['doc']!.create(null, [card]);
    expect(() => doc.check()).toThrow();
    const repaired = repairDoc(doc);
    expect(() => repaired.check()).not.toThrow();
    expect(repaired.child(0).firstChild!.type.name).toBe('tag');
    expect(repaired.textContent).toContain('evidence text');
    expect(repairDoc(repaired)).toBe(repaired);
  });
});

describe('no-op on valid docs', () => {
  it('returns null / the same node for an already-valid doc', () => {
    const doc = n['doc']!.createChecked(null, [para('all is well')]);
    expect(buildDocRepairTr(EditorState.create({ doc }))).toBeNull();
    expect(repairDoc(doc)).toBe(doc);
  });
});

describe('analytic_unit first-child repair', () => {
  it('inserts a missing analytic head', () => {
    const unit = n['analytic_unit']!.create(null, [
      n['card_body']!.create(null, schema.text('analysis body')),
    ]);
    const doc = n['doc']!.create(null, [unit]);
    expect(() => doc.check()).toThrow();
    const repaired = repairDoc(doc);
    expect(() => repaired.check()).not.toThrow();
    expect(repaired.child(0).firstChild!.type.name).toBe('analytic');
    expect(repaired.textContent).toContain('analysis body');
  });
});

describe('exclusive-mark priority sweep', () => {
  it('keeps superscript over subscript', () => {
    const text = schema.text('x2', [m['subscript']!.create(), m['superscript']!.create()]);
    const doc = n['doc']!.create(null, [n['paragraph']!.create(null, text)]);
    const marks = repairDoc(doc).child(0).firstChild!.marks.map((x) => x.type.name);
    expect(marks).toContain('superscript');
    expect(marks).not.toContain('subscript');
  });

  it('keeps cite_mark over underline_mark when both co-present', () => {
    const text = schema.text('Smith 24', [
      m['underline_mark']!.create(),
      m['cite_mark']!.create(),
    ]);
    const doc = n['doc']!.create(null, [n['paragraph']!.create(null, text)]);
    const marks = repairDoc(doc).child(0).firstChild!.marks.map((x) => x.type.name);
    expect(marks).toContain('cite_mark');
    expect(marks).not.toContain('underline_mark');
  });
});

describe('heal-sentinel canonicalization', () => {
  it('rewrites crdt-heal- tag ids to ch- via buildMarkRepairTr', () => {
    const tag = n['tag']!.create({ id: 'crdt-heal-abc123' }, schema.text('Tag'));
    const card = n['card']!.createChecked(null, [
      tag,
      n['card_body']!.create(null, schema.text('body')),
    ]);
    const doc = n['doc']!.createChecked(null, [card]);
    const state = EditorState.create({ doc });
    const tr = buildMarkRepairTr(state);
    expect(tr).not.toBeNull();
    const repaired = state.apply(tr!).doc;
    expect(repaired.child(0).firstChild!.attrs['id']).toBe('ch-abc123');
    // Self-extinguishing: second pass is a no-op.
    expect(buildMarkRepairTr(EditorState.create({ doc: repaired }))).toBeNull();
  });

  it('rewrites crdt-heal- analytic ids the same way', () => {
    const head = n['analytic']!.create({ id: 'crdt-heal-zzz' }, schema.text('A'));
    const unit = n['analytic_unit']!.createChecked(null, [head]);
    const doc = n['doc']!.createChecked(null, [unit]);
    const tr = buildDocRepairTr(EditorState.create({ doc }));
    expect(tr).not.toBeNull();
    expect(tr!.doc.child(0).firstChild!.attrs['id']).toBe('ch-zzz');
  });
});

describe('nested table structure normalization', () => {
  it('hoists a nested row carrying cells into a sibling row', () => {
    const nested = n['table_row']!.create(null, [cell('nested')]);
    const outer = n['table_row']!.create(null, [cell('outer'), nested]);
    const table = n['table']!.create(null, [outer]);
    const doc = n['doc']!.create(null, [table]);
    const repaired = repairDoc(doc);
    expect(() => repaired.check()).not.toThrow();
    const rows: string[] = [];
    repaired.descendants((node) => {
      if (node.type.name === 'table_row') {
        const texts: string[] = [];
        node.forEach((c) => {
          if (c.type.name === 'table_cell' || c.type.name === 'table_header') {
            texts.push(c.textContent);
          }
        });
        rows.push(texts.join('|'));
      }
      return true;
    });
    expect(rows.some((r) => r.includes('outer'))).toBe(true);
    expect(rows.some((r) => r.includes('nested'))).toBe(true);
    // No row still contains a nested table_row child.
    let nestedLeft = false;
    repaired.descendants((node) => {
      if (node.type.name !== 'table_row') return true;
      node.forEach((c) => {
        if (c.type.name === 'table_row') nestedLeft = true;
      });
      return true;
    });
    expect(nestedLeft).toBe(false);
  });

  it('drops an empty nested row detonation artifact', () => {
    const emptyNested = n['table_row']!.create(null, []);
    const outer = n['table_row']!.create(null, [cell('keep'), emptyNested]);
    const table = n['table']!.create(null, [outer]);
    const doc = n['doc']!.create(null, [table]);
    const repaired = repairDoc(doc);
    expect(repaired.textContent).toContain('keep');
    expect(() => repaired.check()).not.toThrow();
  });
});

describe('bounded repair ranges', () => {
  it('repairs only containers intersecting the supplied ranges', () => {
    const brokenCard = n['card']!.create(null, [
      n['card_body']!.create(null, schema.text('broken')),
    ]);
    const good = para('fine');
    const doc = n['doc']!.create(null, [good, brokenCard]);
    const state = EditorState.create({ doc });
    // Range covering only the good paragraph — broken card should remain.
    const tr = buildDocRepairTr(state, undefined, [{ from: 0, to: good.nodeSize }]);
    // Either null (no work in range) or a tr that does not insert a tag on the card.
    if (tr) {
      const card = tr.doc.child(1);
      expect(card.type.name).toBe('card');
      expect(card.firstChild!.type.name).toBe('card_body');
    }
    // Full pass still repairs the card.
    const full = repairDoc(doc);
    expect(full.child(1).firstChild!.type.name).toBe('tag');
  });

  it('dedupes overlapping ranges that visit the same card twice', () => {
    const broken = n['card']!.create(null, [
      n['card_body']!.create(null, schema.text('x')),
    ]);
    const doc = n['doc']!.create(null, [broken]);
    const state = EditorState.create({ doc });
    const size = doc.content.size;
    const tr = buildDocRepairTr(state, undefined, [
      { from: 0, to: size },
      { from: 0, to: size },
    ]);
    expect(tr).not.toBeNull();
    const card = tr!.doc.firstChild!;
    expect(card.firstChild!.type.name).toBe('tag');
    // One head only — overlapping walks must not double-insert.
    expect(card.childCount).toBe(2);
  });
});

describe('empty / illegal table cleanup', () => {
  it('removes a table left with no rows after dropping illegal children', () => {
    // A table whose only child is a non-row paragraph — normalize drops it
    // and then deletes the empty table.
    const table = n['table']!.create(null, [para('not a row')]);
    const doc = n['doc']!.create(null, [table, para('after')]);
    const repaired = repairDoc(doc);
    expect(() => repaired.check()).not.toThrow();
    expect(repaired.textContent).toContain('after');
    let sawTable = false;
    repaired.descendants((node) => {
      if (node.type.name === 'table') sawTable = true;
      return true;
    });
    expect(sawTable).toBe(false);
  });
});

describe('buildMarkRepairTr + oldState path', () => {
  it('returns null when marks/tables/sentinels are already clean', () => {
    const doc = n['doc']!.createChecked(null, [para('clean')]);
    expect(buildMarkRepairTr(EditorState.create({ doc }))).toBeNull();
  });

  it('with oldState, still pads a ragged table that differs from the prior doc', () => {
    const before = n['doc']!.create(null, [
      n['table']!.create(null, [row(cell('a'), cell('b'))]),
    ]);
    const after = n['doc']!.create(null, [
      n['table']!.create(null, [
        row(cell('a'), cell('b')),
        row(cell('c')),
      ]),
    ]);
    const oldState = EditorState.create({ doc: before });
    const state = EditorState.create({ doc: after });
    // Must not throw even when fixTables uses its changed-region fast path.
    const tr = buildDocRepairTr(state, oldState);
    expect(tr).not.toBeNull();
    expect(rowWidths(tr!.doc)[0]).toEqual([2, 2]);
  });
});
