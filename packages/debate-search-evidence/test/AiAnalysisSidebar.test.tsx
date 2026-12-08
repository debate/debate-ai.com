// @vitest-environment jsdom
/**
 * @fileoverview `AiAnalysisSidebar` (wrapper around `CardActionsSidebar`):
 * MDX-reader Actions (Navigation, Ask AI, Edit, Marks, Voice, References,
 * Info, Flow chart), prompt editing, generate wiring, and LLM opens.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

vi.mock("../src/ui/primitives/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  DropdownMenuTrigger: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  DropdownMenuContent: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  DropdownMenuItem: ({ children, onClick, onSelect }: { children?: ReactNode; onClick?: () => void; onSelect?: () => void }) =>
    createElement("button", { type: "button", onClick: onClick ?? onSelect }, children),
}));

vi.mock("@debate-ai/timer", () => ({
  playUISoundEffect: vi.fn(),
}));

import { AiAnalysisSidebar } from "../src/components/card-viewer/AiAnalysisSidebar";
import { CardActionsSidebar } from "../src/components/card-viewer/CardActionsSidebar";
import { buttonByText, click, mount } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

type Props = Parameters<typeof AiAnalysisSidebar>[0];
type Result = NonNullable<Props["selectedResult"]>;

const result: Result = {
  id: 1,
  category: "DA",
  researchField: "Energy",
  argBlock: "Warming",
  summary: "Warming is bad",
  cite_short: "Smith 24",
  cite: "Smith 2024, Prof",
  readCount: 1,
  highlightLength: 10,
  textLength: 100,
  word_count: 20,
  html: "<p>Cut <b>text</b> here</p>",
  tag: "Warming causes extinction",
  year: "2024",
  page: "3",
};

let view: Mounted;
let writeText: ReturnType<typeof vi.fn>;
let open: ReturnType<typeof vi.fn>;

function render(patch: Partial<Props> = {}) {
  const props: Props = {
    selectedResult: result,
    customPrompt: "Explain this",
    setCustomPrompt: vi.fn(),
    aiResult: "",
    generating: false,
    handleGenerate: vi.fn(),
    handleCopy: vi.fn(),
    ...patch,
  };
  return mount(createElement(AiAnalysisSidebar, props)).then((v) => {
    view = v;
    return props;
  });
}

beforeEach(() => {
  writeText = vi.fn();
  open = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("open", open);
});
afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
});

describe("AiAnalysisSidebar", () => {
  it("shows the prompt, remounts Edit (CardCopyMenu), and wires Flow chart", async () => {
    const props = await render();
    expect(view.container.querySelector("textarea")!.value).toBe("Explain this");
    expect(view.container.querySelector('[data-testid="card-actions-edit"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="card-actions-sidebar"]')).not.toBeNull();
    await click(buttonByText("Flow chart", view.container)!);
    expect(props.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it("reports prompt edits", async () => {
    const props = await render();
    const area = view.container.querySelector("textarea")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    const { flush } = await import("./helpers/mount");
    await flush(() => {
      setter.call(area, "New prompt");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(props.setCustomPrompt).toHaveBeenCalledWith("New prompt");
  });

  it("disables actions without a selected card or while generating", async () => {
    await render({ selectedResult: null });
    for (const label of ["Ask AI", "Edit", "Flow chart"]) {
      expect(buttonByText(label, view.container)!.disabled).toBe(true);
    }
    await view.unmount();
    await render({ generating: true });
    expect(buttonByText("Analyzing...", view.container)!.disabled).toBe(true);
    expect(buttonByText("Flow chart", view.container)).toBeUndefined();
  });

  it("renders the AI result only when there is one", async () => {
    await render();
    expect(view.container.querySelector(".prose")).toBeNull();
    await view.unmount();
    await render({ aiResult: "The analysis" });
    expect(view.container.querySelector(".prose")!.textContent).toContain("The analysis");
  });

  it("renders card analysis Markdown as HTML headings and lists", async () => {
    const analysis = [
      "## Claim",
      "Western hegemony is ending.",
      "",
      "## Support score",
      "7 / 10",
      "",
      "## Flaws",
      "- Overclaims the tag",
      "- Missing internal link",
      "",
      "## Extensions",
      "- Draw out multipolarity impacts",
    ].join("\n");
    await render({ aiResult: analysis });
    const prose = view.container.querySelector(".prose")!;
    expect(prose.querySelector("h2")?.textContent).toBe("Claim");
    expect(prose.querySelectorAll("ul li").length).toBeGreaterThanOrEqual(3);
    expect(prose.textContent).toContain("7 / 10");
    expect(prose.querySelector("pre")).toBeNull();
  });

  it("calls both close and collapse from the header button", async () => {
    const onClose = vi.fn();
    const onCollapse = vi.fn();
    await render({ onClose, onCollapse });
    const header = view.container.querySelector("h3")!.parentElement!.querySelector("button")!;
    await click(header);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("tolerates a header click with no callbacks", async () => {
    await render();
    await click(view.container.querySelector("h3")!.parentElement!.querySelector("button")!);
    expect(view.container.textContent).toContain("Actions");
  });

  it.each([
    ["Perplexity", "https://www.perplexity.ai/?q="],
    ["ChatGPT", "https://chat.openai.com/?q="],
    ["Claude", "https://claude.ai/new?q="],
    ["Gemini", "https://gemini.google.com/?q="],
    ["qwksearch.com", "https://qwksearch.com/?q="],
  ])("opens %s with the prompt and plain-text evidence, and copies it", async (label, base) => {
    await render();
    await click(buttonByText(label, view.container)!);
    const full = "Explain this\n\nWarming causes extinction\nSmith 2024, Prof\nWarming is bad\n\nCut text here";
    expect(writeText).toHaveBeenCalledWith(full);
    expect(open).toHaveBeenCalledWith(`${base}${encodeURIComponent(full)}`, "_blank");
  });

  it("handles a card with empty html", async () => {
    await render({ selectedResult: { ...result, html: "" } });
    await click(buttonByText("Claude", view.container)!);
    expect(writeText).toHaveBeenCalledWith("Explain this\n\nWarming causes extinction\nSmith 2024, Prof\nWarming is bad\n\n");
  });

  it("lists the eight MDX-reader action tools", async () => {
    await render();
    const tools = view.container.querySelector('[data-testid="card-action-tools"]')!;
    expect(tools.querySelector('[data-testid="card-actions-navigation"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-ask-ai"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-edit"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-marks"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-voice"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-references"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-info"]')).not.toBeNull();
    expect(tools.querySelector('[data-testid="card-actions-flow-chart"]')).not.toBeNull();
    expect(tools.textContent).toMatch(/Ask AI/);
    expect(tools.textContent).toMatch(/Edit/);
    expect(tools.textContent).toMatch(/Marks/);
    expect(tools.textContent).toMatch(/Voice/);
    expect(tools.textContent).toMatch(/References/);
    expect(tools.textContent).toMatch(/Info/);
    expect(tools.textContent).toMatch(/Flow chart/);
  });
});

describe("CardActionsSidebar navigation", () => {
  it("selects previous and next results", async () => {
    const selectResult = vi.fn();
    const a = { ...result, id: 1, tag: "A" };
    const b = { ...result, id: 2, tag: "B" };
    const c = { ...result, id: 3, tag: "C" };
    view = await mount(
      createElement(CardActionsSidebar, {
        selectedResult: b,
        viewMode: "read",
        setViewMode: vi.fn(),
        articleUrl: null,
        onArticleUrlChange: vi.fn(),
        customPrompt: "",
        setCustomPrompt: vi.fn(),
        aiResult: "",
        generating: false,
        handleGenerate: vi.fn(),
        searchResults: [a, b, c],
        selectedIndex: 1,
        selectResult,
      }),
    );
    await click(buttonByText("Previous", view.container)!);
    expect(selectResult).toHaveBeenCalledWith(a, 0);
    await click(buttonByText("Next", view.container)!);
    expect(selectResult).toHaveBeenCalledWith(c, 2);
  });
});
