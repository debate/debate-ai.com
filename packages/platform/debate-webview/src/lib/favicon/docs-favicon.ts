/**
 * @fileoverview Same-origin favicons for docs tables.
 *
 * The tools-organizations page (and any similar MDX) needs a small icon per
 * camp/org. Hotlinking Google's s2 favicon service fails under the site's
 * `img-src 'self'` CSP — and a past edit also wrapped those URLs in markdown
 * link syntax inside `src="…"`, which made every icon 404 even before CSP.
 *
 * Docs content points at `/api/favicon?domain=…&sz=…`. This module builds that
 * path, validates the domain, and proxies Google's favicon bytes same-origin
 * (following redirects to gstatic) so the page CSP allows the image.
 */

export const DOCS_FAVICON_PATH = "/api/favicon";

/** Upstream Google favicon endpoint; redirects to `*.gstatic.com`. */
export const GOOGLE_FAVICON_ENDPOINT = "https://www.google.com/s2/favicons";

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

const ALLOWED_SIZES = new Set([16, 32, 64, 128]);

const PLACEHOLDER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect width="16" height="16" rx="2" fill="#94a3b8"/></svg>';

/**
 * A hostname suitable for a favicon lookup, or `null` when `raw` is not a
 * plain domain (no scheme, path, port, or IP).
 */
export function parseFaviconDomain(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const domain = raw.trim().toLowerCase();
  if (!DOMAIN_RE.test(domain)) return null;
  return domain;
}

/** Clamp / allowlist the requested favicon pixel size. */
export function parseFaviconSize(raw: string | null | undefined, fallback = 32): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (ALLOWED_SIZES.has(n)) return n;
  return fallback;
}

/** Same-origin `<img src>` for a docs table favicon. */
export function docsFaviconSrc(domain: string, size = 32): string {
  const parsed = parseFaviconDomain(domain);
  if (!parsed) throw new Error(`Invalid favicon domain: ${domain}`);
  const sz = parseFaviconSize(String(size), 32);
  return `${DOCS_FAVICON_PATH}?domain=${encodeURIComponent(parsed)}&sz=${sz}`;
}

/** Google s2 URL used as the upstream source for {@link faviconProxyResponse}. */
export function googleFaviconUrl(domain: string, size = 32): string {
  const parsed = parseFaviconDomain(domain);
  if (!parsed) throw new Error(`Invalid favicon domain: ${domain}`);
  const sz = parseFaviconSize(String(size), 32);
  return `${GOOGLE_FAVICON_ENDPOINT}?domain=${encodeURIComponent(parsed)}&sz=${sz}`;
}

function placeholder(head: boolean): Response {
  return new Response(head ? null : PLACEHOLDER_SVG, {
    status: 200,
    headers: {
      "content-type": "image/svg+xml",
      "cache-control": "public, max-age=300",
      "x-docs-favicon": "placeholder",
    },
  });
}

/**
 * Proxies a favicon for `GET`/`HEAD` `/api/favicon?domain=…&sz=…`, re-serving
 * Google's bytes same-origin. Invalid domains and upstream failures get a
 * small grey placeholder so a missing icon never breaks the table layout.
 */
export async function faviconProxyResponse(
  request: Request,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url),
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  const url = new URL(request.url);
  const domain = parseFaviconDomain(url.searchParams.get("domain"));
  if (!domain) {
    return new Response("Bad Request\n", {
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const size = parseFaviconSize(url.searchParams.get("sz"));
  const head = request.method === "HEAD";
  const upstreamUrl = googleFaviconUrl(domain, size);

  let upstream: Response;
  try {
    upstream = await fetcher(upstreamUrl);
  } catch (error) {
    console.error("docs-favicon: upstream fetch failed", domain, error);
    return placeholder(head);
  }

  if (!upstream.ok || (!head && !upstream.body)) return placeholder(head);

  const contentType = upstream.headers.get("content-type") || "image/png";
  if (!contentType.startsWith("image/")) return placeholder(head);

  const headers = new Headers({
    "content-type": contentType,
    "cache-control": "public, max-age=86400",
    "x-docs-favicon": "proxy",
    "x-content-type-options": "nosniff",
  });

  return new Response(head ? null : upstream.body, { status: 200, headers });
}
