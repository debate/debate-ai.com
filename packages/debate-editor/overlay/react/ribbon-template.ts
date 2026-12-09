import { buttonVariants } from "../ui/primitives/button";
import { cn } from "../ui/lib/utils";

/**
 * The DOM markup `src/editor/index.ts` expects to already exist when it's
 * imported — ported verbatim from Debate Editor's original `index.html` body
 * (minus `<script>`/`<head>`, which the host page and this package's own
 * dynamic import supply instead).
 *
 * `index.ts` is side-effecting module code, not an exported `mount()`
 * function: at import time it runs `document.getElementById(...)` (some
 * calls non-null-asserted) and wires listeners synchronously. A handful of
 * ids are load-time REQUIRED (missing one throws and aborts the module):
 * `editor`, `app`, `nav-panel`, `open-btn`, `export-btn`, `settings-btn`,
 * `read-mode-btn`, `word-count-btn`, `word-count-text`,
 * `cursor-color-display`, `cursor-color-text`, `zoom-out-btn`, `zoom-in-btn`,
 * `zoom-reset-btn`, `zoom-pct`, `file-drag-mark`. Everything else below is optional (used
 * behind `| null` guards) — kept anyway so the full feature set (quick
 * cards, comments, numbering, collab chip, etc.) works exactly as upstream
 * intends. Two web-edition promo buttons from the original markup
 * (`download-app-btn`, `github-btn` — "download the desktop app" /
 * "Debate Editor on GitHub") are dropped: they're optional and don't belong in
 * an embedded product surface.
 *
 * This is Debate Editor's OWN ribbon/toolbar with every panel in one strip,
 * `#ribbon-strip`, laid out as TWO stacked rows (`.ribbon-row-1` /
 * `.ribbon-row-2` inside `.ribbon-rows`) instead of one long row. Panels stay
 * whole — a logical group is never split across rows. The style buttons are
 * the exception to "one row per panel": `.ribbon-format-section` (the
 * structural-style grid, `#formatting-panel`, and the inline-mark grid,
 * `#cite-panel`) is a sibling of the two rows that spans both of them, since
 * each grid is itself two buttons tall. Those style / mark buttons use
 * two-letter codes (Pk, Tg, Ht, Bl, An, Ut / Ci, Ul, Em, Cl) so the section
 * stays narrow; full names live on aria-label and the ribbon tooltip. Row 1
 * is the file / speech / quick-card commands plus the colour and font-size
 * controls (kept beside the spanning style grids); row 2 is the Doc / Card
 * menus, numbering, document / view / comment tools and the shortcuts /
 * settings / timer cluster (`.ribbon-right`). Splitting colour onto row 1
 * keeps the two icon rows roughly even. Both rows live in the one scrolling
 * strip, so a narrow column scrolls them together (`initRibbonScroller` in
 * `editor/index.ts`, `embed-containment.css`). It is deliberately NOT paged
 * into tabs. The React shell (`DebateEditor.tsx`) stacks `MenuBar.tsx` above
 * this markup when `showToolbar` is set — a text-labeled row of dropdown
 * menus over the same commands this strip exposes as icons (plus the ones it
 * has no button for), Google-Docs-style.
 *
 * `.ribbon-center` — the opt-in doc-name chip — trails the rows at intrinsic
 * width. Leftover strip width goes to `.ribbon-rows` (not the chip); icon
 * groups stay packed `flex-start` so hidden panels do not open blank gaps.
 */
const RIBBON_MARKUP = `
<header id="ribbon" class="dec-ribbon">
  <div id="ribbon-strip" class="ribbon-strip">
  <section id="timer-panel" class="ribbon-section pmd-timer-panel" hidden></section>
  <div class="ribbon-rows">
  <div class="ribbon-section ribbon-format-section">
    <div id="formatting-panel" class="ribbon-formatting-panel" role="group" aria-label="Formatting panel">
      <button id="style-pocket-btn" class="formatting-panel-btn formatting-panel-pocket" type="button">Pk</button>
      <button id="style-tag-btn" class="formatting-panel-btn formatting-panel-tag" type="button">Tg</button>
      <button id="style-hat-btn" class="formatting-panel-btn formatting-panel-hat" type="button">Ht</button>
      <button id="style-block-btn" class="formatting-panel-btn formatting-panel-block" type="button">Bl</button>
      <button id="style-analytic-btn" class="formatting-panel-btn formatting-panel-analytic" type="button">An</button>
      <button id="style-undertag-btn" class="formatting-panel-btn formatting-panel-undertag" type="button">Ut</button>
    </div>
    <div id="cite-panel" class="ribbon-cite-panel" role="group" aria-label="Inline marks">
      <button id="cite-btn" class="formatting-panel-btn formatting-panel-cite" type="button">Ci</button>
      <button id="underline-btn" class="formatting-panel-btn formatting-panel-underline" type="button">Ul</button>
      <button id="emphasis-btn" class="formatting-panel-btn formatting-panel-emphasis" type="button">Em</button>
      <button id="normal-btn" class="formatting-panel-btn formatting-panel-normal" type="button">Cl</button>
    </div>
  </div>
  <div class="ribbon-section ribbon-row ribbon-row-1">
    <div id="undo-redo-stack" class="ribbon-button-stack">
      <button id="undo-btn" type="button" title="Undo" aria-label="Undo"><span class="pmd-icon pmd-icon-undo" aria-hidden="true"></span></button>
      <button id="redo-btn" type="button" title="Redo" aria-label="Redo"><span class="pmd-icon pmd-icon-redo" aria-hidden="true"></span></button>
    </div>
    <div id="file-stack" class="ribbon-button-stack">
      <button id="open-btn" type="button" title="Open a document" aria-label="Open"><span class="pmd-icon pmd-icon-open" aria-hidden="true"></span></button>
      <button id="new-btn" type="button" title="New document" aria-label="New document"><span class="pmd-icon pmd-icon-new" aria-hidden="true"></span></button>
      <button id="export-btn" type="button" disabled title="Save" aria-label="Save"><span class="pmd-icon pmd-icon-save" aria-hidden="true"></span></button>
      <button id="autosave-btn" type="button" aria-pressed="false"
              title="Autosave is off — click to turn on" aria-label="Toggle autosave"><span class="pmd-icon pmd-icon-autosave" aria-hidden="true"></span></button>
    </div>
    <div id="speech-stack" class="ribbon-button-stack ribbon-speech-stack">
      <button id="speech-new-btn" type="button"
              title="New speech document" aria-label="New speech document"><span class="pmd-icon pmd-icon-mic" aria-hidden="true"></span></button>
      <button id="speech-mark-btn" type="button"
              aria-pressed="false" title="Mark / unmark the active doc as the speech doc"
              aria-label="Mark active doc as speech doc"><span class="pmd-icon pmd-icon-speech-mark" aria-hidden="true"></span></button>
      <button id="speech-send-cursor-btn" type="button"
              title="Send to speech doc at cursor (\`)" aria-label="Send to speech at cursor"><span class="pmd-icon pmd-icon-send-cursor" aria-hidden="true"></span></button>
      <button id="speech-send-end-btn" type="button"
              title="Send to speech doc at end (Alt-\`)" aria-label="Send to speech at end"><span class="pmd-icon pmd-icon-send-end" aria-hidden="true"></span></button>
    </div>
    <div id="quickcards-stack" class="ribbon-button-stack ribbon-quickcards-stack" role="group" aria-label="Quick Cards">
      <button id="qc-search-btn" type="button"
              title="Toggle command bar" aria-label="Toggle command bar"><span class="pmd-icon pmd-icon-search" aria-hidden="true"></span></button>
      <button id="qc-tagpicker-btn" type="button"
              title="Filter quick cards by tag" aria-label="Quick card tag picker"><span class="pmd-icon pmd-icon-tag" aria-hidden="true"></span></button>
      <button id="qc-manage-btn" type="button"
              title="Manage quick cards" aria-label="Manage quick cards"><span class="pmd-icon pmd-icon-manage" aria-hidden="true"></span></button>
      <button id="qc-add-btn" type="button"
              title="Add quick card from selection" aria-label="Add quick card"><span class="pmd-icon pmd-icon-add" aria-hidden="true"></span></button>
    </div>
    <div id="color-panel" class="ribbon-color-panel" role="group" aria-label="Colors">
      <div class="ribbon-color-control" data-control="highlight">
        <button id="highlight-btn" class="ribbon-color-main" type="button" title="Highlight (F11)">
          <span class="ribbon-color-glyph pmd-icon pmd-icon-highlight" aria-hidden="true"></span>
          <span class="ribbon-color-bar" id="highlight-bar"></span>
        </button>
        <button id="highlight-picker-btn" class="ribbon-color-arrow" type="button" title="Highlight color"
                aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
      </div>
      <div class="ribbon-color-control" data-control="shading">
        <button id="shading-btn" class="ribbon-color-main" type="button" title="Background color">
          <span class="ribbon-color-glyph pmd-icon pmd-icon-shading" aria-hidden="true"></span>
          <span class="ribbon-color-bar" id="shading-bar"></span>
        </button>
        <button id="shading-picker-btn" class="ribbon-color-arrow" type="button" title="Background color"
                aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
      </div>
      <div class="ribbon-color-control" data-control="fontcolor">
        <button id="fontcolor-btn" class="ribbon-color-main" type="button" title="Font color">
          <span class="ribbon-color-glyph" id="fontcolor-glyph">A</span>
          <span class="ribbon-color-bar" id="fontcolor-bar"></span>
        </button>
        <button id="fontcolor-picker-btn" class="ribbon-color-arrow" type="button" title="Font color"
                aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
      </div>
      <div class="ribbon-color-control ribbon-font-size-control" data-control="fontsize">
        <input id="font-size-input" class="ribbon-font-size-input" type="text"
               inputmode="numeric" autocomplete="off" spellcheck="false"
               aria-label="Font size at cursor" title="Font size — Enter to apply" />
        <button id="font-size-picker-btn" class="ribbon-color-arrow" type="button" title="Font size"
                aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
      </div>
      <button id="font-size-up-btn" class="ribbon-font-size-step" type="button"
              title="Increase font size" aria-label="Increase font size"
              ><span>A</span><span class="ribbon-font-size-step-arrow ribbon-font-size-step-up-arrow pmd-icon pmd-icon-chevron-up" aria-hidden="true"></span></button>
      <button id="font-size-down-btn" class="ribbon-font-size-step" type="button"
              title="Decrease font size" aria-label="Decrease font size"
              ><span>A</span><span class="ribbon-font-size-step-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
    </div>
  </div>
  <div class="ribbon-section ribbon-row ribbon-row-2">
    <div id="doc-menu-panel" class="ribbon-doc-menu-panel" role="group" aria-label="Document utilities">
      <button id="doc-menu-btn" class="ribbon-doc-menu-btn" type="button"
              title="Document utilities" aria-haspopup="true" aria-expanded="false">Doc <span class="ribbon-doc-menu-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
      <button id="card-menu-btn" class="ribbon-doc-menu-btn" type="button"
              title="Card utilities" aria-haspopup="true" aria-expanded="false">Card <span class="ribbon-doc-menu-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>
    </div>
    <div id="numbering-panel" class="ribbon-numbering-panel" role="group" aria-label="Card numbering">
      <button id="num-role-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn" type="button"
              aria-pressed="false" title="Number this card">1.</button>
      <button id="num-sub-role-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn" type="button"
              aria-pressed="false" title="Mark as substructure">a)</button>
      <button id="num-restart-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn" type="button"
              aria-pressed="false" title="Restart numbering here"><span class="pmd-icon pmd-icon-restart" aria-hidden="true"></span></button>
      <button id="num-visibility-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn" type="button"
              aria-pressed="true" title="Show or hide card numbering"><span class="pmd-icon pmd-icon-list" aria-hidden="true"></span></button>
    </div>
    <div id="doc-ops-panel" class="ribbon-doc-ops-panel" role="group" aria-label="Document operations">
      <button id="paragraph-integrity-btn" class="ribbon-doc-ops-btn" type="button"
              aria-pressed="true" title="Paragraph Integrity"><span class="pmd-icon pmd-icon-paragraph-integrity" aria-hidden="true"></span></button>
      <button id="plain-paste-toggle-btn" class="ribbon-doc-ops-btn" type="button"
              aria-pressed="false" title="Paste Text (F2) — paste the clipboard as unformatted text"><span class="pmd-icon pmd-icon-paste-text" aria-hidden="true"></span></button>
    </div>
    <div id="view-ops-panel" class="ribbon-doc-ops-panel" role="group" aria-label="View tools">
      <button id="read-mode-btn" class="ribbon-doc-ops-btn" type="button"
              title="Read mode" aria-label="Read mode"><span class="pmd-icon pmd-icon-read-mode" aria-hidden="true"></span></button>
      <button id="reader-view-btn" class="ribbon-doc-ops-btn" type="button"
              title="Reading view" aria-label="Reading view"><span class="pmd-icon pmd-icon-book" aria-hidden="true"></span></button>
    </div>
    <div id="comments-ops-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-3col" role="group" aria-label="Comments">
      <button id="comments-toggle-btn" class="ribbon-doc-ops-btn" type="button"
              aria-pressed="false" title="Show/hide comments" aria-label="Show or hide comments"><span class="pmd-icon pmd-icon-comments" aria-hidden="true"></span></button>
      <button id="comments-add-btn" class="ribbon-doc-ops-btn" type="button"
              title="Add a comment on the selection" aria-label="Add comment"><span class="pmd-icon pmd-icon-plus" aria-hidden="true"></span></button>
      <button id="add-note-btn" class="ribbon-doc-ops-btn" type="button"
              title="Add a private note on the selection" aria-label="Add note"><span class="pmd-icon pmd-icon-note" aria-hidden="true"></span></button>
      <button id="manage-flashcards-btn" class="ribbon-doc-ops-btn" type="button"
              title="Manage flashcards" aria-label="Manage flashcards"><span class="pmd-icon pmd-icon-manage" aria-hidden="true"></span></button>
      <button id="create-flashcard-btn" class="ribbon-doc-ops-btn" type="button"
              title="Create flashcard from selection" aria-label="Create flashcard from selection"><span class="pmd-icon pmd-icon-flashcard" aria-hidden="true"></span></button>
      <button id="ask-ai-btn" class="ribbon-doc-ops-btn" type="button" hidden
              title="Ask AI about selection" aria-label="Ask AI about selection"><span class="pmd-icon pmd-icon-ai" aria-hidden="true"></span></button>
    </div>
    <div id="custom-ribbon-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-3col" role="group" aria-label="Custom buttons" hidden></div>
    <div class="ribbon-right">
    <div class="ribbon-right-grid">
      <button id="reference-btn" type="button" title="Keyboard shortcuts" aria-label="Keyboard shortcuts"><span class="pmd-icon pmd-icon-shortcuts" aria-hidden="true"></span></button>
      <button id="settings-btn" type="button" title="Settings" aria-label="Settings" hidden><span class="pmd-icon pmd-icon-settings" aria-hidden="true"></span></button>
      <button id="timer-toggle-btn" type="button" aria-pressed="false"
              title="Show / hide the timer panel" aria-label="Toggle timer panel"><span class="pmd-icon pmd-icon-timer" aria-hidden="true"></span></button>
    </div>
    </div>
  </div>
  </div>
  <div class="ribbon-section ribbon-center">
    <div id="doc-name-chip" class="pmd-doc-name-chip" title="" hidden>
      <span class="pmd-doc-name-chip-text" id="doc-name-chip-text"></span>
    </div>
  </div>
  </div>
</header>
<div id="nav-panel"></div>
<div id="speech-doc-banner" hidden>
  <span class="pmd-speech-doc-banner-icon pmd-icon pmd-icon-mic" aria-hidden="true"></span>
  <span class="pmd-speech-doc-banner-label">Speech document</span>
</div>
<main id="app">
  <div id="heading-breadcrumb-bar" class="pmd-heading-breadcrumb" role="navigation"
       aria-label="Current heading" hidden></div>
  <div class="pmd-editor-row">
    <section id="editor"></section>
    <aside id="comments-column" class="pmd-comments-column" aria-label="Comments" hidden></aside>
  </div>
</main>
<button id="nav-pane-pull-tab" type="button"
        title="Show navigation pane" aria-label="Show navigation pane"><span class="pmd-icon pmd-icon-chevron-right" aria-hidden="true"></span></button>
<div id="status-bar">
  <button id="word-count-btn" class="status-bar-btn" type="button"
          title="Word Count Selection" aria-label="Word count selection summary">Σ</button>
  <div id="word-count-display" class="status-segment" title="Read-aloud word count and read time">
    <span id="word-count-text">—</span>
  </div>
  <div id="cursor-color-display" class="status-segment" hidden
       title="Highlight and shading colors stored on the run at the cursor">
    <span id="cursor-color-text">—</span>
  </div>
  <div id="collab-chip" class="status-segment" hidden
       title="Collaboration session status"></div>
  <div class="status-spacer"></div>
  <button id="notice-chip" class="status-segment" type="button" hidden></button>
  <button id="update-chip" class="status-segment" type="button" hidden></button>
  <div class="zoom-controls" title="Zoom">
    <button id="zoom-out-btn" type="button" aria-label="Zoom out"><span class="pmd-icon pmd-icon-minus" aria-hidden="true"></span></button>
    <span id="zoom-pct">100%</span>
    <button id="zoom-in-btn" type="button" aria-label="Zoom in"><span class="pmd-icon pmd-icon-plus" aria-hidden="true"></span></button>
    <button id="zoom-reset-btn" type="button" aria-label="Reset zoom to 100%" title="Reset to 100%"><span class="pmd-icon pmd-icon-reset" aria-hidden="true"></span></button>
  </div>
  <!-- Debate Editor mark: drag handle for the focused document's file
       (file-drag-mark.ts). Hidden until the desktop host wires it, so it
       never shows in the web embed — but the engine binds it at load. -->
  <button id="file-drag-mark" type="button" hidden aria-label="Debate Editor"></button>
</div>
`;

/** Pressed toggles read as a soft primary wash with a tinted border, not a
 *  solid fill: several toggles (paragraph integrity, card numbers) are on by
 *  default, and a row of solid primary buttons would shout. */
const PRESSED =
  "aria-pressed:border-primary/50 aria-pressed:bg-primary/15 aria-pressed:text-primary aria-pressed:shadow-inner aria-pressed:hover:bg-primary/25";

/** Buttons that join the split-button groups (color + font size) lose their
 *  own border and shadow so the wrapper reads as one control. */
const JOINED = "h-full rounded-none border-0 shadow-none";

/** Every toolbar control is one compact row-height tall (`h-7`, down from the
 *  shadcn `icon-sm` / `sm` 2rem) and icon buttons are square at that size, so
 *  two rows of them fit in the strip without growing it much past one row. */
const ROW_H = "h-7";

/** The shadcn `Button` look for a ribbon button, by what the button is. Built
 *  from `buttonVariants` so it can't drift from the Button the rest of the
 *  site uses. */
function buttonClasses(classes: string): string {
  const has = (name: string) => classes.split(/\s+/).includes(name);
  const outline = (size: "icon-sm" | "sm", extra: string) =>
    cn(buttonVariants({ variant: "outline", size }), PRESSED, ROW_H, extra);

  if (has("formatting-panel-btn")) return outline("sm", "h-full w-full min-w-0 px-0.5 text-[0.6875rem]");
  if (has("ribbon-numbering-btn")) return outline("sm", "w-auto min-w-6 px-1 text-xs tabular-nums");
  if (has("ribbon-doc-menu-btn")) return outline("sm", "gap-0.5 px-1 text-xs");
  if (has("ribbon-color-main"))
    return cn(buttonVariants({ variant: "ghost", size: "sm" }), PRESSED, JOINED, "w-6 flex-col gap-0.5 rounded-l-md px-0 text-sm");
  if (has("ribbon-color-arrow"))
    return cn(buttonVariants({ variant: "ghost", size: "sm" }), JOINED, "w-3.5 rounded-r-md border-l px-0 text-xs text-muted-foreground");
  if (has("ribbon-font-size-step"))
    return outline("sm", "w-auto gap-0 px-0.5 text-xs");
  return outline("icon-sm", "size-7 text-[0.95rem]");
}

const FONT_SIZE_INPUT_CLASSES =
  "h-full w-10 rounded-l-md rounded-r-none border-0 bg-transparent px-0 text-center text-xs tabular-nums shadow-none outline-none " +
  "focus-visible:bg-accent focus-visible:ring-0";

/** Rewrites every `<button>` / the font-size input of the toolbar (the
 *  `<header id="ribbon">`) to carry shadcn Button classes, leaving ids,
 *  other classes and attributes the engine keys off untouched. The status bar,
 *  nav pull tab and the rest of the markup keep the engine's own look. */
export function applyShadcnToRibbon(markup: string): string {
  const end = markup.indexOf("</header>");
  if (end < 0) return markup;
  const head = markup
    .slice(0, end)
    .replace(/<button\b([^>]*)>/g, (_whole, attrs: string) => {
      const cls = /\bclass="([^"]*)"/.exec(attrs)?.[1];
      const shadcn = buttonClasses(cls ?? "");
      const withClass =
        cls === undefined
          ? `${attrs} class="${shadcn}"`
          : attrs.replace(/\bclass="[^"]*"/, `class="${cls} ${shadcn}"`);
      return `<button${withClass} data-slot="button">`;
    })
    .replace(/<input\b([^>]*\bid="font-size-input"[^>]*)>/, (_whole, attrs: string) =>
      `<input${attrs
        .replace(/\s*\/$/, "")
        .replace(/\bclass="([^"]*)"/, `class="$1 ${FONT_SIZE_INPUT_CLASSES}"`)} data-slot="input" />`,
    );
  return head + markup.slice(end);
}

export const RIBBON_HTML = applyShadcnToRibbon(RIBBON_MARKUP);
