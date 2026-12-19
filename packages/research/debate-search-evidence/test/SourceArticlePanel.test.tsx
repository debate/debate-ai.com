// @vitest-environment jsdom
/**
 * @fileoverview `SourceArticlePanel`: loading, ready, error and retry states,
 * citation sanitizing, the highlighter toggle with selection-driven highlights,
 * tap-to-remove, clear, copy (highlights vs full text, blocked clipboard), and
 * the title/hostname fallback. The article fetch, renderer and highlight DOM
 * helpers are stubbed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";

const h = vi.hoisted(() => ({
  fetchArticle: vi.fn(),
  highlightSelection: vi.fn(),
  collectHighlights: vi.fn(),
  removeHighlightAt: vi.fn(),
  clearHighlights: vi.fn(),
}));

vi.mock("../src/lib/source-article", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/source-article")>()),
  fetchSourceArticle: h.fetchArticle,
}));
vi.mock("../src/lib/article-highlight", () => ({
  highlightSelection: h.highlightSelection,
  collectHighlights: h.collectHighlights,
  removeHighlightAt: h.removeHighlightAt,
  clearHighlights: h.clearHighlights,
}));
vi.mock("research-agent-ui", () => ({
  ArticleContent: ({ article, isHighlightMode }: { article: { html?: string; word_count?: number }; isHighlightMode: boolean }) =>
    createElement("div", { id: "article-content", "data-highlight": String(isHighlightMode), "data-words": String(article.word_count) }, article.html),
}));

import { ArticleNotReadableError } from "../src/lib/source-article";
import { SourceArticlePanel } from "../src/components/card-viewer/SourceArticlePanel";
import { click, flush, mount } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

let view: Mounted;
let writeText: ReturnType<typeof vi.fn>;
const text = () => view.container.textContent ?? "";
const byTitle = (title: string | RegExp) =>
  Array.from(view.container.querySelectorAll<HTMLElement>("[title]")).find((el) =>
    typeof title === "string" ? el.title === title : title.test(el.title),
  );

const ARTICLE = {
  html: "<p>Alpha beta gamma</p>",
  cite: 'Smith <b>2024</b><script>alert(1)</script> <a href="https://x.test">src</a>',
  title: "A Real Title",
  word_count: "42",
};

async function render(url = "https://www.example.com/story") {
  const onClose = vi.fn();
  view = await mount(createElement(SourceArticlePanel, { url, onClose }));
  await flush(() => Promise.resolve());
  await flush(() => new Promise((r) => setTimeout(r, 0)));
  return onClose;
}

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockReset());
  h.fetchArticle.mockResolvedValue(ARTICLE);
  h.collectHighlights.mockReturnValue([]);
  h.highlightSelection.mockReturnValue(false);
  h.removeHighlightAt.mockReturnValue(false);
  writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});
afterEach(async () => {
  await view?.unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("SourceArticlePanel loading", () => {
  it("shows the extracting message and the hostname until the article resolves", async () => {
    let resolve!: (a: unknown) => void;
    h.fetchArticle.mockReturnValue(new Promise((r) => (resolve = r)));
    view = await mount(createElement(SourceArticlePanel, { url: "https://www.example.com/story", onClose: vi.fn() }));
    expect(text()).toContain("Extracting the full article with qwksearch…");
    expect(view.container.querySelector("h4")!.textContent).toBe("example.com");
    expect(byTitle("Copy citation and full text")).toBeUndefined();
    await flush(() => resolve(ARTICLE));
    expect(view.container.querySelector("h4")!.textContent).toBe("A Real Title");
  });

  it("falls back to the raw url as title when it cannot be parsed", async () => {
    h.fetchArticle.mockReturnValue(new Promise(() => {}));
    view = await mount(createElement(SourceArticlePanel, { url: "not a url", onClose: vi.fn() }));
    expect(view.container.querySelector("h4")!.textContent).toBe("not a url");
  });

  it("renders the article body with numeric word count and highlighting on", async () => {
    await render();
    const body = view.container.querySelector<HTMLElement>("#article-content")!;
    expect(body.textContent).toBe("<p>Alpha beta gamma</p>");
    expect(body.dataset.highlight).toBe("true");
    expect(body.dataset.words).toBe("42");
    expect(h.fetchArticle).toHaveBeenCalledWith("https://www.example.com/story", expect.any(AbortSignal));
  });

  it("closes and links to the original page", async () => {
    const onClose = await render();
    await click(byTitle("Close article")!);
    expect(onClose).toHaveBeenCalledTimes(1);
    const link = view.container.querySelector<HTMLAnchorElement>('a[href="https://www.example.com/story"]')!;
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
  });
});

describe("SourceArticlePanel errors", () => {
  it("explains an unreadable page and retries", async () => {
    h.fetchArticle.mockRejectedValueOnce(new ArticleNotReadableError("u"));
    await render();
    expect(text()).toContain("couldn't find readable article text");
    expect(text()).toContain("Open page");
    h.fetchArticle.mockResolvedValue(ARTICLE);
    await click(Array.from(view.container.querySelectorAll("button")).find((b) => b.textContent?.includes("Retry"))!);
    await flush(() => new Promise((r) => setTimeout(r, 0)));
    expect(h.fetchArticle).toHaveBeenCalledTimes(2);
    expect(view.container.querySelector("#article-content")).not.toBeNull();
    expect(text()).not.toContain("couldn't find readable");
  });

  it("explains a network failure", async () => {
    h.fetchArticle.mockRejectedValue(new Error("offline"));
    await render();
    expect(text()).toContain("Couldn't reach qwksearch to extract this article.");
    expect(byTitle("Copy citation and full text")).toBeUndefined();
  });

  it("ignores a response that arrives after unmount or url change", async () => {
    let resolveFirst!: (a: unknown) => void;
    h.fetchArticle.mockReturnValueOnce(new Promise((r) => (resolveFirst = r)));
    view = await mount(createElement(SourceArticlePanel, { url: "https://a.test/1", onClose: vi.fn() }));
    h.fetchArticle.mockResolvedValue({ ...ARTICLE, title: "Second" });
    await view.rerender(createElement(SourceArticlePanel, { url: "https://a.test/2", onClose: vi.fn() }));
    await flush(() => new Promise((r) => setTimeout(r, 0)));
    await flush(() => resolveFirst({ ...ARTICLE, title: "First" }));
    expect(view.container.querySelector("h4")!.textContent).toBe("Second");
  });
});

describe("SourceArticlePanel highlighting and copy", () => {
  it("sanitizes the citation before it reaches the clipboard", async () => {
    await render();
    await click(byTitle("Copy citation and full text")!);
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain("Smith 2024");
    expect(copied).not.toContain("alert(1)");
    expect(copied.endsWith("Alpha beta gamma")).toBe(true);
  });

  it("copies the citation and only the highlighted passages once there are some", async () => {
    h.highlightSelection.mockReturnValue(true);
    h.collectHighlights.mockReturnValue(["beta", "gamma"]);
    await render();
    const body = view.container.querySelector<HTMLElement>("#article-content")!.parentElement!;
    await flush(() => body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
    expect(h.highlightSelection).toHaveBeenCalledWith(body);
    await click(byTitle("Copy citation and 2 highlighted passage(s)")!);
    expect(writeText.mock.calls[0][0]).toMatch(/\n\nbeta\n\ngamma$/);
  });

  it("uses the url as the citation when the article has none, and shows a check after copying", async () => {
    h.fetchArticle.mockResolvedValue({ html: "<p>Body</p>" });
    await render();
    await click(byTitle("Copy citation and full text")!);
    expect(writeText.mock.calls[0][0]).toBe("https://www.example.com/story\n\nBody");
    vi.useFakeTimers();
    expect(view.container.querySelector("svg.lucide-check")).not.toBeNull();
  });

  it("stays quiet when the clipboard is blocked", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    await render();
    await click(byTitle("Copy citation and full text")!);
    expect(view.container.querySelector("svg.lucide-check")).toBeNull();
  });

  it("only highlights on mouse up when the highlighter is on", async () => {
    await render();
    const body = view.container.querySelector<HTMLElement>("#article-content")!.parentElement!;
    await click(byTitle(/^Highlighter on/)!);
    expect(byTitle("Turn on the highlighter")).toBeDefined();
    expect(view.container.querySelector<HTMLElement>("#article-content")!.dataset.highlight).toBe("false");
    await flush(() => body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
    expect(h.highlightSelection).not.toHaveBeenCalled();
    await click(byTitle("Turn on the highlighter")!);
    await flush(() => body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
    expect(h.highlightSelection).toHaveBeenCalledTimes(1);
  });

  it("clears highlights from the toolbar", async () => {
    h.highlightSelection.mockReturnValue(true);
    h.collectHighlights.mockReturnValue(["one"]);
    await render();
    const body = view.container.querySelector<HTMLElement>("#article-content")!.parentElement!;
    expect(byTitle("Clear highlights")).toBeUndefined();
    await flush(() => body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
    await click(byTitle("Clear highlights")!);
    expect(h.clearHighlights).toHaveBeenCalledWith(body);
    expect(byTitle("Clear highlights")).toBeUndefined();
    expect(byTitle("Copy citation and full text")).toBeDefined();
  });

  it("removes a tapped highlight, but not right after making one", async () => {
    h.highlightSelection.mockReturnValue(true);
    h.collectHighlights.mockReturnValue(["one"]);
    h.removeHighlightAt.mockReturnValue(true);
    await render();
    const content = view.container.querySelector<HTMLElement>("#article-content")!;
    const body = content.parentElement!;
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(1_000_000);
    await flush(() => body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })));
    await flush(() => content.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.removeHighlightAt).not.toHaveBeenCalled();

    nowSpy.mockReturnValue(1_001_000);
    h.collectHighlights.mockReturnValue([]);
    await flush(() => content.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.removeHighlightAt).toHaveBeenCalledWith(body, content);
    expect(byTitle("Clear highlights")).toBeUndefined();
  });

  it("does not remove a highlight while text is selected", async () => {
    await render();
    const content = view.container.querySelector<HTMLElement>("#article-content")!;
    vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false } as Selection);
    await flush(() => content.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.removeHighlightAt).not.toHaveBeenCalled();
  });
});
