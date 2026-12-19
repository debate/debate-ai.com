/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { AuthorsShortUrlAuditPanel } from "../../../src/components/admin/docs/AuthorsShortUrlAuditPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const AUDIT = {
  ok: true,
  stats: {
    total: 3,
    books: 1,
    withUrl: 2,
    withoutUrl: 1,
    shortUrls: 1,
    booksWithoutUrl: 1,
    shortUrlByProvider: { tinyurl: 1, bitly: 0, "shorturl.ly": 0, "linx.ly": 0, other: 0 },
  },
  shortUrls: [
    {
      id: "journal/critiques#ref-a",
      collection: "journal/critiques",
      entryNumber: 1,
      title: "Book One",
      chicagoText: "Author. Book One.",
      sourceKind: "book",
      url: "https://tinyurl.com/abc",
      urlPresence: "has-url",
      isBook: true,
      isShortUrl: true,
      shortUrlProvider: "tinyurl",
      findQueries: [],
    },
  ],
  books: [
    {
      id: "journal/critiques#ref-c",
      title: "Plain book",
      url: "",
      urlPresence: "no-url",
      sourceKind: "book",
      collection: "journal/critiques",
      entryNumber: 2,
      findQueries: [
        { provider: "open-library", label: "Open Library", url: "https://openlibrary.org/search?q=Plain%20book" },
      ],
    },
  ],
  withoutUrl: [
    {
      id: "journal/critiques#ref-c",
      title: "Plain book",
      sourceKind: "book",
      isBook: true,
      collection: "journal/critiques",
      entryNumber: 2,
      chicagoText: "Author. Plain book.",
      findQueries: [
        { provider: "open-library", label: "Open Library", url: "https://openlibrary.org/search?q=Plain%20book" },
      ],
    },
  ],
  withUrl: [
    {
      id: "journal/critiques#ref-a",
      title: "Book One",
      url: "https://tinyurl.com/abc",
      sourceKind: "book",
      isBook: true,
      isShortUrl: true,
      shortUrlProvider: "tinyurl",
      collection: "journal/critiques",
      entryNumber: 1,
    },
  ],
};

describe("AuthorsShortUrlAuditPanel", () => {
  it("lists short URLs from the extracted authors audit", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/authors/short-url-audit", respond: AUDIT }]);
    mount(<AuthorsShortUrlAuditPanel />);
    await flush();

    expect(bodyText()).toContain("Authors URL audit");
    expect(bodyText()).toContain("tinyurl.com/abc");
    expect(bodyText()).toContain("Short hosts — tinyurl: 1");
  });

  it("validates short URLs and finds missing ones", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/authors/short-url-audit", respond: AUDIT },
      {
        method: "POST",
        match: "/api/admin/authors/short-url-audit",
        once: true,
        respond: {
          ok: true,
          action: "validate",
          checked: 1,
          valid: 1,
          invalid: 0,
          errors: 0,
          unsafe: 0,
          results: [
            {
              url: "https://tinyurl.com/abc",
              status: "valid",
              statusCode: 200,
              finalUrl: "https://example.com/book",
              provider: "tinyurl",
            },
          ],
        },
      },
      {
        method: "POST",
        match: "/api/admin/authors/short-url-audit",
        respond: {
          ok: true,
          action: "find",
          processed: 1,
          found: 1,
          notFound: 0,
          errors: 0,
          skipped: 0,
          results: [
            {
              citationId: "journal/critiques#ref-c",
              status: "found",
              url: "https://openlibrary.org/works/OL1W",
              via: "open-library",
            },
          ],
        },
      },
    ]);

    mount(<AuthorsShortUrlAuditPanel />);
    await flush();

    await clickAsync(button(/Validate short URLs/i));
    await flush();
    expect(bodyText()).toMatch(/Checked 1 short URL/);
    expect(bodyText()).toContain("valid · HTTP 200");
    expect(calls.filter((c) => c.method === "POST")[0]!.body).toEqual({ action: "validate" });

    await clickAsync(button(/No URL/i));
    await flush();
    await clickAsync(button(/Find missing URLs/i));
    await flush();
    expect(bodyText()).toMatch(/Looked up 1 citation/);
    expect(bodyText()).toContain("Found via open-library");
  });
});
