/**
 * @file rehype-sentences.ts
 * @description Fumadocs MDX extension that numbers the sentences of a docs
 * page: each sentence of running prose is wrapped in
 * `<span data-sentence="n">`, n counting from 1 down the page. The docs page
 * uses the wrappers to select a whole sentence on double-click
 * (`components/guides/sentence-select.tsx`).
 *
 * Sentences are found with the same splitter the Doc Metrics sentence count
 * uses (`lib/sentences.ts`, from `extract-webpage`). They are searched for in
 * each run of inline content (a paragraph's text and its inline formatting),
 * so a sentence may span `<em>`, `<mark>`, links and the like. Where a
 * sentence boundary falls inside such an element, the element is split in two
 * (copies of the same tag and attributes) so each sentence's wrapper holds
 * whole markup; marks, highlights and links therefore look and work the same.
 * Elements that must stay in one piece are never split: the boundary moves
 * past them. Those are anything with an `id` (the References page's anchors),
 * MDX components (`<CitationCard>` hover cards and the rest), math and inline
 * code.
 *
 * Left unwrapped: headings, `<summary>` lines (the References citations),
 * tables, code blocks, figures, and runs with no words. Only inline content is
 * wrapped, never block elements, so the page's structure, and what the Voice
 * reader and the marking tools find, are unchanged.
 *
 * Runs after `rehypeCitationCards`, so a citation's label is one piece and is
 * never cut by a sentence boundary.
 */
import { sentenceStarts } from '../sentences';

/** The minimal hast / MDX-JSX shape this plugin touches. */
interface HastNode {
  type: string;
  tagName?: string;
  name?: string | null;
  value?: string;
  properties?: Record<string, unknown>;
  attributes?: Array<{ type: string; name?: string }>;
  children?: HastNode[];
}

/** Attribute the wrapper carries; read by the double-click selection. */
export const SENTENCE_ATTRIBUTE = 'data-sentence';

const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'i', 'ins', 'kbd', 'mark', 'q', 's',
  'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr',
]);

/** Subtrees that are never wrapped or looked into. */
const SKIP_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'summary', 'table', 'pre', 'figure', 'figcaption', 'script', 'style', 'svg', 'math',
  'textarea', 'select', 'button', 'noscript', 'template',
]);

/** Inline elements kept whole: a sentence boundary never falls inside one. */
const ATOMIC_TAGS = new Set(['code', 'kbd', 'samp', 'svg', 'math', 'br', 'wbr', 'sup']);

const MATH_CLASS = /\bkatex|\bmath\b/;

/** The tag (HTML) or component (MDX) name of a node, if it is an element. */
function nameOf(node: HastNode): string | undefined {
  if (node.type === 'element') return node.tagName;
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') return node.name ?? undefined;
  return undefined;
}

function isElement(node: HastNode): boolean {
  return nameOf(node) !== undefined;
}

function hasClass(node: HastNode, pattern: RegExp): boolean {
  const className = node.properties?.className;
  const text = Array.isArray(className) ? className.join(' ') : typeof className === 'string' ? className : '';
  return pattern.test(text);
}

/** A capitalised name is an MDX component (`<CitationCard>`); a lowercase one is a plain tag. */
function isComponent(name: string | undefined): boolean {
  return name !== undefined && /^[A-Z]/.test(name);
}

/** Whether `node` sits inside a run of inline content (rather than being a block of its own). */
function isInline(node: HastNode): boolean {
  if (node.type === 'text' || node.type === 'comment' || node.type === 'mdxTextExpression') return true;
  const name = nameOf(node);
  if (name === undefined) return false;
  if (node.type === 'mdxJsxTextElement' && isComponent(name)) return true;
  if (!INLINE_TAGS.has(name)) return false;
  return !(node.children ?? []).some((child) => isElement(child) && !isInline(child));
}

function isAtomic(node: HastNode): boolean {
  if (node.type === 'mdxJsxTextElement' || node.type === 'mdxJsxFlowElement') {
    const name = node.name ?? '';
    // A component (`<CitationCard>`) is one piece; a plain tag written in MDX (`<u>`, `<mark>`) splits like its HTML twin.
    if (!INLINE_TAGS.has(name) || ATOMIC_TAGS.has(name)) return true;
    return (node.attributes ?? []).some((attribute) => attribute.name === 'id' || attribute.type !== 'mdxJsxAttribute');
  }
  if (node.type !== 'element') return false;
  return ATOMIC_TAGS.has(node.tagName!) || node.properties?.id !== undefined || hasClass(node, MATH_CLASS);
}

const lengths = new WeakMap<HastNode, number>();

/** Characters of text a node contributes to its run (a `<br>` counts as a newline). */
function textLength(node: HastNode): number {
  const known = lengths.get(node);
  if (known !== undefined) return known;
  let length = 0;
  if (node.type === 'text') length = node.value?.length ?? 0;
  else if (node.type === 'element' && node.tagName === 'br') length = 1;
  else for (const child of node.children ?? []) length += textLength(child);
  lengths.set(node, length);
  return length;
}

function textOf(node: HastNode): string {
  if (node.type === 'text') return node.value ?? '';
  if (node.type === 'element' && node.tagName === 'br') return '\n';
  return (node.children ?? []).map(textOf).join('');
}

/** Where every unsplittable node of a run starts and ends, in the run's text. */
function atomicSpans(nodes: HastNode[]): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const visit = (node: HastNode, start: number): void => {
    const end = start + textLength(node);
    if (isAtomic(node)) {
      if (end > start) spans.push([start, end]);
      return;
    }
    let at = start;
    for (const child of node.children ?? []) {
      visit(child, at);
      at += textLength(child);
    }
  };
  let at = 0;
  for (const node of nodes) {
    visit(node, at);
    at += textLength(node);
  }
  return spans;
}

/**
 * The part of `node` (starting at `start` in the run's text) that lies in
 * `[from, to)`: the node itself when it fits, a copy holding the matching
 * children when it is split, null when none of it is in range. `last` marks
 * the run's final range, which also takes a node with no text at its very end.
 */
function slice(node: HastNode, start: number, from: number, to: number, last: boolean): HastNode | null {
  const length = textLength(node);
  const end = start + length;
  if (length === 0) return start >= from && (start < to || (last && start === to)) ? node : null;
  if (end <= from || start >= to) return null;
  if (from <= start && end <= to) return node;
  if (node.type === 'text') {
    return { ...node, value: node.value!.slice(Math.max(from, start) - start, Math.min(to, end) - start) };
  }
  if (isAtomic(node)) return start >= from && start < to ? node : null;
  const children: HastNode[] = [];
  let at = start;
  for (const child of node.children ?? []) {
    const part = slice(child, at, from, to, last);
    if (part) children.push(part);
    at += textLength(child);
  }
  return { ...node, children };
}

function sentenceElement(number: number, children: HastNode[]): HastNode {
  return { type: 'element', tagName: 'span', properties: { dataSentence: String(number) }, children };
}

/** Sentence ranges in the run's text, with starts moved out of unsplittable nodes. */
function sentenceRanges(text: string, nodes: HastNode[]): Array<[number, number]> {
  const spans = atomicSpans(nodes);
  const starts: number[] = [];
  for (let start of sentenceStarts(text)) {
    for (const [from, to] of spans) if (start > from && start < to) start = to;
    if (start < text.length && starts[starts.length - 1] !== start) starts.push(start);
  }
  const ranges: Array<[number, number]> = [];
  starts.forEach((start, i) => {
    const limit = i + 1 < starts.length ? starts[i + 1]! : text.length;
    const end = start + text.slice(start, limit).trimEnd().length;
    if (end > start) ranges.push([start, end]);
  });
  return ranges;
}

/** One run of inline children, with its sentences wrapped; the run itself when it has none. */
function wrapRun(run: HastNode[], counter: { next: number }): HastNode[] {
  const text = run.map(textOf).join('');
  const ranges = sentenceRanges(text, run);
  if (ranges.length === 0) return run;

  const offsets: number[] = [];
  let at = 0;
  for (const node of run) {
    offsets.push(at);
    at += textLength(node);
  }
  const piece = (from: number, to: number, last: boolean): HastNode[] =>
    run.flatMap((node, i) => {
      const part = slice(node, offsets[i]!, from, to, last);
      return part ? [part] : [];
    });

  const out: HastNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], i) => {
    out.push(...piece(cursor, start, false));
    out.push(sentenceElement(counter.next++, piece(start, end, i === ranges.length - 1 && end === text.length)));
    cursor = end;
  });
  out.push(...piece(cursor, text.length, true));
  return out;
}

function walk(node: HastNode, counter: { next: number }): void {
  const children = node.children;
  if (!children) return;
  const next: HastNode[] = [];
  let run: HastNode[] = [];
  const flush = () => {
    if (run.length > 0) next.push(...wrapRun(run, counter));
    run = [];
  };
  for (const child of children) {
    const tag = nameOf(child);
    if (tag && SKIP_TAGS.has(tag.toLowerCase())) {
      flush();
      next.push(child);
    } else if (isInline(child)) {
      run.push(child);
    } else {
      flush();
      walk(child, counter);
      next.push(child);
    }
  }
  flush();
  node.children = next;
}

/** The numbered-sentence wrappers aren't wanted in the developer docs' generated API tables. */
const SKIPPED_PATH = /[\\/]dev-docs[\\/]/;

/**
 * Rehype plugin: wraps each sentence of a page's prose in
 * `<span data-sentence="n">`.
 */
export function rehypeSentences() {
  return (tree: HastNode, file?: { path?: string; history?: string[] }) => {
    const filePath = file?.path ?? file?.history?.[0];
    if (filePath && SKIPPED_PATH.test(filePath)) return;
    walk(tree, { next: 1 });
  };
}
