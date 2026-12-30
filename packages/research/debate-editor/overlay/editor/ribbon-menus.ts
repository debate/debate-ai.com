/**
 * Home-ribbon flyouts (Paste, Underline, Normal, Heading, Format Fixes,
 * Windows, Speech). Each row calls an existing `runRibbon` command — the
 * same path as the menu bar and keymap. Unavailable commands (desktop-only,
 * Lite) are hidden when the menu opens.
 */

import type { EditorState } from "prosemirror-state";
import type { RibbonCommandId } from "./ribbon-commands.js";
import type { VerbatimIconName } from "./ribbon-verbatim-icons.js";
import type { ParagraphAlign } from "./paragraph-format.js";

export interface RibbonFlyoutItem {
  id: string;
  command: RibbonCommandId;
  title: string;
  description: string;
  icon?: VerbatimIconName;
  /** Engine `pmd-icon-*` glyph name, for rows whose icon is not a Verbatim image. */
  pmdIcon?: string;
}

export interface RibbonFlyout {
  /** Chevron / menu button that opens the flyout. */
  triggerId: string;
  menuId: string;
  items: RibbonFlyoutItem[];
}

/** Catalog of flyouts the Home ribbon exposes. Markup ids must match. */
export const RIBBON_FLYOUTS: readonly RibbonFlyout[] = [
  {
    triggerId: "paste-menu-btn",
    menuId: "paste-flyout",
    items: [
      {
        id: "paste-cmd-plain-btn",
        command: "pasteAsText",
        title: "Paste Text",
        description: "Paste the clipboard as unformatted text.",
      },
      {
        id: "paste-cmd-condensed-btn",
        command: "pasteCondensed",
        title: "Paste Text without Returns",
        description: "Paste plain text and merge the line breaks.",
        icon: "returns",
      },
    ],
  },
  {
    triggerId: "underline-menu-btn",
    menuId: "underline-flyout",
    items: [
      {
        id: "underline-cmd-toggle-btn",
        command: "applyUnderline",
        title: "Underline Toggle",
        description: "Underline the parts of the card you plan to read.",
        icon: "underlineToggle",
      },
      {
        id: "underline-cmd-shrink-btn",
        command: "shrink",
        title: "Small-size All",
        description: "Shrink unmarked body text so underlined reading text stands out.",
        icon: "smallAll",
      },
      {
        id: "underline-cmd-smart-btn",
        command: "smartShrink",
        title: "Small-size All More",
        description: "Shrink unmarked paragraphs more deeply than Shrink.",
        icon: "smallAllMore",
      },
    ],
  },
  {
    triggerId: "normal-menu-btn",
    menuId: "normal-flyout",
    items: [
      {
        id: "normal-cmd-clear-btn",
        command: "clearToNormal",
        title: "Normal",
        description: "Clear card formatting from the selection.",
        icon: "normal",
      },
      {
        id: "normal-cmd-similar-btn",
        command: "selectSimilar",
        title: "Select Similar",
        description: "Select text whose formatting matches the current selection.",
        icon: "similar",
      },
      {
        id: "normal-cmd-clear-all-btn",
        command: "clearToNormal",
        title: "Clear Formatting",
        description: "Remove all card formatting from the selection.",
        icon: "clear",
      },
    ],
  },
  {
    triggerId: "heading-menu-btn",
    menuId: "heading-flyout",
    items: [
      {
        id: "heading-cmd-pocket-btn",
        command: "setPocket",
        title: "Pocket",
        description: "Make this line a Pocket, the top-level section of a file.",
      },
      {
        id: "heading-cmd-hat-btn",
        command: "setHat",
        title: "Hat",
        description: "Make this line a Hat, the heading under a Pocket.",
        icon: "hat",
      },
      {
        id: "heading-cmd-block-btn",
        command: "setBlock",
        title: "Block",
        description: "Make this line a Block, a group of cards on one argument.",
        icon: "heading",
      },
      {
        id: "heading-cmd-tag-btn",
        command: "setTag",
        title: "Tag",
        description: "Make this line a Tag, the claim a card proves.",
      },
      {
        id: "heading-cmd-analytic-btn",
        command: "setAnalytic",
        title: "Analytic",
        description: "Make this line an Analytic, an argument you wrote yourself.",
      },
      {
        id: "heading-cmd-undertag-btn",
        command: "setUndertag",
        title: "Undertag",
        description: "Make this line an Undertag, a note directly under a tag.",
      },
      {
        id: "heading-cmd-emphasis-btn",
        command: "applyEmphasis",
        title: "Emphasis",
        description: "Bold and box the words you stress when reading.",
        pmdIcon: "emphasis",
      },
    ],
  },
  {
    triggerId: "format-fixes-menu-btn",
    menuId: "format-fixes-flyout",
    items: [
      {
        id: "fixes-cmd-hyperlinks-btn",
        command: "removeHyperlinks",
        title: "Remove hyperlinks",
        description: "Strip links from the document and leave the visible text.",
      },
      {
        id: "fixes-cmd-gaps-btn",
        command: "fixFormattingGaps",
        title: "Fix formatting gaps",
        description: "Close stray spaces inside underlined and highlighted runs.",
      },
      {
        id: "fixes-cmd-integrity-btn",
        command: "repairParagraphIntegrity",
        title: "Repair paragraph integrity",
        description: "Restore paragraph breaks that condensing collapsed.",
      },
      {
        id: "fixes-cmd-short-cite-btn",
        command: "insertShortCite",
        title: "Insert short cite",
        description: "Insert a shortened citation from the card above.",
        icon: "cite",
      },
      {
        id: "fixes-cmd-clean-btn",
        command: "cleanDocxStyles",
        title: "Clean .docx styles",
        description: "Rewrite the open file onto the editor's template styles.",
      },
    ],
  },
  {
    triggerId: "windows-menu-btn",
    menuId: "windows-flyout",
    items: [
      {
        id: "windows-cmd-read-btn",
        command: "toggleReadMode",
        title: "Read Speech",
        description: "Hide everything but the underlined text, for reading aloud.",
        icon: "readSpeech",
      },
      {
        id: "windows-cmd-arrange-btn",
        command: "arrangeWindows",
        title: "Flow Side-by-Side",
        description: "Tile the speech document beside this window.",
        icon: "sideBySide",
      },
      {
        id: "windows-cmd-nav-btn",
        command: "toggleNavPane",
        title: "Show / Hide navigation",
        description: "Show or hide the document outline pane.",
      },
      {
        id: "windows-cmd-comments-btn",
        command: "toggleCommentsVisible",
        title: "Show / Hide comments",
        description: "Show or hide the comments column beside the document.",
      },
      {
        id: "windows-cmd-next-btn",
        command: "cycleDocNext",
        title: "Next document",
        description: "Switch to the next open document in this pane.",
      },
      {
        id: "windows-cmd-prev-btn",
        command: "cycleDocPrev",
        title: "Previous document",
        description: "Switch to the previous open document in this pane.",
      },
    ],
  },
  {
    triggerId: "speech-menu-btn",
    menuId: "speech-flyout",
    items: [
      {
        id: "speech-cmd-new-btn",
        command: "newSpeechDocument",
        title: "New speech document",
        description: "Create a blank document to build your speech in.",
      },
      {
        id: "speech-cmd-mark-btn",
        command: "markActiveAsSpeech",
        title: "Mark as speech doc",
        description: "Mark or unmark the active document as the speech doc.",
      },
      {
        id: "speech-cmd-cursor-btn",
        command: "sendToSpeechAtCursor",
        title: "Send to speech at cursor",
        description: "Copy the selection into the speech document at its cursor.",
      },
      {
        id: "speech-cmd-end-btn",
        command: "sendToSpeechAtEnd",
        title: "Send to speech at end",
        description: "Append the selection to the end of the speech document.",
      },
    ],
  },
  {
    triggerId: "style-menu-btn",
    menuId: "style-flyout",
    items: [
      {
        id: "style-cmd-pocket-btn",
        command: "setPocket",
        title: "Pocket",
        description: "Make this line a Pocket, the top-level heading.",
      },
      {
        id: "style-cmd-hat-btn",
        command: "setHat",
        title: "Hat",
        description: "Make this line a Hat, the heading under a Pocket.",
        icon: "hat",
      },
      {
        id: "style-cmd-block-btn",
        command: "setBlock",
        title: "Block",
        description: "Make this line a Block, a group of cards on one argument.",
        icon: "heading",
      },
      {
        id: "style-cmd-tag-btn",
        command: "setTag",
        title: "Tag",
        description: "Make this line a Tag, the claim a card is read for.",
      },
      {
        id: "style-cmd-analytic-btn",
        command: "setAnalytic",
        title: "Analytic",
        description: "Style this paragraph as an analytic, an argument you wrote yourself.",
      },
      {
        id: "style-cmd-undertag-btn",
        command: "setUndertag",
        title: "Undertag",
        description: "Add a note line directly under a tag.",
      },
    ],
  },
  {
    triggerId: "tubs-menu-btn",
    menuId: "tubs-flyout",
    items: [
      {
        id: "tubs-cmd-search-btn",
        command: "openQuickCardSearch",
        title: "Quick card search",
        description: "Search saved quick cards and reuse one in this document.",
      },
      {
        id: "tubs-cmd-manage-btn",
        command: "manageQuickCards",
        title: "Manage quick cards",
        description: "Rename, tag, reorder, or delete saved quick cards.",
      },
      {
        id: "tubs-cmd-add-btn",
        command: "addQuickCard",
        title: "Add quick card",
        description: "Save the selection as a reusable quick card.",
      },
      {
        id: "tubs-cmd-dropzone-btn",
        command: "sendToDropzone",
        title: "Send to Dropzone",
        description: "Send the selection to the team's shared dropzone.",
        icon: "send",
      },
    ],
  },
  {
    triggerId: "warrants-menu-btn",
    menuId: "warrants-flyout",
    items: [
      {
        id: "warrants-cmd-analytic-btn",
        command: "setAnalytic",
        title: "Analytic",
        description: "Style this paragraph as an analytic, the warrant you wrote yourself.",
      },
      {
        id: "warrants-cmd-undertag-btn",
        command: "extractUndertag",
        title: "Extract undertag",
        description: "Pull the undertag out of the card under the cursor.",
      },
      {
        id: "warrants-cmd-ask-btn",
        command: "aiAskAboutSelection",
        title: "Ask AI about selection",
        description: "Ask the assistant about the selected warrant text.",
      },
    ],
  },
];

let uninstall: (() => void) | null = null;

/** Pin an open flyout to its trigger in viewport coordinates so the
 *  horizontally scrolling strip cannot clip it. */
function placeFlyout(menu: HTMLElement, trigger: HTMLElement): void {
  const rect = trigger.getBoundingClientRect();
  menu.style.position = "fixed";
  menu.style.top = `${Math.round(rect.bottom + 4)}px`;
  const width = menu.offsetWidth || 288;
  const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8));
  menu.style.left = `${Math.round(Math.max(8, left))}px`;
}

function closeAll(root: ParentNode): void {
  for (const menu of root.querySelectorAll<HTMLElement>(".ribbon-flyout")) {
    menu.hidden = true;
  }
  for (const trigger of root.querySelectorAll<HTMLElement>("[data-ribbon-flyout]")) {
    trigger.setAttribute("aria-expanded", "false");
  }
}

/** Wire flyout open/close and `data-ribbon-command` clicks. Idempotent. */
export function installRibbonMenus(root: ParentNode = document): () => void {
  uninstall?.();
  const ribbon = root.querySelector("#ribbon") ?? root;
  if (!(ribbon instanceof Element) && ribbon !== document) {
    uninstall = null;
    return () => {};
  }
  // Bind each control: engine-boot treats a button as wired only when
  // the button or an ancestor below `#ribbon-strip` has a click listener.
  const controls = [
    ...ribbon.querySelectorAll<HTMLElement>("[data-ribbon-command], [data-ribbon-flyout], [data-paragraph-action]"),
  ];

  const onClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const paragraphBtn = target.closest<HTMLElement>("[data-paragraph-action]");
    if (paragraphBtn && ribbon.contains(paragraphBtn)) {
      event.preventDefault();
      const action = paragraphBtn.getAttribute("data-paragraph-action");
      closeAll(root);
      if (action) void runParagraphAction(action);
      return;
    }

    const commandBtn = target.closest<HTMLElement>("[data-ribbon-command]");
    if (commandBtn && ribbon.contains(commandBtn)) {
      event.preventDefault();
      const command = commandBtn.getAttribute("data-ribbon-command");
      closeAll(root);
      if (!command) return;
      void import("./index.js").then((engine) => {
        engine.runRibbon(command as never);
      });
      return;
    }

    const trigger = target.closest<HTMLElement>("[data-ribbon-flyout]");
    if (trigger && ribbon.contains(trigger)) {
      event.preventDefault();
      toggleFlyout(trigger, trigger);
      return;
    }

    if (!target.closest(".ribbon-flyout")) closeAll(root);
  };

  /** Open (or close, if already open) `trigger`'s menu, pinned under `anchor`. */
  const toggleFlyout = (trigger: HTMLElement, anchor: HTMLElement): void => {
    const menuId = trigger.getAttribute("data-ribbon-flyout");
    const menu = menuId ? root.querySelector<HTMLElement>(`#${menuId}`) : null;
    const open = menu != null && menu.hidden;
    closeAll(root);
    if (menu && open) {
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      placeFlyout(menu, anchor);
      void refreshFlyoutAvailability(menu).then(() => placeFlyout(menu, anchor));
    }
  };

  /** Main hides the split buttons' chevrons: a right-click on the button
   *  opens the same menu (every split button answers it, chevron or not). */
  const onContextMenu = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const stack = target.closest<HTMLElement>(".ribbon-split-stack");
    if (!stack || !ribbon.contains(stack) || target.closest(".ribbon-flyout")) return;
    const trigger = stack.querySelector<HTMLElement>(":scope > .ribbon-split > .ribbon-flyout-trigger");
    if (!trigger) return;
    event.preventDefault();
    toggleFlyout(trigger, stack);
  };

  const onKey = (event: Event): void => {
    if (event instanceof KeyboardEvent && event.key === "Escape") closeAll(root);
  };

  for (const el of controls) el.addEventListener("click", onClick);
  ribbon.addEventListener("contextmenu", onContextMenu);
  const stopFormat = installStandardFormatControls(ribbon instanceof Element ? ribbon : document.body);
  const onDocClick = (event: Event): void => {
    const target = event.target;
    if (target instanceof Element && ribbon.contains(target)) return;
    closeAll(root);
  };
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKey);
  uninstall = () => {
    for (const el of controls) el.removeEventListener("click", onClick);
    ribbon.removeEventListener("contextmenu", onContextMenu);
    document.removeEventListener("click", onDocClick);
    document.removeEventListener("keydown", onKey);
    closeAll(root);
    stopFormat();
    uninstall = null;
  };
  return uninstall;
}

async function runParagraphAction(action: string): Promise<void> {
  const [{ getActiveView }, format] = await Promise.all([
    import("./index.js"),
    import("./paragraph-format.js"),
  ]);
  const view = getActiveView?.();
  if (!view) return;
  const run = (command: import("prosemirror-state").Command): void => {
    command(view.state, view.dispatch.bind(view), view);
    view.focus();
  };
  if (action === "paragraph") {
    format.openParagraphDialog(run, view.state);
    return;
  }
  if (action === "page") {
    format.openPageDialog();
    return;
  }
  if (action === "indent") run(format.indentSelection());
  else if (action === "outdent") run(format.outdentSelection());
  else if (action.startsWith("align:")) run(format.setParagraphAlign(action.slice(6) as ParagraphAlign));
  else if (action.startsWith("spacing:")) run(format.setLineSpacing(Number(action.slice(8))));
  else if (action.startsWith("list:")) {
    const [, kind, style] = action.split(":");
    if (kind === "bullet" || kind === "ordered" || kind === "multilevel") {
      run(format.toggleList(kind, style || null));
    }
  }
  syncFontSelect();
  syncParagraphButtons();
}

/** Bumped on every font-menu sync so a slow read cannot overwrite a newer choice. */
let fontSync = 0;

function syncFontSelect(): void {
  const select = document.querySelector<HTMLSelectElement>("#font-family-select");
  if (!select) return;
  const ticket = ++fontSync;
  void Promise.all([import("./index.js"), import("./settings.js"), import("./paragraph-format.js")])
    .then(([engine, settingsMod, format]) => {
      if (ticket !== fontSync) return;
      const view = engine.getActiveView?.();
      if (!view) return;
      const bodyFont = String(settingsMod.settings.get("bodyFont") || "Georgia");
      const current = format.fontFamilyAtSelection(view.state, bodyFont);
      if ([...select.options].some((option) => option.value === current)) select.value = current;
    })
    .catch(() => {});
}

function markActive(state: EditorState, name: string): boolean {
  const type = state.schema.marks[name];
  if (!type) return false;
  const sel = state.selection;
  if (sel.empty) {
    const marks = state.storedMarks ?? sel.$from.marks();
    return marks.some((mark) => mark.type === type);
  }
  return state.doc.rangeHasMark(sel.from, sel.to, type);
}

function setPressed(id: string, pressed: boolean): void {
  document.getElementById(id)?.setAttribute("aria-pressed", pressed ? "true" : "false");
}

function syncParagraphButtons(): void {
  void import("./index.js")
    .then((engine) => {
      const view = engine.getActiveView?.();
      if (!view) return;
      const node = view.state.selection.$from.parent;
      const align = node.attrs["alignment"] === "center" ? "center" : "left";
      setPressed("align-left-btn", align === "left");
      setPressed("align-center-btn", align === "center");
      // Standard Bold / Italic / Underline sit outside the formatting-panel
      // refresh. Mirror the selection so the classic menu can show them on.
      const state = view.state;
      setPressed("bold-btn", markActive(state, "bold"));
      setPressed("italic-btn", markActive(state, "italic"));
      const underlined = markActive(state, "underline_mark") || markActive(state, "underline_direct");
      setPressed("standard-underline-btn", underlined);
      setPressed("underline-btn", underlined);
    })
    .catch(() => {});
}

function installStandardFormatControls(ribbon: Element): () => void {
  const select = ribbon.querySelector<HTMLSelectElement>("#font-family-select");
  const onFont = (): void => {
    if (!select) return;
    const value = select.value;
    // Drop any in-flight sync that still sees the previous body font.
    fontSync += 1;
    void Promise.all([import("./index.js"), import("./paragraph-format.js")])
      .then(([engine, format]) => {
        const view = engine.getActiveView?.();
        if (!view) return;
        format.setFontFamily(value)(view.state, view.dispatch.bind(view), view);
        view.focus();
        syncFontSelect();
      })
      .catch(() => {});
  };
  const onSelection = (): void => {
    syncFontSelect();
    syncParagraphButtons();
  };
  select?.addEventListener("change", onFont);
  document.addEventListener("selectionchange", onSelection);
  syncFontSelect();
  syncParagraphButtons();
  return () => {
    select?.removeEventListener("change", onFont);
    document.removeEventListener("selectionchange", onSelection);
  };
}

async function refreshFlyoutAvailability(menu: HTMLElement): Promise<void> {
  const [{ isRibbonCommandAvailable }, { formatKeyForDisplay, primaryKeyFor }] = await Promise.all([
    import("./ribbon-availability.js"),
    import("./ribbon-commands.js"),
  ]);
  for (const row of menu.querySelectorAll<HTMLElement>("[data-ribbon-command]")) {
    const command = row.getAttribute("data-ribbon-command") as RibbonCommandId | null;
    if (!command) continue;
    const available = isRibbonCommandAvailable(command);
    row.hidden = !available;
    const shortcut = row.querySelector(".ribbon-flyout-shortcut");
    if (shortcut) shortcut.textContent = formatKeyForDisplay(primaryKeyFor(command));
  }
}
