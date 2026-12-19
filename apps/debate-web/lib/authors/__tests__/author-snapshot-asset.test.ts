import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import snapshot from "../authors-snapshot.json";

let assets: { fetch: (request: Request) => Promise<Response> } | undefined;
vi.mock("@/lib/database/context", () => ({
  getCloudflareContext: () => ({ env: { ASSETS: assets } }),
  getDBFromContext: async () => {
    throw new Error("no database");
  },
  getCorpusDBFromContext: async () => {
    throw new Error("no database");
  },
}));

async function repository() {
  vi.resetModules();
  return import("../author-repository");
}

describe("authors snapshot in production builds", () => {
  beforeEach(() => {
    vi.stubEnv("PROD", true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    assets = undefined;
  });

  it("reads the snapshot from the static assets", async () => {
    const fetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe("/_data/authors-snapshot.json");
      return Response.json(snapshot);
    });
    assets = { fetch };
    const { listAuthors, getAuthorSitemapEntries } = await repository();
    expect((await listAuthors({ q: "pinker" })).authors.map((a) => a.slug)).toContain("steven-pinker");
    expect(await getAuthorSitemapEntries()).toHaveLength(snapshot.authors.length);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reads as an empty index when the asset is missing, and retries on the next read", async () => {
    assets = { fetch: async () => new Response("nope", { status: 404 }) };
    const { listAuthors, loadAuthorsSnapshot } = await repository();
    const page = await listAuthors();
    expect(page.authors).toEqual([]);
    expect(page.total).toBe(0);

    assets = { fetch: async () => Response.json(snapshot) };
    expect((await loadAuthorsSnapshot()).authors.length).toBe(snapshot.authors.length);
  });

  it("refuses to seed the tables from a snapshot it could not load", async () => {
    assets = undefined;
    vi.resetModules();
    const { seedAuthorsIntoDb } = await import("../seed-authors-to-db");
    const db = { batch: vi.fn(), run: vi.fn() };
    await expect(seedAuthorsIntoDb(db)).rejects.toThrow(/could not be loaded/);
    expect(db.batch).not.toHaveBeenCalled();
  });
});
