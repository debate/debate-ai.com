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
  Sparkles,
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
  return rules.join('\n');
}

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
