/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FeaturesPanel } from "../../../src/lib/ui/features/FeaturesPanel";
import { APP_FEATURES, buildFeatureSections } from "../../../src/lib/feature-catalog";
import { README_VIDEO } from "../../../src/lib/ui/features/readme-media";
import { LATEST_VIDEOS } from "../../../src/lib/ui/features/recent-media";
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups";
import {
  allByText,
  change,
  click,
  cleanup,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  type FetchCall,
} from "../../helpers/dom";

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
    {
      match: "/api/downloads/click",
      respond: {
        ok: true,
        counts: {
          "chrome-extension": 0,
          windows: 0,
          macos: 0,
          linux: 0,
          ios: 0,
          android: 0,
        },
        total: 0,
      },
    },
  ]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FeaturesPanel interaction", () => {
  it("lands on the Mission & Overview tab, with Evidence & Research second, and switches tab on click", async () => {
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe("features-tabpanel-cards");
    expect(tabs()[0].textContent).toContain("Mission & Overview");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs()[1].textContent).toContain("Evidence & Research");
    expect(tabs()).toHaveLength(sections.length + 1);
    const second = tabs()[1];
    click(second);
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(panelId()).toBe(`features-tabpanel-${sections[0].category}`);
    for (const entry of sections[0].entries) {
      expect(document.querySelector(`a[href="${entry.href}"]`)).toBeTruthy();
    }
    click(tabs()[2]);
    expect(panelId()).toBe(`features-tabpanel-${sections[1].category}`);
    click(tabs()[0]);
    expect(panelId()).toBe("features-tabpanel-cards");
  });

  it("opens the tab named by a #<category> hash, ignoring unknown hashes", async () => {
    window.history.replaceState({}, "", `/#${sections[2].category}`);
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe(`features-tabpanel-${sections[2].category}`);
    cleanup();
    window.history.replaceState({}, "", "/#cards-vision");
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe("features-tabpanel-cards");
    cleanup();
    window.history.replaceState({}, "", "/#not-a-category");
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe("features-tabpanel-cards");
  });

  it("moves between tabs with the arrow, Home and End keys, selecting the one it lands on", async () => {
    mount(<FeaturesPanel />);
    await flush();
    const key = (name: string) => {
      act(() => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
        );
      });
    };
    // Only the selected tab is in the tab order.
    expect(tabs().map((tab) => tab.tabIndex)).toEqual(tabs().map((_, i) => (i === 0 ? 0 : -1)));
    tabs()[0].focus();
    key("ArrowDown");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(panelId()).toBe(`features-tabpanel-${sections[0].category}`);
    expect(tabs()[1].tabIndex).toBe(0);
    key("ArrowRight");
    expect(panelId()).toBe(`features-tabpanel-${sections[1].category}`);
    key("ArrowUp");
    key("ArrowLeft");
    expect(panelId()).toBe("features-tabpanel-cards");
    key("ArrowUp");
    expect(document.activeElement).toBe(tabs().at(-1));
    expect(panelId()).toBe(`features-tabpanel-${sections.at(-1)!.category}`);
    key("ArrowDown");
    expect(panelId()).toBe("features-tabpanel-cards");
    key("End");
    expect(panelId()).toBe(`features-tabpanel-${sections.at(-1)!.category}`);
    key("Home");
    expect(panelId()).toBe("features-tabpanel-cards");
    key("a");
    expect(panelId()).toBe("features-tabpanel-cards");
  });

  it("opens the Mission & Overview tab for the #cards hash", async () => {
    window.history.replaceState({}, "", `/#${sections[2].category}`);
    mount(<FeaturesPanel />);
    await flush();
    cleanup();
    window.history.replaceState({}, "", "/#cards");
    mount(<FeaturesPanel />);
    await flush();
    expect(panelId()).toBe("features-tabpanel-cards");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("shows the category tabs in a sidebar with an icon and count each, and no documentation links on cards", async () => {
    mount(<FeaturesPanel />);
    await flush();
    const sidebar = document.querySelector("[data-testid=features-sidebar]")!;
    expect(sidebar.querySelectorAll("[role=tab]")).toHaveLength(sections.length + 1);
    for (const tab of tabs()) expect(tab.querySelector("svg")).toBeTruthy();
    expect(tabs()[0].textContent).toBe("Mission & Overview4");
    expect(tabs()[1].textContent).toBe(`${sections[0].label}${sections[0].entries.length}`);
    click(tabs()[1]);
    expect(document.querySelector("[data-testid=features-layout]")!.contains(document.querySelector("[data-testid^=features-tabpanel-]"))).toBe(true);
    expect(document.querySelector("a[aria-label^='Read docs for']")).toBeNull();
    expect(document.querySelector("[data-testid^=features-tabpanel-]")!.textContent).not.toContain("Documentation");
  });

  it("filters the category tabs and the grid while typing, and says when nothing matches", async () => {
    mount(<FeaturesPanel />);
    await flush();
    const target = sections.at(-1)!.entries[0];
    change(searchBox(), target.title);
    expect(tabs().length).toBeLessThan(sections.length + 1);
    // Mission & Overview is only the default, so a search lands on a category that matches.
    expect(panelId()).not.toBe("features-tabpanel-cards");
    expect(panelId()).not.toBe(`features-tabpanel-${sections[0].category}`);
    expect(document.querySelector(`[data-testid^=features-tabpanel-] a[href="${target.href}"]`)).toBeTruthy();

    change(searchBox(), "zzzz-no-such-feature-zzzz");
    expect(document.body.textContent).toContain('No features match "zzzz-no-such-feature-zzzz".');
    // A lone Mission & Overview tab needs no tab row.
    expect(tabs()).toHaveLength(0);

    change(searchBox(), "");
    expect(tabs()).toHaveLength(sections.length + 1);
    expect(panelId()).toBe("features-tabpanel-cards");
  });

  it("keeps the chosen tab when a search still matches it", async () => {
    mount(<FeaturesPanel />);
    await flush();
    click(tabs()[2]);
    const inSecond = sections[1].entries[0];
    change(searchBox(), inSecond.title);
    expect(panelId()).toBe(`features-tabpanel-${sections[1].category}`);
  });

  it("leaves Mission & Overview when a search is typed on it", async () => {
    mount(<FeaturesPanel />);
    await flush();
    click(tabs()[0]);
    change(searchBox(), sections[0].entries[0].title);
    expect(panelId()).toBe(`features-tabpanel-${sections[0].category}`);
  });

  it("shows only the entries it is given", async () => {
    const one = APP_FEATURES.filter((entry) => entry.category === sections[0].category).slice(0, 1);
    mount(<FeaturesPanel entries={one} cards={false} />);
    await flush();
    // A single category needs no tab row.
    expect(tabs()).toHaveLength(0);
    expect(document.querySelectorAll(`[data-testid^=features-tabpanel-] a[href="${one[0].href}"]`).length).toBeGreaterThan(0);
  });
});

describe("FeaturesPanel top of page", () => {
  afterEach(() => {
    localStorage.removeItem("favorite-tools");
    localStorage.removeItem("recent-tools");
  });

  it("has no Your tools strip, even with starred tools, and opens with the latest videos", async () => {
    localStorage.setItem("favorite-tools", JSON.stringify([ALL_TOOLS[0].href]));
    mount(<FeaturesPanel />);
    await flush();
    expect(document.querySelector("[data-testid=your-tools]")).toBeNull();
    expect(document.body.textContent).not.toContain("Your tools");
    expect(document.querySelector("section[aria-label='Latest videos']")).toBeTruthy();
    expect(document.body.textContent).toContain("Fiat dream to destiny");
  });
});

describe("FeaturesPanel homepage data", () => {
  it("shows four Skeleton thumbnails while latest videos are still loading", async () => {
    let releaseVideos!: (value: Response) => void;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("latest-videos")) {
        return new Promise<Response>((resolve) => {
          releaseVideos = resolve;
        });
      }
      return jsonResponse([]);
    }) as unknown as typeof fetch;
    mount(<FeaturesPanel />);
    await flush();
    const section = document.querySelector("section[aria-label='Latest videos']")!;
    expect(section.getAttribute("aria-busy")).toBe("true");
    expect(
      document.querySelectorAll('.da-marquee-track > [data-testid="latest-video-skeleton"]'),
    ).toHaveLength(4);
    expect(document.querySelector('[data-testid="latest-video-tile"]')).toBeNull();
    releaseVideos(jsonResponse([]));
    await flush();
    expect(section.getAttribute("aria-busy")).toBeNull();
    expect(document.querySelector('[data-testid="latest-video-skeleton"]')).toBeNull();
  });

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
    const tile = document.querySelector<HTMLAnchorElement>('[data-testid="latest-video-tile"]')!;
    expect(tile.className).toContain("w-[148px]");
    expect(tile.className).toContain("sm:w-[176px]");
    expect(tile.querySelector(".aspect-video")).toBeTruthy();
    expect(tile.querySelector(".line-clamp-2")).toBeTruthy();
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
    expect(document.querySelector('[data-testid="latest-video-skeleton"]')).toBeNull();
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

describe("iOS sideload download", () => {
  const IPA =
    "https://github.com/debate/debate-ai.com/releases/download/native-wrapper-v1.0.0/debate-ai-1.0.0-ios-arm64-unsigned-sideload.ipa";
  const GUIDE = "https://iphonecaptain.com/how-to-sideload-iphone-ipad-2026/";
  const cell = () => document.querySelector<HTMLElement>("[data-testid=desktop-download-ios]")!;

  it("opens only the dialog on a click of the badge, leaving the download link alone and not opening the guide", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mount(<FeaturesPanel />);
    await flush();
    const badge = cell().querySelector<HTMLAnchorElement>("a")!;
    expect(badge.getAttribute("href")).toBe(IPA);
    expect(document.querySelector("[data-testid=ios-sideload-dialog]")).toBeNull();

    // Seen after React's handlers have run; then stop jsdom from "navigating".
    let preventedByHandlers: boolean | undefined;
    document.addEventListener(
      "click",
      (e) => {
        preventedByHandlers = e.defaultPrevented;
        e.preventDefault();
      },
      { once: true },
    );
    badge.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await flush();

    expect(preventedByHandlers).toBe(false);
    expect(open).not.toHaveBeenCalled();
    const dialog = document.querySelector("[data-testid=ios-sideload-dialog]")!;
    expect(dialog.textContent).toContain("Sideload Debate AI on iPhone/iPad");
    expect(dialog.textContent).toContain("download of the Debate AI .ipa has started");
    const guide = dialog.querySelector<HTMLAnchorElement>("[data-testid=ios-sideload-guide-link]")!;
    expect(guide.textContent).toContain("Open sideload guide");
    expect(guide.getAttribute("href")).toBe(GUIDE);
    expect(guide.getAttribute("target")).toBe("_blank");
    expect(guide.getAttribute("rel")).toBe("noopener noreferrer");
    const again = dialog.querySelector<HTMLAnchorElement>("[data-testid=ios-download-again-link]")!;
    expect(again.textContent).toBe("Download .ipa again");
    expect(again.getAttribute("href")).toBe(IPA);
  });

  it("opens only the dialog from the .ipa (sideload) link, without opening the guide", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mount(<FeaturesPanel />);
    await flush();
    const link = [...cell().querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === ".ipa (sideload)")!;
    expect(link.getAttribute("href")).toBe(IPA);
    link.addEventListener("click", (e) => e.preventDefault(), { once: true });
    click(link);
    await flush();
    expect(open).not.toHaveBeenCalled();
    expect(document.querySelector("[data-testid=ios-sideload-dialog]")).not.toBeNull();
  });

  it("does not open the dialog from the other platforms' downloads, and does not call window.open from the dialog's links", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mount(<FeaturesPanel />);
    await flush();
    for (const id of ["windows", "macos", "linux"]) {
      const link = document.querySelector<HTMLAnchorElement>(`[data-testid=desktop-download-${id}] a`)!;
      link.addEventListener("click", (e) => e.preventDefault(), { once: true });
      click(link);
    }
    await flush();
    expect(open).not.toHaveBeenCalled();
    expect(document.querySelector("[data-testid=ios-sideload-dialog]")).toBeNull();

    const badge = cell().querySelector<HTMLAnchorElement>("a")!;
    badge.addEventListener("click", (e) => e.preventDefault(), { once: true });
    click(badge);
    await flush();
    expect(open).not.toHaveBeenCalled();
    expect(document.querySelector("[data-testid=ios-sideload-dialog]")).not.toBeNull();
    const again = document.querySelector<HTMLAnchorElement>("[data-testid=ios-download-again-link]")!;
    again.addEventListener("click", (e) => e.preventDefault(), { once: true });
    click(again);
    await flush();
    expect(open).not.toHaveBeenCalled();
  });
});

describe("download counters", () => {
  it("POSTs each of the six store targets when their badge link is clicked", async () => {
    const posts: string[] = [];
    mockFetch([
      { match: "latest-videos", respond: [] },
      { match: "latest-outlines", respond: [] },
      {
        match: "/api/downloads/click",
        respond: (call: FetchCall) => {
          if (call.method === "POST") {
            const body = (call.body ?? {}) as { target?: string };
            posts.push(body.target ?? "");
            return {
              ok: true,
              inserted: true,
              counts: {
                "chrome-extension": posts.includes("chrome-extension") ? 1 : 0,
                windows: posts.includes("windows") ? 1 : 0,
                macos: posts.includes("macos") ? 1 : 0,
                linux: posts.includes("linux") ? 1 : 0,
                ios: posts.includes("ios") ? 1 : 0,
                android: posts.includes("android") ? 1 : 0,
              },
              total: posts.length,
            };
          }
          return {
            ok: true,
            counts: {
              "chrome-extension": 0,
              windows: 0,
              macos: 0,
              linux: 0,
              ios: 0,
              android: 0,
            },
            total: 0,
          };
        },
      },
    ]);

    mount(<FeaturesPanel />);
    await flush();

    const targets = [
      ["extension-download", "chrome-extension"],
      ["desktop-download-windows", "windows"],
      ["desktop-download-macos", "macos"],
      ["desktop-download-linux", "linux"],
      ["desktop-download-ios", "ios"],
      ["app-downloads", "android"],
    ] as const;

    for (const [testId, target] of targets) {
      const link = document.querySelector<HTMLAnchorElement>(`[data-testid=${testId}] a`)!;
      link.addEventListener("click", (e) => e.preventDefault(), { once: true });
      click(link);
      await flush();
      expect(posts.at(-1)).toBe(target);
    }
    expect(posts).toEqual([
      "chrome-extension",
      "windows",
      "macos",
      "linux",
      "ios",
      "android",
    ]);
  });
});

describe("download button autoHighlight", () => {
  const GLOW = "ring-yellow-400";

  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (linux) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/26.0",
    });
  });

  it("glows the store badges that match the visitor OS (Windows + Chrome extension)", async () => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });
    mount(<FeaturesPanel />);
    await flush();

    const highlighted = (testId: string) =>
      document.querySelector<HTMLAnchorElement>(`[data-testid=${testId}] a`)!.className.includes(GLOW);

    expect(highlighted("extension-download")).toBe(true);
    expect(highlighted("desktop-download-windows")).toBe(true);
    expect(highlighted("desktop-download-macos")).toBe(false);
    expect(highlighted("desktop-download-linux")).toBe(false);
    expect(highlighted("desktop-download-ios")).toBe(false);
    expect(highlighted("app-downloads")).toBe(false);
  });

  it("glows Android when the visitor is on Android", async () => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    });
    mount(<FeaturesPanel />);
    await flush();

    expect(
      document.querySelector<HTMLAnchorElement>("[data-testid=app-downloads] a")!.className,
    ).toContain(GLOW);
    expect(
      document.querySelector<HTMLAnchorElement>("[data-testid=desktop-download-windows] a")!.className,
    ).not.toContain(GLOW);
  });
});

describe("Chrome extension download button tooltip", () => {
  const link = () => document.querySelector<HTMLAnchorElement>("[data-testid=extension-download] a")!;

  it("is a link to the Chrome Web Store whose accessible description is the feature list", async () => {
    mount(<FeaturesPanel />);
    await flush();
    expect(link().getAttribute("href")).toContain("chromewebstore.google.com/detail/");
    expect(link().getAttribute("target")).toBe("_blank");
    const described = document.getElementById(link().getAttribute("aria-describedby")!)!;
    expect(described.textContent).toContain("Read cards on the page.");
    expect(described.textContent).toContain("Already cut? The popup checks the page");
    expect(described.textContent).not.toContain("Already cut?.");
  });

  it("shows the four-item tooltip on keyboard focus and hides it on Escape", async () => {
    mount(<FeaturesPanel />);
    await flush();
    expect(document.querySelector("[data-testid=extension-tooltip]")).toBeNull();
    await act(async () => {
      link().focus();
    });
    await flush();
    const tip = document.querySelector("[data-testid=extension-tooltip]")!;
    expect(tip).toBeTruthy();
    expect(tip.querySelectorAll("li")).toHaveLength(4);
    expect(tip.textContent).toContain("Search any selection. Select text and press ` to search it");
    expect(tip.className).toContain("max-w-xs");
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flush();
    expect(document.querySelector("[data-testid=extension-tooltip]")).toBeNull();
  });
});
