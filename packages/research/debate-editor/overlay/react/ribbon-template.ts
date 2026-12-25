import { buttonVariants } from "../ui/primitives/button";
import { cn } from "../ui/lib/utils";
import { RIBBON_TAB_IDS, RIBBON_TAB_LABELS, type RibbonTabId } from "../editor/ribbon-tabs.js";
import { RIBBON_FLYOUTS } from "../editor/ribbon-menus.js";
import { verbatimIconImg, type VerbatimIconName } from "../editor/ribbon-verbatim-icons.js";

/**
 * The DOM markup `src/editor/index.ts` expects to already exist when it's
 * imported — ported from Debate Editor's original `index.html` body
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
 * The product toolbar is one Microsoft Word-style ribbon: command menus on
 * the first row, a tablist (`#ribbon-tabs`: Debate / Standard / More) on
 * the next, and one row of labeled groups whose buttons sit on two compact
 * rows. More merges the old Insert / Format / Debate / View / Tools tabs.
 * Menus and tabs share this header so they stay readable. Debate (the
 * former Home tab) leads with Paperless, then one Main group that holds
 * Paste, Formatting, Advanced, and File Search, and reuses the Verbatim
 * glyphs in `@debate-ai/icons/editor`. Standard is its own tab: family
 * and size, indent, and numbering; Bold / Italic / Underline, highlight,
 * font color, spacing, align, and bullets; then Font / Paragraph / Page /
 * Style as a 2×2 block. File and Undo / Redo sit on More so Debate stays
 * one row. Send / Receive sit on that tab bar (`#ribbon-pairing-dock`),
 * just under the Tools menu. Every control keeps its stable DOM id so
 * the engine's wiring is unchanged; inactive tabpanels stay in the
 * document and are only `hidden`. The React shell (`DebateEditor.tsx`)
 * portals `MenuBar.tsx` into `#ribbon-command-menus` on the same tab bar
 * when `showToolbar` is set — the browseable command index over every
 * ribbon group (including commands with no strip button) lives inside
 * this one toolbar.
 */

/** Icon-only command button; `label` documents it, `attrs` carries its accessible name. */
function cmd(
  id: string,
  icon: string,
  label: string,
  attrs = "",
  extraClass = "ribbon-cmd-btn",
): string {
  return `<button id="${id}" type="button" class="${extraClass}" ${attrs}><span class="pmd-icon pmd-icon-${icon}" aria-hidden="true"></span></button>`;
}

function styleCmd(id: string, style: string, icon: string, label: string): string {
  return `<button id="${id}" class="formatting-panel-btn formatting-panel-${style} ribbon-cmd-btn" type="button" aria-label="${label}"><span class="pmd-icon pmd-icon-${icon}" aria-hidden="true"></span></button>`;
}

/** CardMirror-style structural style button: the style name is the label. */
function styleNameCmd(id: string, style: string, label: string): string {
  return `<button id="${id}" class="formatting-panel-btn formatting-panel-${style}" type="button" aria-label="${label}">${label}</button>`;
}

function group(label: string, controls: string, extraClass = ""): string {
  return `<div class="ribbon-group${extraClass ? ` ${extraClass}` : ""}" role="group" aria-label="${label}"><div class="ribbon-group-controls">${controls}</div><div class="ribbon-group-label">${label}</div></div>`;
}

/** Inner cluster inside a labeled ribbon group: keeps the old two-row layout without a second section label. */
function cluster(label: string, controls: string, extraClass = ""): string {
  return `<div class="ribbon-home-cluster${extraClass ? ` ${extraClass}` : ""}" role="group" aria-label="${label}">${controls}</div>`;
}

/** `cmd` with a Verbatim image: those names have no `pmd-icon-*` mask, so a span would be blank. */
function vcmd(
  id: string,
  icon: VerbatimIconName,
  label: string,
  attrs = "",
  extraClass = "ribbon-cmd-btn",
): string {
<<<<<<< Updated upstream
  return `<button id="${id}" type="button" class="${extraClass}" ${attrs}>${verbatimIconImg(icon)}</button>`;
=======
  return `<button id="${id}" type="button" class="${extraClass}" ${attrs}><span class="pmd-icon pmd-icon-${icon}" aria-hidden="true"></span></button>`;
>>>>>>> Stashed changes
}

function flyout(menuId: string, triggerId: string): string {
  const spec = RIBBON_FLYOUTS.find((f) => f.menuId === menuId);
  if (!spec) return "";
  const rows = spec.items
    .map((item) => {
      const icon = item.icon ? verbatimIconImg(item.icon, "ribbon-flyout-icon") : `<span class="ribbon-flyout-icon ribbon-flyout-icon-empty" aria-hidden="true"></span>`;
      return `<button id="${item.id}" type="button" class="ribbon-flyout-item" data-ribbon-command="${item.command}" role="menuitem">${icon}<span class="ribbon-flyout-copy"><span class="ribbon-flyout-title">${item.title}</span><span class="ribbon-flyout-desc">${item.description}</span></span><span class="ribbon-flyout-shortcut"></span></button>`;
    })
    .join("");
  return `<div class="ribbon-split"><button id="${triggerId}" type="button" class="ribbon-flyout-trigger" data-ribbon-flyout="${menuId}" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}" title="More"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button><div id="${menuId}" class="ribbon-flyout" role="menu" hidden>${rows}</div></div>`;
}

function splitCmd(main: string, menuId: string, triggerId: string): string {
  return `<div class="ribbon-split-stack">${main}${flyout(menuId, triggerId)}</div>`;
}

/** Compact Standard control with a flyout of paragraph actions. */
function paraSplit(
  buttonId: string,
  icon: string,
  label: string,
  menuId: string,
  triggerId: string,
  items: [string, string, string][],
): string {
  const rows = items
    .map(
      ([id, action, title]) =>
        `<button id="${id}" type="button" class="ribbon-flyout-item" data-paragraph-action="${action}" role="menuitem"><span class="ribbon-flyout-title">${title}</span></button>`,
    )
    .join("");
  return `<div class="ribbon-split-stack"><button id="${buttonId}" class="ribbon-compact-btn" type="button" title="${label}" aria-label="${label}" data-paragraph-action="${items[0]![1]}"><span class="pmd-icon pmd-icon-${icon}" aria-hidden="true"></span></button><div class="ribbon-split"><button id="${triggerId}" type="button" class="ribbon-flyout-trigger" data-ribbon-flyout="${menuId}" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}" title="More"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button><div id="${menuId}" class="ribbon-flyout" role="menu" hidden>${rows}</div></div></div>`;
}

function tabPanel(id: RibbonTabId, groups: string, hidden: boolean): string {
  return `<div role="tabpanel" id="ribbon-panel-${id}" data-ribbon-panel="${id}" class="ribbon-tab-panel" aria-labelledby="ribbon-tab-${id}"${hidden ? " hidden" : ""}>${groups}</div>`;
}

function tabButtons(): string {
  return RIBBON_TAB_IDS.map((id, i) => {
    const selected = i === 0;
    return `<button type="button" role="tab" id="ribbon-tab-${id}" data-ribbon-tab="${id}" class="ribbon-tab" aria-selected="${selected ? "true" : "false"}" aria-controls="ribbon-panel-${id}" tabindex="${selected ? "0" : "-1"}">${RIBBON_TAB_LABELS[id]}</button>`;
  }).join("");
}

const HOME_PANEL = tabPanel(
  "home",
  [
    group(
      "Paperless",
      [
        splitCmd(
          vcmd("windows-btn", "sideBySide", "Windows", 'title="Windows" aria-label="Windows" data-ribbon-flyout="windows-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="windows-flyout"'),
          "windows-flyout",
          "windows-menu-btn",
        ),
        splitCmd(
          vcmd("speech-home-btn", "readSpeech", "Speech", 'title="Speech" aria-label="Speech" data-ribbon-flyout="speech-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="speech-flyout"'),
          "speech-flyout",
          "speech-menu-btn",
        ),
        splitCmd(
          vcmd("tubs-btn", "tub", "Tubs", 'title="Tubs" aria-label="Tubs" data-ribbon-flyout="tubs-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="tubs-flyout"'),
          "tubs-flyout",
          "tubs-menu-btn",
        ),
      ].join(""),
    ),
    // Paste / Formatting / Advanced / File Search used to be separate
    // labeled groups; they share one Main section so Debate reads as two
    // blocks (Paperless, Main). Inner clusters keep each former group's
    // two-row layout and accessible name. Show Quality left the strip.
    group(
      "Main",
      [
        cluster(
          "Paste",
          [
            splitCmd(
              cmd(
                "plain-paste-toggle-btn",
                "paste-text",
                "Paste Text",
                'aria-pressed="false" title="Paste Text (F2) — paste the clipboard as unformatted text"',
                "ribbon-doc-ops-btn ribbon-cmd-btn",
              ),
              "paste-flyout",
              "paste-menu-btn",
            ),
            `<div id="edit-stack" class="ribbon-button-stack ribbon-button-stack-labeled">`,
            vcmd(
              "condense-btn",
              "returns",
              "Remove Returns",
              'title="Condense selection (F3)" aria-label="Remove Returns"',
            ),
            `</div>`,
            `<button id="cite-btn" class="formatting-panel-btn formatting-panel-cite ribbon-cmd-btn" type="button" aria-label="Create Cite">${verbatimIconImg("cite")}</button>`,
          ].join(""),
        ),
        cluster(
          "Formatting",
          [
            // Character styles stay in #cite-panel so the "Show character styles"
            // setting still hides Cite / Emphasis / Clear together. Create Cite
            // sits in Paste; CSS keeps the panel from wrapping the Formatting row.
            splitCmd(
              `<button id="underline-btn" class="formatting-panel-btn formatting-panel-underline ribbon-cmd-btn" type="button" aria-label="Underline">${verbatimIconImg("underlineToggle")}</button>`,
              "underline-flyout",
              "underline-menu-btn",
            ),
            `<div id="cite-panel" class="ribbon-cite-panel ribbon-cite-panel-home" role="group" aria-label="Inline marks">`,
            splitCmd(
              `<button id="normal-btn" class="formatting-panel-btn formatting-panel-normal ribbon-cmd-btn" type="button" aria-label="Normal">${verbatimIconImg("normal")}</button>`,
              "normal-flyout",
              "normal-menu-btn",
            ),
            `<button id="emphasis-btn" class="formatting-panel-btn formatting-panel-emphasis ribbon-cmd-btn" type="button" aria-label="Emphasis"><span class="pmd-icon pmd-icon-emphasis" aria-hidden="true"></span></button>`,
            `</div>`,
            splitCmd(
              vcmd("heading-btn", "heading", "Heading", 'title="Heading" aria-label="Heading" data-ribbon-command="setBlock"'),
              "heading-flyout",
              "heading-menu-btn",
            ),
            vcmd(
              "formatting-highlight-btn",
              "highlight",
              "Highlight",
              'title="Highlight (F11)" aria-label="Highlight" data-ribbon-command="applyHighlight"',
            ),
          ].join(""),
          "ribbon-home-cluster-marks",
        ),
        cluster(
          "Advanced",
          [
            splitCmd(
              vcmd("format-fixes-btn", "save", "Format Fixes", 'title="Format Fixes" aria-label="Format Fixes" data-ribbon-flyout="format-fixes-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="format-fixes-flyout"'),
              "format-fixes-flyout",
              "format-fixes-menu-btn",
            ),
            splitCmd(
              vcmd("warrants-btn", "warrant", "Warrants", 'title="Warrants" aria-label="Warrants" data-ribbon-flyout="warrants-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="warrants-flyout"'),
              "warrants-flyout",
              "warrants-menu-btn",
            ),
          ].join(""),
        ),
        `<div class="ribbon-home-cluster ribbon-group-search" role="group" aria-label="File Search"><div class="ribbon-group-controls"><div class="ribbon-file-search"><span class="ribbon-search-caption">File Search</span><button id="find-btn" type="button" class="ribbon-cmd-btn ribbon-file-search-btn" title="Find" aria-label="File Search">${verbatimIconImg("fileSearch")}</button></div></div></div>`,
      ].join(""),
      "ribbon-group-home-main ribbon-group-marks",
    ),
<<<<<<< Updated upstream
=======
    group(
      "Paste",
      [
        splitCmd(
          cmd(
            "plain-paste-toggle-btn",
            "paste-text",
            "Paste Text",
            'aria-pressed="false" title="Paste Text (F2) — paste the clipboard as unformatted text"',
            "ribbon-doc-ops-btn ribbon-cmd-btn",
          ),
          "paste-flyout",
          "paste-menu-btn",
        ),
        `<div id="edit-stack" class="ribbon-button-stack ribbon-button-stack-labeled">`,
        vcmd(
          "condense-btn",
          "returns",
          "Remove Returns",
          'title="Condense selection (F3)" aria-label="Remove Returns"',
        ),
        `</div>`,
        `<button id="cite-btn" class="formatting-panel-btn formatting-panel-cite ribbon-cmd-btn" type="button" aria-label="Create Cite">${verbatimIconImg("cite")}</button>`,
      ].join(""),
    ),
    group(
      "Formatting",
      [
        // Character styles stay in #cite-panel so the "Show character styles"
        // setting still hides Cite / Emphasis / Clear together. Create Cite
        // sits in Paste; CSS keeps the panel from wrapping the Formatting row.
        splitCmd(
          `<button id="underline-btn" class="formatting-panel-btn formatting-panel-underline ribbon-cmd-btn" type="button" aria-label="Underline">${verbatimIconImg("underlineToggle")}</button>`,
          "underline-flyout",
          "underline-menu-btn",
        ),
        `<div id="cite-panel" class="ribbon-cite-panel ribbon-cite-panel-home" role="group" aria-label="Inline marks">`,
        splitCmd(
          `<button id="normal-btn" class="formatting-panel-btn formatting-panel-normal ribbon-cmd-btn" type="button" aria-label="Normal">${verbatimIconImg("normal")}</button>`,
          "normal-flyout",
          "normal-menu-btn",
        ),
        `<button id="emphasis-btn" class="formatting-panel-btn formatting-panel-emphasis ribbon-cmd-btn" type="button" aria-label="Emphasis"><span class="pmd-icon pmd-icon-emphasis" aria-hidden="true"></span></button>`,
        `</div>`,
        splitCmd(
          vcmd("heading-btn", "heading", "Heading", 'title="Heading" aria-label="Heading" data-ribbon-command="setBlock"'),
          "heading-flyout",
          "heading-menu-btn",
        ),
        vcmd(
          "formatting-highlight-btn",
          "highlight",
          "Highlight",
          'title="Highlight (F11)" aria-label="Highlight" data-ribbon-command="applyHighlight"',
        ),
      ].join(""),
      "ribbon-group-marks",
    ),
    group(
      "Advanced",
      [
        splitCmd(
          vcmd("format-fixes-btn", "save", "Format Fixes", 'title="Format Fixes" aria-label="Format Fixes" data-ribbon-flyout="format-fixes-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="format-fixes-flyout"'),
          "format-fixes-flyout",
          "format-fixes-menu-btn",
        ),
        splitCmd(
          vcmd("warrants-btn", "warrant", "Warrants", 'title="Warrants" aria-label="Warrants" data-ribbon-flyout="warrants-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="warrants-flyout"'),
          "warrants-flyout",
          "warrants-menu-btn",
        ),
      ].join(""),
    ),
    `<div class="ribbon-group ribbon-group-search" role="group" aria-label="Show Quality and File Search"><div class="ribbon-group-controls"><div class="ribbon-quality-stack"><span class="ribbon-search-caption">Show Quality</span><button id="show-quality-btn" class="ribbon-quality-select" type="button" title="Show Quality" aria-label="Show Quality" data-ribbon-flyout="show-quality-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="show-quality-flyout"><span class="ribbon-quality-value"></span><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>${flyout("show-quality-flyout", "show-quality-menu-btn")}<div class="ribbon-quality-stars" aria-hidden="true">${verbatimIconImg("star")}${verbatimIconImg("star")}</div></div><div class="ribbon-file-search"><span class="ribbon-search-caption">File Search</span><button id="find-btn" type="button" class="ribbon-cmd-btn ribbon-file-search-btn" title="Find" aria-label="File Search">${verbatimIconImg("fileSearch")}</button></div></div><div class="ribbon-group-label"></div></div>`,
>>>>>>> Stashed changes
  ].join(""),
  false,
);

const STANDARD_PANEL = tabPanel(
  "standard",
  group(
    "Standard",
    [
      `<div class="ribbon-standard-menu" role="group" aria-label="Font and style">`,
      `<div class="ribbon-standard-row" role="group" aria-label="Font">`,
      `<select id="font-family-select" class="ribbon-font-family-select" aria-label="Font" title="Font">${["Georgia", "Times New Roman", "Calibri", "Cambria", "Arial", "Arial Narrow"].map((font) => `<option value="${font}"${font === "Georgia" ? " selected" : ""}>${font}</option>`).join("")}</select>`,
      `<div id="color-panel" class="ribbon-color-panel" role="group" aria-label="Colors">`,
      `<div class="ribbon-color-control ribbon-font-size-control" data-control="fontsize">`,
      `<input id="font-size-input" class="ribbon-font-size-input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" value="11" aria-label="Font size at cursor" title="Font size — Enter to apply" />`,
      `<button id="font-size-picker-btn" class="ribbon-color-arrow" type="button" title="Font size" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `</div>`,
      `</div>`,
      `<button id="outdent-btn" class="ribbon-compact-btn" type="button" title="Decrease indent" aria-label="Decrease indent" data-paragraph-action="outdent"><span class="pmd-icon pmd-icon-indent-decrease" aria-hidden="true"></span></button>`,
      `<button id="indent-btn" class="ribbon-compact-btn" type="button" title="Increase indent" aria-label="Increase indent" data-paragraph-action="indent"><span class="pmd-icon pmd-icon-indent-increase" aria-hidden="true"></span></button>`,
      paraSplit("ordered-list-btn", "list-ordered", "Numbering", "ordered-list-flyout", "ordered-list-menu-btn", [
        ["ordered-decimal-cmd", "list:ordered:decimal", "1, 2, 3"],
        ["ordered-alpha-cmd", "list:ordered:lower-alpha", "a, b, c"],
        ["ordered-roman-cmd", "list:ordered:lower-roman", "i, ii, iii"],
        ["multilevel-decimal-cmd", "list:multilevel:decimal", "Multilevel 1, 2, 3"],
        ["multilevel-alpha-cmd", "list:multilevel:lower-alpha", "Multilevel a, b, c"],
        ["multilevel-roman-cmd", "list:multilevel:lower-roman", "Multilevel i, ii, iii"],
      ]),
      `</div>`,
      `<div class="ribbon-standard-row" role="group" aria-label="Paragraph">`,
      `<button id="bold-btn" class="ribbon-compact-btn" type="button" title="Bold" aria-label="Bold" aria-pressed="false"><span class="pmd-icon pmd-icon-bold" aria-hidden="true"></span></button>`,
      `<button id="italic-btn" class="ribbon-compact-btn" type="button" title="Italic" aria-label="Italic" aria-pressed="false"><span class="pmd-icon pmd-icon-italic" aria-hidden="true"></span></button>`,
      `<button id="standard-underline-btn" class="ribbon-compact-btn" type="button" title="Underline" aria-label="Underline" aria-pressed="false" data-ribbon-command="applyUnderline"><span class="pmd-icon pmd-icon-underline" aria-hidden="true"></span></button>`,
      `<div class="ribbon-color-control" data-control="highlight">`,
      `<button id="highlight-btn" class="ribbon-color-main" type="button" title="Highlight (F11)"><span class="ribbon-highlight-ab" aria-hidden="true">ab</span><span class="ribbon-color-bar" id="highlight-bar"></span></button>`,
      `<button id="highlight-picker-btn" class="ribbon-color-arrow" type="button" title="Highlight color" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `</div>`,
      `<div class="ribbon-color-control" data-control="fontcolor">`,
      `<button id="fontcolor-btn" class="ribbon-color-main" type="button" title="Font color"><span class="ribbon-color-glyph" id="fontcolor-glyph">A</span><span class="ribbon-color-bar" id="fontcolor-bar"></span></button>`,
      `<button id="fontcolor-picker-btn" class="ribbon-color-arrow" type="button" title="Font color" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `</div>`,
      `<div class="ribbon-split-stack"><button id="line-spacing-btn" class="ribbon-compact-btn" type="button" title="Line spacing" aria-label="Line spacing" data-ribbon-flyout="line-spacing-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="line-spacing-flyout"><span class="pmd-icon pmd-icon-line-spacing" aria-hidden="true"></span></button><div class="ribbon-split"><button id="line-spacing-menu-btn" type="button" class="ribbon-flyout-trigger" data-ribbon-flyout="line-spacing-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="line-spacing-flyout" title="More"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button><div id="line-spacing-flyout" class="ribbon-flyout" role="menu" hidden><button id="line-spacing-single-cmd" type="button" class="ribbon-flyout-item" data-paragraph-action="spacing:1" role="menuitem"><span class="ribbon-flyout-title">Single</span></button><button id="line-spacing-onehalf-cmd" type="button" class="ribbon-flyout-item" data-paragraph-action="spacing:1.5" role="menuitem"><span class="ribbon-flyout-title">1.5</span></button><button id="line-spacing-double-cmd" type="button" class="ribbon-flyout-item" data-paragraph-action="spacing:2" role="menuitem"><span class="ribbon-flyout-title">Double</span></button></div></div></div>`,
      `<button id="align-left-btn" class="ribbon-compact-btn" type="button" title="Align left" aria-label="Align left" aria-pressed="true" data-paragraph-action="align:left"><span class="pmd-icon pmd-icon-align-left" aria-hidden="true"></span></button>`,
      `<button id="align-center-btn" class="ribbon-compact-btn" type="button" title="Center" aria-label="Center" aria-pressed="false" data-paragraph-action="align:center"><span class="pmd-icon pmd-icon-align-center" aria-hidden="true"></span></button>`,
      paraSplit("bullet-list-btn", "list", "Bullets", "bullet-list-flyout", "bullet-list-menu-btn", [
        ["bullet-disc-cmd", "list:bullet:disc", "Filled bullets"],
        ["bullet-circle-cmd", "list:bullet:circle", "Hollow bullets"],
        ["bullet-square-cmd", "list:bullet:square", "Square bullets"],
      ]),
      `</div>`,
      `<div class="ribbon-standard-row ribbon-standard-dialogs" role="group" aria-label="Dialogs">`,
      `<button id="font-dialog-btn" class="ribbon-standard-dialog" type="button" title="Font size" aria-label="Font" data-ribbon-command="openFontSizePicker"><span class="ribbon-standard-dialog-glyph ribbon-standard-dialog-font">A</span><span>Font</span><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `<button id="paragraph-dialog-btn" class="ribbon-standard-dialog" type="button" title="Paragraph" aria-label="Paragraph" data-paragraph-action="paragraph"><span class="pmd-icon pmd-icon-pilcrow" aria-hidden="true"></span><span>Paragraph</span><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `<button id="page-dialog-btn" class="ribbon-standard-dialog" type="button" title="Page" aria-label="Page" data-paragraph-action="page"><span class="pmd-icon pmd-icon-book" aria-hidden="true"></span><span>Page</span><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      splitCmd(
        `<button id="style-dialog-btn" class="ribbon-standard-dialog" type="button" title="Style" aria-label="Style" data-ribbon-flyout="style-flyout" aria-haspopup="menu" aria-expanded="false" aria-controls="style-flyout"><span class="ribbon-standard-dialog-glyph">A</span><span>Style</span></button>`,
        "style-flyout",
        "style-menu-btn",
      ),
      `</div>`,
      `</div>`,
    ].join(""),
    "ribbon-group-font ribbon-group-standard",
  ),
  true,
);

const INSERT_GROUPS = [
  group(
    "Comments",
    [
      `<div id="comments-ops-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-labeled" role="group" aria-label="Comments">`,
      cmd(
        "comments-toggle-btn",
        "comments",
        "Comments",
        'aria-pressed="false" title="Show/hide comments" aria-label="Show or hide comments"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      cmd(
        "comments-add-btn",
        "plus",
        "Comment",
        'title="Add a comment on the selection" aria-label="Add comment"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      cmd(
        "add-note-btn",
        "note",
        "Note",
        'title="Add a private note on the selection" aria-label="Add note"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      cmd(
        "ask-ai-btn",
        "ai",
        "Ask AI",
        'hidden title="Ask AI about selection" aria-label="Ask AI about selection"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      `</div>`,
    ].join(""),
  ),
  group(
    "Numbering",
    [
      `<div id="numbering-panel" class="ribbon-numbering-panel ribbon-numbering-panel-labeled" role="group" aria-label="Card numbering">`,
      `<button id="num-role-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn ribbon-cmd-btn" type="button" aria-pressed="false" title="Number this card"><span class="ribbon-numbering-glyph">1.</span></button>`,
      `<button id="num-sub-role-btn" class="ribbon-doc-ops-btn ribbon-numbering-btn ribbon-cmd-btn" type="button" aria-pressed="false" title="Mark as substructure"><span class="ribbon-numbering-glyph">a)</span></button>`,
      cmd(
        "num-restart-btn",
        "restart",
        "Restart",
        'aria-pressed="false" title="Restart numbering here"',
        "ribbon-doc-ops-btn ribbon-numbering-btn ribbon-cmd-btn",
      ),
      cmd(
        "num-visibility-btn",
        "list",
        "Show #",
        'aria-pressed="true" title="Show or hide card numbering"',
        "ribbon-doc-ops-btn ribbon-numbering-btn ribbon-cmd-btn",
      ),
      `</div>`,
    ].join(""),
  ),
  group(
    "Custom",
    `<div id="custom-ribbon-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-labeled" role="group" aria-label="Custom buttons" hidden></div>`,
    "ribbon-group-custom",
  ),
] as const;

const FORMAT_GROUPS = [
  group(
    "Styles",
    [
      // Column-major order so the 3×2 grid lays out as:
      //   Pocket   Hat      Analytic
      //   Tag      Block    Undertag
      // The engine has six structural styles; Marks stay in the next group.
      `<div id="formatting-panel" class="ribbon-formatting-panel" role="group" aria-label="Formatting panel">`,
      styleNameCmd("style-pocket-btn", "pocket", "Pocket"),
      styleNameCmd("style-tag-btn", "tag", "Tag"),
      styleNameCmd("style-hat-btn", "hat", "Hat"),
      styleNameCmd("style-block-btn", "block", "Block"),
      styleNameCmd("style-analytic-btn", "analytic", "Analytic"),
      styleNameCmd("style-undertag-btn", "undertag", "Undertag"),
      `</div>`,
    ].join(""),
    "ribbon-group-styles",
  ),
  group(
    "Size and shading",
    [
      `<div class="ribbon-color-control" data-control="shading">`,
      `<button id="shading-btn" class="ribbon-color-main" type="button" title="Background color"><span class="ribbon-color-glyph pmd-icon pmd-icon-shading" aria-hidden="true"></span><span class="ribbon-color-bar" id="shading-bar"></span></button>`,
      `<button id="shading-picker-btn" class="ribbon-color-arrow" type="button" title="Background color" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `</div>`,
      `<button id="font-size-up-btn" class="ribbon-font-size-step ribbon-cmd-btn" type="button" title="Increase font size" aria-label="Increase font size"><span class="ribbon-font-size-step-glyph">A</span><span class="ribbon-font-size-step-arrow ribbon-font-size-step-up-arrow pmd-icon pmd-icon-chevron-up" aria-hidden="true"></span></button>`,
      `<button id="font-size-down-btn" class="ribbon-font-size-step ribbon-cmd-btn" type="button" title="Decrease font size" aria-label="Decrease font size"><span class="ribbon-font-size-step-glyph">A</span><span class="ribbon-font-size-step-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
    ].join(""),
  ),
  group(
    "Document",
    [
      `<div id="doc-menu-panel" class="ribbon-doc-menu-panel" role="group" aria-label="Document utilities">`,
      `<button id="doc-menu-btn" class="ribbon-doc-menu-btn ribbon-cmd-btn" type="button" title="Document utilities" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-doc-menu" aria-hidden="true"></span><span class="ribbon-doc-menu-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `<button id="card-menu-btn" class="ribbon-doc-menu-btn ribbon-cmd-btn" type="button" title="Card utilities" aria-haspopup="true" aria-expanded="false"><span class="pmd-icon pmd-icon-card-menu" aria-hidden="true"></span><span class="ribbon-doc-menu-arrow pmd-icon pmd-icon-chevron-down" aria-hidden="true"></span></button>`,
      `</div>`,
      `<div id="doc-ops-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-labeled" role="group" aria-label="Document operations">`,
      cmd(
        "paragraph-integrity-btn",
        "paragraph-integrity",
        "Integrity",
        'aria-pressed="true" title="Paragraph Integrity"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      `</div>`,
    ].join(""),
  ),
];

const SPEECH_GROUPS = [
  group(
    "Speech",
    [
      `<div id="speech-stack" class="ribbon-button-stack ribbon-button-stack-labeled ribbon-speech-stack">`,
      cmd(
        "speech-new-btn",
        "mic",
        "New speech",
        'title="New speech document" aria-label="New speech document"',
      ),
      cmd(
        "speech-mark-btn",
        "speech-mark",
        "Mark speech",
        'aria-pressed="false" title="Mark / unmark the active doc as the speech doc" aria-label="Mark active doc as speech doc"',
      ),
      cmd(
        "speech-send-cursor-btn",
        "send-cursor",
        "Send here",
        'title="Send to speech doc at cursor (\`)" aria-label="Send to speech at cursor"',
      ),
      cmd(
        "speech-send-end-btn",
        "send-end",
        "Send end",
        'title="Send to speech doc at end (Alt-\`)" aria-label="Send to speech at end"',
      ),
      cmd(
        "send-dropzone-btn",
        "dropzone",
        "Dropzone",
        'title="Send to dropzone" aria-label="Send to dropzone"',
      ),
      `</div>`,
    ].join(""),
  ),
];

const VIEW_GROUPS = [
  group(
    "Reading",
    [
      `<div id="view-ops-panel" class="ribbon-doc-ops-panel ribbon-doc-ops-panel-labeled" role="group" aria-label="View tools">`,
      cmd(
        "read-mode-btn",
        "read-mode",
        "Read mode",
        'title="Read mode" aria-label="Read mode"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      cmd(
        "reader-view-btn",
        "book",
        "Reading",
        'title="Reading view" aria-label="Reading view"',
        "ribbon-doc-ops-btn ribbon-cmd-btn",
      ),
      `</div>`,
    ].join(""),
  ),
  group(
    "Chrome",
    [
      `<div class="ribbon-right"><div class="ribbon-right-grid ribbon-button-stack-labeled">`,
      cmd("reference-btn", "shortcuts", "Shortcuts", 'title="Keyboard shortcuts" aria-label="Keyboard shortcuts"'),
      cmd("settings-btn", "settings", "Settings", 'title="Settings" aria-label="Settings" hidden'),
      `</div></div>`,
    ].join(""),
  ),
];

const TOOLS_GROUPS = [
  group(
    "Clipboard",
    [
      `<div id="undo-redo-stack" class="ribbon-button-stack ribbon-button-stack-labeled">`,
      cmd("undo-btn", "undo", "Undo", 'title="Undo" aria-label="Undo"'),
      cmd("redo-btn", "redo", "Redo", 'title="Redo" aria-label="Redo"'),
      `</div>`,
    ].join(""),
  ),
  group(
    "File",
    [
      `<div id="file-stack" class="ribbon-button-stack ribbon-button-stack-labeled">`,
      cmd("open-btn", "open", "Open", 'title="Open a document" aria-label="Open"'),
      cmd("new-btn", "new", "New", 'title="New document" aria-label="New document"'),
      cmd("export-btn", "save", "Save", 'disabled title="Save" aria-label="Save"'),
      cmd("save-as-btn", "save-as", "Save as", 'title="Save As…" aria-label="Save As"'),
      cmd(
        "autosave-btn",
        "autosave",
        "Autosave",
        'aria-pressed="false" title="Autosave is off — click to turn on" aria-label="Toggle autosave"',
      ),
      `</div>`,
    ].join(""),
  ),
] as const;

/**
 * Every non-Debate, non-Standard group on one compact tab. Order: file
 * work first, then the debate workflow (speech, comments), formatting,
 * and view/chrome; Custom stays last so user buttons trail the built-ins.
 * Quick Cards left the strip; those commands stay on the Card menu and
 * keyboard shortcuts.
 */
const [COMMENTS_GROUP, NUMBERING_GROUP, CUSTOM_GROUP] = INSERT_GROUPS;
const [CLIPBOARD_GROUP, FILE_GROUP] = TOOLS_GROUPS;
const MORE_PANEL = tabPanel(
  "more",
  [
    FILE_GROUP,
    CLIPBOARD_GROUP,
    ...SPEECH_GROUPS,
    COMMENTS_GROUP,
    ...FORMAT_GROUPS,
    NUMBERING_GROUP,
    ...VIEW_GROUPS,
    CUSTOM_GROUP,
  ].join(""),
  true,
);

const RIBBON_MARKUP = `
<header id="ribbon" class="dec-ribbon">
  <div id="ribbon-tabbar" class="ribbon-tabbar">
    <div id="ribbon-command-menus" class="ribbon-command-menus"></div>
    <div id="ribbon-tabs" class="ribbon-tabs" role="tablist" aria-label="Ribbon">${tabButtons()}</div>
    <div id="ribbon-pairing-dock" class="ribbon-pairing-dock" role="group" aria-label="Send and receive cards"></div>
  </div>
  <div id="ribbon-strip" class="ribbon-strip">
  <section id="timer-panel" class="ribbon-section pmd-timer-panel" hidden></section>
  <div class="ribbon-tab-panels">
  ${HOME_PANEL}
  ${STANDARD_PANEL}
  ${MORE_PANEL}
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

/** Word-style command buttons are taller (icon + label) than the old 1.75rem
 *  icon-only strip; color split controls stay compact beside them. */
const CMD_H = "h-auto min-h-9";

/** The shadcn `Button` look for a ribbon button, by what the button is. Built
 *  from `buttonVariants` so it can't drift from the Button the rest of the
 *  site uses. */
function buttonClasses(classes: string): string {
  const has = (name: string) => classes.split(/\s+/).includes(name);
  const outline = (size: "icon-sm" | "sm", extra: string) =>
    cn(buttonVariants({ variant: "outline", size }), PRESSED, extra);

  if (has("ribbon-cmd-btn") && has("formatting-panel-btn"))
    return outline("sm", `${CMD_H} w-auto min-w-9 flex-col gap-0.5 px-1 py-0.5 text-[0.5625rem]`);
  if (has("ribbon-cmd-btn") && (has("ribbon-numbering-btn") || has("ribbon-doc-ops-btn") || has("ribbon-doc-menu-btn")))
    return outline("sm", `${CMD_H} w-auto min-w-9 flex-col gap-0.5 px-1 py-0.5 text-[0.5625rem]`);
  if (has("ribbon-cmd-btn") && has("ribbon-font-size-step"))
    return outline("sm", `${CMD_H} w-auto min-w-9 flex-col gap-0.5 px-1 py-0.5 text-[0.5625rem]`);
  if (has("ribbon-cmd-btn"))
    return outline("sm", `${CMD_H} w-auto min-w-9 flex-col gap-0.5 px-1 py-0.5 text-[0.5625rem]`);
  if (has("ribbon-compact-btn") || has("ribbon-standard-dialog"))
    return outline("sm", "h-6 w-auto min-w-6 px-1 text-xs");
  if (has("formatting-panel-btn")) return outline("sm", "h-full w-full min-w-[4.25rem] px-1.5 text-xs font-semibold");
  if (has("ribbon-numbering-btn")) return outline("sm", "w-auto min-w-6 px-1 text-xs tabular-nums");
  if (has("ribbon-doc-menu-btn")) return outline("sm", "gap-0.5 px-1 text-xs");
  if (has("ribbon-color-main"))
    return cn(buttonVariants({ variant: "ghost", size: "sm" }), PRESSED, JOINED, "w-5 flex-col gap-0.5 rounded-l-md px-0 text-sm");
  if (has("ribbon-color-arrow"))
    return cn(buttonVariants({ variant: "ghost", size: "sm" }), JOINED, "w-3.5 rounded-r-md border-l px-0 text-xs text-muted-foreground");
  if (has("ribbon-font-size-step"))
    return outline("sm", "w-auto gap-0 px-0.5 text-xs");
  if (has("ribbon-tab"))
    return cn(
      buttonVariants({ variant: "ghost", size: "sm" }),
      "h-6 rounded-none border-0 border-b-2 border-transparent px-2 text-xs font-medium shadow-none",
    );
  if (has("ribbon-flyout-item"))
    return cn(
      buttonVariants({ variant: "ghost", size: "sm" }),
      "h-auto w-full justify-start gap-2 rounded-md px-2 py-1.5 text-left shadow-none",
    );
  if (has("ribbon-flyout-trigger"))
    return cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-auto w-4 rounded-md px-0 text-xs shadow-none");
  return outline("icon-sm", "size-6 text-[0.95rem]");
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
