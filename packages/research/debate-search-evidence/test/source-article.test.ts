/**
 * @fileoverview `fetchSourceArticle`: the qwksearch request shape, API error
 * extraction, and the "not readable" rule for empty, tiny or flagged articles.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const client = vi.hoisted(() => ({ getArticle: vi.fn() }));
vi.mock("qwksearch-api-client", () => client);

import { ArticleNotReadableError, QWKSEARCH_API_BASE, fetchSourceArticle } from "../src/lib/source-article";

const BODY = "<p>This is a perfectly readable article body.</p>";

beforeEach(() => client.getArticle.mockReset());

describe("fetchSourceArticle", () => {
  it("requests the article from qwksearch with an explicit base url and abort signal", async () => {
    client.getArticle.mockResolvedValue({ data: { article: { html: BODY, title: "T", url: "https://x.test/a" } } });
    const signal = new AbortController().signal;
    const article = await fetchSourceArticle("https://x.test/a", signal);
    expect(client.getArticle).toHaveBeenCalledWith({
      baseUrl: QWKSEARCH_API_BASE,
      query: { url: "https://x.test/a" },
      signal,
    });
    expect(article).toMatchObject({ title: "T", url: "https://x.test/a" });
  });

  it("falls back to the requested url when the article carries none", async () => {
    client.getArticle.mockResolvedValue({ data: { article: { html: BODY } } });
    expect((await fetchSourceArticle("https://x.test/b")).url).toBe("https://x.test/b");
  });

  it.each([
    ["a string", "Rate limited", "Rate limited"],
    ["an error field", { error: "bad gateway" }, "bad gateway"],
    ["a message field", { message: "boom" }, "boom"],
    ["nothing useful", {}, "Article request failed"],
  ])("throws the API error when it is %s", async (_label, error, message) => {
    client.getArticle.mockResolvedValue({ error });
    await expect(fetchSourceArticle("https://x.test")).rejects.toThrow(message);
  });

  it.each([
    ["no article", { data: {} }],
    ["no data", {}],
    ["an article flagged with an error", { data: { article: { html: BODY, error: "blocked" } } }],
    ["too little text once tags are stripped", { data: { article: { html: "<div><p>short</p></div>" } } }],
    ["no html", { data: { article: { title: "only a title" } } }],
  ])("throws ArticleNotReadableError for %s", async (_label, response) => {
    client.getArticle.mockResolvedValue(response);
    const failure = fetchSourceArticle("https://x.test/c");
    await expect(failure).rejects.toBeInstanceOf(ArticleNotReadableError);
    await expect(failure).rejects.toThrow("No readable article text was found at https://x.test/c");
  });
});
