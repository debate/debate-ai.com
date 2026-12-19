/**
 * @fileoverview Docs favicon helper + same-origin proxy.
 *
 * Guards the path used in `tools-organizations.mdx` and the Worker proxy that
 * re-serves Google favicons under `img-src 'self'`.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  DOCS_FAVICON_PATH,
  docsFaviconSrc,
  faviconProxyResponse,
  googleFaviconUrl,
  parseFaviconDomain,
  parseFaviconSize,
} from "../../../src/lib/favicon/docs-favicon";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..", "..");
const TOOLS_ORGS = join(
  REPO_ROOT,
  "packages",
  "platform",
  "debate-help-docs",
  "content",
  "docs",
  "debate-basics",
  "tools-organizations.mdx",
);

const get = (query: string, method = "GET") =>
  new Request(`https://d.ebate.app${DOCS_FAVICON_PATH}?${query}`, { method });

describe("parseFaviconDomain", () => {
  it("accepts hostnames and rejects schemes, paths, and junk", () => {
    expect(parseFaviconDomain("speechanddebate.org")).toBe("speechanddebate.org");
    expect(parseFaviconDomain("NHSI.Northwestern.EDU")).toBe("nhsi.northwestern.edu");
    expect(parseFaviconDomain("https://speechanddebate.org")).toBeNull();
    expect(parseFaviconDomain("speechanddebate.org/path")).toBeNull();
    expect(parseFaviconDomain("localhost")).toBeNull();
    expect(parseFaviconDomain("")).toBeNull();
    expect(parseFaviconDomain(null)).toBeNull();
  });
});

describe("docsFaviconSrc / googleFaviconUrl", () => {
  it("builds the same-origin docs path and the Google upstream URL", () => {
    expect(docsFaviconSrc("speechanddebate.org")).toBe(
      `${DOCS_FAVICON_PATH}?domain=speechanddebate.org&sz=32`,
    );
    expect(docsFaviconSrc("speechanddebate.org", 16)).toBe(
      `${DOCS_FAVICON_PATH}?domain=speechanddebate.org&sz=16`,
    );
    expect(googleFaviconUrl("speechanddebate.org", 32)).toBe(
      "https://www.google.com/s2/favicons?domain=speechanddebate.org&sz=32",
    );
  });

  it("allowlists sizes and falls back to 32", () => {
    expect(parseFaviconSize("16")).toBe(16);
    expect(parseFaviconSize("64")).toBe(64);
    expect(parseFaviconSize("99")).toBe(32);
    expect(parseFaviconSize(null)).toBe(32);
  });
});

describe("faviconProxyResponse", () => {
  it("400s without a valid domain", async () => {
    expect((await faviconProxyResponse(get(""))).status).toBe(400);
    expect((await faviconProxyResponse(get("domain=https://evil.test"))).status).toBe(400);
  });

  it("405s other methods", async () => {
    const res = await faviconProxyResponse(get("domain=a.com", "POST"));
    expect(res.status).toBe(405);
  });

  it("re-serves upstream image bytes same-origin (no redirect)", async () => {
    const fetcher = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-type": "image/png" },
    }));
    const res = await faviconProxyResponse(get("domain=speechanddebate.org&sz=32"), fetcher);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-docs-favicon")).toBe("proxy");
    expect(res.headers.get("cache-control")).toContain("max-age=86400");
    expect(fetcher).toHaveBeenCalledWith(
      "https://www.google.com/s2/favicons?domain=speechanddebate.org&sz=32",
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("falls back to a placeholder when upstream fails or is not an image", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = vi.fn(async () => {
      throw new Error("network");
    });
    const failed = await faviconProxyResponse(get("domain=example.com"), failing);
    expect(failed.headers.get("x-docs-favicon")).toBe("placeholder");
    expect(failed.headers.get("content-type")).toBe("image/svg+xml");

    const html = vi.fn(async () => new Response("<html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    }));
    const notImage = await faviconProxyResponse(get("domain=example.com"), html);
    expect(notImage.headers.get("x-docs-favicon")).toBe("placeholder");
  });
});

describe("tools-organizations.mdx favicon srcs", () => {
  it("uses same-origin /api/favicon paths, not markdown-wrapped Google URLs", () => {
    const text = readFileSync(TOOLS_ORGS, "utf-8");
    const imgSrcs = [...text.matchAll(/<img\s+[^>]*src="([^"]*)"/g)].map((m) => m[1]!);

    expect(imgSrcs.length).toBeGreaterThan(20);
    expect(imgSrcs.every((src) => src.startsWith(`${DOCS_FAVICON_PATH}?domain=`))).toBe(true);
    expect(text).not.toMatch(/src="\[[^\]]+\]\(/);
    expect(text).not.toMatch(/google\.com\/s2\/favicons/);
  });
});
