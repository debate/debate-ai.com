// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Flow2App } from "../src/components/Flow2App";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(el: HTMLTextAreaElement | HTMLInputElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function findButtonByText(container: HTMLElement, text: RegExp): HTMLButtonElement {
  const btn = [...container.querySelectorAll("button")].find((b) =>
    text.test(b.textContent ?? ""),
  );
  if (!btn) {
    throw new Error(`Button matching ${text} not found`);
  }
  return btn;
}

describe("Flow2App", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("renders the three guided sections, hero actions, and Pro/Con/Both sheet controls", () => {
    act(() => {
      root.render(<Flow2App />);
    });

    expect(host.textContent).toContain("flow2");
    expect(host.textContent).toContain("easy flowing for PF judges");
    expect(host.textContent).toContain("1 · Set up the round");
    expect(host.textContent).toContain("2 · Your flow");
    expect(host.textContent).toContain("3 · Your decision");
    expect(host.querySelectorAll(".tabs .tab")).toHaveLength(3);
  });

  it("loads the example round directly when blank and switches tabs and speaking order", () => {
    act(() => {
      root.render(<Flow2App />);
    });

    act(() => {
      findButtonByText(host, /See an example round/i).click();
    });

    const topicBox = host.querySelector("#flow2-field-topic") as HTMLTextAreaElement;
    expect(topicBox?.value).toContain("single-use plastics");

    // ProFirst: Pro sheet has 6 visible speech headers, Con sheet has 7 visible speech headers
    const sheets = host.querySelectorAll(".sheet-wrap");
    expect(sheets).toHaveLength(2);
    expect(sheets[0]!.querySelectorAll(".flow-grid .fh:not(.fh-hidden)")).toHaveLength(6);
    expect(sheets[1]!.querySelectorAll(".flow-grid .fh:not(.fh-hidden)")).toHaveLength(7);

    // Toggle to Con speaks 1st -> Pro sheet has 7 visible speech headers, Con sheet has 6
    act(() => {
      findButtonByText(host, /Con speaks 1st/i).click();
    });
    expect(sheets[0]!.querySelectorAll(".flow-grid .fh:not(.fh-hidden)")).toHaveLength(7);
    expect(sheets[1]!.querySelectorAll(".flow-grid .fh:not(.fh-hidden)")).toHaveLength(6);

    // Switch to Both sheets -> neither sheet hidden and divider visible
    act(() => {
      findButtonByText(host, /Both sheets/i).click();
    });
    expect(sheets[0]!.classList.contains("sheet-hidden")).toBe(false);
    expect(sheets[1]!.classList.contains("sheet-hidden")).toBe(false);
    expect(host.querySelector(".sheet-divider")?.classList.contains("sheet-hidden")).toBe(false);
  });

  it("steps through the speech guide and supports Focus mode dimming", () => {
    act(() => {
      root.render(<Flow2App />);
    });

    // Focus mode starts enabled by default -> non-active columns dimmed
    expect(host.querySelectorAll(".cell-dim").length).toBeGreaterThan(0);

    // Toggle Focus mode off -> no cells dimmed
    const focusCheckbox = host.querySelector('.focus-toggle input[type="checkbox"]') as HTMLInputElement;
    act(() => {
      focusCheckbox.click();
    });
    expect(host.querySelectorAll(".cell-dim")).toHaveLength(0);

    // Step forward and back
    expect(host.querySelector(".bubble-title")?.textContent).toContain("Pro Constructive");
    act(() => {
      findButtonByText(host, /Next speech/i).click();
    });
    expect(host.querySelector(".bubble-title")?.textContent).toContain("Con Constructive");
    act(() => {
      findButtonByText(host, /Prev speech/i).click();
    });
    expect(host.querySelector(".bubble-title")?.textContent).toContain("Pro Constructive");
  });

  it("supports typing, Enter to add sub-point, tag cycling, Ctrl+D mark, reply link, and ballot voting", () => {
    act(() => {
      root.render(<Flow2App />);
    });

    const firstSheet = host.querySelector(".sheet-wrap") as HTMLElement;
    const firstInput = firstSheet.querySelector(".item-input") as HTMLTextAreaElement;
    expect(firstInput).toBeTruthy();

    act(() => {
      setInputValue(firstInput, "Contention 1: Stability");
    });

    act(() => {
      firstInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });

    const firstCellItems = firstSheet.querySelector(".cell")!.querySelectorAll(".item");
    expect(firstCellItems).toHaveLength(2);

    // Toggle Dropped mark with Ctrl+D
    act(() => {
      firstInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "d", ctrlKey: true, bubbles: true, cancelable: true }),
      );
    });
    expect(firstCellItems[0]!.classList.contains("item-dropped")).toBe(true);

    // Cycle tag button -> Turn ("T")
    const tagBtn = firstCellItems[0]!.querySelector(".item-num") as HTMLButtonElement;
    act(() => {
      tagBtn.click();
    });
    expect(tagBtn.textContent).toBe("T");

    // Click reply button -> linked reply chip in next visible column
    const replyBtn = firstCellItems[0]!.querySelector(".reply-tool") as HTMLButtonElement;
    act(() => {
      replyBtn.click();
    });
    const replyChip = firstSheet.querySelector(".reply-chip");
    expect(replyChip).toBeTruthy();
    expect(replyChip!.textContent).toContain("#1");

    // Vote for Pro in ballot
    const votePro = host.querySelector(".winner-btn.btn-pro") as HTMLButtonElement;
    act(() => {
      votePro.click();
    });
    expect(votePro.getAttribute("aria-pressed")).toBe("true");
  });

  it("prompts for confirmation before clearing a non-blank round with New round", () => {
    act(() => {
      root.render(<Flow2App />);
    });

    act(() => {
      findButtonByText(host, /See an example round/i).click();
    });

    act(() => {
      findButtonByText(host, /New round/i).click();
    });

    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog).toBeTruthy();

    act(() => {
      findButtonByText(dialog as HTMLElement, /Start new round|Clear/i).click();
    });

    const topicBox = host.querySelector("#flow2-field-topic") as HTMLTextAreaElement;
    // Resetting to a blank round restores the default NSDA topic and clears flow text
    expect(topicBox.value).toContain("North Atlantic Treaty Organization");
    const firstInput = host.querySelector(".sheet-wrap .item-input") as HTMLTextAreaElement;
    expect(firstInput.value).toBe("");
  });
});
