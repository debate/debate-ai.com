// @vitest-environment jsdom
/**
 * @fileoverview The library search bar's behaviour: the 2-second debounce
 * before a typed search reaches the parent, clearing, suggested phrases that
 * run immediately and narrow as you type, and which optional controls appear.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, type ComponentProps } from "react";

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => createElement("img", { alt: "", ...props }) }));

const { VideoSearchBar } = await import("../src/components/videos/search/VideoSearchBar");
const { mount, flush, click, type } = await import("./helpers/mount");

type Props = ComponentProps<typeof VideoSearchBar>;

function baseProps(over: Partial<Props> = {}): Props {
  return {
    searchTerm: "",
    isSearchFocused: false,
    showThumbnails: true,
    onSearchChange: vi.fn(),
    onSearchFocus: vi.fn(),
    onSearchBlur: vi.fn(),
    onClearSearch: vi.fn(),
    onToggleThumbnails: vi.fn(),
    showFavoritesOnly: false,
    onToggleFavoritesOnly: vi.fn(),
    ...over,
  };
}

const input = () => document.querySelector("input")!;
const phrases = () => Array.from(document.querySelectorAll('[role="option"]')).map((li) => li.textContent);
const focus = () => flush(() => input().focus());

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("VideoSearchBar search input", () => {
  it("reports a typed search only after 2 seconds without typing", async () => {
    const props = baseProps();
    await mount(createElement(VideoSearchBar, props));

    await type(input(), "kritik");
    await flush(() => vi.advanceTimersByTimeAsync(1999));
    expect(props.onSearchChange).not.toHaveBeenCalled();

    await type(input(), "kritik of");
    await flush(() => vi.advanceTimersByTimeAsync(1999));
    expect(props.onSearchChange).not.toHaveBeenCalled();

    await flush(() => vi.advanceTimersByTimeAsync(1));
    expect(props.onSearchChange).toHaveBeenCalledTimes(1);
    expect(props.onSearchChange).toHaveBeenCalledWith("kritik of");
  });

  it("does not report when the text matches what the parent already has", async () => {
    const props = baseProps({ searchTerm: "ndt" });
    await mount(createElement(VideoSearchBar, props));
    expect(input().value).toBe("ndt");
    await flush(() => vi.advanceTimersByTimeAsync(5000));
    expect(props.onSearchChange).not.toHaveBeenCalled();
  });

  it("follows the parent when it clears or replaces the term", async () => {
    const props = baseProps({ searchTerm: "ndt" });
    const mounted = await mount(createElement(VideoSearchBar, props));
    await mounted.rerender(createElement(VideoSearchBar, { ...props, searchTerm: "" }));
    expect(input().value).toBe("");
    await mounted.rerender(createElement(VideoSearchBar, { ...props, searchTerm: "toc" }));
    expect(input().value).toBe("toc");
    await flush(() => vi.advanceTimersByTimeAsync(5000));
    expect(props.onSearchChange).not.toHaveBeenCalled();
  });

  it("shows a clear button only when there is text, and clearing empties the box and tells the parent", async () => {
    const props = baseProps();
    await mount(createElement(VideoSearchBar, props));
    expect(document.querySelector("button svg.lucide-x")).toBeNull();

    await type(input(), "abc");
    const clear = document.querySelector("button svg.lucide-x")!.closest("button")!;
    await click(clear);
    expect(input().value).toBe("");
    expect(props.onClearSearch).toHaveBeenCalledTimes(1);
    expect(document.querySelector("button svg.lucide-x")).toBeNull();
  });

  it("forwards focus and blur to the parent", async () => {
    const props = baseProps();
    await mount(createElement(VideoSearchBar, props));
    await focus();
    expect(props.onSearchFocus).toHaveBeenCalledTimes(1);
    await flush(() => input().blur());
    expect(props.onSearchBlur).toHaveBeenCalledTimes(1);
  });
});

describe("VideoSearchBar suggested phrases", () => {
  const suggestedPhrases = ["Kritik of capitalism", "Kritik of security", "Topicality"];

  it("opens on focus, runs a picked phrase at once and closes", async () => {
    const props = baseProps({ suggestedPhrases });
    await mount(createElement(VideoSearchBar, props));
    expect(phrases()).toEqual([]);

    await focus();
    expect(phrases()).toEqual(suggestedPhrases);
    expect(input().getAttribute("aria-expanded")).toBe("true");

    await click(document.querySelectorAll('[role="option"] button')[2]);
    expect(props.onSearchChange).toHaveBeenCalledWith("Topicality");
    expect(input().value).toBe("Topicality");
    expect(phrases()).toEqual([]);
  });

  it("narrows to phrases containing what was typed, hiding an exact match", async () => {
    await mount(createElement(VideoSearchBar, baseProps({ suggestedPhrases })));
    await focus();
    await type(input(), "KRITIK");
    expect(phrases()).toEqual(["Kritik of capitalism", "Kritik of security"]);

    await type(input(), "topicality");
    expect(phrases()).toEqual([]);
    expect(input().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape and on blur, and reopens on click", async () => {
    await mount(createElement(VideoSearchBar, baseProps({ suggestedPhrases })));
    await focus();
    await flush(() => input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(phrases()).toEqual([]);

    await click(input());
    expect(phrases().length).toBe(3);
    await flush(() => input().blur());
    expect(phrases()).toEqual([]);
  });

  it("offers nothing when no phrases were given", async () => {
    await mount(createElement(VideoSearchBar, baseProps()));
    await focus();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it("keeps the picker open on mousedown so blur cannot close it before the click lands", async () => {
    await mount(createElement(VideoSearchBar, baseProps({ suggestedPhrases })));
    await focus();
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await flush(() => document.querySelector('[role="option"] button')!.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("VideoSearchBar optional parts", () => {
  it("shows the total badge, including zero, and omits it when unknown", async () => {
    const mounted = await mount(createElement(VideoSearchBar, baseProps({ totalVideos: 0 })));
    expect(mounted.container.textContent).toContain("0");
    await mounted.rerender(createElement(VideoSearchBar, baseProps({ totalVideos: 1234 })));
    expect(mounted.container.textContent).toContain("1234");
    await mounted.rerender(createElement(VideoSearchBar, baseProps()));
    expect(mounted.container.textContent).not.toContain("1234");
  });

  it("renders the elements the host injects, in stacked layout too", async () => {
    const mounted = await mount(
      createElement(VideoSearchBar, baseProps({ stacked: true, afterSearchElement: createElement("em", { id: "after" }, "after"), extraButtons: createElement("b", { id: "extra" }, "extra") })),
    );
    expect(mounted.container.querySelector("#after")).not.toBeNull();
    expect(mounted.container.querySelector("#extra")).not.toBeNull();
    expect(mounted.container.firstElementChild!.className).toContain("flex-col");
    expect(mounted.container.firstElementChild!.className).not.toContain("sm:flex-row");
  });

  it("lays out in a row on wide screens when not stacked", async () => {
    const mounted = await mount(createElement(VideoSearchBar, baseProps()));
    expect(mounted.container.firstElementChild!.className).toContain("sm:flex-row");
  });

  it("does not render a grid/row layout switch on the icon button row", async () => {
    const mounted = await mount(createElement(VideoSearchBar, baseProps()));
    expect(mounted.container.querySelector("svg.lucide-layout-grid")).toBeNull();
    expect(mounted.container.querySelector("svg.lucide-rows-3")).toBeNull();
    expect(mounted.container.textContent).not.toContain("Switch to grid view");
    expect(mounted.container.textContent).not.toContain("Switch to row view");
  });

  it("draws the glow only while the input is focused", async () => {
    const mounted = await mount(createElement(VideoSearchBar, baseProps()));
    const plain = mounted.container.innerHTML.length;
    await mounted.rerender(createElement(VideoSearchBar, baseProps({ isSearchFocused: true })));
    expect(mounted.container.innerHTML.length).toBeGreaterThan(plain);
  });
});
