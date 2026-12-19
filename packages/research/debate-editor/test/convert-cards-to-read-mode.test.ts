/**
 * Convert Cards to Read Mode — reduces cards to audible read-mode text.
 * Assertions follow assembled `src/` behavior (cite labels via
 * `readModeCiteLabel`, undertag drop, multi-card selection).
 */

import { afterEach, describe, expect, it } from 'vite-plus/test';
import type { Mark } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { schema } from '../src/schema/index.js';
import { settings } from '../src/editor/settings.js';
import {
  DEFAULT_RIBBON_KEYS,
  RIBBON_COMMAND_ALIASES,
  RIBBON_COMMAND_IDS,
  RIBBON_COMMAND_LABELS,
  getRibbonCommand,
} from '../src/editor/ribbon-commands.js';

afterEach(() => {
  settings.set('readModeParagraphIntegrity', false);
  settings.set('readModeKeepEntireCite', false);
});

function convert(
  doc = schema.nodes['doc']!.createChecked(null, []),
  from = 2,
  to = from,
): { handled: boolean; next: EditorState | null } {
  const base = EditorState.create({ doc });
  const state = base.apply(base.tr.setSelection(TextSelection.create(doc, from, to)));
  // Box so tsc does not narrow `next` to the initial `null` across the dispatch callback.
  const box: { next: EditorState | null } = { next: null };
  const handled = getRibbonCommand('convertCardsToReadMode')(state, (tr) => {
    box.next = state.apply(tr);
  });
  return { handled, next: box.next };
}

describe('Convert Cards to Read Mode command', () => {
  it('is registered on the ribbon without a default shortcut', () => {
    const id = 'convertCardsToReadMode' as const;
    expect(RIBBON_COMMAND_IDS).toContain(id);
    expect(RIBBON_COMMAND_LABELS).toHaveProperty(id, 'Convert Cards to Read Mode');
    expect(DEFAULT_RIBBON_KEYS).toHaveProperty(id, '');
    expect(RIBBON_COMMAND_ALIASES).toHaveProperty(id, expect.arrayContaining(['zap card', 'zap cards']));
    expect(getRibbonCommand(id as never)).toEqual(expect.any(Function));
  });

  it('converts the cursor card to audible cite label + highlighted body', () => {
    const highlight = schema.marks['highlight']!.create({ color: 'yellow' });
    const cite = schema.marks['cite_mark']!.create();
    const emphasis = schema.marks['emphasis_mark']!.create();
    const tag = schema.nodes['tag']!.create({ id: 'tag-1' }, schema.text('Tag stays'));
    const source = schema.nodes['cite_paragraph']!.create(null, [
      schema.text('ignore '),
      schema.text('Smith 24', [cite]),
      schema.text(' noise '),
      schema.text('p. 3', [highlight]),
    ]);
    const card = schema.nodes['card']!.createChecked({ numRole: 'number', numRestart: true }, [
      tag,
      schema.nodes['undertag']!.create(null, schema.text('Undertag disappears')),
      source,
      schema.nodes['card_body']!.create(null, [
        schema.text('unread '),
        schema.text('first card text', [highlight]),
      ]),
      schema.nodes['card_body']!.create(null, [
        schema.text('more noise '),
        schema.text('second card text', [highlight, emphasis]),
      ]),
      schema.nodes['card_body']!.create(null, schema.text('all unread')),
    ]);
    const doc = schema.nodes['doc']!.createChecked(null, [card]);
    const { handled, next } = convert(doc);
    expect(handled).toBe(true);
    expect(next).not.toBeNull();
    const converted = next!.doc.firstChild!;
    expect(converted.attrs).toMatchObject({ numRole: 'number', numRestart: true });
    expect(converted.child(0).type.name).toBe('tag');
    expect(converted.child(0).attrs['id']).toBe('tag-1');
    expect(converted.child(0).textContent).toBe('Tag stays');
    // Default keepEntireCite=false → author/year label only.
    expect(converted.child(1).type.name).toBe('cite_paragraph');
    expect(converted.child(1).textContent).toBe('Smith 24');
    expect(converted.child(2).type.name).toBe('card_body');
    expect(converted.child(2).textContent).toBe('first card text second card text');
    expect(converted.child(2).lastChild!.marks.map((mark: Mark) => mark.type.name)).toEqual([
      'emphasis_mark',
      'highlight',
    ]);
  });

  it('converts every selected card in one transaction without converting analytics', () => {
    const highlight = schema.marks['highlight']!.create({ color: 'yellow' });
    const makeCard = (id: string, kept: string) =>
      schema.nodes['card']!.createChecked(null, [
        schema.nodes['tag']!.create({ id }, schema.text(id)),
        schema.nodes['card_body']!.create(null, [
          schema.text('unread '),
          schema.text(kept, [highlight]),
        ]),
      ]);
    const analytic = schema.nodes['analytic_unit']!.createChecked(null, [
      schema.nodes['analytic']!.create({ id: 'analytic-1' }, schema.text('Analysis')),
      schema.nodes['card_body']!.create(null, [
        schema.text('analytic unread '),
        schema.text('analytic kept', [highlight]),
      ]),
    ]);
    const doc = schema.nodes['doc']!.createChecked(null, [
      makeCard('card-a', 'alpha'),
      analytic,
      makeCard('card-b', 'bravo'),
      makeCard('card-c', 'charlie'),
    ]);
    let cardBPos = -1;
    doc.forEach((node, offset) => {
      if (node.type.name === 'card' && node.firstChild!.attrs['id'] === 'card-b') cardBPos = offset;
    });
    const { handled, next } = convert(doc, 2, cardBPos + 2);
    expect(handled).toBe(true);
    expect(next!.doc.child(0).lastChild!.textContent).toBe('alpha');
    expect(next!.doc.child(1).eq(analytic)).toBe(true);
    expect(next!.doc.child(2).lastChild!.textContent).toBe('bravo');
    expect(next!.doc.child(3).lastChild!.textContent).toBe('unread charlie');
  });

  it('second convert is a no-op after unread text was already stripped', () => {
    const highlight = schema.marks['highlight']!.create({ color: 'yellow' });
    const card = schema.nodes['card']!.createChecked(null, [
      schema.nodes['tag']!.create({ id: 't' }, schema.text('T')),
      schema.nodes['card_body']!.create(null, [
        schema.text('unread '),
        schema.text('keep', [highlight]),
      ]),
    ]);
    const doc = schema.nodes['doc']!.createChecked(null, [card]);
    const first = convert(doc);
    expect(first.handled).toBe(true);
    expect(first.next!.doc.firstChild!.lastChild!.textContent).toBe('keep');
    const second = convert(first.next!.doc);
    expect(second.handled).toBe(false);
  });

  it('with paragraph integrity on, keeps separate audible body paragraphs', () => {
    settings.set('readModeParagraphIntegrity', true);
    const highlight = schema.marks['highlight']!.create({ color: 'yellow' });
    const card = schema.nodes['card']!.createChecked(null, [
      schema.nodes['tag']!.create({ id: 't' }, schema.text('T')),
      schema.nodes['card_body']!.create(null, [
        schema.text('noise '),
        schema.text('one', [highlight]),
      ]),
      schema.nodes['card_body']!.create(null, schema.text('all unread')),
      schema.nodes['card_body']!.create(null, [
        schema.text('two', [highlight]),
        schema.text(' more'),
      ]),
    ]);
    const doc = schema.nodes['doc']!.createChecked(null, [card]);
    const converted = convert(doc).next!.doc.firstChild!;
    expect(converted.childCount).toBe(3); // tag + two body paras
    expect(converted.child(1).textContent).toBe('one');
    expect(converted.child(2).textContent).toBe('two');
  });

  it('with keepEntireCite on, keeps the full cite paragraph (not just the author/year label)', () => {
    settings.set('readModeKeepEntireCite', true);
    const cite = schema.marks['cite_mark']!.create();
    const highlight = schema.marks['highlight']!.create({ color: 'yellow' });
    const card = schema.nodes['card']!.createChecked(null, [
      schema.nodes['tag']!.create({ id: 't' }, schema.text('T')),
      schema.nodes['cite_paragraph']!.create(null, [
        schema.text('ignore '),
        schema.text('Smith 24', [cite]),
        schema.text(' p. 3'),
      ]),
      schema.nodes['card_body']!.create(null, [
        schema.text('unread '),
        schema.text('body', [highlight]),
      ]),
    ]);
    const doc = schema.nodes['doc']!.createChecked(null, [card]);
    const converted = convert(doc).next!.doc.firstChild!;
    expect(converted.child(1).textContent).toBe('ignore Smith 24 p. 3');
    expect(converted.child(2).textContent).toBe('body');
  });
});
