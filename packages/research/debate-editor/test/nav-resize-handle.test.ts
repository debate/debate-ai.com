import { afterEach, describe, expect, it } from "vite-plus/test";
import { installNavResizeHandle } from "../src/editor/nav-panel";
import { settings } from "../src/editor/settings";

function drag(handle: HTMLElement, host: HTMLElement, from: number, to: number): void {
  host.getBoundingClientRect = () => ({ width: from }) as DOMRect;
  handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: from }));
  window.dispatchEvent(new MouseEvent("mousemove", { clientX: to }));
  window.dispatchEvent(new MouseEvent("mouseup", { clientX: to }));
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.removeProperty("--nav-width");
});

describe("outline resize handle", () => {
  it("drags the outline narrower than the old 280px floor, down to 180px", () => {
    const host = document.createElement("aside");
    document.body.appendChild(host);
    const handle = installNavResizeHandle(host);
    expect(handle.getAttribute("role")).toBe("separator");

    drag(handle, host, 300, 220);
    expect(document.documentElement.style.getPropertyValue("--nav-width")).toBe("220px");

    drag(handle, host, 220, 40);
    expect(document.documentElement.style.getPropertyValue("--nav-width")).toBe("180px");
    expect(typeof settings.get("navWidth")).toBe("number");
  });
});
