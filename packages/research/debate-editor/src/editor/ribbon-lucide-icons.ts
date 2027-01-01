/**
 * Lucide replacements for the toolbar's icons.
 *
 * The engine draws every ribbon icon as `.pmd-icon` — a `currentColor` box
 * masked by the `--pmd-icon` data-URI (`icons.css`). Rather than touch the
 * engine's markup (it re-skins buttons by swapping `pmd-icon-*` classes), the
 * Lucide glyphs are rendered once to static SVG and installed as
 * `--pmd-icon` overrides scoped under `#ribbon`.
 *
 * Classic emoji mode (`:root[data-icons="classic"]`) normally disables the
 * mask and paints `::before` glyphs. Under `#ribbon` we restore the mask path
 * so the product toolbar stays Lucide stroke icons even when the user picks
 * Classic for the rest of the engine chrome.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AlignCenter,
  AlignLeft,
  AlignVerticalSpaceAround,
  ArrowDownToLine,
  Bold,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardType,
  CornerDownRight,
  Crown,
  Eraser,
  Eye,
  File,
  FilePlus2,
  FileText,
  Flag,
  FolderOpen,
  GraduationCap,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Inbox,
  Italic,
  Keyboard,
  Layers,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  ListRestart,
  ListTree,
  MessageSquare,
  Mic,
  Minimize2,
  Minus,
  PaintBucket,
  Pencil,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  RefreshCw,
  RotateCcw,
  Rows3,
  Save,
  SaveAll,
  Search,
  Settings,
  Share2,
  Sparkles,
  Star,
  Tag,
  TextQuote,
  Timer,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';

/** `pmd-icon-<key>` class → Lucide glyph. Keys not listed keep the engine icon. */
export const RIBBON_LUCIDE_ICONS: Record<string, LucideIcon> = {
  undo: Undo2,
  redo: Redo2,
  open: FolderOpen,
  new: FilePlus2,
  save: Save,
  'save-as': SaveAll,
  autosave: RefreshCw,
  dropzone: Inbox,
  find: Search,
  star: Star,
  condense: Minimize2,
  bold: Bold,
  italic: Italic,
  mic: Mic,
  'speech-mark': Flag,
  'send-cursor': CornerDownRight,
  'send-end': ArrowDownToLine,
  search: Search,
  tag: Tag,
  manage: ListChecks,
  add: Plus,
  highlight: Highlighter,
  shading: PaintBucket,
  'chevron-down': ChevronDown,
  'chevron-up': ChevronUp,
  'chevron-right': ChevronRight,
  'paragraph-integrity': Pilcrow,
  // Match the classic emoji semantics the product toolbar used to show:
  // 👁 read-mode, 📖 reading view, 💬 comments, 📝 note, 🎓 flashcards, ✨ AI.
  'read-mode': Eye,
  book: BookOpen,
  comments: MessageSquare,
  note: Pencil,
  flashcard: GraduationCap,
  ai: Sparkles,
  list: List,
  "align-left": AlignLeft,
  "align-center": AlignCenter,
  "list-ordered": ListOrdered,
  "list-tree": ListTree,
  "indent-decrease": IndentDecrease,
  "indent-increase": IndentIncrease,
  "line-spacing": AlignVerticalSpaceAround,
  file: File,
  pilcrow: Pilcrow,
  reset: RotateCcw,
  restart: ListRestart,
  'paste-text': ClipboardType,
  settings: Settings,
  shortcuts: Keyboard,
  timer: Timer,
  plus: Plus,
  minus: Minus,
  // Structural styles + inline marks (Word-style labeled buttons).
  pocket: Layers,
  hat: Crown,
  block: TextQuote,
  analytic: Lightbulb,
  undertag: Rows3,
  cite: Quote,
  underline: Underline,
  emphasis: Bold,
  clear: Eraser,
  'doc-menu': FileText,
  'card-menu': TextQuote,
  share: Share2,
};

const STYLE_ID = 'dec-ribbon-lucide-icons';

function toMaskUrl(Icon: LucideIcon): string {
  const svg = renderToStaticMarkup(
    createElement(Icon, { size: 24, strokeWidth: 2, color: '#000', absoluteStrokeWidth: false }),
  );
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Force Lucide (mask) painting under `#ribbon` even when Classic emoji mode
 *  is selected globally. Specificity beats the per-icon `::before` content
 *  rules in `icons.css` because of the `#ribbon` id. */
const CLASSIC_RIBBON_OVERRIDE = [
  ':root[data-icons="classic"] #ribbon .pmd-icon {',
  '  background-color: currentColor;',
  '  -webkit-mask: var(--pmd-icon) center / contain no-repeat;',
  '  mask: var(--pmd-icon) center / contain no-repeat;',
  '  width: 1em;',
  '  height: 1em;',
  '  vertical-align: -0.125em;',
  '}',
  ':root[data-icons="classic"] #ribbon .pmd-icon::before { content: none; }',
].join('\n');

/** The `<style>` text: one scoped `--pmd-icon` override per mapped icon, plus
 *  the classic-mode ribbon override so emoji never paints on the toolbar. */
export function buildRibbonLucideCss(): string {
  const rules = Object.entries(RIBBON_LUCIDE_ICONS).map(
    ([name, Icon]) => `#ribbon .pmd-icon-${name} { --pmd-icon: ${toMaskUrl(Icon)}; }`,
  );
  rules.push(CLASSIC_RIBBON_OVERRIDE);
  // Standard glyphs are two-tone (blue arrows and numbers, black lines).
  // A currentColor mask would flatten that, so these paint as images.
  // The classic-mode ribbon rule forces masks; these selectors follow it
  // and win on source order when specificity ties.
  for (const [name, svg] of Object.entries(STANDARD_MENU_ICONS)) {
    const image = svgMask(svg);
    rules.push(
      [
        `#ribbon .ribbon-group-standard .pmd-icon-${name},`,
        `:root[data-icons="classic"] #ribbon .ribbon-group-standard .pmd-icon-${name} {`,
        '  background-color: transparent;',
        `  background-image: ${image};`,
        '  background-position: center;',
        '  background-repeat: no-repeat;',
        '  background-size: contain;',
        '  -webkit-mask: none;',
        '  mask: none;',
        '}',
        `:root[data-icons="classic"] #ribbon .ribbon-group-standard .pmd-icon-${name}::before { content: none; }`,
      ].join('\n'),
    );
  }
  return rules.join('\n');
}

function svgMask(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const STANDARD_BLUE = '#3b78d8';
const STANDARD_INK = '#1c1c1c';
const STANDARD_BAR = '#7b8794';

function standardSvg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
}

/** Classic Word paragraph glyphs for the Standard font menu, including the blue accents. */
export const STANDARD_MENU_ICONS: Record<string, string> = {
  'indent-decrease': standardSvg(
    `<path fill="${STANDARD_INK}" d="M1 1.5h14v1.3H1zm5 3.1h9v1.3H6zm0 3.1h9v1.3H6zM1 11.2h14v1.3H1z"/>` +
      `<path fill="${STANDARD_BLUE}" d="M5.2 6.15 1.3 8.5l3.9 2.35V9.35h1.5V7.65H5.2z"/>`,
  ),
  'indent-increase': standardSvg(
    `<path fill="${STANDARD_INK}" d="M1 1.5h14v1.3H1zm0 3.1h9v1.3H1zm0 3.1h9v1.3H1zM1 11.2h14v1.3H1z"/>` +
      `<path fill="${STANDARD_BLUE}" d="M10.8 6.15 14.7 8.5l-3.9 2.35V9.35H9.3V7.65h1.5z"/>`,
  ),
  'list-ordered': standardSvg(
    `<path fill="${STANDARD_BLUE}" d="M1.1 1.2h1.15v3.15H1.1zm-.35 3.15h2.05v.7H.75z"/>` +
      `<path fill="${STANDARD_BLUE}" d="M.7 6.15h2.35v.7H1.85L3.05 8v.85H.7V8.15h1.35L.7 7.05z"/>` +
      `<path fill="${STANDARD_BLUE}" d="M.75 10.35h2.2v.65H1.85v.45h.9v.6h-.9v.5h1.15v.7H.75v-.7H1.7v-.4H.95v-.6H1.7v-.4H.75z"/>` +
      `<path fill="${STANDARD_INK}" d="M5.3 2h9.4v1.25H5.3zm0 4.55h9.4v1.25H5.3zm0 4.55h9.4V14.1H5.3z"/>`,
  ),
  list: standardSvg(
    `<path fill="${STANDARD_BLUE}" d="M1.15 6.15 4.35 8.5 1.15 10.85V9.35H.35V7.65h.8z"/>` +
      `<rect x="5.1" y="2.1" width="9.5" height="5.1" rx="0.4" fill="#eef2f6" stroke="${STANDARD_BAR}" stroke-width="1"/>` +
      `<path fill="${STANDARD_BAR}" d="M6.3 3.5h7.1v.85H6.3zm0 1.7h5.4v.85H6.3z"/>` +
      `<rect x="5.1" y="8.8" width="9.5" height="5.1" rx="0.4" fill="#eef2f6" stroke="${STANDARD_BAR}" stroke-width="1"/>` +
      `<path fill="${STANDARD_BAR}" d="M6.3 10.2h7.1v.85H6.3zm0 1.7h5.4v.85H6.3z"/>`,
  ),
  'align-left': standardSvg(
    `<path fill="${STANDARD_INK}" d="M1 1.7h14v1.35H1zm0 3.15h8.6v1.35H1zm0 3.15h14v1.35H1zm0 3.15h8.6v1.35H1z"/>`,
  ),
  'align-center': standardSvg(
    `<path fill="${STANDARD_INK}" d="M1 1.7h14v1.35H1zm2.7 3.15h8.6v1.35H3.7zM1 8h14v1.35H1zm2.7 3.15h8.6v1.35H3.7z"/>`,
  ),
  'line-spacing': standardSvg(
    `<path fill="${STANDARD_BLUE}" d="M3.15 1.1 1.15 3.7h1.25v2.15h1.5V3.7H5.15zm0 13.8 2-2.6H3.9V10.15H2.4v2.15H1.15z"/>` +
      `<path fill="${STANDARD_INK}" d="M7.1 2.35h7.6v1.3H7.1zm0 4.35h7.6v1.3H7.1zm0 4.35h7.6v1.3H7.1z"/>`,
  ),
};

/** Idempotent; safe to call before or after the engine boots. */
export function installRibbonLucideIcons(doc: Document = document): HTMLStyleElement {
  const existing = doc.getElementById(STYLE_ID);
  if (existing instanceof HTMLStyleElement) {
    existing.textContent = buildRibbonLucideCss();
    return existing;
  }
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = buildRibbonLucideCss();
  doc.head.appendChild(style);
  return style;
}
