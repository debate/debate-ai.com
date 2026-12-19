/**
 * @fileoverview Choosing and colouring the loading clips: the clamped random
 * pick, hex and HSL conversion, the accent-hue ramp, and reduced-motion.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  FALLBACK_ACCENT_HUE,
  LOADING_ANIMATIONS,
  accentPalette,
  countSvgColors,
  hslToHex,
  parseAccentHue,
  pickLoadingAnimation,
  prefersReducedMotion,
  readAccentHue,
  renderLoadingAnimation,
} from "../../src/ui/loaders/loading-animations";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pickLoadingAnimation", () => {
  it("indexes the whole list by the random roll", () => {
    expect(pickLoadingAnimation({ random: () => 0 })).toBe(LOADING_ANIMATIONS[0]);
    expect(pickLoadingAnimation({ random: () => 0.9999 })).toBe(LOADING_ANIMATIONS.at(-1));
  });

  it("clamps an out-of-contract random source to the ends of the list", () => {
    expect(pickLoadingAnimation({ random: () => 5 })).toBe(LOADING_ANIMATIONS.at(-1));
    expect(pickLoadingAnimation({ random: () => -3 })).toBe(LOADING_ANIMATIONS[0]);
    expect(pickLoadingAnimation({ random: () => Number.NaN })).toBe(LOADING_ANIMATIONS[0]);
  });

  it("never picks a clip that starts blank when it will be held on its first frame", () => {
    const pool = LOADING_ANIMATIONS.filter((animation) => !animation.blankAtStart);
    expect(pool.length).toBeLessThan(LOADING_ANIMATIONS.length);
    for (const roll of [0, 0.25, 0.5, 0.75, 0.9999]) {
      expect(pickLoadingAnimation({ random: () => roll, staticFrame: true }).blankAtStart).toBeFalsy();
    }
    expect(pickLoadingAnimation({ random: () => 0.9999, staticFrame: true })).toBe(pool.at(-1));
  });

  it("works with the default random source", () => {
    expect(LOADING_ANIMATIONS).toContain(pickLoadingAnimation());
  });
});

describe("colour helpers", () => {
  it("counts 3- and 6-digit hex literals, longest first", () => {
    expect(countSvgColors('<svg fill="#aabbcc" stroke="#fff"><path fill="#123456"/></svg>')).toBe(3);
    expect(countSvgColors("<svg></svg>")).toBe(0);
  });

  it("converts HSL to hex across every hue sector", () => {
    expect(hslToHex(0, 100, 50)).toBe("#ff0000");
    expect(hslToHex(60, 100, 50)).toBe("#ffff00");
    expect(hslToHex(120, 100, 50)).toBe("#00ff00");
    expect(hslToHex(180, 100, 50)).toBe("#00ffff");
    expect(hslToHex(240, 100, 50)).toBe("#0000ff");
    expect(hslToHex(300, 100, 50)).toBe("#ff00ff");
  });

  it("wraps negative hues and clamps saturation and lightness", () => {
    expect(hslToHex(-40, 80, 70)).toBe(hslToHex(320, 80, 70));
    expect(hslToHex(10, 500, 50)).toBe(hslToHex(10, 100, 50));
    expect(hslToHex(10, -5, 50)).toBe("#808080");
    expect(hslToHex(10, 50, 200)).toBe("#ffffff");
  });

  it("builds a palette of the asked length, cycling the ramp", () => {
    const palette = accentPalette(192, 12);
    expect(palette).toHaveLength(12);
    expect(palette.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
    expect(palette[9]).toBe(palette[0]);
    expect(palette[0]).not.toBe(palette[1]);
  });

  it("returns no colours for an unusable length", () => {
    expect(accentPalette(192, 0)).toEqual([]);
    expect(accentPalette(192, -2)).toEqual([]);
    expect(accentPalette(192, Number.NaN)).toEqual([]);
    expect(accentPalette(192, Number.POSITIVE_INFINITY)).toEqual([]);
  });

  it("parses accent hues, wrapping them into 0-360 and falling back when unreadable", () => {
    expect(parseAccentHue(" 200 ")).toBe(200);
    expect(parseAccentHue("-30")).toBe(330);
    expect(parseAccentHue("725")).toBe(5);
    expect(parseAccentHue("")).toBe(FALLBACK_ACCENT_HUE);
    expect(parseAccentHue("blue")).toBe(FALLBACK_ACCENT_HUE);
  });
});

describe("readAccentHue and prefersReducedMotion", () => {
  it("falls back without a document", () => {
    vi.stubGlobal("document", undefined);
    expect(readAccentHue()).toBe(FALLBACK_ACCENT_HUE);
  });

  it("reads --accent-hue from the document element", () => {
    const getComputedStyle = vi.fn(() => ({ getPropertyValue: (name: string) => (name === "--accent-hue" ? " 275 " : "") }));
    vi.stubGlobal("document", { documentElement: {} });
    vi.stubGlobal("window", { getComputedStyle });
    expect(readAccentHue()).toBe(275);
  });

  it("is false without a window or matchMedia, and follows the media query otherwise", () => {
    vi.stubGlobal("window", undefined);
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", {});
    expect(prefersReducedMotion()).toBe(false);
    const matchMedia = vi.fn((query: string) => ({ matches: query.includes("reduce") }));
    vi.stubGlobal("window", { matchMedia });
    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  });
});

describe("renderLoadingAnimation", () => {
  it("builds raw SVG recoloured with exactly as many colours as the clip carries", () => {
    for (const animation of LOADING_ANIMATIONS) {
      const plain = animation.build({ raw: true });
      const svg = renderLoadingAnimation(animation, { size: 48, hue: 100 });
      expect(svg).toContain("<svg");
      const expected = accentPalette(100, countSvgColors(plain));
      for (const color of expected) expect(svg.toLowerCase()).toContain(color);
    }
  });

  it("defaults to the fallback hue", () => {
    const animation = LOADING_ANIMATIONS[0];
    expect(renderLoadingAnimation(animation, { size: 32 })).toBe(renderLoadingAnimation(animation, { size: 32, hue: FALLBACK_ACCENT_HUE }));
  });
});
