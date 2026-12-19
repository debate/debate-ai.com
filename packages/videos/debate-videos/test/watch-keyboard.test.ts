// @vitest-environment jsdom
/**
 * @fileoverview When Space should yield to typing on the watch page.
 */

import { describe, expect, it } from "vite-plus/test";
import { isWatchTextEntryTarget } from "../src/lib/watch-keyboard";

describe("isWatchTextEntryTarget", () => {
  it("treats inputs, textareas, selects, and contenteditable as text entry", () => {
    for (const tag of ["input", "textarea", "select"] as const) {
      const el = document.createElement(tag);
      document.body.appendChild(el);
      expect(isWatchTextEntryTarget(el)).toBe(true);
      el.remove();
    }

    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const child = document.createElement("span");
    editable.appendChild(child);
    document.body.appendChild(editable);
    expect(isWatchTextEntryTarget(child)).toBe(true);
    editable.remove();
  });

  it("treats ARIA text-entry roles as text entry", () => {
    const box = document.createElement("div");
    box.setAttribute("role", "textbox");
    document.body.appendChild(box);
    expect(isWatchTextEntryTarget(box)).toBe(true);
    box.remove();
  });

  it("does not treat ordinary buttons or the document as text entry", () => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    expect(isWatchTextEntryTarget(button)).toBe(false);
    expect(isWatchTextEntryTarget(document.body)).toBe(false);
    expect(isWatchTextEntryTarget(null)).toBe(false);
    button.remove();
  });

  it("ignores contenteditable=false", () => {
    const el = document.createElement("div");
    el.setAttribute("contenteditable", "false");
    document.body.appendChild(el);
    expect(isWatchTextEntryTarget(el)).toBe(false);
    el.remove();
  });
});
