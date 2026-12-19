/**
 * @fileoverview Watch-page HTML embed helpers: `?embed=1` detection and the
 * iframe snippet the copy menu offers.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  buildVideoEmbedHtml,
  isVideoEmbedSearch,
  videoEmbedUrl,
} from "../src/lib/video-embed";

describe("isVideoEmbedSearch", () => {
  it("accepts embed=1 and embed=true", () => {
    expect(isVideoEmbedSearch("embed=1")).toBe(true);
    expect(isVideoEmbedSearch("?embed=1")).toBe(true);
    expect(isVideoEmbedSearch("embed=true")).toBe(true);
    expect(isVideoEmbedSearch(new URLSearchParams("embed=1"))).toBe(true);
  });

  it("rejects missing or other values", () => {
    expect(isVideoEmbedSearch("")).toBe(false);
    expect(isVideoEmbedSearch(null)).toBe(false);
    expect(isVideoEmbedSearch("embed=0")).toBe(false);
    expect(isVideoEmbedSearch("q=embed")).toBe(false);
  });
});

describe("videoEmbedUrl", () => {
  it("adds embed=1 to a path", () => {
    expect(videoEmbedUrl("/videos/watch/round-abc")).toBe("/videos/watch/round-abc?embed=1");
  });

  it("adds embed=1 to an absolute URL without dropping other params", () => {
    expect(videoEmbedUrl("https://debate-ai.com/cpd27/harvard/finals/a-vs-b?speech=1ac")).toBe(
      "https://debate-ai.com/cpd27/harvard/finals/a-vs-b?speech=1ac&embed=1",
    );
  });
});

describe("buildVideoEmbedHtml", () => {
  it("builds an iframe with escaped attributes and viewport-tall height", () => {
    const html = buildVideoEmbedHtml({
      src: "https://debate-ai.com/videos/watch/x?embed=1",
      title: 'Finals: "Iowa" vs Emory',
    });
    expect(html).toContain('src="https://debate-ai.com/videos/watch/x?embed=1"');
    expect(html).toContain('title="Finals: &quot;Iowa&quot; vs Emory"');
    expect(html).toContain("allowfullscreen");
    expect(html).toContain('height="100%"');
    expect(html).toContain("height:100vh");
    expect(html).toContain("min-height:100vh");
    expect(html).not.toContain('height="720"');
  });
});
