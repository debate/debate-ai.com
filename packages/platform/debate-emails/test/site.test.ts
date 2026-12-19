import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_BASE_URL, siteUrl } from "../src/site";

describe("siteUrl", () => {
  it("falls back to the default base for undefined and empty bases", () => {
    expect(siteUrl(undefined, "/research")).toBe(`${DEFAULT_BASE_URL}/research`);
    expect(siteUrl("", "/research")).toBe(`${DEFAULT_BASE_URL}/research`);
  });

  it("uses the request's own origin so staging links stay on staging", () => {
    expect(siteUrl("https://staging.example.com", "/docs")).toBe("https://staging.example.com/docs");
  });

  it("resolves an absolute path against the origin, dropping any base path", () => {
    expect(siteUrl("https://a.example.com/some/page", "/x")).toBe("https://a.example.com/x");
  });

  it("keeps query strings and hashes", () => {
    expect(siteUrl("https://a.example.com", "/u?x=1&y=2#top")).toBe("https://a.example.com/u?x=1&y=2#top");
  });

  it("normalises the bare root to a trailing slash", () => {
    expect(siteUrl("https://a.example.com", "/")).toBe("https://a.example.com/");
    expect(siteUrl(undefined, "")).toBe(`${DEFAULT_BASE_URL}/`);
  });

  it("throws on a malformed base rather than emitting a broken link", () => {
    expect(() => siteUrl("not a url", "/x")).toThrow();
  });
});
