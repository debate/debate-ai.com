/**
 * Minimal React-in-jsdom helpers for the cov-* component tests: mount with
 * `react-dom/client` inside `act`, plus the layout shims Radix reaches for.
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export function installDomShims(): void {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.setPointerCapture ??= () => {};
}

const mounted: { root: Root; container: HTMLElement }[] = [];

export function mount(ui: ReactNode): { container: HTMLElement; root: Root; rerender(next: ReactNode): void; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(ui));
  mounted.push({ root, container });
  return {
    container,
    root,
    rerender: (next) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

export function cleanup(): void {
  while (mounted.length) {
    const { root, container } = mounted.pop()!;
    try {
      act(() => root.unmount());
    } catch {
      // already unmounted by the test
    }
    container.remove();
  }
  document.body.innerHTML = "";
}

export async function flush(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

export function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}

/** Radix opens menus on `pointerdown`, not click. */
export function pointerDown(el: Element): void {
  act(() => {
    const event = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: false });
    el.dispatchEvent(event);
  });
}

export function keyDown(el: Element, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

/** Flushes until `check` passes (for lazily imported modules), or throws after `timeoutMs`. */
export async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await flush(1);
  }
}
