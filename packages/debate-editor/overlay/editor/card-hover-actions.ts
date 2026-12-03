/**
 * @fileoverview Card hover actions: while the mouse is over a card, a small
 * column of icon buttons floats beside it — **Summarize** (AI summary),
 * **Find flaws** (AI weaknesses an opponent would attack), **Rate** (1–3
 * stars, with how many people rated the card), and **Read aloud**
 * (text-to-speech). AI answers open in a small panel next to the card.
 *
 * A ProseMirror plugin whose view owns two `document.body`-level elements
 * (the button column and the answer panel), so nothing is added to the
 * document's DOM and the doc, undo and autosave never see them. The host
 * (`react/singleton.ts`) registers it through the host-plugin seam, so it
 * survives every plugin-stack rebuild the engine does on its own.
 *
 * - Mouse only: the column follows `pointermove` with `pointerType ===
 *   'mouse'`, so touch screens (which have no hover) never get it.
 * - It sits just right of the card when the editor has room there, otherwise
 *   inside the card's top-right corner, and hides a moment after the pointer
 *   leaves both the card and the column (long enough to travel onto it).
 * - Read aloud speaks in a model voice (Kokoro by default, run in a Web
 *   Worker in the browser, or Deepgram) through the injected `fetchVoice`
 *   (`card-tts-client.ts` in production), playing its clips one after
 *   another as they arrive, and falls back to the browser's `speechSynthesis` when the
 *   reader picked "Browser built-in", no voice is injected, or the model
 *   gives no audio (QwkSearch's guest limit, an error). The first card hover
 *   starts downloading the chosen voice (`preloadVoice`), so Kokoro is
 *   usually ready by the first click. Kokoro streams sentence by sentence
 *   (or takes a whole paragraph from the site's shared R2 cache), starting
 *   playback after the first piece while later ones synthesize ahead, and a
 *   small "Kokoro · paragraph 2 of 5 · 42%" pill in the corner shows how far
 *   the paragraph being made has come (`READ_PROGRESS_EVENT` carries the same).
 *   It reads the tag,
 *   then the author's last name and the year (two digits, nothing more
 *   of the citation line), then the card's highlighted text — what a
 *   debater reads in round — or its underlined text when nothing is
 *   highlighted. The tag, the author & year and the highlighted text each
 *   have their own voice and speed. In read mode it reads only what read mode shows of the
 *   card body (the read-aloud text, plus undertags or background-colored
 *   text when those settings show them). Clicking it again (on any card)
 *   stops. Its speed and voice live in Settings → Sound & speech
 *   (`card-tts-client.ts` stores them), and a change there reaches a card
 *   that is already playing.
 * - Read whole document aloud (`toggleReadDocumentAloud`, from the menu bar's
 *   View menu) reads every card in the document the same way, top to bottom,
 *   with a short pause between cards; the card being read scrolls into view
 *   and is outlined. Running it again, Escape, or the hover Stop button ends it.
 * - The AI calls are injected (`runAi`; `card-ai-client.ts` in production),
 *   so this file has no dependency on the LLM client or settings.
 *
 * @module editor/card-hover-actions
 */

import { Plugin, PluginKey } from 'prosemirror-state';
import type { Node as PMNode } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import type { CardAiAction } from './card-ai-client.js';
import {
  READ_NEXT_FILE_EVENT,
  READ_SPEED_CHANGE_EVENT,
  READ_VOICE_CHANGE_EVENT,
  readContinueFiles,
  readStoredSpeed,
  readStoredVoiceId,
  readVoiceChoice,
  type ModelVoice,
  type ParagraphProgress,
  type ReadVoicePart,
  type SpeechAudio,
} from './card-tts-client.js';
import { openReadAloudPlayer } from './read-aloud-player.js';
import {
  cardRatingFingerprintMaterial,
  fetchCardRating,
  fingerprintCardRatingKey,
  formatHoverRatingLabel,
  nextCardRatingStars,
  setCardRating,
  type CardRatingStars,
  type CardRatingSummary,
} from './card-rating-client.js';

export const cardHoverActionsKey = new PluginKey('cardHoverActions');

/** Fired on `window` when reading the whole document starts or stops (`detail`: reading). */
export const READ_DOCUMENT_CHANGE_EVENT = 'pmd-read-document-change';

/**
 * Fired on `window` while a Kokoro voice makes a paragraph (`detail`: a
 * `ParagraphProgress`), and with `detail: null` once nothing is being made.
 */
export const READ_PROGRESS_EVENT = 'pmd-read-progress';

/** Silence between cards while reading the whole document. */
export const DOCUMENT_CARD_PAUSE_MS = 900;

export interface CardHoverActionsOptions {
  /** Runs an AI action on a card's text and resolves the answer. */
  runAi: (action: CardAiAction, content: string, tag: string) => Promise<string>;
  /**
   * Speech audio for `text` in a model voice, or null to use the browser's
   * built-in speech instead. Omitted: Read aloud uses the browser's speech
   * only, whatever voice Settings has.
   */
  fetchVoice?: (
    text: string,
    voice: ModelVoice,
    signal: AbortSignal,
    onProgress?: (progress: ParagraphProgress) => void,
  ) => Promise<SpeechAudio | null>;
  /** Starts downloading what `voice` needs (the in-browser Kokoro model) ahead of the first read. */
  preloadVoice?: (voice: ModelVoice) => void;
}

/** The parts of a card the actions read, as plain text. */
export interface CardParts {
  tag: string;
  cite: string;
  body: string;
  /** Highlighted body text, runs joined with spaces; `''` when none. */
  highlighted: string;
  /** Underlined body text, runs joined with spaces; `''` when none. */
  underlined: string;
}

/** Tag, cite, body, highlighted and underlined text of a `card` node. */
export function cardParts(card: PMNode): CardParts {
  let tag = '';
  const cites: string[] = [];
  const body: string[] = [];
  const hlRuns: string[] = [];
  const ulRuns: string[] = [];
  let inHlRun = false;
  let inUlRun = false;
  card.forEach((child) => {
    const name = child.type.name;
    if (name === 'tag') {
      tag = child.textContent;
    } else if (name === 'cite_paragraph') {
      cites.push(child.textContent);
    } else if (name === 'card_body') {
      body.push(child.textContent);
      child.descendants((node) => {
        if (!node.isText) return true;
        const lit = node.marks.some((m) => m.type.name === 'highlight');
        const und = node.marks.some((m) => m.type.name === 'underline_mark');
        if (lit) {
          if (inHlRun) hlRuns[hlRuns.length - 1] += node.text ?? '';
          else hlRuns.push(node.text ?? '');
        }
        if (und) {
          if (inUlRun) ulRuns[ulRuns.length - 1] += node.text ?? '';
          else ulRuns.push(node.text ?? '');
        }
        inHlRun = lit;
        inUlRun = und;
        return false;
      });
      inHlRun = false;
      inUlRun = false;
    }
  });
  return {
    tag: tag.trim(),
    cite: cites.join('\n').trim(),
    body: body.join('\n').trim(),
    highlighted: hlRuns.map((r) => r.trim()).filter(Boolean).join(' '),
    underlined: ulRuns.map((r) => r.trim()).filter(Boolean).join(' '),
  };
}

/** The card as the model reads it: tag, cite, then the card text. */
export function cardAnalysisText(parts: CardParts): string {
  return [parts.tag, parts.cite, parts.body].filter(Boolean).join('\n\n');
}

/**
 * The author's last name and the year a card's citation dates
 * by, as a debater says them before the evidence: the
 * citation's first word and its first year, the year as the
 * two digits a debater says aloud ("Smith 24", a four-digit
 * year shortened to its last two). Nothing more of the
 * citation line is read — the qualification that follows the
 * year stays on the page.
 */
function citeSpeaker(cite: string): string {
  const firstLine = cite.split('\n')[0]?.trim() ?? '';
  if (!firstLine) return '';
  const author = firstLine.split(/\s+/)[0] ?? '';
  const year = firstLine.match(/\d{4}|\d{2}/);
  if (!year) return author;
  const digits = year[0];
  return `${author} ${digits.length === 4 ? digits.slice(2) : digits}`;
}

/**
 * What Read aloud speaks: the tag, then the author's last name
 * and the year, then only the card's highlighted text — what a
 * debater reads in round — or its underlined text when nothing
 * in the card is highlighted.
 */
export function cardSpeechText(parts: CardParts): string {
  const text = parts.highlighted || parts.underlined;
  return [parts.tag, citeSpeaker(parts.cite), text].filter(Boolean).join('. ').replace(/\s+/g, ' ').trim();
}

/** One stretch of a card read in one voice at one speed. */
export interface SpeechSegment {
  part: ReadVoicePart;
  text: string;
}

/**
 * What Read aloud speaks, split by part: the tag (`tag`), the author's last
 * name and year (`author`), then the highlighted text (`text`) — the same
 * words as `cardSpeechText`. Empty parts are left out.
 */
export function cardSpeechSegments(parts: CardParts): SpeechSegment[] {
  const clean = (t: string) => t.replace(/\s+/g, ' ').trim();
  const segments: SpeechSegment[] = [];
  const tag = clean(parts.tag);
  const author = clean(citeSpeaker(parts.cite));
  const text = clean(parts.highlighted || parts.underlined);
  if (tag) segments.push({ part: 'tag', text: tag });
  if (author) segments.push({ part: 'author', text: author });
  if (text) segments.push({ part: 'text', text });
  return segments;
}

/**
 * The segments to play for a card: the three parts, with neighbors that share
 * a voice and speed joined into one segment (so one request, and the cache
 * keys a single voice setting always used, when nothing was split off).
 */
export function speechSegmentsFor(parts: CardParts): SpeechSegment[] {
  const merged: SpeechSegment[] = [];
  for (const segment of cardSpeechSegments(parts)) {
    const last = merged[merged.length - 1];
    if (
      last &&
      readStoredVoiceId(last.part) === readStoredVoiceId(segment.part) &&
      readStoredSpeed(last.part) === readStoredSpeed(segment.part)
    ) {
      last.text = `${last.text}. ${segment.text}`;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

/** Whether `el` is drawn: `checkVisibility` where the browser has it, else read mode's hide class. */
function isShown(el: Element): boolean {
  const check = (el as Element & { checkVisibility?: () => boolean }).checkVisibility;
  if (typeof check === 'function') return check.call(el);
  return !el.closest('.pmd-rm-hide');
}

/**
 * The text read mode shows of a card's body (`.pmd-card-body`, plus
 * undertags when they show), as runs joined with spaces. `''` when the card
 * isn't in a read-mode pane, so the caller reads the highlighted text.
 */
export function readModeShownText(cardEl: HTMLElement): string {
  if (!cardEl.closest('.pmd-read-mode')) return '';
  const runs: string[] = [];
  let inRun = false;
  for (const block of cardEl.querySelectorAll<HTMLElement>(':scope > .pmd-card-body, :scope > .pmd-undertag')) {
    if (!isShown(block)) continue;
    const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const shown = !!parent && isShown(parent);
      if (shown) {
        if (inRun) runs[runs.length - 1] += node.textContent ?? '';
        else runs.push(node.textContent ?? '');
      }
      inRun = shown;
    }
    inRun = false;
  }
  return runs.map((r) => r.trim()).filter(Boolean).join(' ');
}

/** The `card` node containing `pos`, or null. */
export function cardAt(doc: PMNode, pos: number): PMNode | null {
  if (pos < 0 || pos > doc.content.size) return null;
  const $pos = doc.resolve(pos);
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.name === 'card') return $pos.node(d);
  }
  return null;
}

const ICONS = {
  summary:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
  flaws:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
   speak:
     '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>',
   stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.4 4.9L20 9l-4 3.9.9 5.5L12 15.9 7.1 18.4 8 12.9 4 9l5.6-1.1z"/></svg>',
} as const;

const STYLE_ID = 'pmd-card-hover-actions-style';

const STYLES = `
.pmd-card-actions{position:fixed;z-index:60;display:none;flex-direction:column;gap:2px;padding:2px;
  background:var(--pmd-c-bg,#fff);border:1px solid var(--pmd-c-border,#d4d4d8);border-radius:8px;
  box-shadow:0 2px 8px var(--pmd-c-shadow-deep,rgba(0,0,0,.15))}
.pmd-card-actions[data-open]{display:flex}
.pmd-card-actions button{display:flex;align-items:center;justify-content:center;width:26px;height:26px;
  padding:0;border:0;border-radius:6px;background:transparent;color:var(--pmd-c-text-muted,#52525b);cursor:pointer}
.pmd-card-actions button:hover,.pmd-card-actions button:focus-visible{background:var(--pmd-c-hover,#f4f4f5);color:var(--pmd-c-accent,#2563eb);outline:none}
.pmd-card-actions button[aria-pressed="true"]{color:var(--pmd-c-accent,#2563eb)}
.pmd-card-actions button[data-action="rate"]{width:auto;min-width:26px;padding:0 4px;gap:2px;font:600 10px/1 system-ui,sans-serif}
.pmd-card-actions button[data-action="rate"][data-rated]{color:#d97706}
.pmd-card-actions button[data-action="rate"][data-rated] svg{fill:currentColor}
.pmd-card-actions button[data-action="rate"] .pmd-rate-count{min-width:0.75em}
.pmd-card-actions svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.pmd-card-ai-panel{position:fixed;z-index:61;display:none;flex-direction:column;width:min(420px,calc(100vw - 32px));
  max-height:min(50vh,420px);background:var(--pmd-c-bg,#fff);color:var(--pmd-c-text,#18181b);
  border:1px solid var(--pmd-c-border,#d4d4d8);border-radius:10px;box-shadow:0 8px 24px var(--pmd-c-shadow-deep,rgba(0,0,0,.18));
  font:13px/1.5 system-ui,sans-serif}
.pmd-card-ai-panel[data-open]{display:flex}
.pmd-card-ai-panel header{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--pmd-c-border-soft,#e4e4e7)}
.pmd-card-ai-panel header strong{flex:1;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pmd-card-ai-panel header button{border:0;background:transparent;color:var(--pmd-c-text-muted,#52525b);cursor:pointer;
  font:inherit;font-size:12px;padding:2px 6px;border-radius:4px}
.pmd-card-ai-panel header button:hover{background:var(--pmd-c-hover,#f4f4f5)}
.pmd-card-ai-panel .pmd-card-ai-body{padding:10px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.pmd-card-ai-panel[data-state="loading"] .pmd-card-ai-body{color:var(--pmd-c-text-muted,#52525b);font-style:italic}
.pmd-card-ai-panel[data-state="error"] .pmd-card-ai-body{color:var(--pmd-c-error,#b91c1c)}
.pmd-read-progress{position:fixed;z-index:62;right:16px;bottom:16px;display:none;align-items:center;gap:8px;
  padding:6px 10px;border-radius:8px;background:var(--pmd-c-bg,#fff);color:var(--pmd-c-text,#18181b);
  border:1px solid var(--pmd-c-border,#d4d4d8);box-shadow:0 2px 8px var(--pmd-c-shadow-deep,rgba(0,0,0,.15));
  font:12px/1.4 system-ui,sans-serif;pointer-events:none}
.pmd-read-progress[data-open]{display:flex}
.pmd-read-progress .pmd-read-progress-bar{width:72px;height:4px;border-radius:2px;background:var(--pmd-c-border-soft,#e4e4e7);overflow:hidden}
.pmd-read-progress .pmd-read-progress-bar>span{display:block;height:100%;background:var(--pmd-c-accent,#2563eb);transition:width .2s}
.pmd-card.pmd-card-reading{outline:2px solid var(--pmd-c-accent,#2563eb);outline-offset:3px;border-radius:4px}
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.appendChild(style);
}

const HIDE_DELAY_MS = 250;
const GAP = 6;

const TITLES: Record<CardAiAction, string> = { summary: 'Summary', flaws: 'Flaws' };

function speechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

class CardHoverActionsView {
  private readonly bar: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly panelTitle: HTMLElement;
  private readonly panelBody: HTMLDivElement;
  private readonly speakBtn: HTMLButtonElement | null;
  /** Opens the read-aloud player (`read-aloud-player.ts`). */
  private readonly settingsBtn: HTMLButtonElement | null;
  /** Cycles the viewer's 1–3 star rating and shows how many people rated. */
  private readonly rateBtn: HTMLButtonElement;
  private readonly rateCountEl: HTMLSpanElement;
  /** "Kokoro · paragraph 2 of 5 · 42%" while a paragraph is being made. */
  private readonly progressEl: HTMLDivElement;
  private readonly progressText: HTMLSpanElement;
  private readonly progressFill: HTMLSpanElement;
  /** The read's segments (tag, author & year, then highlighted text) and the one playing. */
  private segments: SpeechSegment[] = [];
  private segmentIndex = 0;
  private currentPart: ReadVoicePart = 'text';
  /** The voice ids last preloaded, so a change fetches only what's new. */
  private preloadedVoices = new Set<string>();
  /** The model-voice playback (or its pending fetch) of the current read. */
  private audio: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private speakAbort: AbortController | null = null;
  private cardEl: HTMLElement | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;
  private panelText = '';
  private speaking = false;
  private voicePreloaded = false;
  /** Reading the whole document: the index (among the doc's cards) being read. */
  private docIndex = -1;
  private docReading = false;
  private docPauseTimer: ReturnType<typeof setTimeout> | null = null;
  private docCardEl: HTMLElement | null = null;
  /** Rating key + summary for the card the bar is currently on. */
  private rateKey: string | null = null;
  private rateSummary: CardRatingSummary | null = null;
  private ratePending = false;
  private rateRequestId = 0;

  constructor(private view: EditorView, private readonly options: CardHoverActionsOptions) {
    ensureStyles();
    this.bar = document.createElement('div');
    this.bar.className = 'pmd-card-actions';
    this.bar.setAttribute('role', 'toolbar');
    this.bar.setAttribute('aria-label', 'Card actions');
    this.bar.appendChild(this.button('summary', 'Summarize card (AI)', ICONS.summary, () => this.ask('summary')));
    this.bar.appendChild(this.button('flaws', 'Find flaws in card (AI)', ICONS.flaws, () => this.ask('flaws')));
    this.rateBtn = this.button('rate', 'Rate this card', ICONS.star, () => void this.cycleRating());
    this.rateCountEl = document.createElement('span');
    this.rateCountEl.className = 'pmd-rate-count';
    this.rateCountEl.setAttribute('aria-hidden', 'true');
    this.rateBtn.appendChild(this.rateCountEl);
    this.bar.appendChild(this.rateBtn);
    this.speakBtn =
      speechAvailable() || options.fetchVoice
        ? this.button('speak', 'Read card aloud', ICONS.speak, () => this.toggleSpeak())
        : null;
    this.settingsBtn = this.speakBtn
      ? this.button('read-settings', 'Read aloud player & voices', ICONS.settings, () => this.openPlayer())
      : null;
    // Speed and voice are chosen in Settings → Sound & speech (or the
    // player); follow them live, so a change applies to the card that is playing.
    window.addEventListener(READ_SPEED_CHANGE_EVENT, this.onStoredSpeedChange);
    window.addEventListener(READ_VOICE_CHANGE_EVENT, this.onStoredVoiceChange);
    if (this.speakBtn) {
      this.speakBtn.setAttribute('aria-pressed', 'false');
      this.bar.appendChild(this.speakBtn);
    }
    if (this.settingsBtn) this.bar.appendChild(this.settingsBtn);
    readers.add(this);
    activeReader = this;
    view.dom.addEventListener('focusin', this.onFocusIn);
    this.bar.addEventListener('mouseenter', this.cancelHide);
    this.bar.addEventListener('mouseleave', this.scheduleHide);
    // Keep the editor's selection where it is when a button is pressed.
    this.bar.addEventListener('mousedown', (e) => e.preventDefault());

    this.panel = document.createElement('div');
    this.panel.className = 'pmd-card-ai-panel';
    this.panel.setAttribute('role', 'dialog');
    const header = document.createElement('header');
    this.panelTitle = document.createElement('strong');
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy';
    copy.addEventListener('click', () => {
      if (this.panelText) void navigator.clipboard?.writeText(this.panelText).catch(() => {});
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.closePanel());
    header.append(this.panelTitle, copy, close);
    this.panelBody = document.createElement('div');
    this.panelBody.className = 'pmd-card-ai-body';
    this.panel.append(header, this.panelBody);

    this.progressEl = document.createElement('div');
    this.progressEl.className = 'pmd-read-progress';
    this.progressEl.setAttribute('role', 'status');
    this.progressText = document.createElement('span');
    const track = document.createElement('span');
    track.className = 'pmd-read-progress-bar';
    this.progressFill = document.createElement('span');
    this.progressFill.style.width = '0%';
    track.appendChild(this.progressFill);
    this.progressEl.append(this.progressText, track);

    document.body.append(this.bar, this.panel, this.progressEl);
    view.dom.addEventListener('pointermove', this.onPointerMove);
    view.dom.addEventListener('mouseleave', this.scheduleHide);
    window.addEventListener('scroll', this.onScroll, true);
    document.addEventListener('keydown', this.onKeyDown);
    this.continueIntoNewFile();
  }

  update(view: EditorView): void {
    this.view = view;
    // The hovered card may have been deleted or re-rendered by the edit.
    if (this.cardEl && !this.cardEl.isConnected) this.hideBar();
    this.continueIntoNewFile();
  }

  /**
   * "Keep reading the next files": once the host has swapped in the next
   * file's document, read it from the top.
   */
  private continueIntoNewFile(): void {
    const pending = pendingNextFile;
    if (!pending) return;
    if (Date.now() > pending.until) {
      pendingNextFile = null;
      return;
    }
    if (this.view.state.doc === pending.fromDoc) return;
    pendingNextFile = null;
    // Let the host finish mounting the new document before reading it.
    setTimeout(() => {
      if (!this.docReading && readers.has(this)) this.toggleReadDocument();
    }, NEXT_FILE_START_DELAY_MS);
  }

  /** Opens the read-aloud player for the hovered card (or the document only). */
  private openPlayer(): void {
    const cardEl = this.cardEl;
    const playCard = cardEl
      ? () => {
          this.stopSpeaking();
          this.cardEl = cardEl;
          this.toggleSpeak();
        }
      : null;
    const playFromCard = cardEl
      ? () => {
          const index = this.documentCardPositions().findIndex((pos) => this.view.nodeDOM(pos) === cardEl);
          this.toggleReadDocument(Math.max(0, index));
        }
      : null;
    openReadAloudPlayer({
      playCard,
      playFromCard,
      playDocument: () => this.toggleReadDocument(0),
      stop: () => this.stopSpeaking(),
    });
  }

  destroy(): void {
    this.requestId++;
    this.stopSpeaking();
    readers.delete(this);
    if (activeReader === this) activeReader = [...readers].pop() ?? null;
    this.view.dom.removeEventListener('focusin', this.onFocusIn);
    window.removeEventListener(READ_SPEED_CHANGE_EVENT, this.onStoredSpeedChange);
    window.removeEventListener(READ_VOICE_CHANGE_EVENT, this.onStoredVoiceChange);
    this.view.dom.removeEventListener('pointermove', this.onPointerMove);
    this.view.dom.removeEventListener('mouseleave', this.scheduleHide);
    window.removeEventListener('scroll', this.onScroll, true);
    document.removeEventListener('keydown', this.onKeyDown);
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.bar.remove();
    this.panel.remove();
    this.progressEl.remove();
  }

  /**
   * Shows how far Kokoro is through the paragraph it is making (the next one
   * while the current plays), or hides it with `null` / once it's done.
   */
  private showProgress(progress: ParagraphProgress | null): void {
    const making = !!progress && progress.fraction < 1 && this.speaking;
    if (!making) {
      if (this.progressEl.hasAttribute('data-open')) {
        this.progressEl.removeAttribute('data-open');
        window.dispatchEvent(new CustomEvent(READ_PROGRESS_EVENT, { detail: null }));
      }
      if (this.speakBtn && this.speaking) this.speakBtn.title = 'Stop reading';
      return;
    }
    const percent = Math.round(progress.fraction * 100);
    const where = progress.count > 1 ? `paragraph ${progress.index + 1} of ${progress.count} · ` : '';
    const label = `Kokoro · ${where}${percent}%`;
    this.progressText.textContent = label;
    this.progressFill.style.width = `${percent}%`;
    this.progressEl.setAttribute('data-open', '');
    if (this.speakBtn) this.speakBtn.title = `Stop reading (${label})`;
    window.dispatchEvent(new CustomEvent(READ_PROGRESS_EVENT, { detail: progress }));
  }

  private button(name: string, label: string, icon: string, run: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset['action'] = name;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = icon;
    b.addEventListener('click', run);
    return b;
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const target = e.target instanceof Element ? e.target : null;
    const card = target?.closest<HTMLElement>('.pmd-card') ?? null;
    if (!card || !this.view.dom.contains(card)) {
      this.scheduleHide();
      return;
    }
    this.cancelHide();
    if (card !== this.cardEl || !this.bar.hasAttribute('data-open')) this.showBar(card);
  };

  private readonly onScroll = (): void => {
    if (this.cardEl && this.bar.hasAttribute('data-open')) this.positionBar();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (this.panel.hasAttribute('data-open')) this.closePanel();
    if (this.docReading) this.stopSpeaking();
  };

  /** The editor the user last worked in is the one the menu bar reads. */
  private readonly onFocusIn = (): void => {
    activeReader = this;
  };

  private readonly cancelHide = (): void => {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = null;
  };

  private readonly scheduleHide = (): void => {
    if (this.hideTimer) return;
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.hideBar();
    }, HIDE_DELAY_MS);
  };

  private showBar(card: HTMLElement): void {
    if (this.speakBtn && !this.voicePreloaded) {
      this.voicePreloaded = true;
      this.preloadVoice();
    }
    const cardChanged = card !== this.cardEl;
    this.cardEl = card;
    this.bar.setAttribute('data-open', '');
    this.positionBar();
    if (cardChanged) void this.refreshRating();
  }

  private hideBar(): void {
    this.bar.removeAttribute('data-open');
    this.cardEl = null;
    this.rateKey = null;
    this.rateSummary = null;
    this.rateRequestId++;
    this.paintRateButton(null);
  }

  /** Loads the aggregate for the hovered card's content fingerprint. */
  private async refreshRating(): Promise<void> {
    const card = this.currentCard();
    if (!card) {
      this.paintRateButton(null);
      return;
    }
    const id = ++this.rateRequestId;
    const key = await fingerprintCardRatingKey(cardRatingFingerprintMaterial(cardParts(card)));
    if (id !== this.rateRequestId || this.cardEl == null) return;
    this.rateKey = key;
    try {
      const summary = await fetchCardRating(key);
      if (id !== this.rateRequestId) return;
      this.rateSummary = summary;
      this.paintRateButton(summary);
    } catch {
      if (id !== this.rateRequestId) return;
      this.rateSummary = null;
      this.paintRateButton({
        cardKey: key,
        ratingCount: 0,
        starsTotal: 0,
        averageStars: null,
        viewerStars: null,
      });
    }
  }

  private paintRateButton(summary: CardRatingSummary | null): void {
    const count = summary?.ratingCount ?? 0;
    const yours = summary?.viewerStars ?? null;
    this.rateCountEl.textContent = count > 0 ? String(count) : '';
    if (yours != null) this.rateBtn.setAttribute('data-rated', String(yours));
    else this.rateBtn.removeAttribute('data-rated');
    this.rateBtn.setAttribute('aria-pressed', yours != null ? 'true' : 'false');
    const label = summary
      ? formatHoverRatingLabel(summary)
      : 'Rate this card 1–3 stars';
    this.rateBtn.title = label;
    this.rateBtn.setAttribute('aria-label', label);
  }

  /** Cycles the viewer's rating none → 1 → 2 → 3 → none. */
  private async cycleRating(): Promise<void> {
    if (this.ratePending) return;
    const card = this.currentCard();
    if (!card) return;
    const key =
      this.rateKey ??
      (await fingerprintCardRatingKey(cardRatingFingerprintMaterial(cardParts(card))));
    this.rateKey = key;
    const previous = this.rateSummary;
    const next = nextCardRatingStars(previous?.viewerStars ?? null);
    this.ratePending = true;
    // Optimistic paint.
    const optimistic: CardRatingSummary = {
      cardKey: key,
      ratingCount: Math.max(
        0,
        (previous?.ratingCount ?? 0) +
          (previous?.viewerStars == null && next != null ? 1 : previous?.viewerStars != null && next == null ? -1 : 0),
      ),
      starsTotal: Math.max(0, (previous?.starsTotal ?? 0) + (next ?? 0) - (previous?.viewerStars ?? 0)),
      averageStars: null,
      viewerStars: next,
    };
    this.rateSummary = optimistic;
    this.paintRateButton(optimistic);
    try {
      const settled = await setCardRating(key, next as CardRatingStars | null);
      this.rateSummary = settled;
      this.paintRateButton(settled);
    } catch (cause: unknown) {
      this.rateSummary = previous;
      this.paintRateButton(previous);
      const message = cause instanceof Error ? cause.message : 'Could not save your rating.';
      this.rateBtn.title = message;
    } finally {
      this.ratePending = false;
    }
  }

  /** Right of the card when the editor has room there, else inside its top-right corner. */
  private positionBar(): void {
    if (!this.cardEl) return;
    const rect = this.cardEl.getBoundingClientRect();
    const bounds = this.view.dom.getBoundingClientRect();
    const width = this.bar.offsetWidth || 32;
    const outside = rect.right + GAP;
    const left = outside + width <= window.innerWidth - GAP ? outside : rect.right - width - GAP;
    const top = Math.min(Math.max(rect.top, bounds.top, 0) + 2, rect.bottom - 30);
    this.bar.style.left = `${Math.round(left)}px`;
    this.bar.style.top = `${Math.round(top)}px`;
  }

  /** The hovered card's node, read fresh from the current doc. */
  private currentCard(): PMNode | null {
    if (!this.cardEl || !this.cardEl.isConnected) return null;
    try {
      return cardAt(this.view.state.doc, this.view.posAtDOM(this.cardEl, 0));
    } catch {
      return null;
    }
  }

  private ask(action: CardAiAction): void {
    const card = this.currentCard();
    if (!card) return;
    const parts = cardParts(card);
    const content = cardAnalysisText(parts);
    const id = ++this.requestId;
    this.openPanel(`${TITLES[action]}${parts.tag ? ` — ${parts.tag}` : ''}`);
    if (!content) {
      this.setPanel('error', 'This card has no text to analyze.');
      return;
    }
    this.setPanel('loading', action === 'summary' ? 'Summarizing…' : 'Looking for flaws…');
    this.options.runAi(action, content, parts.tag).then(
      (text) => {
        if (id === this.requestId) this.setPanel('done', text);
      },
      (err: unknown) => {
        if (id === this.requestId) this.setPanel('error', err instanceof Error ? err.message : 'AI request failed.');
      },
    );
  }

  private openPanel(title: string): void {
    this.panelTitle.textContent = title;
    this.panel.setAttribute('data-open', '');
    const anchor = (this.cardEl ?? this.bar).getBoundingClientRect();
    const barRect = this.bar.getBoundingClientRect();
    const width = this.panel.offsetWidth || 420;
    const height = this.panel.offsetHeight || 200;
    let left = barRect.left - width - GAP;
    if (left < GAP) left = Math.min(barRect.right + GAP, window.innerWidth - width - GAP);
    left = Math.max(GAP, left);
    const top = Math.max(GAP, Math.min(Math.max(anchor.top, GAP), window.innerHeight - height - GAP));
    this.panel.style.left = `${Math.round(left)}px`;
    this.panel.style.top = `${Math.round(top)}px`;
  }

  private setPanel(state: 'loading' | 'done' | 'error', text: string): void {
    this.panel.setAttribute('data-state', state);
    this.panelBody.textContent = text;
    this.panelText = state === 'done' ? text : '';
  }

  private closePanel(): void {
    this.requestId++;
    this.panel.removeAttribute('data-open');
  }

  /** The speed changed in Settings: a model voice speeds up live. speechSynthesis
   * has no live rate control per running utterance, so a browser read picks up
   * the new speed once stopped and restarted. */
  private readonly onStoredSpeedChange = (): void => {
    if (this.audio) this.audio.playbackRate = readStoredSpeed(this.currentPart);
  };

  /** The choice changed elsewhere (Settings, the player, another editor): follow it. */
  private readonly onStoredVoiceChange = (): void => {
    // Once a card has been hovered, fetch the new voice ahead of the next read.
    if (this.voicePreloaded) this.preloadVoice();
  };

  /** Downloads the chosen model voices (tag, author & year, and highlighted text) ahead of the first read. */
  private preloadVoice(): void {
    for (const part of ['text', 'tag', 'author'] as const) {
      const id = readStoredVoiceId(part);
      if (this.preloadedVoices.has(id)) continue;
      this.preloadedVoices.add(id);
      const choice = readVoiceChoice(id);
      if (choice !== 'browser') this.options.preloadVoice?.(choice);
    }
  }

  private toggleSpeak(): void {
    if (this.speaking) {
      this.stopSpeaking();
      return;
    }
    const card = this.currentCard();
    if (!card) return;
    const parts = cardParts(card);
    // In read mode, read exactly what the pane shows of the card body.
    const shown = this.cardEl ? readModeShownText(this.cardEl) : '';
    const segments = speechSegmentsFor(shown ? { ...parts, highlighted: shown } : parts);
    if (!segments.length) return;
    this.speakSegments(segments);
  }

  /** Whether the whole document is being read aloud. */
  isReadingDocument(): boolean {
    return this.docReading;
  }

  /**
   * Starts reading every card in the document aloud (from card `fromIndex`,
   * the top by default), or — with no index — stops a document read in
   * progress. With an index it always (re)starts there.
   */
  toggleReadDocument(fromIndex?: number): void {
    if (this.docReading && fromIndex === undefined) {
      this.stopSpeaking();
      return;
    }
    this.stopSpeaking();
    this.docReading = true;
    this.docIndex = (fromIndex ?? 0) - 1;
    announceDocumentReading(true);
    this.readNextDocumentCard();
  }

  /** Where each card of the document starts, in order. */
  private documentCardPositions(): number[] {
    const cards: number[] = [];
    this.view.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'card') return true;
      cards.push(pos);
      return false;
    });
    return cards;
  }

  /** Reads the card after `docIndex` that has something to say, or ends the read. */
  private readNextDocumentCard(): void {
    this.docPauseTimer = null;
    if (!this.docReading) return;
    const cards = this.documentCardPositions();
    for (let i = this.docIndex + 1; i < cards.length; i++) {
      const pos = cards[i]!;
      const card = this.view.state.doc.nodeAt(pos);
      if (!card) continue;
      const dom = this.view.nodeDOM(pos);
      const cardEl = dom instanceof HTMLElement ? dom : null;
      const parts = cardParts(card);
      const shown = cardEl ? readModeShownText(cardEl) : '';
      const segments = speechSegmentsFor(shown ? { ...parts, highlighted: shown } : parts);
      if (!segments.length) continue;
      this.docIndex = i;
      this.markDocumentCard(cardEl);
      this.speakSegments(segments);
      return;
    }
    // The end of the document: on to the next file when the reader asked for
    // that and the host can open one, else done.
    const claimed = readContinueFiles() && requestNextFile();
    if (claimed) pendingNextFile = { fromDoc: this.view.state.doc, until: Date.now() + NEXT_FILE_WAIT_MS };
    this.stopSpeaking();
  }

  private markDocumentCard(cardEl: HTMLElement | null): void {
    this.docCardEl?.classList.remove('pmd-card-reading');
    this.docCardEl = cardEl;
    if (!cardEl) return;
    cardEl.classList.add('pmd-card-reading');
    cardEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  /** A card finished (or failed) playing: the next card after a pause, or done. */
  private readEnded(): void {
    if (!this.speaking) return;
    if (this.docReading) {
      this.docPauseTimer = setTimeout(() => this.readNextDocumentCard(), DOCUMENT_CARD_PAUSE_MS);
      return;
    }
    this.setSpeaking(false);
  }

  /** Speaks `segments` one after another, each in its part's voice and speed. */
  private speakSegments(segments: SpeechSegment[]): void {
    this.segments = segments;
    this.segmentIndex = 0;
    this.setSpeaking(true);
    this.speakSegment();
  }

  /** A segment finished (or failed): the next one, or the end of the card. */
  private segmentEnded(): void {
    if (!this.speaking) return;
    if (this.segmentIndex + 1 < this.segments.length) {
      this.segmentIndex++;
      this.speakSegment();
      return;
    }
    this.readEnded();
  }

  /** Speaks the current segment in its voice, falling back to the browser's speech. */
  private speakSegment(): void {
    const segment = this.segments[this.segmentIndex];
    if (!segment) {
      this.readEnded();
      return;
    }
    const { text, part } = segment;
    this.currentPart = part;
    const choice = readVoiceChoice(readStoredVoiceId(part));
    if (choice === 'browser' || !this.options.fetchVoice) {
      this.speakWithBrowser(text);
      return;
    }
    // Fetch the model voice; the button already shows Stop, so a click
    // while it loads cancels the fetch.
    const abort = new AbortController();
    this.speakAbort = abort;
    const onProgress = (progress: ParagraphProgress) => {
      if (!abort.signal.aborted) this.showProgress(progress);
    };
    this.options.fetchVoice(text, choice, abort.signal, onProgress).then(
      (audio) => {
        if (abort.signal.aborted || !this.speaking) return;
        if (audio && Symbol.asyncIterator in audio) {
          // Clips stream in; the abort stays live so Stop ends the stream.
          if (this.canPlayAudio()) {
            void this.playClips(audio, abort);
            return;
          }
        } else if (audio) {
          this.speakAbort = null;
          if (this.playAudio(audio)) return;
        }
        this.speakAbort = null;
        this.speakWithBrowser(text);
      },
      () => {
        if (abort.signal.aborted || !this.speaking) return;
        this.speakAbort = null;
        this.speakWithBrowser(text);
      },
    );
  }

  private canPlayAudio(): boolean {
    return typeof Audio !== 'undefined' && typeof URL !== 'undefined' && !!URL.createObjectURL;
  }

  /** Plays streamed clips in turn at the chosen speed, until they run out or Stop. */
  private async playClips(clips: AsyncIterable<Blob>, abort: AbortController): Promise<void> {
    const live = () => !abort.signal.aborted && this.speaking;
    try {
      for await (const clip of clips) {
        if (!live()) return;
        const played = await this.playClip(clip);
        if (!played || !live()) break;
      }
    } catch {
      // A failed clip ends the read like the end of the card.
    }
    if (!live()) return;
    this.speakAbort = null;
    this.segmentEnded();
  }

  /** One clip, resolving true when it finished playing and false when it couldn't. */
  private playClip(blob: Blob): Promise<boolean> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.playbackRate = readStoredSpeed(this.currentPart);
      this.releaseAudio();
      this.audio = audio;
      this.audioUrl = url;
      const finish = (ok: boolean) => () => {
        if (this.audio === audio) this.releaseAudio();
        resolve(ok);
      };
      audio.onended = finish(true);
      audio.onerror = finish(false);
      // Stop pauses the clip without an `ended` event; resolve so the loop exits.
      audio.onpause = () => {
        if (!audio.ended && this.audio !== audio) resolve(false);
      };
      void audio.play().catch(() => finish(false)());
    });
  }

  /** Plays model-voice audio at the chosen speed; false when it can't play. */
  private playAudio(blob: Blob): boolean {
    if (!this.canPlayAudio()) return false;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.playbackRate = readStoredSpeed(this.currentPart);
    this.audio = audio;
    this.audioUrl = url;
    const done = () => {
      if (this.audio !== audio) return;
      this.releaseAudio();
      this.segmentEnded();
    };
    audio.onended = done;
    audio.onerror = done;
    void audio.play().catch(done);
    return true;
  }

  private releaseAudio(): void {
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
    }
    if (this.audioUrl) URL.revokeObjectURL(this.audioUrl);
    this.audio = null;
    this.audioUrl = null;
  }

  /** The browser's built-in speech: the fallback, or the reader's choice. */
  private speakWithBrowser(text: string): void {
    if (!speechAvailable()) {
      this.segmentEnded();
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    // Read at the speed chosen in Settings → Sound & speech; 2x by default.
    utterance.rate = readStoredSpeed(this.currentPart);
    const done = () => this.segmentEnded();
    utterance.onend = done;
    utterance.onerror = done;
    synth.speak(utterance);
  }

  private stopSpeaking(): void {
    this.showProgress(null);
    if (this.docPauseTimer) clearTimeout(this.docPauseTimer);
    this.docPauseTimer = null;
    if (this.docReading) {
      this.docReading = false;
      this.markDocumentCard(null);
      announceDocumentReading(false);
    }
    if (!this.speaking) return;
    this.setSpeaking(false);
    this.speakAbort?.abort();
    this.speakAbort = null;
    this.releaseAudio();
    if (speechAvailable()) window.speechSynthesis.cancel();
  }

  private setSpeaking(on: boolean): void {
    this.speaking = on;
    if (!on) this.showProgress(null);
    if (!this.speakBtn) return;
    this.speakBtn.setAttribute('aria-pressed', String(on));
    const label = on ? 'Stop reading' : 'Read card aloud';
    this.speakBtn.title = label;
    this.speakBtn.setAttribute('aria-label', label);
    this.speakBtn.innerHTML = on ? ICONS.stop : ICONS.speak;
  }
}

/** Every mounted editor's actions, and the one the user last worked in. */
const readers = new Set<CardHoverActionsView>();
let activeReader: CardHoverActionsView | null = null;

/** How long to wait for the host to open the next file before giving up on it. */
const NEXT_FILE_WAIT_MS = 20_000;
/** A beat after the next file's document arrives before reading it. */
const NEXT_FILE_START_DELAY_MS = 400;

/** Set when a document read ended and the host claimed opening the next file. */
let pendingNextFile: { fromDoc: PMNode; until: number } | null = null;

/** Asks the host to open the next file; true when a listener claimed it (`preventDefault`). */
function requestNextFile(): boolean {
  if (typeof window === 'undefined') return false;
  const event = new CustomEvent(READ_NEXT_FILE_EVENT, { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function announceDocumentReading(reading: boolean): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(READ_DOCUMENT_CHANGE_EVENT, { detail: reading }));
}

/** Whether a document is being read aloud right now. */
export function isReadingDocumentAloud(): boolean {
  return [...readers].some((r) => r.isReadingDocument());
}

/**
 * Reads the whole document (of the editor last worked in) aloud, card by
 * card, or stops a document read in progress. False when no editor is mounted.
 */
export function toggleReadDocumentAloud(): boolean {
  const reading = [...readers].find((r) => r.isReadingDocument());
  if (reading) {
    reading.toggleReadDocument();
    return true;
  }
  if (!activeReader) return false;
  activeReader.toggleReadDocument();
  return true;
}

/** The card hover actions plugin (see the module doc). */
export function createCardHoverActionsPlugin(options: CardHoverActionsOptions): Plugin {
  return new Plugin({
    key: cardHoverActionsKey,
    view: (view) => new CardHoverActionsView(view, options),
  });
}
