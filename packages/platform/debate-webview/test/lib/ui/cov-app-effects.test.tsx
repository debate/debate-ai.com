/** @vitest-environment jsdom */
/**
 * @fileoverview The dependency-free marketing effects: scroll-reveal, the
 * hue-shifting spotlight card, count-up, and their static wrappers.
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AuroraBackdrop, CountUp, Marquee, Pill, Reveal, SpotlightCard, cardHueShift } from "../../../src/lib/ui/features/effects";
import { cleanup, mount } from "../../helpers/dom";

type ObserverCallback = (entries: Array<{ isIntersecting: boolean }>) => void;
let observers: Array<{ callback: ObserverCallback; options: IntersectionObserverInit | undefined; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }>;
let reducedMotion: boolean;
let frames: Array<(now: number) => void>;

function installObserver() {
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: ObserverCallback, options?: IntersectionObserverInit) {
        observers.push({ callback, options, observe: this.observe, disconnect: this.disconnect });
      }
    },
  );
}
const intersect = (index = observers.length - 1, isIntersecting = true) =>
  act(() => observers[index].callback([{ isIntersecting }]));

beforeEach(() => {
  reducedMotion = false;
  frames = [];
  window.matchMedia = ((query: string) => ({ matches: reducedMotion, media: query })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("requestAnimationFrame", (cb: (now: number) => void) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  installObserver();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cardHueShift", () => {
  it("is zero for the first card and always lands in [0, 360)", () => {
    expect(cardHueShift(0)).toBe(0);
    for (let i = 0; i < 200; i++) {
      const hue = cardHueShift(i, 123);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
    }
  });

  it("spreads neighbouring cards by the golden angle", () => {
    expect(cardHueShift(1)).toBe(Math.round(137.508));
    expect(cardHueShift(2)).toBe(Math.round(275.016));
    const hues = [0, 1, 2, 3].map((i) => cardHueShift(i));
    for (let i = 1; i < hues.length; i++) expect(Math.abs(hues[i] - hues[i - 1])).toBeGreaterThan(60);
  });

  it("applies the page's random offset", () => {
    expect(cardHueShift(0, 90)).toBe(90);
    expect(cardHueShift(0, 450)).toBe(90);
  });

  it("wraps negative offsets into range", () => {
    expect(cardHueShift(0, -30)).toBe(330);
  });
});

describe("Reveal", () => {
  it("starts hidden with its stagger delay, then shows once it intersects and stops observing", () => {
    const view = mount(<Reveal delay={150}>content</Reveal>);
    const el = view.container.firstElementChild as HTMLElement;
    expect(el.dataset.daReveal).toBe("hidden");
    expect(el.style.getPropertyValue("--da-reveal-delay")).toBe("150ms");
    expect(observers[0].observe).toHaveBeenCalledWith(el);
    intersect(0, false);
    expect(el.dataset.daReveal).toBe("hidden");
    intersect(0, true);
    expect(el.dataset.daReveal).toBe("shown");
    expect(observers[0].disconnect).toHaveBeenCalled();
    expect(el.textContent).toBe("content");
  });

  it("renders as the requested element and keeps its class", () => {
    const view = mount(
      <Reveal as="section" className="hero">
        x
      </Reveal>,
    );
    const el = view.container.firstElementChild!;
    expect(el.tagName).toBe("SECTION");
    expect(el.className).toBe("hero");
  });

  it("shows immediately where IntersectionObserver is missing", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const view = mount(<Reveal>x</Reveal>);
    expect((view.container.firstElementChild as HTMLElement).dataset.daReveal).toBe("shown");
  });

  it("disconnects its observer on unmount", () => {
    const view = mount(<Reveal>x</Reveal>);
    view.unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });
});

describe("SpotlightCard", () => {
  const root = (view: ReturnType<typeof mount>) => view.container.firstElementChild as HTMLElement;
  const spotlight = (view: ReturnType<typeof mount>) => root(view).querySelectorAll<HTMLElement>("[aria-hidden]")[1];

  function hover(el: Element, type: "mouseover" | "mouseout") {
    act(() => {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: document.body }));
    });
  }

  it("is untinted without a hueShift, and tinted with one", () => {
    const plain = mount(<SpotlightCard>a</SpotlightCard>);
    expect(root(plain).className).not.toContain("da-card-tint");
    expect(root(plain).style.getPropertyValue("--da-card-hue")).toBe("");
    const tinted = mount(<SpotlightCard hueShift={200}>a</SpotlightCard>);
    expect(root(tinted).className).toContain("da-card-tint");
    expect(root(tinted).style.getPropertyValue("--da-card-hue")).toBe("200");
  });

  it("draws the rotating border beam unless turned off", () => {
    expect(root(mount(<SpotlightCard>a</SpotlightCard>)).className).toContain("da-border-beam");
    expect(root(mount(<SpotlightCard beam={false}>a</SpotlightCard>)).className).not.toContain("da-border-beam");
  });

  it("follows the pointer relative to the card and switches the highlight on and off", () => {
    const view = mount(<SpotlightCard spotlightSize={100}>a</SpotlightCard>);
    vi.spyOn(root(view), "getBoundingClientRect").mockReturnValue({ left: 10, top: 20 } as DOMRect);
    expect(spotlight(view).style.opacity).toBe("0");
    act(() => {
      root(view).dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 60, clientY: 90 }));
    });
    expect(spotlight(view).style.opacity).toBe("1");
    expect(spotlight(view).style.background).toContain("100px circle at 50px 70px");
    hover(root(view), "mouseout");
    expect(spotlight(view).style.opacity).toBe("0");
  });

  it("re-randomizes the hue on every hover by 60-299 degrees", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const view = mount(<SpotlightCard hueShift={100}>a</SpotlightCard>);
    hover(root(view), "mouseover");
    expect(root(view).style.getPropertyValue("--da-card-hue")).toBe("160");
    hover(root(view), "mouseout");
    hover(root(view), "mouseover");
    expect(root(view).style.getPropertyValue("--da-card-hue")).toBe("220");
  });

  it("wraps the randomized hue past 360 and starts from 0 when the card had no hue", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const view = mount(<SpotlightCard>a</SpotlightCard>);
    hover(root(view), "mouseover");
    const offset = Math.floor(0.99 * 240) + 60;
    expect(root(view).style.getPropertyValue("--da-card-hue")).toBe(String(offset % 360));
  });

  it("keeps its hue on hover when randomizeOnHover is off", () => {
    const view = mount(
      <SpotlightCard hueShift={100} randomizeOnHover={false}>
        a
      </SpotlightCard>,
    );
    hover(root(view), "mouseover");
    expect(root(view).style.getPropertyValue("--da-card-hue")).toBe("100");
  });

  it("follows a changed hueShift prop", () => {
    const view = mount(<SpotlightCard hueShift={10}>a</SpotlightCard>);
    view.rerender(<SpotlightCard hueShift={300}>a</SpotlightCard>);
    expect(root(view).style.getPropertyValue("--da-card-hue")).toBe("300");
  });
});

describe("CountUp", () => {
  const text = (view: ReturnType<typeof mount>) => view.container.textContent;

  it("rewinds to zero, waits to be seen, then eases up to the value", () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const view = mount(<CountUp value={100} durationMs={1000} />);
    expect(text(view)).toBe("0");
    expect(observers[0].options?.threshold).toBe(0.4);
    intersect(0);
    expect(observers[0].disconnect).toHaveBeenCalled();
    act(() => frames.shift()!(1500));
    const halfway = Number(text(view));
    expect(halfway).toBe(Math.round(100 * (1 - Math.pow(0.5, 3))));
    act(() => frames.shift()!(2000));
    expect(text(view)).toBe("100");
    expect(frames).toHaveLength(0);
  });

  it("ignores a non-intersecting entry", () => {
    const view = mount(<CountUp value={50} />);
    intersect(0, false);
    expect(frames).toHaveLength(0);
    expect(text(view)).toBe("0");
  });

  it("shows the final number at once for reduced motion", () => {
    reducedMotion = true;
    const view = mount(<CountUp value={42} />);
    expect(text(view)).toBe("42");
    expect(observers).toHaveLength(0);
  });

  it("shows the final number at once without IntersectionObserver", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(mount(<CountUp value={7} />).container.textContent).toBe("7");
  });

  it("re-runs for a new value and cleans up on unmount", () => {
    const view = mount(<CountUp value={10} />);
    view.rerender(<CountUp value={20} />);
    expect(observers).toHaveLength(2);
    expect(observers[0].disconnect).toHaveBeenCalled();
    view.unmount();
    expect(observers[1].disconnect).toHaveBeenCalled();
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });
});

describe("static wrappers", () => {
  it("Marquee renders its children twice (the second hidden from assistive tech) and sets speed and direction", () => {
    const view = mount(
      <Marquee durationSeconds={12} reverse className="extra">
        <b>item</b>
      </Marquee>,
    );
    expect(view.container.querySelectorAll("b")).toHaveLength(2);
    expect(view.container.querySelector("[aria-hidden] b")).toBeTruthy();
    const track = view.container.querySelector<HTMLElement>(".da-marquee-track")!;
    expect(track.style.getPropertyValue("--da-marquee-duration")).toBe("12s");
    expect(track.style.animationDirection).toBe("reverse");
    expect(view.container.firstElementChild!.className).toContain("extra");
  });

  it("Marquee defaults to a 40s forward pass", () => {
    const view = mount(<Marquee>x</Marquee>);
    const track = view.container.querySelector<HTMLElement>(".da-marquee-track")!;
    expect(track.style.getPropertyValue("--da-marquee-duration")).toBe("40s");
    expect(track.style.animationDirection).toBe("normal");
  });

  it("AuroraBackdrop is decorative and takes extra classes", () => {
    const view = mount(<AuroraBackdrop className="hero-bg" />);
    const el = view.container.firstElementChild!;
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.className).toContain("hero-bg");
    expect(el.querySelectorAll(".da-aurora-blob")).toHaveLength(3);
  });

  it("Pill wraps its text", () => {
    const view = mount(<Pill className="mine">New</Pill>);
    expect(view.container.textContent).toBe("New");
    expect(view.container.firstElementChild!.className).toContain("mine");
  });
});
