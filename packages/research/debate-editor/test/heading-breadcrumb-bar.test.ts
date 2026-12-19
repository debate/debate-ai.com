import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema } from "../src/schema/index";
import { HeadingBreadcrumbBar } from "../src/editor/heading-breadcrumb-bar";

function buildDoc() {
  return schema.node("doc", null, [
    schema.node("pocket", { id: "p1" }, schema.text("Case")),
    schema.node("hat", { id: "h1" }, schema.text("Advantage")),
    schema.node("block", null),
    schema.node("paragraph", null, schema.text("body")),
  ]);
}

Element.prototype.scrollIntoView ??= function scrollIntoView() {};

describe("HeadingBreadcrumbBar", () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    for (const fn of cleanup.splice(0)) fn();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  function setup() {
    const el = document.createElement("div");
    const scroller = document.createElement("div");
    const place = document.createElement("div");
    scroller.appendChild(place);
    document.body.append(el, scroller);
    const view = new EditorView(place, { state: EditorState.create({ doc: buildDoc() }) });
    cleanup.push(() => view.destroy());
    const bar = new HeadingBreadcrumbBar(el, scroller);
    cleanup.push(() => bar.destroy());
    return { el, scroller, view, bar };
  }

  const blockPos = () => {
    const doc = buildDoc();
    let pos = 0;
    doc.forEach((n, off) => {
      if (n.type.name === "block") pos = off + 1;
    });
    return pos;
  };

  it("renders nothing before a view is attached", () => {
    const { el, bar } = setup();
    bar.update(buildDoc());
    expect(el.children).toHaveLength(0);
  });

  it("shows the ancestor chain at the top of the scroller and jumps on click", () => {
    const { el, view, bar } = setup();
    const posAtCoords = vi.fn(() => ({ pos: blockPos(), inside: -1, affinity: 0 as const }));
    view.posAtCoords = posAtCoords;
    bar.attach(view);
    expect(el.hidden).toBe(false);
    const segments = [...el.querySelectorAll<HTMLButtonElement>(".pmd-breadcrumb-segment")];
    expect(segments.map((s) => s.textContent)).toEqual(["Case", "Advantage", "Block"]);
    expect(segments[0]!.title).toBe("Jump to this Pocket");
    expect(el.querySelectorAll(".pmd-breadcrumb-sep")).toHaveLength(2);

    const focus = vi.spyOn(view, "focus").mockImplementation(() => {});
    const dispatch = vi.spyOn(view, "dispatch");
    segments[0]!.click();
    expect(focus).toHaveBeenCalled();
    expect(view.state.selection.from).toBe(1);

    segments[2]!.click();
    expect(dispatch.mock.calls.length).toBe(3);
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it("scrolls to a heading whose element exists in the view", () => {
    const { el, view, bar } = setup();
    view.posAtCoords = () => ({ pos: blockPos(), inside: -1, affinity: 0 as const });
    const target = document.createElement("div");
    target.setAttribute("data-id", "p1");
    view.dom.appendChild(target);
    vi.spyOn(view, "focus").mockImplementation(() => {});
    bar.attach(view);
    const dispatch = vi.spyOn(view, "dispatch");
    el.querySelector<HTMLButtonElement>(".pmd-breadcrumb-segment")!.click();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("keeps the last render when no probe hits, and hides when disabled and re-shows when enabled", () => {
    const { el, view, bar } = setup();
    view.posAtCoords = () => null;
    bar.attach(view);
    expect(el.children).toHaveLength(0);

    view.posAtCoords = () => ({ pos: blockPos(), inside: -1, affinity: 0 as const });
    bar.update(buildDoc());
    expect(el.children.length).toBeGreaterThan(0);

    bar.setEnabled(true);
    bar.setEnabled(false);
    expect(el.hidden).toBe(true);
    expect(el.children).toHaveLength(0);
    bar.update(buildDoc());
    expect(el.children).toHaveLength(0);
    bar.setEnabled(true);
    expect(el.hidden).toBe(false);
    expect(el.querySelectorAll(".pmd-breadcrumb-segment").length).toBe(3);
  });

  it("falls back to the first successful probe offset and an unknown type label", () => {
    const { el, view, bar } = setup();
    let n = 0;
    view.posAtCoords = () => (n++ < 2 ? null : { pos: 1, inside: -1, affinity: 0 as const });
    bar.attach(view);
    expect(el.querySelectorAll(".pmd-breadcrumb-segment")).toHaveLength(1);
  });

  it("refreshes on a scroll, once per animation frame, and stops after destroy", () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => frames.push(cb));
    const cancel = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const { el, scroller, view, bar } = setup();
    view.posAtCoords = () => ({ pos: blockPos(), inside: -1, affinity: 0 as const });
    bar.attach(view);
    el.replaceChildren();
    scroller.dispatchEvent(new Event("scroll"));
    scroller.dispatchEvent(new Event("scroll"));
    expect(frames).toHaveLength(1);
    frames[0]!();
    expect(el.querySelectorAll(".pmd-breadcrumb-segment").length).toBeGreaterThan(0);
    scroller.dispatchEvent(new Event("scroll"));
    bar.destroy();
    expect(cancel).toHaveBeenCalled();
    bar.destroy();
  });

  it("labels an empty heading by its type", () => {
    const el = document.createElement("div");
    const scroller = document.createElement("div");
    const place = document.createElement("div");
    scroller.appendChild(place);
    document.body.append(el, scroller);
    const doc = schema.node("doc", null, [schema.node("pocket", null), schema.node("paragraph", null, schema.text("x"))]);
    const view = new EditorView(place, { state: EditorState.create({ doc }) });
    view.posAtCoords = () => ({ pos: 3, inside: -1, affinity: 0 as const });
    const bar = new HeadingBreadcrumbBar(el, scroller);
    bar.attach(view);
    expect(el.querySelector(".pmd-breadcrumb-segment")!.textContent).toBe("Pocket");
    bar.destroy();
    view.destroy();
  });
});
