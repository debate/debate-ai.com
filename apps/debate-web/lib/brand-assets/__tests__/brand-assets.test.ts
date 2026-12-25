import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  BRAND_ASSET_FALLBACK_ORIGIN,
  brandAssetKey,
  brandAssetKeyFromPath,
  brandAssetRepoPath,
  brandAssetResponse,
  brandAssetSourcePath,
  fetchBrandAsset,
  type BrandAssetBucket,
} from "../index";

const KEY = "school-rank/colleges/yale.0a1b2c3d.png";

function bucketWith(objects: Record<string, string>): BrandAssetBucket {
  return {
    get: async (key) =>
      key in objects
        ? { body: new Response(objects[key]).body, httpEtag: '"etag"', httpMetadata: { contentType: "image/png" } }
        : null,
  };
}

const get = (path: string, method = "GET") => new Request(`https://d.ebate.app${path}`, { method });

describe("brand asset keys", () => {
  it("puts the content hash before the extension and reverses it", () => {
    expect(brandAssetKey("school-rank/colleges/yale.png", "0a1b2c3d")).toBe(KEY);
    expect(brandAssetSourcePath(KEY)).toBe("school-rank/colleges/yale.png");
  });

  it("maps domain-stripped keys onto the packages' current folders", () => {
    expect(brandAssetRepoPath("school-rank/colleges/yale.png")).toBe(
      "rankings/school-rank/colleges/yale.png",
    );
    expect(brandAssetRepoPath("debate-icons/brand/logo.png")).toBe(
      "platform/debate-icons/brand/logo.png",
    );
    expect(brandAssetRepoPath("debate-icons/organizations/toc.png")).toBe(
      "platform/debate-icons/organizations/toc.png",
    );
    const packagesRoot = path.resolve(import.meta.dirname, "../../../../../packages");
    for (const source of [
      "school-rank/colleges/yale.png",
      "debate-icons/brand/logo.png",
      "debate-icons/organizations/toc.png",
    ]) {
      expect(existsSync(path.join(packagesRoot, brandAssetRepoPath(source))), source).toBe(true);
    }
  });

  it("has no repository source for images extracted from npm packages", () => {
    expect(brandAssetSourcePath("npm/react-app-store-buttons/image.0a1b2c3d.png")).toBeNull();
  });

  it("rejects paths that are not hashed keys or that climb out of the prefix", () => {
    expect(brandAssetKeyFromPath(`/brand-assets/${KEY}`)).toBe(KEY);
    expect(brandAssetKeyFromPath("/brand-assets/school-rank/colleges/yale.png")).toBeNull();
    expect(brandAssetKeyFromPath("/brand-assets/../secret.0a1b2c3d.png")).toBeNull();
    expect(brandAssetKeyFromPath("/brand-assets/%E0%A4%A.0a1b2c3d.png")).toBeNull();
    expect(brandAssetKeyFromPath("/assets/logo.png")).toBeNull();
  });
});

describe("brandAssetResponse", () => {
  it("ignores other paths and methods", async () => {
    expect(await brandAssetResponse(get("/rank/ld"), bucketWith({}))).toBeNull();
    expect(await brandAssetResponse(get(`/brand-assets/${KEY}`, "POST"), bucketWith({}))).toBeNull();
  });

  it("serves a stored object with a year-long immutable cache", async () => {
    const response = (await brandAssetResponse(get(`/brand-assets/${KEY}`), bucketWith({ [`brand-assets/${KEY}`]: "png" })))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(await response.text()).toBe("png");
  });

  it("proxies a key that is not uploaded yet from the repository copy (same-origin for CSP)", async () => {
    const fetcher = vi.fn(async () => new Response("from-cdn", { status: 200 }));
    for (const bucket of [bucketWith({}), undefined]) {
      const response = (await brandAssetResponse(get(`/brand-assets/${KEY}`), bucket, fetcher))!;
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("public, max-age=300");
      expect(response.headers.get("x-brand-asset")).toBe("fallback");
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(await response.text()).toBe("from-cdn");
    }
    expect(fetcher).toHaveBeenCalledWith(
      `${BRAND_ASSET_FALLBACK_ORIGIN}rankings/school-rank/colleges/yale.png`,
    );
  });

  it("proxies a missing debate-icons key from packages/platform/debate-icons", async () => {
    const fetcher = vi.fn(async () => new Response("from-cdn", { status: 200 }));
    const response = (await brandAssetResponse(
      get("/brand-assets/debate-icons/brand/logo.89a86d87.png"),
      bucketWith({}),
      fetcher,
    ))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("x-brand-asset")).toBe("fallback");
    expect(fetcher).toHaveBeenCalledWith(
      `${BRAND_ASSET_FALLBACK_ORIGIN}platform/debate-icons/brand/logo.png`,
    );
  });

  it("falls back when the bucket read throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: BrandAssetBucket = { get: async () => { throw new Error("R2 down"); } };
    const fetcher = vi.fn(async () => new Response("from-cdn"));
    const response = (await brandAssetResponse(get(`/brand-assets/${KEY}`), failing, fetcher))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("x-brand-asset")).toBe("fallback");
    expect(await response.text()).toBe("from-cdn");
  });

  it("uses the placeholder when the repository fallback fetch fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn(async () => {
      throw new Error("cdn down");
    });
    const response = (await brandAssetResponse(get(`/brand-assets/${KEY}`), bucketWith({}), fetcher))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("x-brand-asset")).toBe("placeholder");
  });

  it("answers a missing npm-extracted image with a transparent placeholder", async () => {
    const response = (await brandAssetResponse(get("/brand-assets/npm/react-app-store-buttons/image.0a1b2c3d.png"), bucketWith({})))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    expect(response.headers.get("x-brand-asset")).toBe("placeholder");
  });

  it("404s a malformed key under the prefix", async () => {
    expect((await brandAssetResponse(get("/brand-assets/nope"), bucketWith({})))!.status).toBe(404);
  });
});

describe("fetchBrandAsset", () => {
  it("returns null for paths the image optimizer should read from ASSETS", async () => {
    expect(await fetchBrandAsset("/_next/static/media/a.png", bucketWith({}))).toBeNull();
  });

  it("reads the bucket, then the repository copy, for the optimizer", async () => {
    const stored = (await fetchBrandAsset(`/brand-assets/${KEY}`, bucketWith({ [`brand-assets/${KEY}`]: "png" })))!;
    expect(await stored.text()).toBe("png");

    const fetcher = vi.fn(async () => new Response("from-cdn"));
    const fallback = (await fetchBrandAsset(`/brand-assets/${KEY}`, bucketWith({}), fetcher))!;
    expect(fetcher).toHaveBeenCalledWith(
      `${BRAND_ASSET_FALLBACK_ORIGIN}rankings/school-rank/colleges/yale.png`,
    );
    expect(await fallback.text()).toBe("from-cdn");
    expect(fallback.headers.get("content-type")).toBe("image/png");
  });
});
