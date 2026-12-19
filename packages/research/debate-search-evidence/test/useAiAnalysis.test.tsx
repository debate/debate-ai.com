// @vitest-environment jsdom
/**
 * @fileoverview `useAiAnalysis`: selecting a card only preloads a saved
 * analysis (never generating), Generate runs a metered analysis, results are
 * memoized per card and prompt, stale responses from an earlier selection are
 * dropped, and errors/empty cards surface a message. Network helpers are
 * fakes; the card-content builder and default prompt are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, createElement } from "react";

const api = vi.hoisted(() => ({ request: vi.fn(), fetchSaved: vi.fn() }));
vi.mock("../src/lib/card-ai-analysis", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/card-ai-analysis")>()),
  requestCardAiAnalysis: api.request,
  fetchSavedCardAiAnalysis: api.fetchSaved,
}));

import { useAiAnalysis } from "../src/hooks/useAiAnalysis";
import { FIND_FLAWS_AND_EXTENSIONS_PROMPT } from "../src/lib/card-ai-analysis";
import type { SearchResult } from "../src/types";
import { createRoot } from "react-dom/client";

type Props = { card: SearchResult | null; options?: Parameters<typeof useAiAnalysis>[1] };
let counter = 0;
const card = (over: Partial<SearchResult> = {}): SearchResult =>
  ({
    tag: `Tag ${++counter}`,
    cite: "Smith 20",
    summary: "summary text",
    html: `<p>Body ${counter}</p>`,
    ...over,
  }) as unknown as SearchResult;

const cleanups: Array<() => void> = [];
async function renderHook(initial: Props) {
  const result = { current: undefined as unknown as ReturnType<typeof useAiAnalysis> };
  function Probe({ p }: { p: Props }) {
    result.current = useAiAnalysis(p.card, p.options);
    return null;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(Probe, { p: initial })));
  cleanups.push(() => act(() => root.unmount()) as unknown as void);
  return {
    result,
    rerender: (p: Props) => act(async () => root.render(createElement(Probe, { p }))),
  };
}

beforeEach(() => {
  api.request.mockReset().mockResolvedValue({ result: "Analysis!" });
  api.fetchSaved.mockReset().mockResolvedValue(null);
});
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

describe("useAiAnalysis", () => {
  it("starts with the default prompt and no result", async () => {
    const h = await renderHook({ card: null });
    expect(h.result.current).toMatchObject({ customPrompt: FIND_FLAWS_AND_EXTENSIONS_PROMPT, aiResult: "", generating: false });
    expect(api.fetchSaved).not.toHaveBeenCalled();
  });

  it("preloads a saved analysis on selection without generating", async () => {
    api.fetchSaved.mockResolvedValue("Saved analysis");
    const c = card();
    const h = await renderHook({ card: c });
    expect(api.fetchSaved).toHaveBeenCalledWith(expect.objectContaining({ prompt: FIND_FLAWS_AND_EXTENSIONS_PROMPT }));
    expect(h.result.current.aiResult).toBe("Saved analysis");
    expect(api.request).not.toHaveBeenCalled();
  });

  it("leaves the result blank when nothing is saved or the lookup fails", async () => {
    const h = await renderHook({ card: card() });
    expect(h.result.current.aiResult).toBe("");
    api.fetchSaved.mockRejectedValue(new Error("down"));
    await h.rerender({ card: card() });
    expect(h.result.current.aiResult).toBe("");
  });

  it("does not look anything up for a card with no text", async () => {
    const h = await renderHook({ card: card({ tag: "", cite: "", html: "", summary: "" }) });
    expect(api.fetchSaved).not.toHaveBeenCalled();
    expect(h.result.current.aiResult).toBe("");
  });

  it("generates on demand with the edited prompt, then memoizes it for the session", async () => {
    const c = card();
    const h = await renderHook({ card: c });
    await act(async () => h.result.current.setCustomPrompt("Be brief"));
    await act(async () => h.result.current.handleGenerate());
    expect(api.request).toHaveBeenCalledWith(expect.objectContaining({ prompt: "Be brief", tag: c.tag }));
    expect(h.result.current).toMatchObject({ aiResult: "Analysis!", generating: false });

    api.request.mockClear();
    await act(async () => h.result.current.handleGenerate());
    expect(api.request).not.toHaveBeenCalled();
    expect(h.result.current.aiResult).toBe("Analysis!");

    api.fetchSaved.mockClear();
    await h.rerender({ card: card() });
    await h.rerender({ card: c });
    expect(api.fetchSaved).toHaveBeenCalledTimes(1);
  });

  it("shows 'Analyzing...' while a request is pending", async () => {
    let finish!: (v: { result: string }) => void;
    api.request.mockReturnValue(new Promise((r) => (finish = r)));
    const h = await renderHook({ card: card() });
    let pending!: Promise<void>;
    await act(async () => {
      pending = h.result.current.handleGenerate();
    });
    expect(h.result.current).toMatchObject({ aiResult: "Analyzing...", generating: true });
    await act(async () => {
      finish({ result: "Done" });
      await pending;
    });
    expect(h.result.current).toMatchObject({ aiResult: "Done", generating: false });
  });

  it("reports errors with their message or a generic one", async () => {
    const h = await renderHook({ card: card() });
    api.request.mockRejectedValueOnce(new Error("Daily limit reached"));
    await act(async () => h.result.current.handleGenerate());
    expect(h.result.current.aiResult).toBe("Daily limit reached");
    await h.rerender({ card: card() });
    api.request.mockRejectedValueOnce("nope");
    await act(async () => h.result.current.handleGenerate());
    expect(h.result.current).toMatchObject({ aiResult: "AI analysis failed.", generating: false });
  });

  it("explains a card with no text and clears when there is no card", async () => {
    const empty = card({ tag: "", cite: "", html: "", summary: "" });
    const h = await renderHook({ card: empty });
    await act(async () => h.result.current.handleGenerate());
    expect(h.result.current.aiResult).toBe("This card has no text to analyze.");
    expect(api.request).not.toHaveBeenCalled();
    await h.rerender({ card: null });
    await act(async () => h.result.current.handleGenerate());
    expect(h.result.current).toMatchObject({ aiResult: "", generating: false });
  });

  it("drops a response that arrives after another card was selected", async () => {
    let finish!: (v: { result: string }) => void;
    api.request.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const first = card();
    const h = await renderHook({ card: first });
    let pending!: Promise<void>;
    await act(async () => {
      pending = h.result.current.handleGenerate();
    });
    await h.rerender({ card: card() });
    await act(async () => {
      finish({ result: "Stale" });
      await pending;
    });
    expect(h.result.current.aiResult).toBe("");
    expect(h.result.current.generating).toBe(false);
  });

  it("auto-generates on selection when asked to", async () => {
    const h = await renderHook({ card: card(), options: { autoGenerate: true } });
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(h.result.current.aiResult).toBe("Analysis!");
  });

  it("does nothing on selection when auto-loading is off", async () => {
    const h = await renderHook({ card: card(), options: { autoLoadSaved: false } });
    expect(api.fetchSaved).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
    expect(h.result.current.aiResult).toBe("");
  });

  it("copies the prompt and the card's tag, cite and summary", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const c = card({ tag: "My tag", cite: "Doe 21", summary: "Sum" });
    const h = await renderHook({ card: c });
    await act(async () => h.result.current.setCustomPrompt("PROMPT"));
    h.result.current.handleCopy();
    expect(writeText).toHaveBeenCalledWith("PROMPT\n\nMy tag\nDoe 21\nSum");

    const none = await renderHook({ card: null });
    writeText.mockClear();
    none.result.current.handleCopy();
    expect(writeText).not.toHaveBeenCalled();
  });
});
