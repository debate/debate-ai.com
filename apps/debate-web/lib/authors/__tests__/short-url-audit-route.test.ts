/**
 * @fileoverview `/api/admin/authors/short-url-audit` against a stubbed session
 * and snapshot.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { NextRequest } from "next/server";

const getStaffAccess = vi.fn();
const loadAuthorsDatasetFromDb = vi.fn();
const checkCitationUrl = vi.fn();
const findCitationUrl = vi.fn();

vi.mock("@/lib/auth/admin", () => ({ getStaffAccess }));
vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => ({}) }));
vi.mock("@/lib/authors/load-authors-dataset", () => ({ loadAuthorsDatasetFromDb }));
vi.mock("@/lib/authors/short-url-check", () => ({ checkCitationUrl, findCitationUrl }));

const { GET, POST } = await import("@/app/api/admin/authors/short-url-audit/route");

const snapshot = {
  version: 1 as const,
  collections: ["journal/critiques"],
  stats: {
    authors: 0,
    persons: 0,
    institutions: 0,
    citations: 2,
    unauthoredCitations: 0,
    citationsWithQuotes: 0,
    etAlCitations: 0,
    mergedVariants: 0,
  },
  warnings: [],
  authors: [],
  citations: [
    {
      id: "journal/critiques#ref-a",
      collection: "journal/critiques",
      collectionTitle: "Critiques",
      pagePath: "/journal/critiques/references",
      anchor: "ref-a",
      entryNumber: 1,
      chicago: "Book",
      chicagoText: "Author. Book.",
      year: "1990",
      yearNumber: 1990,
      title: "Book",
      container: "",
      sourceKind: "book" as const,
      url: "https://tinyurl.com/abc",
      summary: "",
      qualification: "",
      quoteHtml: "",
      quoteText: "",
      quoteWordCount: 0,
      quoteStatus: "missing" as const,
      etAl: false,
      citedIn: [],
      authors: [],
    },
    {
      id: "journal/critiques#ref-b",
      collection: "journal/critiques",
      collectionTitle: "Critiques",
      pagePath: "/journal/critiques/references",
      anchor: "ref-b",
      entryNumber: 2,
      chicago: "Other",
      chicagoText: "Author. Other.",
      year: "1991",
      yearNumber: 1991,
      title: "Other",
      container: "",
      sourceKind: "book" as const,
      url: "",
      summary: "",
      qualification: "",
      quoteHtml: "",
      quoteText: "",
      quoteWordCount: 0,
      quoteStatus: "missing" as const,
      etAl: false,
      citedIn: [],
      authors: [],
    },
  ],
};

beforeEach(() => {
  getStaffAccess.mockReset();
  loadAuthorsDatasetFromDb.mockReset();
  checkCitationUrl.mockReset();
  findCitationUrl.mockReset();
  getStaffAccess.mockResolvedValue({ canEditContent: true, isAdmin: true, email: "a@b.c", role: "admin", isModerator: false });
  loadAuthorsDatasetFromDb.mockResolvedValue(snapshot);
});

describe("/api/admin/authors/short-url-audit", () => {
  it("forbids signed-out editors", async () => {
    getStaffAccess.mockResolvedValueOnce({
      canEditContent: false,
      isAdmin: false,
      email: null,
      role: null,
      isModerator: false,
    });
    const res = await GET();
    expect(res.status).toBe(403);
  });

  it("returns the classified audit from the authors SQL tables", async () => {
    const res = await GET();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.stats.shortUrls).toBe(1);
    expect(body.stats.withoutUrl).toBe(1);
    expect(body.stats.books).toBe(2);
    expect(body.shortUrls[0].url).toBe("https://tinyurl.com/abc");
    expect(body.withoutUrl[0].findQueries.length).toBeGreaterThan(0);
  });

  it("validates short URLs", async () => {
    checkCitationUrl.mockResolvedValue({
      url: "https://tinyurl.com/abc",
      status: "valid",
      statusCode: 200,
      provider: "tinyurl",
      isShortUrl: true,
    });
    const res = await POST(
      new NextRequest("https://debate-ai.com/api/admin/authors/short-url-audit", {
        method: "POST",
        body: JSON.stringify({ action: "validate" }),
      }),
    );
    const body = await res.json();
    expect(body).toMatchObject({ action: "validate", checked: 1, valid: 1 });
    expect(checkCitationUrl).toHaveBeenCalledWith("https://tinyurl.com/abc", expect.any(Object));
  });

  it("finds missing URLs", async () => {
    findCitationUrl.mockResolvedValue({
      citationId: "journal/critiques#ref-b",
      status: "found",
      url: "https://openlibrary.org/works/OL1W",
      via: "open-library",
    });
    const res = await POST(
      new NextRequest("https://debate-ai.com/api/admin/authors/short-url-audit", {
        method: "POST",
        body: JSON.stringify({ action: "find", limit: 5 }),
      }),
    );
    const body = await res.json();
    expect(body).toMatchObject({ action: "find", processed: 1, found: 1 });
    expect(findCitationUrl).toHaveBeenCalledWith(
      expect.objectContaining({ id: "journal/critiques#ref-b" }),
      expect.any(Object),
    );
  });
});
