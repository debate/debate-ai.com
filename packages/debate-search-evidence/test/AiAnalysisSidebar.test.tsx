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

vi.mock("../src/components/card-viewer/CardStarRating", () => ({
  CardStarRating: ({ cardId }: { cardId: number }) =>
    createElement("div", { "data-testid": "card-actions-stars", "data-card-id": String(cardId) }),
}));

import { playUISoundEffect } from "@debate-ai/timer";
import { AiAnalysisSidebar } from "../src/components/card-viewer/AiAnalysisSidebar";
import { CardActionsSidebar } from "../src/components/card-viewer/CardActionsSidebar";
import { buttonByText, click, flush, mount } from "./helpers/mount";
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

type SidebarProps = Parameters<typeof CardActionsSidebar>[0];

function mountActions(patch: Partial<SidebarProps> = {}) {
  const props: SidebarProps = {
    selectedResult: result,
    viewMode: "read",
    setViewMode: vi.fn(),
    articleUrl: null,
    onArticleUrlChange: vi.fn(),
    customPrompt: "Explain this",
    setCustomPrompt: vi.fn(),
    aiResult: "",
    generating: false,
    handleGenerate: vi.fn(),
    ...patch,
  };
  return mount(createElement(CardActionsSidebar, props)).then((v) => {
    view = v;
    return props;
  });
}

describe("CardActionsSidebar navigation", () => {
  it("selects previous and next results", async () => {
    const selectResult = vi.fn();
    const a = { ...result, id: 1, tag: "A" };
    const b = { ...result, id: 2, tag: "B" };
    const c = { ...result, id: 3, tag: "C" };
    await mountActions({
      selectedResult: b,
      searchResults: [a, b, c],
      selectedIndex: 1,
      selectResult,
    });
    await click(buttonByText("Previous", view.container)!);
    expect(selectResult).toHaveBeenCalledWith(a, 0);
    await click(buttonByText("Next", view.container)!);
    expect(selectResult).toHaveBeenCalledWith(c, 2);
  });

  it("disables Previous on the first card and Next on the last", async () => {
    const a = { ...result, id: 1, tag: "A" };
    const b = { ...result, id: 2, tag: "B" };
    await mountActions({
      selectedResult: a,
      searchResults: [a, b],
      selectedIndex: 0,
      selectResult: vi.fn(),
    });
    expect(buttonByText("Previous", view.container)!.disabled).toBe(true);
    expect(buttonByText("Next", view.container)!.disabled).toBe(false);
    await view.unmount();
    await mountActions({
      selectedResult: b,
      searchResults: [a, b],
      selectedIndex: 1,
      selectResult: vi.fn(),
    });
    expect(buttonByText("Previous", view.container)!.disabled).toBe(false);
    expect(buttonByText("Next", view.container)!.disabled).toBe(true);
  });
});

describe("CardActionsSidebar Marks, References, Info, Voice", () => {
  it("toggles Marks (Embiggen) via setViewMode and plays the shutter sound", async () => {
    const setViewMode = vi.fn();
    await mountActions({ viewMode: "read", setViewMode });
    const marks = view.container.querySelector('[data-testid="card-actions-marks"]') as HTMLButtonElement;
    expect(marks.getAttribute("aria-checked")).toBe("false");
    await click(marks);
    expect(setViewMode).toHaveBeenCalledWith("highlight");
    expect(playUISoundEffect).toHaveBeenCalledWith("shutter");
    await view.unmount();
    await mountActions({ viewMode: "highlight", setViewMode });
    const on = view.container.querySelector('[data-testid="card-actions-marks"]') as HTMLButtonElement;
    expect(on.getAttribute("aria-checked")).toBe("true");
    await click(on);
    expect(setViewMode).toHaveBeenCalledWith("read");
  });

  it("opens the source URL and toggles Full article when a source exists", async () => {
    const onArticleUrlChange = vi.fn();
    const withSource = {
      ...result,
      sourceUrl: "https://example.com/article/warming",
    };
    await mountActions({
      selectedResult: withSource,
      articleUrl: null,
      onArticleUrlChange,
    });
    const refs = view.container.querySelector('[data-testid="card-actions-references"]')!;
    const link = refs.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://example.com/article/warming");
    expect(buttonByText("Full article", refs)!.disabled).toBe(false);
    await click(buttonByText("Full article", refs)!);
    expect(onArticleUrlChange).toHaveBeenCalledWith("https://example.com/article/warming");
    await view.unmount();
    await mountActions({
      selectedResult: withSource,
      articleUrl: "https://example.com/article/warming",
      onArticleUrlChange,
    });
    await click(buttonByText("Full article", view.container)!);
    expect(onArticleUrlChange).toHaveBeenCalledWith(null);
  });

  it("disables References and Full article when the card has no source URL", async () => {
    await mountActions({ selectedResult: { ...result, sourceUrl: undefined, cite: "No link", html: "<p>x</p>" } });
    const refs = view.container.querySelector('[data-testid="card-actions-references"]')!;
    expect(refs.querySelector("a")).toBeNull();
    expect(buttonByText("References", refs)!.disabled).toBe(true);
    expect(buttonByText("Full article", refs)!.disabled).toBe(true);
  });

  it("opens Info metrics and closes on Escape or outside click", async () => {
    await mountActions();
    const infoRoot = view.container.querySelector('[data-testid="card-actions-info"]')!;
    await click(buttonByText("Info", infoRoot)!);
    expect(view.container.querySelector('[role="dialog"][aria-label="Card metrics"]')).not.toBeNull();
    expect(view.container.textContent).toContain("Card metrics");
    expect(view.container.textContent).toMatch(/Words/);
    expect(view.container.querySelector('[data-testid="card-actions-stars"]')).not.toBeNull();
    await flush(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(view.container.querySelector('[role="dialog"][aria-label="Card metrics"]')).toBeNull();
    await click(buttonByText("Info", infoRoot)!);
    expect(view.container.querySelector('[role="dialog"]')).not.toBeNull();
    await flush(() => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("starts and stops Voice via speechSynthesis", async () => {
    const cancel = vi.fn();
    const speak = vi.fn((_utter: { text: string; onend?: (() => void) | null }) => {
      // Leave utterances pending so reading stays true until Stop.
    });
    class FakeUtterance {
      text: string;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", { speak, cancel });

    await mountActions({
      selectedResult: {
        ...result,
        html: "<p>Intro <u>underlined claim</u> text.</p>",
      },
    });
    const voice = view.container.querySelector('[data-testid="card-actions-voice"]') as HTMLButtonElement;
    expect(voice.getAttribute("aria-pressed")).toBe("false");
    await click(voice);
    expect(voice.getAttribute("aria-pressed")).toBe("true");
    expect(speak).toHaveBeenCalled();
    expect((speak.mock.calls[0]![0] as { text: string }).text).toContain("Smith");
    expect(buttonByText("Stop", view.container)).toBeDefined();
    await click(voice);
    expect(cancel).toHaveBeenCalled();
    expect(voice.getAttribute("aria-pressed")).toBe("false");
  });

  it("stops Voice when the selected card changes", async () => {
    const cancel = vi.fn();
    const speak = vi.fn((utter: { onend?: (() => void) | null }) => {
      // Leave the utterance hanging so reading stays true until abort.
      void utter;
    });
    class FakeUtterance {
      text: string;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", { speak, cancel });

    const props = await mountActions({
      selectedResult: { ...result, id: 10, html: "<p><mark>impact</mark></p>" },
    });
    await click(view.container.querySelector('[data-testid="card-actions-voice"]')!);
    expect(
      (view.container.querySelector('[data-testid="card-actions-voice"]') as HTMLButtonElement).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    await view.rerender(
      createElement(CardActionsSidebar, {
        ...props,
        selectedResult: { ...result, id: 11, html: "<p><mark>other</mark></p>" },
      }),
    );
    expect(
      (view.container.querySelector('[data-testid="card-actions-voice"]') as HTMLButtonElement).getAttribute(
        "aria-pressed",
      ),
    ).toBe("false");
    expect(cancel).toHaveBeenCalled();
  });
});
