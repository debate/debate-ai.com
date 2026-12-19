/**
 * What each toolbar button is called and does, for its tooltip. Keyed by the
 * button's DOM id (the ids in `react/ribbon-template.ts`).
 *
 * `ribbon-tooltips.ts` joins this with the live keyboard shortcut, which it
 * derives from `command` through the user's keybinding overrides, so a rebind
 * in Settings shows up in the tooltip without touching this table. Buttons that
 * register their own label with the controller keep it (state-aware ones such
 * as Autosave need to); `label` here covers the rest, and is shorter than the
 * command-palette names in `RIBBON_COMMAND_LABELS`.
 */

import type { AnyCommandId } from './ribbon-commands.js';

export interface RibbonButtonInfo {
  /** Short action name shown in bold. */
  label: string;
  /** One sentence on what the button does. */
  description: string;
  /** The command whose keybinding the tooltip shows as the shortcut. */
  command?: AnyCommandId;
}

export const RIBBON_BUTTON_INFO: Readonly<Record<string, RibbonButtonInfo>> = {
  "undo-btn": { label: "Undo", description: "Reverse your last change to the document.", command: "undo" },
  "redo-btn": { label: "Redo", description: "Reapply the change you just undid.", command: "redo" },

  "open-btn": { label: "Open", description: "Open a Word or Debate Editor document from your computer.", command: "openFile" },
  "new-btn": { label: "New document", description: "Start a blank document.", command: "newDocument" },
  "export-btn": { label: "Save", description: "Save the document to its file.", command: "save" },
  "save-as-btn": {
    label: "Save as",
    description: "Save the document under a new name or export format.",
    command: "saveAs",
  },
  "find-btn": {
    label: "File Search",
    description: "Search the document for words and phrases.",
    command: "openFind",
  },
  "condense-btn": {
    label: "Remove Returns",
    description: "Merge the selected paragraphs using your default condense settings.",
    command: "condenseDefault",
  },
  "autosave-btn": {
    label: "Autosave",
    description: "Save automatically after every edit once the document has a file.",
    command: "toggleAutosave",
  },

  "speech-new-btn": {
    label: "New speech document",
    description: "Create a blank document to build your speech in.",
    command: "newSpeechDocument",
  },
  "speech-mark-btn": {
    label: "Speech document",
    description: "Mark or unmark the active document as the one your cards are sent to.",
    command: "markActiveAsSpeech",
  },
  "speech-send-cursor-btn": {
    label: "Send to speech at cursor",
    description: "Copy the selection into the speech document at its cursor.",
    command: "sendToSpeechAtCursor",
  },
  "speech-send-end-btn": {
    label: "Send to speech at end",
    description: "Append the selection to the end of the speech document.",
    command: "sendToSpeechAtEnd",
  },
  "send-dropzone-btn": {
    label: "Dropzone",
    description: "Send the selection to your team's shared dropzone.",
    command: "sendToDropzone",
  },

  "qc-search-btn": {
    label: "Command bar",
    description: "Search every command, heading, and quick card from one box.",
    command: "openQuickCardSearch",
  },
  "qc-tagpicker-btn": { label: "Quick card tags", description: "Show only the quick cards that carry a chosen tag." },
  "qc-manage-btn": {
    label: "Manage quick cards",
    description: "Rename, tag, reorder, or delete your saved quick cards.",
    command: "manageQuickCards",
  },
  "qc-add-btn": {
    label: "Add quick card",
    description: "Save the selection as a reusable quick card.",
    command: "addQuickCard",
  },

  "style-pocket-btn": { label: "Pocket", description: "Make this line a Pocket, the top-level heading.", command: "setPocket" },
  "style-hat-btn": { label: "Hat", description: "Make this line a Hat, the heading under a Pocket.", command: "setHat" },
  "style-block-btn": { label: "Block", description: "Make this line a Block, a group of cards on one argument.", command: "setBlock" },
  "style-tag-btn": { label: "Tag", description: "Make this line a Tag, the claim a card is read for.", command: "setTag" },
  "style-analytic-btn": {
    label: "Analytic",
    description: "Style this paragraph as an analytic, an argument you wrote yourself.",
    command: "setAnalytic",
  },
  "style-undertag-btn": { label: "Undertag", description: "Add a note line directly under a tag.", command: "setUndertag" },

  "bold-btn": { label: "Bold", description: "Make the selected text bold.", command: "toggleBold" },
  "italic-btn": { label: "Italic", description: "Make the selected text italic.", command: "toggleItalic" },
  "cite-btn": { label: "Cite", description: "Style the selection as the card's citation.", command: "applyCite" },
  "underline-btn": { label: "Underline", description: "Underline the parts of the card you plan to read.", command: "applyUnderline" },
  "standard-underline-btn": { label: "Underline", description: "Underline the parts of the card you plan to read.", command: "applyUnderline" },
  "formatting-highlight-btn": { label: "Highlight", description: "Highlight the selection in the current color.", command: "applyHighlight" },
  "emphasis-btn": { label: "Emphasis", description: "Bold and box the words you stress when reading.", command: "applyEmphasis" },
  "normal-btn": { label: "Normal", description: "Remove all card formatting from the selection.", command: "clearToNormal" },

  "highlight-btn": { label: "Highlight", description: "Highlight the selection in the current color.", command: "applyHighlight" },
  "highlight-picker-btn": {
    label: "Highlight color",
    description: "Pick the color the Highlight button uses.",
    command: "openHighlightPicker",
  },
  "shading-btn": { label: "Shading", description: "Shade the background of the selection.", command: "applyShading" },
  "shading-picker-btn": {
    label: "Shading color",
    description: "Pick the color the Shading button uses.",
    command: "openShadingPicker",
  },
  "fontcolor-btn": { label: "Font color", description: "Color the selected text.", command: "applyFontColor" },
  "fontcolor-picker-btn": {
    label: "Font color picker",
    description: "Pick the color the Font color button uses.",
    command: "openFontColorPicker",
  },
  "font-family-select": { label: "Font", description: "Set the font of the selected text." },
  "font-size-input": { label: "Font size", description: "Type a point size and press Enter to apply it." },
  "font-size-picker-btn": {
    label: "Font size list",
    description: "Choose a size from the list of common sizes.",
    command: "openFontSizePicker",
  },
  "font-size-up-btn": { label: "Increase font size", description: "Make the selected text one step larger.", command: "adjustFontSizeUp" },
  "font-size-down-btn": { label: "Decrease font size", description: "Make the selected text one step smaller.", command: "adjustFontSizeDown" },

  "doc-menu-btn": {
    label: "Document tools",
    description: "Condense, shrink, clean up, and repair the whole document or selection.",
    command: "openDocToolsMenu",
  },
  "card-menu-btn": {
    label: "Card tools",
    description: "Cite, convert, and format the card under the cursor.",
    command: "openCardToolsMenu",
  },

  "num-role-btn": {
    label: "Number this card",
    description: "Give the card under the cursor the next number in its list.",
    command: "toggleNumberRole",
  },
  "num-sub-role-btn": {
    label: "Mark as sub-point",
    description: "Make this card a sub-point of the numbered card above it.",
    command: "toggleSubRole",
  },
  "num-restart-btn": {
    label: "Restart numbering",
    description: "Start the count over at this card.",
    command: "toggleNumRestart",
  },
  "num-visibility-btn": { label: "Show card numbers", description: "Show or hide the numbers on numbered cards." },

  "paragraph-integrity-btn": {
    label: "Paragraph integrity",
    description: "Keep paragraph breaks when condensing, so a card can be restored later.",
    command: "toggleParagraphIntegrity",
  },
  "plain-paste-toggle-btn": {
    label: "Paste as text",
    description: "Paste the clipboard as plain text with no source formatting.",
    command: "pasteAsText",
  },

  "read-mode-btn": {
    label: "Read mode",
    description: "Hide everything but the parts you underlined, for reading out loud.",
    command: "toggleReadMode",
  },
  "reader-view-btn": {
    label: "Reading view",
    description: "Switch to a distraction-free layout for reading the document.",
    command: "toggleReaderView",
  },

  "comments-toggle-btn": {
    label: "Show comments",
    description: "Show or hide the comments column beside the document.",
    command: "toggleCommentsVisible",
  },
  "comments-add-btn": {
    label: "Add comment",
    description: "Start a comment thread on the selected text.",
    command: "addCommentToSelection",
  },
  "add-note-btn": {
    label: "Add note",
    description: "Attach a private note to the selected text.",
    command: "addNoteToSelection",
  },
  "ask-ai-btn": {
    label: "Ask AI",
    description: "Ask the AI assistant about the selected text.",
    command: "aiAskAboutSelection",
  },

  "reference-btn": {
    label: "Keyboard shortcuts",
    description: "See every shortcut and command in one searchable list.",
    command: "openShortcutsReference",
  },
  "settings-btn": { label: "Settings", description: "Change how the editor looks and behaves.", command: "openSettings" },

  "windows-btn": { label: "Windows", description: "Open reading, layout, and document-switching commands." },
  "windows-menu-btn": { label: "Windows menu", description: "Open reading, layout, and document-switching commands." },
  "speech-home-btn": { label: "Speech", description: "Create a speech document or send the selection to it." },
  "speech-menu-btn": { label: "Speech menu", description: "Create a speech document or send the selection to it." },
  "tubs-btn": { label: "Tubs", description: "Open saved cards, quick-card tools, and the Dropzone." },
  "tubs-menu-btn": { label: "Tubs menu", description: "Open saved cards, quick-card tools, and the Dropzone." },
  "warrants-btn": { label: "Warrants", description: "Mark or inspect the reasoning on this line." },
  "warrants-menu-btn": { label: "Warrants menu", description: "Mark or inspect the reasoning on this line." },
  "page-header-btn": { label: "Page Header", description: "Select the heading that this part of the document sits under.", command: "selectCurrentHeading" },
  "update-toc-btn": { label: "Update TOC", description: "Show or hide the document outline pane.", command: "toggleNavPane" },
  "show-quality-btn": { label: "Show Quality", description: "Standardize highlighting and shading across the document." },
  "show-quality-menu-btn": { label: "Show Quality menu", description: "Standardize highlighting and shading across the document." },
  "paste-menu-btn": { label: "Paste options", description: "Choose how to paste the clipboard into the document." },
  "underline-menu-btn": { label: "Underline options", description: "Underline the selection or shrink the unmarked text around it." },
  "normal-menu-btn": { label: "Normal options", description: "Clear formatting or select text that matches this formatting." },
  "heading-btn": { label: "Heading", description: "Make this line a Block, a group of cards on one argument.", command: "setBlock" },
  "heading-menu-btn": { label: "Heading options", description: "Apply a Block or Hat heading to the current line." },
  "format-fixes-btn": { label: "Format Fixes", description: "Clean links, gaps, cites, and document styles." },
  "format-fixes-menu-btn": { label: "Format Fixes menu", description: "Clean links, gaps, cites, and document styles." },
  "font-dialog-btn": { label: "Font", description: "Open the font size list for the selection.", command: "openFontSizePicker" },
  "align-left-btn": { label: "Align left", description: "Align the selected paragraphs to the left." },
  "align-center-btn": { label: "Center", description: "Center the selected paragraphs." },
  "bullet-list-btn": { label: "Bullets", description: "Turn the selected paragraphs into a bulleted list." },
  "bullet-list-menu-btn": { label: "Bullet style", description: "Choose the bullet marker for the selected paragraphs." },
  "ordered-list-btn": { label: "Numbering", description: "Turn the selected paragraphs into a numbered list." },
  "ordered-list-menu-btn": { label: "Number style", description: "Choose numbering or a multilevel list for the selection." },
  "line-spacing-btn": { label: "Line spacing", description: "Set the selected paragraphs to single spacing." },
  "line-spacing-menu-btn": { label: "Line spacing options", description: "Choose single, one-and-a-half, or double line spacing." },
  "outdent-btn": { label: "Decrease indent", description: "Move the selected paragraphs back one indent." },
  "indent-btn": { label: "Increase indent", description: "Move the selected paragraphs in one indent." },
  "line-spacing-single-cmd": { label: "Single spacing", description: "Use single line spacing on the selected paragraphs." },
  "line-spacing-onehalf-cmd": { label: "1.5 spacing", description: "Use one-and-a-half line spacing on the selected paragraphs." },
  "line-spacing-double-cmd": { label: "Double spacing", description: "Use double line spacing on the selected paragraphs." },
  "bullet-disc-cmd": { label: "Filled bullets", description: "Use filled bullets on the selected paragraphs." },
  "bullet-circle-cmd": { label: "Hollow bullets", description: "Use hollow bullets on the selected paragraphs." },
  "bullet-square-cmd": { label: "Square bullets", description: "Use square bullets on the selected paragraphs." },
  "ordered-decimal-cmd": { label: "Numbered 1 2 3", description: "Number the selected paragraphs as 1, 2, 3." },
  "ordered-alpha-cmd": { label: "Lettered a b c", description: "Number the selected paragraphs as a, b, c." },
  "ordered-roman-cmd": { label: "Roman i ii iii", description: "Number the selected paragraphs as i, ii, iii." },
  "multilevel-decimal-cmd": { label: "Multilevel numbers", description: "Use multilevel numbering on the selected paragraphs." },
  "multilevel-alpha-cmd": { label: "Multilevel letters", description: "Use multilevel letters on the selected paragraphs." },
  "multilevel-roman-cmd": { label: "Multilevel roman", description: "Use multilevel roman numerals on the selected paragraphs." },
  "paragraph-dialog-btn": { label: "Paragraph", description: "Set alignment and indent for the selected paragraphs." },
  "page-dialog-btn": { label: "Page", description: "Set the editor page size and margins." },
  "style-dialog-btn": { label: "Style", description: "Apply a Pocket, Hat, Block, Tag, Analytic, or Undertag style." },
  "style-menu-btn": { label: "Style menu", description: "Apply a Pocket, Hat, Block, Tag, Analytic, or Undertag style." },

  "paste-cmd-plain-btn": { label: "Paste Text", description: "Paste the clipboard as unformatted text.", command: "pasteAsText" },
  "paste-cmd-condensed-btn": { label: "Paste without Returns", description: "Paste plain text and merge the line breaks.", command: "pasteCondensed" },
  "underline-cmd-toggle-btn": { label: "Underline Toggle", description: "Underline the parts of the card you plan to read.", command: "applyUnderline" },
  "underline-cmd-shrink-btn": { label: "Small-size All", description: "Shrink unmarked body text so underlined reading text stands out.", command: "shrink" },
  "underline-cmd-smart-btn": { label: "Small-size All More", description: "Shrink unmarked paragraphs more deeply than Shrink.", command: "smartShrink" },
  "normal-cmd-clear-btn": { label: "Normal", description: "Clear card formatting from the selection.", command: "clearToNormal" },
  "normal-cmd-similar-btn": { label: "Select Similar", description: "Select text whose formatting matches the current selection.", command: "selectSimilar" },
  "normal-cmd-clear-all-btn": { label: "Clear Formatting", description: "Remove all card formatting from the selection.", command: "clearToNormal" },
  "heading-cmd-block-btn": { label: "Heading", description: "Make this line a Block, a group of cards on one argument.", command: "setBlock" },
  "heading-cmd-hat-btn": { label: "Hat", description: "Make this line a Hat, the heading under a Pocket.", command: "setHat" },
  "fixes-cmd-hyperlinks-btn": { label: "Remove hyperlinks", description: "Strip links from the document and leave the visible text.", command: "removeHyperlinks" },
  "fixes-cmd-gaps-btn": { label: "Fix formatting gaps", description: "Close stray spaces inside underlined and highlighted runs.", command: "fixFormattingGaps" },
  "fixes-cmd-integrity-btn": { label: "Repair paragraphs", description: "Restore paragraph breaks that condensing collapsed.", command: "repairParagraphIntegrity" },
  "fixes-cmd-short-cite-btn": { label: "Insert short cite", description: "Insert a shortened citation from the card above.", command: "insertShortCite" },
  "fixes-cmd-clean-btn": { label: "Clean .docx styles", description: "Rewrite the open file onto the editor's template styles.", command: "cleanDocxStyles" },
  "windows-cmd-read-btn": { label: "Read Speech", description: "Hide everything but the underlined text, for reading aloud.", command: "toggleReadMode" },
  "windows-cmd-arrange-btn": { label: "Flow Side-by-Side", description: "Tile the speech document beside this window.", command: "arrangeWindows" },
  "windows-cmd-nav-btn": { label: "Navigation pane", description: "Show or hide the document outline pane.", command: "toggleNavPane" },
  "windows-cmd-comments-btn": { label: "Comments column", description: "Show or hide the comments column beside the document.", command: "toggleCommentsVisible" },
  "windows-cmd-next-btn": { label: "Next document", description: "Switch to the next open document in this pane.", command: "cycleDocNext" },
  "windows-cmd-prev-btn": { label: "Previous document", description: "Switch to the previous open document in this pane.", command: "cycleDocPrev" },
  "speech-cmd-new-btn": { label: "New speech document", description: "Create a blank document to build your speech in.", command: "newSpeechDocument" },
  "speech-cmd-mark-btn": { label: "Mark as speech doc", description: "Mark or unmark the active document as the speech doc.", command: "markActiveAsSpeech" },
  "speech-cmd-cursor-btn": { label: "Send at cursor", description: "Copy the selection into the speech document at its cursor.", command: "sendToSpeechAtCursor" },
  "speech-cmd-end-btn": { label: "Send at end", description: "Append the selection to the end of the speech document.", command: "sendToSpeechAtEnd" },
  "style-cmd-pocket-btn": { label: "Pocket", description: "Make this line a Pocket, the top-level heading.", command: "setPocket" },
  "style-cmd-hat-btn": { label: "Hat", description: "Make this line a Hat, the heading under a Pocket.", command: "setHat" },
  "style-cmd-block-btn": { label: "Block", description: "Make this line a Block, a group of cards on one argument.", command: "setBlock" },
  "style-cmd-tag-btn": { label: "Tag", description: "Make this line a Tag, the claim a card is read for.", command: "setTag" },
  "style-cmd-analytic-btn": { label: "Analytic", description: "Style this paragraph as an analytic, an argument you wrote yourself.", command: "setAnalytic" },
  "style-cmd-undertag-btn": { label: "Undertag", description: "Add a note line directly under a tag.", command: "setUndertag" },
  "tubs-cmd-search-btn": { label: "Quick card search", description: "Search saved quick cards and reuse one in this document.", command: "openQuickCardSearch" },
  "tubs-cmd-manage-btn": { label: "Manage quick cards", description: "Rename, tag, reorder, or delete saved quick cards.", command: "manageQuickCards" },
  "tubs-cmd-add-btn": { label: "Add quick card", description: "Save the selection as a reusable quick card.", command: "addQuickCard" },
  "tubs-cmd-dropzone-btn": { label: "Send to Dropzone", description: "Send the selection to the team's shared dropzone.", command: "sendToDropzone" },
  "warrants-cmd-analytic-btn": { label: "Analytic", description: "Style this paragraph as an analytic, the warrant you wrote yourself.", command: "setAnalytic" },
  "warrants-cmd-undertag-btn": { label: "Extract undertag", description: "Pull the undertag out of the card under the cursor.", command: "extractUndertag" },
  "warrants-cmd-ask-btn": { label: "Ask AI about selection", description: "Ask the assistant about the selected warrant text.", command: "aiAskAboutSelection" },
  "quality-cmd-highlight-btn": { label: "Standardize highlighting", description: "Make every highlight in the document use the same color.", command: "standardizeHighlight" },
  "quality-cmd-shading-btn": { label: "Standardize shading", description: "Make every background color in the document match.", command: "standardizeShading" },
  "quality-cmd-lock-btn": { label: "Lock highlighting", description: "Keep the current highlighting from being overwritten.", command: "lockHighlighting" },
  "quality-cmd-convert-btn": { label: "Highlight to shading", description: "Turn highlighting into background shading.", command: "highlightToShading" },
};
