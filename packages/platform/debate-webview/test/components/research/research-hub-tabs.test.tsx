/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

import { HubSectionNav, splitIntoRows } from "../../../src/components/hubs/HubSectionNav";
import { RESEARCH_SECTIONS } from "../../../src/components/research/ResearchPanels";

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = container = null;
});

async function render(rows?: number, onChange: (id: string) => void = () => {}) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <HubSectionNav
        sections={RESEARCH_SECTIONS}
        active={RESEARCH_SECTIONS[0].id}
        onChange={onChange}
        label="Research sections"
        rows={rows}
      />,
    ),
  );
  return container;
}

const labels = (el: Element) => Array.from(el.querySelectorAll('[role="tab"]')).map((tab) => tab.textContent);

describe("splitIntoRows", () => {
  it("splits in order with earlier rows taking the extra item", () => {
    expect(splitIntoRows([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 2)).toEqual([
      [1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11],
    ]);
    expect(splitIntoRows([1, 2, 3], 1)).toEqual([[1, 2, 3]]);
    expect(splitIntoRows([1, 2], 5)).toEqual([[1], [2]]);
    expect(splitIntoRows([], 2)).toEqual([]);
  });
});

describe("HubSectionNav rows", () => {
  it("keeps the single scrolling row by default", async () => {
    const el = await render();
    expect(el.querySelectorAll("[data-tab-row]")).toHaveLength(0);
    expect(el.querySelector('[role="tablist"]')?.className).toContain("overflow-x-auto");
    expect(el.querySelectorAll('[role="tab"]')).toHaveLength(RESEARCH_SECTIONS.length);
  });

  it("lays the research tabs out as 6 + 6 in the existing order, with counts", async () => {
    expect(RESEARCH_SECTIONS).toHaveLength(12);
    const el = await render(2);
    const rows = Array.from(el.querySelectorAll("[data-tab-row]"));
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.querySelectorAll('[role="tab"]').length)).toEqual([6, 6]);
    expect(rows.every((row) => row.className.includes("flex-wrap"))).toBe(true);
    expect(el.querySelector('[role="tablist"]')?.className).not.toContain("overflow-x-auto");
    expect(labels(el)).toEqual(RESEARCH_SECTIONS.map((s) => `${s.label}${s.panels.length}`));
    expect(labels(rows[0])[5]).toBe("Scoring1");
    expect(labels(rows[1])[0]).toBe("References1");
    expect(labels(rows[1])[1]).toBe("Progress1");
  });

  it("keeps active styling and roving tabindex", async () => {
    const el = await render(2);
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'));
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(tabs.map((_, i) => String(i === 0)));
    expect(tabs[0].className).toContain("bg-primary");
    expect(tabs.map((tab) => tab.tabIndex)).toEqual(tabs.map((_, i) => (i === 0 ? 0 : -1)));
  });

  it("moves between tabs with arrow keys across the row break, wrapping at the ends", async () => {
    const picked: string[] = [];
    const el = await render(2, (id) => picked.push(id));
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'));
    const press = async (index: number, key: string) =>
      act(async () => {
        tabs[index].dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    await press(5, "ArrowRight");
    await press(0, "ArrowLeft");
    await press(4, "End");
    await press(8, "Home");
    expect(picked).toEqual([
      RESEARCH_SECTIONS[6].id,
      RESEARCH_SECTIONS[11].id,
      RESEARCH_SECTIONS[11].id,
      RESEARCH_SECTIONS[0].id,
    ]);
  });
});

describe("HubSectionNav grouped", () => {
  it("renders SiteFooter-style columns: uppercase headings and stacked links per group", async () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <HubSectionNav sections={RESEARCH_SECTIONS} active="coverage" onChange={() => {}} label="Research sections" grouped />,
      ),
    );
    const tablist = container.querySelector('[role="tablist"]')!;
    expect(tablist.className).toContain("grid");
    expect(tablist.className).toContain("lg:grid-flow-col");
    const groups = Array.from(container.querySelectorAll("[data-tab-group]"));
    expect(groups.map((g) => g.getAttribute("data-tab-group"))).toEqual([...new Set(RESEARCH_SECTIONS.map((s) => s.group))]);
    for (const group of groups) {
      const heading = group.querySelector("h2");
      expect(heading?.textContent).toBe(group.getAttribute("data-tab-group"));
      expect(heading?.className).toContain("uppercase");
      expect(heading?.className).toContain("tracking-wider");
      expect(group.querySelector("ul")?.className).toContain("flex-col");
    }
    expect(groups.flatMap((g) => labels(g))).toEqual(RESEARCH_SECTIONS.map((s) => `${s.label}${s.panels.length}`));
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(RESEARCH_SECTIONS.length);
    const active = container.querySelector('[role="tab"][aria-selected="true"]')!;
    expect(active.className).toContain("text-foreground");
    expect(active.className).not.toContain("rounded-full");
  });
});
