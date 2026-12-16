/**
 * Minimal React-in-jsdom helpers for site-config editor / gate tests.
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
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.setPointerCapture ??= () => {};
}

const mounted: { root: Root; container: HTMLElement }[] = [];

export function mount(ui: ReactNode): { container: HTMLElement; unmount(): void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(ui));
  mounted.push({ root, container });
  return {
    container,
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
      // already unmounted
    }
    container.remove();
  }
  document.body.innerHTML = "";
}

export function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}

export async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
