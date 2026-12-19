import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { Node as PMNode } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema, newHeadingId } from "../src/schema/index";
import { NavigationPanel } from "../src/editor/nav-panel";
import { settings } from "../src/editor/settings";

const h = (type: string, text: string): PMNode =>
  schema.nodes[type]!.create({ id: newHeadingId() }, schema.text(text));
const card = (tag: string, body: string): PMNode =>
  schema.nodes["card"]!.createChecked(null, [
    h("tag", tag),
    schema.nodes["card_body"]!.create(null, schema.text(body)),
  ]);

function makeView(children: PMNode[]): EditorView {
  const doc = schema.nodes["doc"]!.create(null, children);
  const container = document.createElement("div");
  document.body.appendChild(container);
  return new EditorView(container, { state: EditorState.create({ doc }) });
}

const DOC = (): PMNode[] => [
  h("pocket", "1AC"),
  h("hat", "Inherency"),
  h("block", "Warming Advantage"),
  card("Warming causes extinction", "Sea levels rise"),
  h("block", "Economy Advantage"),
  card("Decline causes war", "Trade collapses"),
  h("hat", "Solvency"),
  h("block", "Warming — Extensions"),
  card("They don’t solve", "No carbon tax"),
];

function rootOf(panel: NavigationPanel): HTMLElement {
  return (panel as unknown as { root: HTMLElement }).root;
}

function search(panel: NavigationPanel, q: string): HTMLInputElement {
  const input = rootOf(panel).querySelector<HTMLInputElement>(".pmd-nav-search-input")!;
  input.value = q;
  input.dispatchEvent(new Event("input"));
  const p = panel as unknown as { flushSearchRender(): void; renderForSearch(): void };
  p.flushSearchRender();
  p.renderForSearch();
  return input;
}

function rows(panel: NavigationPanel): string[] {
  return [...rootOf(panel).querySelectorAll(".pmd-nav-list .pmd-nav-item")].map((li) => {
    const level = /pmd-nav-level-(\d)/.exec(li.className)![1];
    return `${level}:${li.querySelector(".pmd-nav-label")!.textContent}`;
  });
}

function hits(panel: NavigationPanel): string[] {
  return [...rootOf(panel).querySelectorAll(".pmd-nav-search-hit .pmd-nav-label")].map(
    (el) => el.textContent ?? "",
  );
}

let view: EditorView;
let panel: NavigationPanel;

function open(): void {
  view = makeView(DOC());
  panel = new NavigationPanel(document.createElement("div"));
  panel.attach(view);
  panel.setSearchMode(true);
}

beforeEach(() => {
  // jsdom has no layout; jump-to-heading scrolls the editor target.
  Element.prototype.scrollIntoView ??= function scrollIntoView() {};
  settings.set("navMaxLevel", 3);
  settings.set("navSearchLevel", 0);
  settings.set("navSearchHideNonMatches", true);
  settings.set("navSearchContent", false);
});
afterEach(() => {
  panel.destroy();
  view.destroy();
});

describe("nav pane search", () => {
  it("keeps the level buttons and outline — an empty query changes nothing", () => {
    open();
    const header = rootOf(panel).querySelector("header")!;
    expect(header.querySelector(".pmd-nav-level-group")).not.toBeNull();
    expect(header.querySelector(".pmd-nav-search-btn")).not.toBeNull();
    expect(header.querySelector(".pmd-nav-search-input")).not.toBeNull();
    expect(rows(panel)).toEqual([
      "1:1AC",
      "2:Inherency",
      "3:Warming Advantage",
      "3:Economy Advantage",
      "2:Solvency",
      "3:Warming — Extensions",
    ]);
  });

  it("hide non-matches: the outline narrows to matches plus their ancestors", () => {
    open();
    search(panel, "warming");
    expect(rows(panel)).toEqual([
      "1:1AC",
      "2:Inherency",
      "3:Warming Advantage",
      "4:Warming causes extinction",
      "2:Solvency",
      "3:Warming — Extensions",
    ]);
    expect(hits(panel)).toEqual([
      "Warming Advantage",
      "Warming causes extinction",
      "Warming — Extensions",
    ]);
    expect(rootOf(panel).querySelector(".pmd-nav-search-hit mark")!.textContent).toBe("Warming");
    expect(rootOf(panel).querySelector(".pmd-nav-search-status")!.textContent).toBe("3 matches");
  });

  it("with hide non-matches off, the whole outline stays and matches are highlighted", () => {
    settings.set("navSearchHideNonMatches", false);
    open();
    search(panel, "economy");
    expect(rows(panel)).toEqual([
      "1:1AC",
      "2:Inherency",
      "3:Warming Advantage",
      "3:Economy Advantage",
      "2:Solvency",
      "3:Warming — Extensions",
    ]);
    expect(hits(panel)).toEqual(["Economy Advantage"]);
  });

  it("the level dropdown limits the search to one level", () => {
    settings.set("navSearchLevel", 3);
    open();
    search(panel, "warming");
    expect(hits(panel)).toEqual(["Warming Advantage", "Warming — Extensions"]);
    settings.set("navSearchLevel", 4);
    expect(hits(panel)).toEqual(["Warming causes extinction"]);
    const select = rootOf(panel).querySelector<HTMLSelectElement>(".pmd-nav-search-level")!;
    expect(select.value).toBe("4");
    select.value = "2";
    select.dispatchEvent(new Event("change"));
    expect(settings.get("navSearchLevel")).toBe(2);
    expect(hits(panel)).toEqual([]);
  });

  it("search content credits the nearest heading at the searched level", () => {
    settings.set("navSearchLevel", 3);
    settings.set("navSearchContent", true);
    open();
    search(panel, "carbon");
    expect(hits(panel)).toEqual(["Warming — Extensions"]);
    expect(rootOf(panel).querySelector(".pmd-nav-search-content-hit")).not.toBeNull();
    settings.set("navSearchContent", false);
    expect(hits(panel)).toEqual([]);
  });

  it("matches every kind of dash against a hyphen, both ways", () => {
    open();
    search(panel, "warming - ext");
    expect(hits(panel)).toEqual(["Warming — Extensions"]);
    expect(rootOf(panel).querySelector(".pmd-nav-search-match")!.textContent).toBe("Warming — Ext");
    search(panel, "warming – ext");
    expect(hits(panel)).toEqual(["Warming — Extensions"]);
  });

  it("Enter jumps to the highlighted match; ArrowDown moves the highlight", () => {
    open();
    const input = search(panel, "advantage");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(view.state.selection.$from.parent.textContent).toBe("Economy Advantage");
  });
});
