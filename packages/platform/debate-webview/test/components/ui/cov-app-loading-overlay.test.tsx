/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("../../../src/ui/loaders/LoadingAnimation", () => ({ LoadingAnimation: () => <div data-testid="spinner" /> }));

import { LoadingOverlay } from "../../../src/components/ui/LoadingOverlay";
import { cleanup, installDomShims, mount } from "../../helpers/dom";

const overlay = () => document.querySelector<HTMLElement>("[data-loading-overlay]");
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeAll(() => installDomShims());
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LoadingOverlay", () => {
  it("waits out the show delay before rendering, even when mounted active", () => {
    mount(<LoadingOverlay active />);
    expect(overlay()).toBeNull();
    advance(999);
    expect(overlay()).toBeNull();
    advance(1);
    expect(overlay()).not.toBeNull();
    expect(document.querySelector("[data-testid=spinner]")).not.toBeNull();
  });

  it("never appears for a load that finishes inside the delay", () => {
    const view = mount(<LoadingOverlay active />);
    advance(500);
    view.rerender(<LoadingOverlay active={false} />);
    advance(5000);
    expect(overlay()).toBeNull();
  });

  it("fades out, then unmounts after the fade-out time", () => {
    const view = mount(<LoadingOverlay active />);
    advance(1000);
    expect(overlay()!.className).toContain("opacity-100");
    view.rerender(<LoadingOverlay active={false} />);
    expect(overlay()!.className).toContain("opacity-0");
    expect(overlay()!.className).toContain("pointer-events-none");
    advance(399);
    expect(overlay()).not.toBeNull();
    advance(1);
    expect(overlay()).toBeNull();
  });

  it("honours custom show-delay and fade-out durations", () => {
    const view = mount(<LoadingOverlay active showDelayMs={10} fadeOutMs={20} />);
    advance(10);
    expect(overlay()).not.toBeNull();
    view.rerender(<LoadingOverlay active={false} showDelayMs={10} fadeOutMs={20} />);
    advance(20);
    expect(overlay()).toBeNull();
  });

  it("labels the overlay with a string label and shows it as text", () => {
    mount(<LoadingOverlay active label="Loading cards" showDelayMs={0} />);
    advance(0);
    expect(overlay()!.getAttribute("aria-label")).toBe("Loading cards");
    expect(overlay()!.getAttribute("aria-live")).toBe("polite");
    expect(overlay()!.querySelector("p")!.textContent).toBe("Loading cards");
  });

  it("falls back to 'Loading' as its accessible name, with no caption, for a missing label", () => {
    mount(<LoadingOverlay active showDelayMs={0} />);
    advance(0);
    expect(overlay()!.getAttribute("aria-label")).toBe("Loading");
    expect(overlay()!.querySelector("p")).toBeNull();
  });

  it("places a node label below the animation instead of as the caption", () => {
    mount(<LoadingOverlay active label={<button>Cancel</button>} showDelayMs={0} />);
    advance(0);
    expect(overlay()!.getAttribute("aria-label")).toBe("Loading");
    expect(overlay()!.querySelector("p")).toBeNull();
    expect(overlay()!.querySelector("button")!.textContent).toBe("Cancel");
  });

  it("only captures pointer events when passthrough is set", () => {
    mount(<LoadingOverlay active passthrough showDelayMs={0} />);
    advance(0);
    expect(overlay()!.className).toContain("pointer-events-auto");
  });
});
