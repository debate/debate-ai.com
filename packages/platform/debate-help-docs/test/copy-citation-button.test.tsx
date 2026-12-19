/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { CITATION_COPIED_MS, CopyCitationButton } from "../components/guides/copy-citation-button";

const CITATION = "Debate AI Institute. “A Paper.” Journal of Argument Intelligence 1, no. 1 (2027): 1–37.";

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

async function render(onLinkClick = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <a href="/journal/a-paper" onClick={onLinkClick}>
        <CopyCitationButton text={CITATION} />
      </a>,
    ),
  );
  return { button: container.querySelector("button")!, onLinkClick };
}

describe("CopyCitationButton", () => {
  it("copies the citation, says Copied for a moment, and does not follow the card's link", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { button, onLinkClick } = await render();
    expect(button.getAttribute("data-citation-copy")).toBe("idle");
    expect(button.getAttribute("aria-label")).toBe("Copy citation");
    expect(button.textContent).not.toMatch(/copy citation/i);
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.querySelector("span")).toBeNull();

    await act(async () => {
      button.click();
    });
    expect(writeText).toHaveBeenCalledWith(CITATION);
    expect(onLinkClick).not.toHaveBeenCalled();
    expect(button.getAttribute("data-citation-copy")).toBe("copied");
    expect(button.getAttribute("aria-label")).toBe("Copied");
    expect(button.textContent).not.toMatch(/copied/i);
    expect(container!.querySelector("[role='status']")?.textContent).toBe("Copied");

    await act(async () => {
      vi.advanceTimersByTime(CITATION_COPIED_MS);
    });
    expect(button.getAttribute("data-citation-copy")).toBe("idle");
  });
});
