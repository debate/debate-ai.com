/**
 * @fileoverview Trusted client IP extraction for Cloudflare Workers and
 * reverse proxies.
 *
 * Prefer Cloudflare's `CF-Connecting-IP` (set at the edge from the TCP peer)
 * over spoofable `X-Forwarded-For`. When falling back to XFF, skip private /
 * link-local / Cloudflare anycast addresses so we do not hash an edge hop and
 * geolocate every guest to the colo (commonly New York / New Jersey).
 *
 * @module lib/location/client-ip
 */

/** Compact Cloudflare IPv4 published ranges (https://www.cloudflare.com/ips-v4/). */
const CLOUDFLARE_IPV4_PREFIXES: ReadonlyArray<{ base: number; mask: number }> = [
  // 173.245.48.0/20, 103.21.244.0/22, 103.22.200.0/22, 103.31.4.0/22,
  // 141.101.64.0/18, 108.162.192.0/18, 190.93.240.0/20, 188.114.96.0/20,
  // 197.234.240.0/22, 198.41.128.0/17, 162.158.0.0/15, 104.16.0.0/13,
  // 104.24.0.0/14, 172.64.0.0/13, 131.0.72.0/22
  { base: ip4("173.245.48.0"), mask: 0xfffff000 },
  { base: ip4("103.21.244.0"), mask: 0xfffffc00 },
  { base: ip4("103.22.200.0"), mask: 0xfffffc00 },
  { base: ip4("103.31.4.0"), mask: 0xfffffc00 },
  { base: ip4("141.101.64.0"), mask: 0xffffc000 },
  { base: ip4("108.162.192.0"), mask: 0xffffc000 },
  { base: ip4("190.93.240.0"), mask: 0xfffff000 },
  { base: ip4("188.114.96.0"), mask: 0xfffff000 },
  { base: ip4("197.234.240.0"), mask: 0xfffffc00 },
  { base: ip4("198.41.128.0"), mask: 0xffff8000 },
  { base: ip4("162.158.0.0"), mask: 0xffff0000 },
  { base: ip4("104.16.0.0"), mask: 0xfff80000 },
  { base: ip4("104.24.0.0"), mask: 0xfffc0000 },
  { base: ip4("172.64.0.0"), mask: 0xfff80000 },
  { base: ip4("131.0.72.0"), mask: 0xfffffc00 },
];

/** Cloudflare IPv6 published prefixes (https://www.cloudflare.com/ips-v6/). */
const CLOUDFLARE_IPV6_PREFIXES = [
  "2400:cb00:",
  "2606:4700:",
  "2803:f800:",
  "2405:b500:",
  "2405:8100:",
  "2a06:98c0:",
  "2c0f:f248:",
] as const;

function ip4(dotted: string): number {
  const parts = dotted.split(".").map((p) => Number(p));
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

/** Loose check that a string looks like an IPv4 or IPv6 literal. */
export function isLikelyIp(value: string): boolean {
  if (!value || value.length > 45) return false;
  if (value.includes(".")) {
    const parts = value.split(".");
    if (parts.length !== 4) return false;
    return parts.every((p) => {
      if (!/^\d{1,3}$/.test(p)) return false;
      const n = Number(p);
      return n >= 0 && n <= 255;
    });
  }
  // IPv6: at least one colon and only hex / colon / optional zone.
  return value.includes(":") && /^[0-9a-fA-F:]+(%[0-9A-Za-z]+)?$/.test(value);
}

/**
 * Canonical form for hashing / ranking so the same visitor does not split
 * across case, bracket, zone-id, or IPv4-mapped IPv6 variants.
 *
 * Does not apply trust filters (private / Cloudflare) — callers decide which
 * addresses are acceptable. Returns `null` when the string is not an IP.
 */
export function normalizeClientIp(ip: string): string | null {
  let value = ip.trim();
  if (!value) return null;

  // `[2001:db8::1]` style literals from some proxies.
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end > 1) value = value.slice(1, end);
  }

  // Zone id (fe80::1%eth0) is host-local; drop before hashing.
  const zone = value.indexOf("%");
  if (zone !== -1) value = value.slice(0, zone);

  // IPv4-mapped IPv6 → plain IPv4 so dual-stack peers share one guest hash.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  if (mapped) value = mapped[1]!;

  if (value.includes(":")) value = value.toLowerCase();

  return isLikelyIp(value) ? value : null;
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (ip.includes(".")) {
    const n = ip4(ip);
    // 10/8, 127/8, 169.254/16, 172.16/12, 192.168/16, 0/8, 100.64/10
    if ((n & 0xff000000) === 0x0a000000) return true;
    if ((n & 0xff000000) === 0x7f000000) return true;
    if ((n & 0xffff0000) === 0xa9fe0000) return true;
    if ((n & 0xfff00000) === 0xac100000) return true;
    if ((n & 0xffff0000) === 0xc0a80000) return true;
    if ((n & 0xff000000) === 0x00000000) return true;
    if ((n & 0xffc00000) === 0x64400000) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:");
}

/** Whether `ip` falls in Cloudflare's published anycast ranges. */
export function isCloudflareIp(ip: string): boolean {
  if (ip.includes(".")) {
    let n: number;
    try {
      n = ip4(ip);
    } catch {
      return false;
    }
    return CLOUDFLARE_IPV4_PREFIXES.some(({ base, mask }) => (n & mask) === (base & mask));
  }
  const lower = ip.toLowerCase();
  return CLOUDFLARE_IPV6_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * The visitor's address as Cloudflare (or a trusted proxy) saw it, or `null`
 * when nothing trustworthy is on the request.
 *
 * `CF-Connecting-IP` wins unconditionally when present — including Cloudflare
 * WARP clients whose address is in a CF range. XFF / X-Real-IP fallbacks skip
 * private and Cloudflare anycast hops so a stripped connecting-IP header does
 * not make every guest hash to the edge colo.
 */
export function getTrustedClientIp(request: Request): string | null {
  const connecting = normalizeClientIp(request.headers.get("cf-connecting-ip") ?? "");
  // CF-Connecting-IP wins unconditionally when present — including Cloudflare
  // WARP clients whose address is in a CF range.
  if (connecting) return connecting;

  const trueClient = normalizeClientIp(request.headers.get("true-client-ip") ?? "");
  if (trueClient && !isPrivateOrLocalIp(trueClient)) return trueClient;

  const realIp = normalizeClientIp(request.headers.get("x-real-ip") ?? "");
  if (realIp && !isPrivateOrLocalIp(realIp) && !isCloudflareIp(realIp)) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    for (const part of forwarded.split(",")) {
      const ip = normalizeClientIp(part);
      if (!ip || isPrivateOrLocalIp(ip) || isCloudflareIp(ip)) continue;
      return ip;
    }
  }

  return null;
}
