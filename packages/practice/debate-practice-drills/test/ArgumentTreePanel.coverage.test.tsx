// @vitest-environment jsdom
/**
 * @fileoverview Filter, preset, selection and tagging-dialog behaviour of
 * `ArgumentTreePanel` that the main render test leaves untouched: each filter
 * control narrowing the outline (and persisting per round), applying and
 * saving presets with their validation errors, row/section selection, the
 * tag dialog's suggestion and select fields, cross-tab refresh, and the
 * not-the-selected-round / storage-unavailable fallbacks.
 */
import { createElement } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useFlowStore } from "@debate-ai/round/src/state/store";
import { getArgumentTreeFilterSelection, saveArgumentTreeFilterSelection } from "../src/state/argumentTreeFilters";
import { ArgumentTreePanel } from "../src/panels/ArgumentTreePanel";
import { row, sampleFlow, selectFlow } from "./helpers/flow";
import {
  allByText,
  bodyText,
  button,
  change,
  cleanup,
  click,
  flush,
  installDomShims,
  keyDown,
  mount,
  selectOption,
  type Mounted,
} from "./helpers/panel-dom";

vi.mock("@debate-ai/round/src/round/user-settings-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchUserSettings: async () => null,
  saveOutlineFilterPresetOp: async () => {},
}));
vi.mock("@debate-ai/research-evidence/src/account-sync/bulk-storage", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setBulkItem: vi.fn(),
}));

installDomShims();

let view: Mounted;

function taggedFlow(id = 7) {
  const flow = sampleFlow(id);
  flow.children = [
    row(["Advantage 1: Warming", "", "", ""], { isHeading: true }),
    row(["Warming causes extinction", "Turn: growth solves", "", ""], {
      argumentType: "contention",
      authorId: "dana",
      evidenceStatus: "cited",
    }),
    row(["", "Disad: spending link", "Non-unique", "Extend the link"], {
      authorId: "sam",
      evidenceStatus: "contested",
    }),
    row(["Solvency: plan works", "", "", ""]),
  ];
  return flow;
}

async function open() {
  view = mount(createElement(ArgumentTreePanel));
  await flush();
  click(button("Generate outline", view.container));
  await flush();
}

const root = () => view.container;
const rowCount = () => root().querySelectorAll('input[type="checkbox"]').length;
const trigger = (id: string) => root().querySelector(`#${id}`) as HTMLElement;
const pick = async (id: string, label: string) => {
  selectOption(trigger(id), label);
  await flush();
};
const savedFilter = () => getArgumentTreeFilterSelection("7")?.filter;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("argumentTreeViewMode", "outline");
  selectFlow(taggedFlow());
});

afterEach(() => {
  cleanup();
  selectFlow(null);
  vi.restoreAllMocks();
});

describe("ArgumentTreePanel filters", () => {
  it("narrows the outline with each control and persists the choice per round", async () => {
    await open();
    expect(rowCount()).toBe(3);

    await pick("kind-7", "Headings only");
    expect(rowCount()).toBe(0);
    expect(bodyText()).toContain("Advantage 1: Warming");
    expect(savedFilter()).toMatchObject({ kind: "heading" });
    await pick("kind-7", "All");
    expect(savedFilter()?.kind).toBeUndefined();

    await pick("kind-7", "Arguments only");
    expect(bodyText()).not.toContain("Heading");
    await pick("kind-7", "All");

    await pick("side-7", "N");
    expect(savedFilter()).toMatchObject({ sideKey: "N" });
    expect(rowCount()).toBe(1);
    expect(bodyText()).toContain("Disad: spending link");
    expect(bodyText()).not.toContain("Warming causes extinction");
    await pick("side-7", "Any side");
    expect(rowCount()).toBe(3);

    await pick("speech-7", "1AC");
    expect(savedFilter()).toMatchObject({ speech: "1AC" });
    expect(bodyText()).toContain("Warming causes extinction");
    await pick("speech-7", "Any speech");

    await pick("argument-type-7", "contention");
    expect(savedFilter()).toMatchObject({ argumentType: "contention" });
    expect(rowCount()).toBe(1);
    await pick("argument-type-7", "Any type");

    await pick("contributor-7", "sam");
    expect(savedFilter()).toMatchObject({ authorId: "sam" });
    expect(bodyText()).toContain("Disad: spending link");
    expect(bodyText()).not.toContain("Warming causes extinction");
    await pick("contributor-7", "Any contributor");

    await pick("evidence-status-7", "contested");
    expect(savedFilter()).toMatchObject({ evidenceStatus: "contested" });
    expect(rowCount()).toBe(1);
    await pick("evidence-status-7", "Any status");
    expect(rowCount()).toBe(3);

    const unanswered = root().querySelector('button[role="switch"]') as HTMLElement;
    click(unanswered);
    await flush();
    expect(savedFilter()).toMatchObject({ onlyUnanswered: true });
    expect(bodyText()).not.toContain("Disad: spending link");
  });

  it("shows an empty-filter message and disables the download when nothing matches", async () => {
    await open();
    await pick("argument-type-7", "contention");
    await pick("evidence-status-7", "contested");
    expect(bodyText()).toContain("No rows match the current filter.");
    expect(button("Download outline", root()).disabled).toBe(true);
  });

  it("clears a stale row selection when a filter changes", async () => {
    await open();
    const boxes = root().querySelectorAll('input[type="checkbox"]');
    click(boxes[0]);
    expect(bodyText()).toContain("1 selected");
    await pick("side-7", "N");
    expect(bodyText()).not.toContain("1 selected");
  });
});

describe("ArgumentTreePanel filter presets", () => {
  async function savePreset(name: string) {
    change(root().querySelector('input[placeholder="Preset name"]')!, name);
    click(button("Save preset", root()));
    await flush();
  }

  it("rejects a blank name, then a duplicate, with an inline message", async () => {
    await open();
    await savePreset("   ");
    expect(bodyText()).toContain("Enter a name for this preset.");

    await savePreset("Contested");
    expect(bodyText()).not.toContain("Enter a name for this preset.");
    expect((root().querySelector('input[placeholder="Preset name"]') as HTMLInputElement).value).toBe("");

    await savePreset("contested");
    expect(bodyText()).toContain('A preset named "contested" already exists');
    expect(JSON.parse(localStorage.getItem("outline-filter-presets")!)).toHaveLength(1);
  });

  it("applies a saved preset from the round dropdown, replacing the current filter", async () => {
    await open();
    await pick("evidence-status-7", "contested");
    await savePreset("Contested only");
    await pick("evidence-status-7", "Any status");
    await pick("side-7", "A");
    expect(savedFilter()).toEqual({ sideKey: "A" });

    await pick("preset-apply-7", "Contested only");
    expect(savedFilter()).toEqual({ evidenceStatus: "contested" });
    expect(rowCount()).toBe(1);
    expect(bodyText()).toContain("Disad: spending link");
  });

  it("ignores choosing the dropdown's placeholder entry", async () => {
    await open();
    await pick("side-7", "A");
    await pick("preset-apply-7", "Apply a saved preset…");
    expect(savedFilter()).toEqual({ sideKey: "A" });
  });

  it("jumps to the origin round from the global list, and stays inert for a preset without one", async () => {
    localStorage.setItem(
      "outline-filter-presets",
      JSON.stringify([
        { name: "Origin", filter: { sideKey: "N" }, roundId: "7" },
        { name: "Old", filter: { sideKey: "A" } },
      ]),
    );
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await open();

    const old = button("Old", root());
    expect(old.disabled).toBe(true);
    expect(old.title).toContain("from a round's own");
    click(old);
    await flush();
    expect(scroll).not.toHaveBeenCalled();
    expect(savedFilter()).toBeUndefined();

    const origin = button("Origin", root());
    expect(origin.title).toBe('Apply "Origin" and jump to Round 7');
    click(origin);
    await flush();
    expect(savedFilter()).toEqual({ sideKey: "N" });
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
  });
});

describe("ArgumentTreePanel row selection", () => {
  it("selects and deselects every argument row at once", async () => {
    await open();
    click(button("Select all", root()));
    expect(bodyText()).toContain("3 selected");
    click(button("Deselect all", root()));
    expect(bodyText()).not.toContain("3 selected");
  });

  it("toggles a row on and off, and clears the selection", async () => {
    await open();
    const first = root().querySelector('input[type="checkbox"]') as HTMLInputElement;
    click(first);
    expect(first.checked).toBe(true);
    click(first);
    expect(bodyText()).not.toContain("1 selected");
    click(first);
    expect(bodyText()).toContain("1 selected");
    click(button("Clear selection", root()));
    expect(bodyText()).not.toContain("1 selected");
  });

  it("selects a heading's section, folding it into the existing selection", async () => {
    await open();
    click(button("Select section", root()));
    expect(bodyText()).toContain("3 selected");
    expect(button("Deselect section", root())).toBeTruthy();
    click(button("Deselect section", root()));
    expect(bodyText()).not.toContain("3 selected");
  });

  it("only offers tagging for the round selected in the workspace", async () => {
    await open();
    act(() => selectFlow(taggedFlow(99)));
    await flush();
    expect(allByText("Select all", "button", root())).toHaveLength(0);
    const boxes = [...root().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes.every((box) => box.disabled)).toBe(true);
    const tag = button("Tag… (contention · cited · dana)", root());
    expect(tag.disabled).toBe(true);
    expect(tag.title).toContain("Select this round's flow");
    click(tag);
    expect(bodyText()).not.toContain("Tag Argument");
  });
});

describe("ArgumentTreePanel tag dialog", () => {
  it("prefills the row's tags and offers the inferred type as a suggestion", async () => {
    await open();
    click(button("Tag… (contested · sam)", root()));
    await flush();
    expect(bodyText()).toContain("Tag Argument");
    const suggestion = allByText("— use it", "button")[0];
    expect(suggestion.textContent).toContain("Suggested: link");
    click(suggestion);
    expect(document.querySelector("#tag-argument-type")?.textContent).toBe("link");
    expect(allByText("— use it", "button")).toHaveLength(0);
    click(button("Save", document.body));
    await flush();
    expect(useFlowStore.getState().flows[0].children[2].argumentType).toBe("link");
    expect(useFlowStore.getState().flows[0].children[2].authorId).toBe("sam");
  });

  it("saves argument type and evidence status chosen in the dialog, then reflects them in the outline", async () => {
    await open();
    click(button("Tag…", root()));
    await flush();
    selectOption(document.querySelector("#tag-argument-type")!, "impact");
    await flush();
    selectOption(document.querySelector("#tag-evidence-status")!, "unverified");
    await flush();
    click(button("Save", document.body));
    await flush();

    const saved = useFlowStore.getState().flows[0].children[3];
    expect(saved.argumentType).toBe("impact");
    expect(saved.evidenceStatus).toBe("unverified");
    expect(bodyText()).toContain("Tag… (impact");
    expect(bodyText()).not.toContain("Tag Argument");
  });

  it("clears a field by choosing None, including across a bulk selection", async () => {
    await open();
    const boxes = root().querySelectorAll('input[type="checkbox"]');
    click(boxes[0]);
    click(boxes[1]);
    click(button("Tag selected…", root()));
    await flush();
    expect(bodyText()).toContain("Applies to every selected row.");
    expect(allByText("— use it", "button")).toHaveLength(0);
    selectOption(document.querySelector("#tag-evidence-status")!, "cited");
    await flush();
    selectOption(document.querySelector("#tag-evidence-status")!, "None");
    await flush();
    selectOption(document.querySelector("#tag-argument-type")!, "turn");
    await flush();
    selectOption(document.querySelector("#tag-argument-type")!, "None");
    await flush();
    click(button("Save", document.body));
    await flush();
    const children = useFlowStore.getState().flows[0].children;
    expect(children[1].argumentType).toBeUndefined();
    expect(children[1].evidenceStatus).toBeUndefined();
    expect(children[2].evidenceStatus).toBeUndefined();
  });

  it("closes without saving on Escape", async () => {
    await open();
    click(button("Tag…", root()));
    await flush();
    expect(bodyText()).toContain("Tag Argument");
    keyDown(document.querySelector('[role="dialog"]')!, "Escape");
    await flush();
    expect(bodyText()).not.toContain("Tag Argument");
  });

  it("does nothing when saving with no flow selected", async () => {
    await open();
    click(button("Tag…", root()));
    await flush();
    act(() => selectFlow(null));
    await flush();
    click(button("Save", document.body));
    await flush();
    expect(useFlowStore.getState().flows).toEqual([]);
  });
});

describe("ArgumentTreePanel storage and lifecycle", () => {
  it("refreshes from another tab's outline and filter writes, ignoring unrelated keys", async () => {
    await open();
    expect(bodyText()).toContain("Round 7");

    localStorage.setItem(
      "argumentTrees",
      JSON.stringify([]),
    );
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(bodyText()).toContain("Round 7");

    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "argumentTrees" }));
    });
    expect(bodyText()).toContain("No argument outlines yet.");
  });

  it("picks up a round filter saved in another tab", async () => {
    await open();
    expect(rowCount()).toBe(3);
    saveArgumentTreeFilterSelection({ roundId: "7", filter: { sideKey: "N" } });
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "argumentTreeFilters" }));
    });
    expect(rowCount()).toBe(1);
    expect(bodyText()).toContain("Disad: spending link");
  });

  it("starts in the default view when stored view mode is unreadable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    view = mount(createElement(ArgumentTreePanel));
    await flush();
    expect(bodyText()).toContain("Outline Filters and Argument Tree");
    expect(bodyText()).toContain("No argument outlines yet.");
  });

  it("still switches views when the choice cannot be stored", async () => {
    await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const unchecked = [...root().querySelectorAll('[role="radio"]')].find(
      (el) => el.getAttribute("aria-checked") === "false",
    ) as HTMLElement;
    click(unchecked);
    await flush();
    expect(root().querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
  });

  it("disables generating, and says why, without a selected flow", async () => {
    selectFlow(null);
    view = mount(createElement(ArgumentTreePanel));
    await flush();
    expect(button("Generate outline", root()).disabled).toBe(true);
    expect(bodyText()).toContain("Select a round's flow in the round workspace");
  });

  it("deletes a single saved outline without 's' in the confirmation and clears its filter", async () => {
    await open();
    await pick("side-7", "N");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    click(button("Delete all saved outlines", root()));
    await flush();
    expect(confirm).toHaveBeenCalledWith("Delete all 1 saved outline? This can't be undone.");
    expect(getArgumentTreeFilterSelection("7")).toBeUndefined();
  });
});
