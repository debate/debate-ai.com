// @vitest-environment jsdom
/**
 * @fileoverview `ArgumentMapChart` interaction details: keyboard focus on a
 * claim mark, the hover tooltip, opening scrolled to the root when the chart
 * is wider than its panel, long labels truncated per view, and the export
 * buttons' failure messages (no size, non-Error rejections, per-format hint).
 */
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ArgumentTreeNode } from "@debate-ai/round/src/flow/argument-tree";
import { ARGUMENT_MAP_VIEW_MODES, buildArgumentMap, type ArgumentMapViewMode } from "../src/flow/argument-map";
import ArgumentMapChart from "../src/panels/argument-map/ArgumentMapChart";
import { click, mount, type Mounted } from "./helpers/mount";

const exporters = vi.hoisted(() => ({
  size: vi.fn(),
  raster: vi.fn(),
  pdf: vi.fn(),
  download: vi.fn(),
}));

vi.mock("../src/panels/argument-map/export-png", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/panels/argument-map/export-png")>();
  exporters.size.mockImplementation(actual.argumentMapPngSize);
  exporters.raster.mockImplementation(actual.rasterizeSvgToPng);
  return { ...actual, argumentMapPngSize: exporters.size, rasterizeSvgToPng: exporters.raster };
});
vi.mock("../src/panels/argument-map/export-pdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/panels/argument-map/export-pdf")>();
  exporters.pdf.mockImplementation(actual.argumentMapToPdf);
  return { ...actual, argumentMapToPdf: exporters.pdf };
});
vi.mock("../src/panels/argument-map/export-svg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/panels/argument-map/export-svg")>();
  exporters.download.mockImplementation(actual.downloadSvgFile);
  return { ...actual, downloadSvgFile: exporters.download };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LONG = "A very long claim that certainly exceeds the label limit of every single map view in this chart";

function claim(id: number, content: string, entries: [string, string][]): ArgumentTreeNode {
  return {
    id: `row-${id}`,
    rowIndex: id,
    isHeading: false,
    content,
    originSpeech: entries[0][0],
    lastSpeech: entries[entries.length - 1][0],
    sideKey: entries[0][0].replace(/^\d*/, "")[0] ?? null,
    isUnanswered: false,
    entries: entries.map(([speech, text]) => ({ speech, content: text })),
    children: [],
  };
}

const TREE: ArgumentTreeNode[] = [
  claim(0, "Plan boosts GDP", [
    ["1AC", "Plan boosts GDP"],
    ["1NC", "No link"],
  ]),
  claim(1, "Politics DA", [["1NC", "Politics DA"]]),
];

const root = buildArgumentMap(TREE, "Round r1");

let mounted: Mounted | null = null;

async function render(mode: ArgumentMapViewMode, opts: { root?: typeof root; focusId?: string; onFocus?: (id: string) => void } = {}) {
  mounted = await mount(
    <ArgumentMapChart
      root={opts.root ?? root}
      mode={mode}
      focusId={opts.focusId ?? "root"}
      onFocus={opts.onFocus ?? (() => {})}
    />,
  );
  return mounted.container;
}

const mark = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll("svg [role=button]")).find((m) => m.getAttribute("aria-label") === label) as Element;

const exportButton = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

async function fire(target: Element, event: Event) {
  await act(async () => {
    target.dispatchEvent(event);
  });
}

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  exporters.size.mockClear();
  exporters.raster.mockClear();
  exporters.pdf.mockClear();
  exporters.download.mockClear();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
});

describe("ArgumentMapChart keyboard and hover", () => {
  it("focuses a claim on Enter or Space but not other keys", async () => {
    const focused: string[] = [];
    const container = await render("tree", { onFocus: (id) => focused.push(id) });
    const gdp = mark(container, "Plan boosts GDP");
    await fire(gdp, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await fire(gdp, new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    await fire(gdp, new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    await fire(gdp, new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(focused).toEqual(["row-0", "row-0"]);
  });

  it("shows the full claim and its speech while hovering, and hides it on leave", async () => {
    const container = await render("sunburst");
    const gdp = mark(container, "Plan boosts GDP");
    expect(container.querySelector("[role=tooltip]")).toBeNull();

    await fire(gdp, new MouseEvent("mouseover", { bubbles: true, clientX: 40, clientY: 30, relatedTarget: document.body }));
    const tooltip = container.querySelector("[role=tooltip]") as HTMLElement;
    expect(tooltip.textContent).toContain("Plan boosts GDP");
    expect(tooltip.textContent).toContain("1AC");
    expect(tooltip.style.top).toBe("44px");

    await fire(gdp, new MouseEvent("mousemove", { bubbles: true, clientX: 60, clientY: 50 }));
    expect((container.querySelector("[role=tooltip]") as HTMLElement).style.top).toBe("64px");

    await fire(gdp, new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    expect(container.querySelector("[role=tooltip]")).toBeNull();
  });

  it("hides the tooltip when the pointer leaves the whole chart", async () => {
    const container = await render("tree");
    const gdp = mark(container, "Plan boosts GDP");
    await fire(gdp, new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    expect(container.querySelector("[role=tooltip]")).not.toBeNull();
    await fire(container.firstElementChild as Element, new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    expect(container.querySelector("[role=tooltip]")).toBeNull();
  });

  it("dims claims outside the focused claim's path in the sunburst", async () => {
    const container = await render("sunburst", { focusId: "row-1" });
    const outside = mark(container, "Plan boosts GDP");
    const onPath = mark(container, "Politics DA");
    expect(outside.getAttribute("fill-opacity")).toBe("0.55");
    expect(onPath.getAttribute("fill-opacity")).toBe("1");
  });
});

describe("ArgumentMapChart scrolling", () => {
  it("opens a chart wider than its panel scrolled to centre the root", async () => {
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 1000 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 400 });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const rect = this.hasAttribute("data-map-root")
        ? { left: 300, width: 50 }
        : this.className.toString().includes("overflow-auto")
          ? { left: 0, width: 400 }
          : { left: 0, width: 0 };
      return { ...rect, top: 0, right: 0, bottom: 0, height: 0, x: rect.left, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const container = await render("tree");
    const scroller = container.querySelector(".overflow-auto") as HTMLElement;
    expect(scroller.scrollLeft).toBe(300 + 25 - 200);
  });

  it("leaves a chart that fits where it is", async () => {
    const container = await render("tree");
    expect((container.querySelector(".overflow-auto") as HTMLElement).scrollLeft).toBe(0);
  });
});

describe("ArgumentMapChart long labels", () => {
  const longRoot = buildArgumentMap(
    [claim(0, LONG, [["1AC", LONG]]), claim(1, `${LONG} (neg)`, [["1NC", `${LONG} (neg)`]])],
    LONG,
  );

  for (const mode of ["mindmap", "bubble", "sankey"] as const) {
    it(`truncates long claims with an ellipsis in ${mode} view`, async () => {
      const container = await render(mode, { root: longRoot });
      const texts = Array.from(container.querySelectorAll("svg text")).map((t) => t.textContent ?? "");
      expect(texts.some((t) => t.endsWith("…"))).toBe(true);
      expect(texts.every((t) => t.length <= 40)).toBe(true);
      expect(mark(container, LONG)).toBeTruthy();
    });
  }

  it("draws every view for each mode without throwing on a childless round", async () => {
    const empty = buildArgumentMap([], "Empty round");
    for (const { value } of ARGUMENT_MAP_VIEW_MODES) {
      const container = await render(value, { root: empty });
      expect(container.querySelectorAll(".overflow-auto > svg")).toHaveLength(1);
      await mounted?.unmount();
      mounted = null;
    }
  });
});

describe("ArgumentMapChart export failures", () => {
  it("says there is nothing to export yet for PNG and PDF, but still saves an SVG", async () => {
    const container = await render("tree");
    exporters.size.mockReturnValueOnce(null);
    await click(exportButton(container, "Download PNG"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("This map view has no size to export yet.");
    expect(exporters.raster).not.toHaveBeenCalled();

    exporters.size.mockReturnValueOnce(null);
    await click(exportButton(container, "Download PDF"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("This map view has no size to export yet.");
    expect(exporters.pdf).not.toHaveBeenCalled();

    exporters.size.mockReturnValueOnce(null);
    exporters.download.mockImplementationOnce(() => {});
    await click(exportButton(container, "Download SVG"));
    expect(exporters.download).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("names the format when a non-Error is thrown, and suggests SVG for PNG and PDF only", async () => {
    const container = await render("tree");
    exporters.download.mockImplementationOnce(() => {
      throw "disk full";
    });
    await click(exportButton(container, "Download SVG"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("SVG export failed.");

    exporters.raster.mockRejectedValueOnce("canvas tainted");
    await click(exportButton(container, "Download PNG"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("PNG export failed. Try Download SVG instead.");

    exporters.pdf.mockRejectedValueOnce(new Error("Out of memory"));
    await click(exportButton(container, "Download PDF"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("Out of memory. Try Download SVG instead.");

    exporters.pdf.mockRejectedValueOnce(undefined);
    await click(exportButton(container, "Download PDF"));
    expect(container.querySelector("[role=alert]")?.textContent).toBe("PDF export failed. Try Download SVG instead.");
    expect(exportButton(container, "Download PDF").disabled).toBe(false);
  });
});
