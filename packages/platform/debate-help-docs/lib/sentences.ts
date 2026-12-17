/**
 * @file sentences.ts
 * @description Sentence boundaries for the docs: the one place that calls the
 * `extract-webpage` sentence splitter (`tokenize/text-to-sentences`), so the
 * Doc Metrics sentence count (`lib/fumadocs/page-stats.ts`) and the numbered
 * sentence wrappers in the rendered page (`lib/mdx/rehype-sentences.ts`) agree
 * on what a sentence is.
 *
 * The splitter returns sentence strings; the wrappers need to know where each
 * one sits in the original text (with its own spacing, and past any characters
 * the splitter drops), so `sentenceStarts` lines them up on non-whitespace
 * characters.
 */
import { splitTextToSentences } from 'extract-webpage/tokenize/text-to-sentences';

/** Sentences need a letter: a figure or a stat alone ("3,838") is not one. */
const HAS_WORD = /\p{L}/u;

/**
 * Offsets in `text` where each sentence begins, in order. The first is the
 * first non-whitespace character. Text with no words has none. If the
 * splitter's output can't be matched back to the text, the whole text counts
 * as one sentence.
 */
export function sentenceStarts(text: string): number[] {
  if (!HAS_WORD.test(text)) return [];
  const first = text.search(/\S/);
  const sentences = splitTextToSentences(text);
  if (sentences.length <= 1) return [first];

  let compact = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i]!)) continue;
    compact += text[i];
    origin.push(i);
  }

  const starts: number[] = [];
  let cursor = 0;
  for (const sentence of sentences) {
    const bare = sentence.replace(/\s+/g, '');
    if (!bare) continue;
    const at = compact.indexOf(bare, cursor);
    if (at < 0) return [first];
    starts.push(starts.length === 0 ? first : origin[at]!);
    cursor = at + bare.length;
  }
  return starts.length > 0 ? starts : [first];
}

/** How many sentences `text` holds. */
export function countSentences(text: string): number {
  return sentenceStarts(text).length;
}
