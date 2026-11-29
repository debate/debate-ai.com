/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FeaturesPanel } from "../../../src/lib/ui/features/FeaturesPanel";
import { APP_FEATURES, buildFeatureSections } from "../../../src/lib/feature-catalog";
import { README_VIDEO } from "../../../src/lib/ui/features/readme-media";
import { LATEST_VIDEOS } from "../../../src/lib/ui/features/recent-media";
import { allByText, change, click, cleanup, flush, installDomShims, jsonResponse, mockFetch, mount } from "../../helpers/dom";

const sections = buildFeatureSections(APP_FEATURES);
const tabs = () => [...document.querySelectorAll<HTMLElement>("[role=tab]")];
const panelId = () => document.querySelector("[data-testid^=features-tabpanel-]")!.getAttribute("data-testid");
const searchBox = () => document.querySelector<HTMLInputElement>("input[aria-label='Search features']")!;

const OUTLINE = {
  id: "o1",
  title: "Climate Aff Outline",
  href: "/outlines/o1",
  formatLabel: "LD",
  topicCode: "ld-26",
  topicName: "Climate",
  updatedAt: new Date().toISOString(),
};

beforeAll(() => installDomShims());
beforeEach(() => {
  window.history.replaceState({}, "", "/");
  mockFetch([
    { match: "latest-videos", respond: [] },
    { match: "latest-outlines", respond: [] },
  ]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FeaturesPanel interaction", () => {
  it("starts on the first category and switches tab on click", async () => {
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe(`features-tabpanel-${sections[0].category}`);
    const second = tabs()[1];
    click(second);
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(panelId()).toBe(`features-tabpanel-${sections[1].category}`);
    for (const entry of sections[1].entries) {
      expect(document.querySelector(`a[href="${entry.href}"]`)).toBeTruthy();
    }
  });

  it("opens the tab named by a #<category> hash, ignoring unknown hashes", async () => {
    window.history.replaceState({}, "", `/#${sections[2].category}`);
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe(`features-tabpanel-${sections[2].category}`);
    cleanup();
    window.history.replaceState({}, "", "/#not-a-category");
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe(`features-tabpanel-${sections[0].category}`);
  });

  it("filters the tabs and the grid while typing, and says when nothing matches", async () => {
    mount(<FeaturesPanel />);
    await flush();
    const target = sections.at(-1)!.entries[0];
    change(searchBox(), target.title);
    expect(tabs().length).toBeLessThan(sections.length);
    // The first tab emptied, so a tab that still has matches shows instead.
    expect(panelId()).not.toBe(`features-tabpanel-${sections[0].category}`);
    expect(document.querySelector(`[data-testid^=features-tabpanel-] a[href="${target.href}"]`)).toBeTruthy();

    change(searchBox(), "zzzz-no-such-feature-zzzz");
    expect(document.body.textContent).toContain('No features match "zzzz-no-such-feature-zzzz".');
    expect(tabs()).toHaveLength(0);

    change(searchBox(), "");
    expect(tabs()).toHaveLength(sections.length);
  });

  it("keeps the chosen tab when a search still matches it", async () => {
    mount(<FeaturesPanel />);
    await flush();
    click(tabs()[1]);
    const inSecond = sections[1].entries[0];
    change(searchBox(), inSecond.title);
    expect(panelId()).toBe(`features-tabpanel-${sections[1].category}`);
  });

  it("shows only the entries it is given", async () => {
    const one = APP_FEATURES.filter((entry) => entry.category === sections[0].category).slice(0, 1);
    mount(<FeaturesPanel entries={one} />);
    await flush();
    // A single category needs no tab row.
    expect(tabs()).toHaveLength(0);
    expect(document.querySelectorAll(`[data-testid^=features-tabpanel-] a[href="${one[0].href}"]`).length).toBeGreaterThan(0);
  });
});

describe("FeaturesPanel homepage data", () => {
  it("replaces the placeholder videos with what the API returns", async () => {
    const video = { ...LATEST_VIDEOS[0], id: "fresh", title: "Brand new upload", watchUrl: "/videos/fresh" };
    mockFetch([
      { match: "latest-videos", respond: [video] },
      { match: "latest-outlines", respond: [] },
    ]);
    mount(<FeaturesPanel />);
    await flush();
    const links = [...document.querySelectorAll<HTMLAnchorElement>("section[aria-label='Latest videos'] a")];
    expect(links.some((a) => a.getAttribute("href") === "/videos/fresh")).toBe(true);
    expect(links.some((a) => a.title === LATEST_VIDEOS[0].title)).toBe(false);
  });

  it("keeps the placeholders when the API returns nothing or fails", async () => {
    mockFetch([
      { match: "latest-videos", respond: {}, status: 500 },
      { match: "latest-outlines", respond: [] },
    ]);
    mount(<FeaturesPanel />);
    await flush();
    const titles = [...document.querySelectorAll<HTMLAnchorElement>("section[aria-label='Latest videos'] a")].map((a) => a.title);
    expect(titles).toContain(LATEST_VIDEOS[0].title);
  });

  it("shows the outline strip once real files arrive", async () => {
    mockFetch([
      { match: "latest-videos", respond: [] },
      { match: "latest-outlines", respond: [OUTLINE] },
    ]);
    mount(<FeaturesPanel />);
    await flush();
    const strip = document.querySelector("[data-testid=latest-outlines]")!;
    expect(strip.textContent).toContain("Climate Aff Outline");
    expect(strip.querySelector("a")!.getAttribute("href")).toBe("/outlines/o1");
  });

  it("copes with an outlines response that isn't JSON, and with a failed request", async () => {
    mockFetch([
      { match: "latest-videos", respond: [] },
      { match: "latest-outlines", respond: new Response("<html>", { status: 200 }) },
    ]);
    mount(<FeaturesPanel />);
    await flush();
    expect(document.querySelector("[data-testid=latest-outlines]")).toBeNull();

    cleanup();
    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<FeaturesPanel />);
    await flush();
    expect(document.querySelector("[data-testid=features-panel]")).toBeTruthy();
    expect(document.querySelector("[data-testid=latest-outlines]")).toBeNull();
  });

  it("ignores responses that arrive after unmount", async () => {
    let release!: (value: Response) => void;
    globalThis.fetch = vi.fn(() => new Promise<Response>((resolve) => (release = resolve))) as unknown as typeof fetch;
    const view = mount(<FeaturesPanel />);
    view.unmount();
    release(jsonResponse([{ ...LATEST_VIDEOS[0], title: "late" }]));
    await flush();
    expect(document.body.textContent).toBe("");
  });
});

describe("FeaturesPanel intro video", () => {
  it("swaps the poster for the embed when played", async () => {
    mount(<FeaturesPanel />);
    await flush();
    expect(document.querySelector("iframe")).toBeNull();
    click(document.querySelector("button[aria-label^='Play video']")!);
    const frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toContain(`youtube-nocookie.com/embed/${README_VIDEO.id}`);
    expect(frame.title).toBe(README_VIDEO.title);
  });

  it("does not start the embed when the 'Watch on YouTube' link is clicked", async () => {
    mount(<FeaturesPanel />);
    await flush();
    const link = allByText("Watch on YouTube", "a")[0] as HTMLAnchorElement;
    const stop = vi.fn();
    link.addEventListener("click", (event) => {
      stop(event.defaultPrevented);
      event.preventDefault();
    });
    click(link);
    expect(document.querySelector("iframe")).toBeNull();
    expect(stop).toHaveBeenCalled();
  });
});
