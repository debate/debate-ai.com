/**
 * Exhaustive contracts for every toolbar strip control: presence, toggle /
 * split shape, tooltip→command map, Doc/Card/Table popup inventories wired
 * in the engine, and status-bar companions of the ribbon.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { RIBBON_HTML } from "../src/react/ribbon-template.js";
import { RIBBON_BUTTON_INFO } from "../src/editor/ribbon-button-info.js";
import { RIBBON_COMMAND_IDS, type RibbonCommandId } from "../src/editor/ribbon-commands.js";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups.js";
import { HIDDEN_GROUP_TITLES, MENU_BAR_CATEGORIES } from "../src/react/menu-bar-categories.js";

function ribbon(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = RIBBON_HTML;
  return host;
}

const COMMAND_SET = new Set<string>(RIBBON_COMMAND_IDS);

/** Every interactive strip control the toolbar exposes (ids in RIBBON_BUTTON_INFO). */
const STRIP_CONTROLS = Object.keys(RIBBON_BUTTON_INFO);

/** Expected Doc / Card / Table popup inventories (engine `openDocMenu` wiring). */
const DOC_MENU = {
  Cleanup: [
    "convertAnalyticsToTags",
    "convertCitedAnalyticsToTags",
    "fixFormattingGaps",
    "removeHyperlinks",
    "linkUrls",
  ],
  Highlighting: [
    "standardizeHighlight",
    "standardizeShading",
    "standardizeHighlightExcept",
    "standardizeShadingExcept",
  ],
  Select: ["selectSimilar"],
} as const;

const CARD_MENU = {
  Condense: [
    "condenseDefault",
    "condenseNoIntegrity",
    "condenseNoIntegrityWithPilcrows",
    "condenseWithWarning",
    "uncondense",
  ],
  Excerpt: ["createReference", "extractUndertag"],
  Highlighting: ["lockHighlighting", "highlightToShading", "shadingToHighlight"],
} as const;

const TABLE_MENU = [
  "insertTable",
  "addRowBefore",
  "addRowAfter",
  "addColumnBefore",
  "addColumnAfter",
  "deleteTableRow",
  "deleteTableColumn",
  "mergeTableCells",
  "splitTableCell",
  "deleteTable",
] as const;

const FORMATTING_PANEL_MAP: Record<string, string> = {
  "style-pocket-btn": "setPocket",
  "style-hat-btn": "setHat",
  "style-block-btn": "setBlock",
  "style-tag-btn": "setTag",
  "style-analytic-btn": "setAnalytic",
  "style-undertag-btn": "setUndertag",
  "cite-btn": "applyCite",
  "underline-btn": "applyUnderline",
  "normal-btn": "clearToNormal",
};

const TOGGLE_IDS = [
  "speech-mark-btn",
  "num-role-btn",
  "num-sub-role-btn",
  "num-restart-btn",
  "num-visibility-btn",
  "paragraph-integrity-btn",
  "plain-paste-toggle-btn",
  "comments-toggle-btn",
] as const;

const SPLIT_CONTROLS = [
  { main: "highlight-btn", arrow: "highlight-picker-btn", data: "highlight" },
  { main: "shading-btn", arrow: "shading-picker-btn", data: "shading" },
  { main: "fontcolor-btn", arrow: "fontcolor-picker-btn", data: "fontcolor" },
] as const;

describe("strip control inventory", () => {
  it("mounts every RIBBON_BUTTON_INFO control in #ribbon", () => {
    const host = ribbon();
    for (const id of STRIP_CONTROLS) {
      expect(host.querySelector(`#ribbon #${id}`), id).not.toBeNull();
    }
  });

  it("keeps Ask AI hidden by default and Settings hidden in the embed strip", () => {
    const host = ribbon();
    expect(host.querySelector<HTMLButtonElement>("#ask-ai-btn")?.hidden).toBe(true);
    expect(host.querySelector<HTMLButtonElement>("#settings-btn")?.hidden).toBe(true);
  });

  it("leaves the File strip buttons off the ribbon", () => {
    const host = ribbon();
    for (const id of ["open-btn", "new-btn", "export-btn", "save-as-btn", "autosave-btn"]) {
      expect(host.querySelector(`#${id}`), id).toBeNull();
    }
  });
});

describe("tooltip command map", () => {
  it("points every command-bearing strip control at a real RibbonCommandId", () => {
    const bad: string[] = [];
    for (const [id, info] of Object.entries(RIBBON_BUTTON_INFO)) {
      if (!info.command) continue;
      if (!COMMAND_SET.has(info.command)) bad.push(`${id} → ${info.command}`);
    }
    expect(bad).toEqual([]);
  });

  it("agrees with the formatting-panel button → command map", () => {
    for (const [btnId, command] of Object.entries(FORMATTING_PANEL_MAP)) {
      expect(RIBBON_BUTTON_INFO[btnId]?.command, btnId).toBe(command);
    }
  });

  it("covers the speech / file / color / view / learn strip actions", () => {
    const expected: Record<string, RibbonCommandId | undefined> = {
      "undo-btn": "undo",
      "redo-btn": "redo",
      "speech-new-btn": "newSpeechDocument",
      "speech-mark-btn": "markActiveAsSpeech",
      "speech-send-cursor-btn": "sendToSpeechAtCursor",
      "speech-send-end-btn": "sendToSpeechAtEnd",
      "highlight-btn": "applyHighlight",
      "highlight-picker-btn": "openHighlightPicker",
      "shading-btn": "applyShading",
      "shading-picker-btn": "openShadingPicker",
      "fontcolor-btn": "applyFontColor",
      "fontcolor-picker-btn": "openFontColorPicker",
      "font-size-picker-btn": "openFontSizePicker",
      "font-size-up-btn": "adjustFontSizeUp",
      "font-size-down-btn": "adjustFontSizeDown",
      "doc-menu-btn": "openDocToolsMenu",
      "card-menu-btn": "openCardToolsMenu",
      "num-role-btn": "toggleNumberRole",
      "num-sub-role-btn": "toggleSubRole",
      "num-restart-btn": "toggleNumRestart",
      "paragraph-integrity-btn": "toggleParagraphIntegrity",
      "plain-paste-toggle-btn": "pasteAsText",
      "read-mode-btn": "toggleReadMode",
      "reader-view-btn": "toggleReaderView",
      "comments-toggle-btn": "toggleCommentsVisible",
      "comments-add-btn": "addCommentToSelection",
      "add-note-btn": "addNoteToSelection",
      "ask-ai-btn": "aiAskAboutSelection",
      "reference-btn": "openShortcutsReference",
      "settings-btn": "openSettings",
    };
    for (const [id, command] of Object.entries(expected)) {
      expect(RIBBON_BUTTON_INFO[id]?.command, id).toBe(command);
    }
    // File strip buttons left the ribbon; those commands stay on the File menu.
    expect(RIBBON_BUTTON_INFO["open-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["new-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["export-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["save-as-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["autosave-btn"]).toBeUndefined();
    // Quick Cards left the strip; numbering visibility has no ribbon command id.
    expect(RIBBON_BUTTON_INFO["qc-search-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["qc-tagpicker-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["qc-manage-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["qc-add-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["num-visibility-btn"]?.command).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["font-size-input"]?.command).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["timer-toggle-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["manage-flashcards-btn"]).toBeUndefined();
    expect(RIBBON_BUTTON_INFO["create-flashcard-btn"]).toBeUndefined();
  });
});

describe("toggle and split controls", () => {
  it("exposes aria-pressed on every strip toggle", () => {
    const host = ribbon();
    for (const id of TOGGLE_IDS) {
      const btn = host.querySelector<HTMLButtonElement>(`#${id}`);
      expect(btn, id).not.toBeNull();
      expect(btn!.hasAttribute("aria-pressed"), id).toBe(true);
    }
  });

  it("builds highlight / shading / font-color as main + arrow splits", () => {
    const host = ribbon();
    for (const { main, arrow, data } of SPLIT_CONTROLS) {
      const control = host.querySelector(`.ribbon-color-control[data-control="${data}"]`);
      expect(control, data).not.toBeNull();
      expect(control!.querySelector(`#${main}`)).not.toBeNull();
      const arrowBtn = control!.querySelector<HTMLButtonElement>(`#${arrow}`)!;
      expect(arrowBtn.getAttribute("aria-haspopup")).toBe("true");
      expect(arrowBtn.getAttribute("aria-expanded")).toBe("false");
      expect(arrowBtn.classList.contains("ribbon-color-arrow")).toBe(true);
    }
  });

  it("pairs the font-size field with a picker arrow and step buttons", () => {
    const host = ribbon();
    const control = host.querySelector('.ribbon-color-control[data-control="fontsize"]')!;
    expect(control.querySelector("#font-size-input")).not.toBeNull();
    expect(control.querySelector("#font-size-picker-btn")?.getAttribute("aria-haspopup")).toBe("true");
    expect(host.querySelector("#font-size-up-btn")).not.toBeNull();
    expect(host.querySelector("#font-size-down-btn")).not.toBeNull();
  });

  it("marks Doc and Card menus as expandable dropdowns", () => {
    const host = ribbon();
    for (const id of ["doc-menu-btn", "card-menu-btn"]) {
      const btn = host.querySelector(`#${id}`)!;
      expect(btn.getAttribute("aria-haspopup")).toBe("true");
      expect(btn.getAttribute("aria-expanded")).toBe("false");
    }
  });
});

describe("Doc / Card / Table popup inventories", () => {
  const engineSource = readFileSync(resolve(import.meta.dirname, "../src/editor/index.ts"), "utf8");

  function expectWired(commandId: string): void {
    expect(engineSource, commandId).toMatch(new RegExp(`commandId:\\s*'${commandId}'`));
    expect(engineSource, commandId).toMatch(new RegExp(`runRibbon\\('${commandId}'\\)`));
    expect(COMMAND_SET.has(commandId), `${commandId} is not a RibbonCommandId`).toBe(true);
  }

  it("wires every Doc menu commandId through openDocMenu", () => {
    expect(engineSource).toContain("openDocMenu(docMenuBtn");
    for (const [section, ids] of Object.entries(DOC_MENU)) {
      expect(engineSource).toContain(`title: '${section}'`);
      for (const id of ids) expectWired(id);
    }
  });

  it("wires every Card menu commandId through openDocMenu", () => {
    expect(engineSource).toContain("openDocMenu(cardMenuBtn");
    for (const [section, ids] of Object.entries(CARD_MENU)) {
      expect(engineSource).toContain(`title: '${section}'`);
      for (const id of ids) expectWired(id);
    }
  });

  it("wires every Table menu commandId (Insert menu / removed strip button)", () => {
    expect(engineSource).toContain("openDocMenu(tableMenuBtn");
    for (const id of TABLE_MENU) expectWired(id);
  });

  it("keeps popup command sets inside RIBBON_GROUPS taxonomy", () => {
    const grouped = new Set(RIBBON_GROUPS.flatMap((g) => g.commands));
    for (const id of [
      ...Object.values(DOC_MENU).flat(),
      ...Object.values(CARD_MENU).flat(),
      ...TABLE_MENU,
    ]) {
      expect(grouped.has(id as RibbonCommandId), id).toBe(true);
    }
  });
});

describe("status bar companions", () => {
  it("keeps word-count and zoom controls outside #ribbon", () => {
    const host = ribbon();
    const status = host.querySelector("#status-bar")!;
    expect(status).not.toBeNull();
    expect(status.closest("#ribbon")).toBeNull();
    for (const id of ["word-count-btn", "zoom-out-btn", "zoom-in-btn", "zoom-reset-btn"]) {
      expect(status.querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(host.querySelector("#nav-pane-pull-tab")).not.toBeNull();
    expect(host.querySelector("#doc-name-chip")).not.toBeNull();
    expect(host.querySelector("#timer-panel")).toBeNull();
  });

  it("routes word-count and zoom through the engine source", () => {
    const engineSource = readFileSync(resolve(import.meta.dirname, "../src/editor/index.ts"), "utf8");
    expect(engineSource).toMatch(/wordCountBtn\.addEventListener\('click',\s*\(\)\s*=>\s*runRibbon\('wordCountSelection'\)/);
    expect(engineSource).toMatch(/zoomOutBtn\.addEventListener\('click',\s*\(\)\s*=>\s*zoomActiveBy\(-10\)/);
    expect(engineSource).toMatch(/zoomInBtn\.addEventListener\('click',\s*\(\)\s*=>\s*zoomActiveBy\(10\)/);
    expect(engineSource).toMatch(/zoomResetBtn\.addEventListener\('click',\s*\(\)\s*=>\s*zoomActiveReset\(\)/);
  });
});

describe("menu bar reaches every ribbon group", () => {
  it("places every RIBBON_GROUPS title under exactly one category", () => {
    const placed = MENU_BAR_CATEGORIES.flatMap((c) => c.groupTitles);
    expect([...placed, ...HIDDEN_GROUP_TITLES].sort()).toEqual(RIBBON_GROUPS.map((g) => g.title).sort());
  });

  it("keeps View as the only Read-aloud host and Plugins as the only plugin host", () => {
    const read = MENU_BAR_CATEGORIES.filter((c) => c.includesReadAloud).map((c) => c.title);
    const plugins = MENU_BAR_CATEGORIES.filter((c) => c.includesPluginCommands).map((c) => c.title);
    expect(read).toEqual(["View"]);
    expect(plugins).toEqual(["Plugins"]);
  });
});

describe("strip click wiring in the engine", () => {
  const engineSource = readFileSync(resolve(import.meta.dirname, "../src/editor/index.ts"), "utf8");

  it("binds the common strip buttons to runRibbon / runRibbonCommandById", () => {
    const wired: Array<[string, string]> = [
      ["speechMarkBtn", "markActiveAsSpeech"],
      ["speechSendCursorBtn", "sendToSpeechAtCursor"],
      ["speechSendEndBtn", "sendToSpeechAtEnd"],
      ["qcAddBtn", "addQuickCard"],
      ["readModeBtn", "toggleReadMode"],
      ["readerViewBtn", "toggleReaderView"],
      ["plainPasteToggleBtn", "pasteAsText"],
      ["askAiBtn", "aiAskAboutSelection"],
      ["addNoteBtn", "addNoteToSelection"],
    ];
    for (const [btn, cmd] of wired) {
      expect(
        engineSource,
        `${btn} → ${cmd}`,
      ).toMatch(new RegExp(`${btn}[\\s\\S]{0,120}?(?:runRibbon|runRibbonCommandById)\\('${cmd}'\\)`));
    }
  });

  it("binds numbering toggles and font-size steppers to their commands", () => {
    expect(engineSource).toContain("toggleNumberRole");
    expect(engineSource).toContain("toggleSubRole");
    expect(engineSource).toContain("toggleNumRestart");
    expect(engineSource).toMatch(/\[numRoleBtn,\s*'toggleNumberRole'\]/);
    expect(engineSource).toMatch(/\[numSubRoleBtn,\s*'toggleSubRole'\]/);
    expect(engineSource).toMatch(/\[numRestartBtn,\s*'toggleNumRestart'\]/);
    expect(engineSource).toMatch(/btn\.addEventListener\('click',\s*\(\)\s*=>\s*runRibbon\(cmd\)\)/);
    // Steppers call adjustFontSize(+1/-1) directly (same effect as the
    // adjustFontSizeUp/Down ribbon commands used by the menu bar).
    expect(engineSource).toMatch(/\[fontSizeUpBtn,\s*1\]/);
    expect(engineSource).toMatch(/\[fontSizeDownBtn,\s*-1\]/);
    expect(engineSource).toMatch(/adjustFontSize\(delta,\s*effectivePtForNode\)/);
    expect(engineSource).toMatch(/fontSizePickerBtn\.addEventListener\('click'[\s\S]*?openFontSizePicker/);
  });

  it("keeps file / speech / quick-card openers on dedicated flows", () => {
    // Open / New stay wired when those buttons exist; the File menu still
    // runs them when the strip omits the File group.
    expect(engineSource).toMatch(/if \(openBtn\)/);
    expect(engineSource).toMatch(/openBtn\.addEventListener\('click'[\s\S]*?runOpenFlow/);
    expect(engineSource).toMatch(/if \(newBtn\)/);
    expect(engineSource).toMatch(/newBtn\.addEventListener\('click'[\s\S]*?onNewDocClicked/);
    expect(engineSource).toMatch(/if \(exportBtn\)/);
    expect(engineSource).toMatch(/speechNewBtn\.addEventListener\('click'[\s\S]*?newSpeechDocument/);
    expect(engineSource).toMatch(/qcSearchBtn\?\.addEventListener\('click'[\s\S]*?openQuickCardSearch/);
    expect(engineSource).toMatch(/qcManageBtn\?\.addEventListener\('click'[\s\S]*?quickCardsManageUI\.open/);
    expect(engineSource).toMatch(/referenceBtn\.addEventListener\('click'[\s\S]*?openReference/);
    expect(engineSource).toMatch(/settingsBtn\.addEventListener\('click'/);
    // Timer and flashcard commands stay wired when those buttons exist, and
    // the menu bar still runs them when the strip omits the buttons.
    expect(engineSource).toMatch(/if \(timerToggleBtn\)/);
    expect(engineSource).toMatch(/if \(createFlashcardBtn\)/);
    expect(engineSource).toMatch(/if \(manageFlashcardsBtn\)/);
  });
});
