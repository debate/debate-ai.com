// @vitest-environment jsdom
/**
 * @fileoverview Edge cases of the argument map's export font: malformed CSS
 * declarations and unicode ranges, the MIME/format-hint guessing for every
 * font container, and the browser-default environment (computed style,
 * `document.styleSheets`, and `fetch` with its HTTP-error path).
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ARGUMENT_MAP_FALLBACK_FONT_STACK,
  buildEmbeddedFontCss,
  parseFontFaceRules,
  primaryFontFamily,
  resolveArgumentMapExportFont,
  unicodeRangeCovers,
  type FontFaceSource,
} from "../src/panels/argument-map/export-fonts";

function face(overrides: Partial<FontFaceSource> = {}): FontFaceSource {
  return {
    family: "Inter",
    style: "normal",
    weight: "400",
    unicodeRange: null,
    url: "https://fonts.example/inter.woff2",
    format: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
});

describe("primaryFontFamily with unusable entries", () => {
  it("skips empty quoted names and var() references", () => {
    expect(primaryFontFamily('"", Lato')).toBe("Lato");
    expect(primaryFontFamily("var(--app-font), Lato")).toBe("Lato");
    expect(primaryFontFamily("var(--only), serif")).toBeNull();
  });
});

describe("parseFontFaceRules with malformed declarations", () => {
  it("ignores declarations without a colon or a value, and rules missing a family or src", () => {
    const css = `@font-face { garbage; font-family: ; font-family: Inter; font-weight:; src: url(/a.woff2) }
      @font-face { font-family: NoSrc; src: ; }
      @font-face { font-family: Weighted; src: url(/b.woff2) format("woff2"); font-weight: ; unicode-range: }`;
    const faces = parseFontFaceRules(css, "https://debate-ai.com/");
    expect(faces).toEqual([
      {
        family: "Inter",
        style: "normal",
        weight: "400",
        unicodeRange: null,
        url: "https://debate-ai.com/a.woff2",
        format: null,
      },
      {
        family: "Weighted",
        style: "normal",
        weight: "400",
        unicodeRange: null,
        url: "https://debate-ai.com/b.woff2",
        format: "woff2",
      },
    ]);
  });

  it("drops a face whose url cannot be resolved", () => {
    expect(parseFontFaceRules("@font-face{font-family:X;src:url(//)}")).toEqual([]);
  });
});

describe("unicodeRangeCovers with odd ranges", () => {
  it("treats a blank or fully unparseable range as covering everything", () => {
    expect(unicodeRangeCovers("   ", "abc")).toBe(true);
    expect(unicodeRangeCovers("U+ZZ", "abc")).toBe(true);
    expect(unicodeRangeCovers("U+ZZ?", "abc")).toBe(true);
    expect(unicodeRangeCovers(",,", "abc")).toBe(true);
  });

  it("skips empty and invalid tokens but still honours the valid ones", () => {
    expect(unicodeRangeCovers("U+ZZ, , U+0061", "a")).toBe(true);
    expect(unicodeRangeCovers("U+ZZ, , U+0061", "b")).toBe(false);
    expect(unicodeRangeCovers("U+00-ZZ, U+0062", "b")).toBe(true);
  });
});

describe("buildEmbeddedFontCss container types", () => {
  const bytes = async () => new Uint8Array([7]).buffer;

  it.each([
    [{ format: "woff" }, "font/woff", ' format("woff")'],
    [{ format: "opentype" }, "font/otf", ' format("opentype")'],
    [{ format: "otf" }, "font/otf", ' format("opentype")'],
    [{ format: "truetype" }, "font/ttf", ' format("truetype")'],
    [{ format: null, url: "https://x.example/f.woff?v=1" }, "font/woff", ' format("woff")'],
    [{ format: null, url: "https://x.example/f.otf#frag" }, "font/otf", ' format("opentype")'],
    [{ format: null, url: "https://x.example/f.woff2" }, "font/woff2", ' format("woff2")'],
  ] as const)("types %j as %s", async (overrides, mime, hint) => {
    const css = await buildEmbeddedFontCss([face(overrides)], bytes);
    expect(css).toContain(`src:url(data:${mime};base64,Bw==)${hint};`);
  });

  it("falls back to a generic type with no format hint for an unknown container", async () => {
    const css = await buildEmbeddedFontCss([face({ format: "svg" })], bytes);
    expect(css).toContain("src:url(data:application/octet-stream;base64,Bw==);");
    const noHint = await buildEmbeddedFontCss([face({ format: null, url: "https://x.example/font.bin" })], bytes);
    expect(noHint).toContain("data:application/octet-stream;base64,Bw==);");
  });
});

describe("resolveArgumentMapExportFont in the browser environment", () => {
  function pageChart(fontFamily: string, weightAttr?: string): Element {
    const style = document.createElement("style");
    style.textContent = `@font-face { font-family: "Inter"; font-weight: 400; src: url(https://fonts.example/inter-400.woff2) format("woff2"); }
      @font-face { font-family: "Inter"; font-weight: 600; src: url(https://fonts.example/inter-600.woff2) format("woff2"); }`;
    document.head.append(style);
    const holder = document.createElement("div");
    holder.innerHTML = `<svg style="font-family: ${fontFamily}"><text${weightAttr ? ` font-weight="${weightAttr}"` : ""}>Plan</text></svg>`;
    document.body.append(holder);
    return holder.firstElementChild as Element;
  }

  it("reads the computed font and document stylesheets, fetching the font file over the network", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const svg = pageChart("Inter, sans-serif", "600");
    const font = await resolveArgumentMapExportFont(svg);
    expect(font.fontFamily).toBe(`Inter, sans-serif, ${ARGUMENT_MAP_FALLBACK_FONT_STACK}`);
    const urls = fetchMock.mock.calls.map((call) => (call as unknown as [string])[0]);
    expect(urls).toEqual(
      expect.arrayContaining(["https://fonts.example/inter-400.woff2", "https://fonts.example/inter-600.woff2"]),
    );
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]).toEqual({ mode: "cors", credentials: "omit" });
    expect(font.fontFaceCss).toContain("base64,AQID");
    expect(font.fontFaceCss.match(/@font-face/g)).toHaveLength(2);
  });

  it("ignores an unparseable font-weight attribute and omits files that answer with an HTTP error", async () => {
    const fetchMock = vi.fn(async () => new Response("nope", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const svg = pageChart("Inter", "heavy");
    const font = await resolveArgumentMapExportFont(svg);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(font.fontFamily).toBe(`Inter, ${ARGUMENT_MAP_FALLBACK_FONT_STACK}`);
    expect(font.fontFaceCss).toBe("");
  });

  it("fetches a cross-origin stylesheet's text with the default fetcher", async () => {
    const css = '@font-face { font-family: "Remote"; src: url(https://cdn.example/remote.woff2) }';
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith(".css") ? new Response(css) : new Response(new Uint8Array([5]), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const holder = document.createElement("div");
    holder.innerHTML = '<svg><text>Plan</text></svg>';
    const font = await resolveArgumentMapExportFont(holder.firstElementChild as Element, {
      fontFamilyOf: () => "Remote",
      sheets: [{ href: "https://cdn.example/fonts.css" }],
    });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "https://cdn.example/fonts.css",
      "https://cdn.example/remote.woff2",
    ]);
    expect(font.fontFaceCss).toContain('font-family:"Remote"');
    expect(font.fontFaceCss).toContain("base64,BQ==");
  });
});
