import { describe, expect, it } from "vite-plus/test";
import { keepOnnxruntimeDynamicImport } from "../onnxruntime-dynamic-import";

describe("keepOnnxruntimeDynamicImport", () => {
  it("adds @vite-ignore to onnxruntime-web's webpackIgnore dynamic import", () => {
    const input = `Qp=async e=>(await import(/*webpackIgnore:true*/e)).default`;
    expect(keepOnnxruntimeDynamicImport(input)).toBe(
      `Qp=async e=>(await import(/* @vite-ignore */ /* webpackIgnore: true */ e)).default`,
    );
  });

  it("handles spaced source-form comments and leaves unrelated or already-hinted imports alone", () => {
    const already = `await import(/* @vite-ignore */ /* webpackIgnore: true */ already)`;
    const input = [
      `await import(/* webpackIgnore: true */ url)`,
      `await import("./static.js")`,
      already,
    ].join("\n");
    const next = keepOnnxruntimeDynamicImport(input);
    expect(next).toBe(
      [
        `await import(/* @vite-ignore */ /* webpackIgnore: true */ url)`,
        `await import("./static.js")`,
        already,
      ].join("\n"),
    );
    expect(keepOnnxruntimeDynamicImport(next)).toBe(next);
  });
});
