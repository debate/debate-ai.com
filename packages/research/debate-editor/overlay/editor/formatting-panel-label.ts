/**
 * What a style / mark button shows for each `formattingPanelMode`.
 *
 * Structural styles (Pocket, Hat, …) are text buttons, so the text itself
 * switches between name, shortcut and both. Marks (Create Cite, Underline,
 * Normal, Emphasis) are icon-only on the product ribbon: writing the name over
 * them would delete the icon, so they keep it and only gain a caption when the
 * reader asked to see shortcuts. The name stays on `aria-label` and the tooltip.
 */
export type FormattingLabelMode = "labels" | "shortcuts" | "both" | "hidden";

const ICON_SELECTOR = ".pmd-icon, .ribbon-verbatim-icon";
const CAPTION_CLASS = "ribbon-btn-label";

export function renderFormattingButtonLabel(
  btn: HTMLElement,
  mode: FormattingLabelMode,
  name: string,
  shortcut: string,
): void {
  if (!btn.querySelector(ICON_SELECTOR)) {
    btn.textContent =
      mode === "shortcuts" ? shortcut || name : mode === "both" && shortcut ? `${name} · ${shortcut}` : name;
    return;
  }

  const caption = mode === "shortcuts" || mode === "both" ? shortcut : "";
  let el = btn.querySelector(`.${CAPTION_CLASS}`);
  if (!caption) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("span");
    el.className = CAPTION_CLASS;
    btn.append(el);
  }
  el.textContent = caption;
}
