/**
 * `importComments` — flatten Word comments.xml (+ commentsExtended)
 * into Thread[] for the comments plugin.
 */

import { describe, expect, it } from 'vite-plus/test';
import { importComments } from '../src/import/comments.js';

const commentsXml = (inner: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">${inner}</w:comments>`;

const commentsExXml = (inner: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">${inner}</w15:commentsEx>`;

describe('importComments', () => {
  it('returns [] for null / empty comments part', () => {
    expect(importComments(null, null)).toEqual([]);
    expect(importComments(`<?xml version="1.0"?><other/>`, null)).toEqual([]);
  });

  it('imports a single root comment as its own thread', () => {
    const xml = commentsXml(`
      <w:comment w:id="1" w:author="Ada" w:initials="A" w:date="2024-01-01T00:00:00Z">
        <w:p w14:paraId="AAAA0001"><w:r><w:t>Root note</w:t></w:r></w:p>
      </w:comment>`);
    const threads = importComments(xml, null);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.id).toBe('1');
    expect(threads[0]!.comments).toEqual([
      expect.objectContaining({
        id: '1',
        author: 'Ada',
        initials: 'A',
        text: 'Root note',
        parentId: null,
        kind: 'human',
      }),
    ]);
  });

  it('joins multi-paragraph comment bodies with newlines', () => {
    const xml = commentsXml(`
      <w:comment w:id="2" w:author="Bob" w:initials="B" w:date="2024-02-01T00:00:00Z">
        <w:p w14:paraId="BBBB0001"><w:r><w:t>Line one</w:t></w:r></w:p>
        <w:p><w:r><w:t>Line two</w:t></w:r></w:p>
      </w:comment>`);
    const threads = importComments(xml, null);
    expect(threads[0]!.comments[0]!.text).toBe('Line one\nLine two');
  });

  it('groups replies under the root via commentsExtended paraIdParent', () => {
    const xml = commentsXml(`
      <w:comment w:id="10" w:author="Root" w:initials="R" w:date="2024-01-01T00:00:00Z">
        <w:p w14:paraId="ROOTPARA"><w:r><w:t>Parent</w:t></w:r></w:p>
      </w:comment>
      <w:comment w:id="11" w:author="Reply" w:initials="P" w:date="2024-01-02T00:00:00Z">
        <w:p w14:paraId="REPLYARA"><w:r><w:t>Child</w:t></w:r></w:p>
      </w:comment>`);
    const ext = commentsExXml(`
      <w15:commentEx w15:paraId="ROOTPARA" w15:done="0"/>
      <w15:commentEx w15:paraId="REPLYARA" w15:paraIdParent="ROOTPARA"/>`);
    const threads = importComments(xml, ext);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.id).toBe('10');
    expect(threads[0]!.comments.map((c) => c.id)).toEqual(['10', '11']);
    expect(threads[0]!.comments[1]!.parentId).toBe('10');
    expect(threads[0]!.comments[1]!.text).toBe('Child');
  });

  it('marks the root resolved when w15:done is set', () => {
    const xml = commentsXml(`
      <w:comment w:id="3" w:author="Ada" w:initials="A" w:date="2024-03-01T00:00:00Z">
        <w:p w14:paraId="DONEPARA"><w:r><w:t>Done</w:t></w:r></w:p>
      </w:comment>`);
    const ext = commentsExXml(`<w15:commentEx w15:paraId="DONEPARA" w15:done="1"/>`);
    const threads = importComments(xml, ext);
    expect(threads[0]!.comments[0]!.resolved).toBe(true);
  });

  it('skips comments without w:id', () => {
    const xml = commentsXml(`
      <w:comment w:author="NoId"><w:p><w:r><w:t>x</w:t></w:r></w:p></w:comment>
      <w:comment w:id="9" w:author="Ok" w:initials="O" w:date="2024-04-01T00:00:00Z">
        <w:p><w:r><w:t>kept</w:t></w:r></w:p>
      </w:comment>`);
    const threads = importComments(xml, null);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.id).toBe('9');
  });
});
