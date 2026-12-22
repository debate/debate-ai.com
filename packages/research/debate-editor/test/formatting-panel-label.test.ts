import { beforeEach, describe, expect, it } from "vite-plus/test";
import { renderFormattingButtonLabel } from "../src/editor/formatting-panel-label";

const button = (html: string) => {
  const btn = document.createElement("button");
  btn.innerHTML = html;
  return btn;
};

describe("renderFormattingButtonLabel", () => {
  describe("text buttons (structural styles)", () => {
    it.each([
      ["labels", "F4", "Pocket"],
      ["shortcuts", "F4", "F4"],
      ["shortcuts", "", "Pocket"],
      ["both", "F4", "Pocket · F4"],
      ["both", "", "Pocket"],
    ] as const)("%s with shortcut %j shows %j", (mode, shortcut, text) => {
      const btn = button("Pocket");
      renderFormattingButtonLabel(btn, mode, "Pocket", shortcut);
      expect(btn.textContent).toBe(text);
    });
  });

  describe.each([
    ["mask icon", '<span class="pmd-icon pmd-icon-emphasis"></span>'],
    ["Verbatim image", '<img class="ribbon-verbatim-icon" src="cite.png" alt="">'],
  ])("icon buttons (%s)", (_kind, icon) => {
    let btn: HTMLButtonElement;
    const caption = () => btn.querySelector(".ribbon-btn-label")?.textContent;
    const iconKept = () => btn.querySelector(".pmd-icon, .ribbon-verbatim-icon") !== null;
    beforeEach(() => {
      btn = button(icon);
    });

    it("keeps only the icon in labels mode", () => {
      renderFormattingButtonLabel(btn, "labels", "Create Cite", "F8");
      expect(iconKept()).toBe(true);
      expect(btn.textContent).toBe("");
    });

    it.each(["shortcuts", "both"] as const)("captions the icon with its shortcut in %s mode", (mode) => {
      renderFormattingButtonLabel(btn, mode, "Create Cite", "F8");
      renderFormattingButtonLabel(btn, mode, "Create Cite", "F9");
      expect(iconKept()).toBe(true);
      expect(caption()).toBe("F9");
      expect(btn.querySelectorAll(".ribbon-btn-label")).toHaveLength(1);
    });

    it("drops the caption when the mode goes back or the shortcut is unbound", () => {
      renderFormattingButtonLabel(btn, "shortcuts", "Create Cite", "F8");
      renderFormattingButtonLabel(btn, "shortcuts", "Create Cite", "");
      expect(caption()).toBeUndefined();
      renderFormattingButtonLabel(btn, "both", "Create Cite", "F8");
      renderFormattingButtonLabel(btn, "labels", "Create Cite", "F8");
      expect(caption()).toBeUndefined();
      expect(iconKept()).toBe(true);
    });
  });
});
