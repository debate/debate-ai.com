import { describe, expect, it } from "vite-plus/test";
import { colorBand, HIGHLIGHT_BAND, marks } from "../src/schema/marks";

describe("colorBand", () => {
  it("buckets dark and light hex colors and rejects junk as dark", () => {
    expect(colorBand("000000")).toBe("dark");
    expect(colorBand("0563C1")).toBe("dark");
    expect(colorBand("888888")).toBe("light");
    expect(colorBand("FFFFFF")).toBe("light");
    expect(colorBand("nope")).toBe("dark");
  });
});

describe("HIGHLIGHT_BAND / marks registry", () => {
  it("maps Word highlight names to contrast bands", () => {
    expect(HIGHLIGHT_BAND.yellow).toBe("light");
    expect(HIGHLIGHT_BAND.black).toBe("dark");
    expect(HIGHLIGHT_BAND.none).toBe("none");
  });

  it("registers the named-style and direct-formatting marks Debate AI round-trips", () => {
    for (const name of [
      "cite_mark",
      "underline_mark",
      "emphasis_mark",
      "bold",
      "italic",
      "superscript",
      "subscript",
      "link",
      "highlight",
      "font_color",
      "font_size",
      "shading",
    ]) {
      expect(marks[name], name).toBeTruthy();
    }
  });
});
