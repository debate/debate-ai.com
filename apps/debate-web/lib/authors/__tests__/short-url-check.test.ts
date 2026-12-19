import { describe, expect, it, vi } from "vite-plus/test";
import { checkCitationUrl, findCitationUrl, type AuditFetcher } from "../short-url-check";

describe("checkCitationUrl", () => {
  it("refuses unsafe URLs without fetching", async () => {
    const fetcher = vi.fn();
    const result = await checkCitationUrl("http://127.0.0.1/secret", { fetch: fetcher });
    expect(result.status).toBe("unsafe");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("marks a short URL valid and records the final location", async () => {
    const fetcher = vi.fn(async () => {
      return {
        ok: true,
        status: 200,
        url: "https://example.com/article",
      } as Response;
    });
    const result = await checkCitationUrl("https://tinyurl.com/abc", { fetch: fetcher });
    expect(result).toMatchObject({
      status: "valid",
      statusCode: 200,
      finalUrl: "https://example.com/article",
      provider: "tinyurl",
      isShortUrl: true,
    });
    expect(fetcher).toHaveBeenCalledWith(
      "https://tinyurl.com/abc",
      expect.objectContaining({ method: "HEAD", redirect: "follow" }),
    );
  });

  it("retries with GET when HEAD is rejected", async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") {
        return { ok: false, status: 405, url: "https://bit.ly/x" } as Response;
      }
      return { ok: true, status: 200, url: "https://news.example/story" } as Response;
    });
    const result = await checkCitationUrl("https://bit.ly/x", { fetch: fetcher });
    expect(result.status).toBe("valid");
    expect(result.finalUrl).toBe("https://news.example/story");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("findCitationUrl", () => {
  it("skips citations that already have a URL", async () => {
    const result = await findCitationUrl({
      id: "journal/x#ref-1",
      title: "Something",
      year: "2020",
      sourceKind: "book",
      url: "https://example.com",
    });
    expect(result.status).toBe("skipped");
  });

  it("finds a book via Open Library when titles agree", async () => {
    const calls: string[] = [];
    const fetcher: AuditFetcher = vi.fn(async (input) => {
      calls.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          docs: [
            { title: "Uprooting War", key: "/works/OL123W", edition_key: ["OL1M"] },
            { title: "Unrelated", key: "/works/OL999W" },
          ],
        }),
      } as Response;
    });
    const result = await findCitationUrl(
      {
        id: "journal/critiques#ref-martin-1990",
        title: "Uprooting War",
        year: "1990",
        sourceKind: "book",
        url: "",
      },
      { fetch: fetcher },
    );
    expect(result).toMatchObject({
      status: "found",
      via: "open-library",
      url: "https://openlibrary.org/works/OL123W",
    });
    expect(calls[0]).toContain("openlibrary.org/search.json");
  });

  it("finds an article via Crossref DOI", async () => {
    const fetcher = vi.fn(async () => {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          message: {
            items: [
              {
                title: ["The Role of Fault in Contract Law"],
                DOI: "10.1234/fault",
              },
            ],
          },
        }),
      } as Response;
    });
    const result = await findCitationUrl(
      {
        id: "journal/x#ref-eisenberg",
        title: "The Role of Fault in Contract Law",
        year: "2009",
        sourceKind: "journal",
        url: "",
      },
      { fetch: fetcher },
    );
    expect(result).toMatchObject({
      status: "found",
      via: "crossref",
      url: "https://doi.org/10.1234/fault",
    });
  });

  it("returns not_found when no title matches", async () => {
    const fetcher = vi.fn(async () => {
      return {
        ok: true,
        status: 200,
        json: async () => ({ docs: [{ title: "Completely Different", key: "/works/OL1W" }] }),
      } as Response;
    });
    const result = await findCitationUrl(
      {
        id: "journal/x#ref-miss",
        title: "Uprooting War",
        year: "1990",
        sourceKind: "book",
        url: "",
      },
      { fetch: fetcher },
    );
    expect(result.status).toBe("not_found");
  });
});
