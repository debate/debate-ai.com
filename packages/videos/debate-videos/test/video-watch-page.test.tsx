// @vitest-environment jsdom
/**
 * @fileoverview The watch page's half of the one-player rule.
 *
 * The library allows exactly one YouTube embed at a time — two fight over
 * playback and over picture-in-picture — so this page does not add one beside
 * the floating popout player, it takes over from it. That handoff is the
 * riskiest thing in the page and the part with no visible symptom when it
 * breaks: get it wrong in one direction and two embeds play at once, wrong in
 * the other and a debater loses their place mid-round.
 *
 * Four things are pinned here:
 *   - mounting claims playback, and the iframe handle the toolbar posts to;
 *   - the embed opens at the video's saved second, not at zero;
 *   - unmounting hands the tracked position back and releases the claim;
 *   - closing the video hands nothing back — it was closed on purpose.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vite-plus/test";
import { createElement, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

// The page's sidebar is a `react-resizable-panels` group, which observes its
// panels' sizes; jsdom has no ResizeObserver, so give it an inert one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const push: Mock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({}),
  usePathname: () => "/videos/watch/round-3-OXdffJy8HIs",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className, title }: { href: string; children?: ReactNode; className?: string; title?: string }) =>
    createElement("a", { href, className, title }, children),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string }).src, alt }),
}));

// Neither the transcript nor the page metadata is under test here, and both
// are fetched on mount — answer them with nothing so the page renders the
// no-captions shape without reaching the network.
vi.mock("grab-url", () => ({
  default: async (path: string) =>
    path === "transcript" ? { videoId: "x", snippets: [] } : {},
}));

const { VideoWatchPage } = await import("../src/panels/watch/VideoWatchPage")
const { useVideoPlayerStore, videoPlayerIframeRef } = await import("../src/state/videoPlayerStore")
const { saveVideoTimestamp } = await import("../src/state/videoPlayerPersistence")
const { videoWatchHref } = await import("../src/lib/video-slug")
const { resetRevealedDecisions } = await import("../src/hooks/useDecisionReveal")
const { resetRoundDecisions } = await import("../src/hooks/useRoundDecision")
import type { VideoType } from "../src/types/videos"

const VIDEO_ID = "OXdffJy8HIs"
const video = [
  VIDEO_ID,
  "Round 3 — Dartmouth vs Michigan",
  "2022-03-25",
  "NDT",
  1234,
  "A debate round.",
  1,
  "2022 NDT",
] as unknown as VideoType

const store = () => useVideoPlayerStore.getState()

let container: HTMLDivElement
let root: Root

/** Feed the page a playback position the way the real embed does. */
function reportPlaybackTime(seconds: number) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://www.youtube.com",
        data: JSON.stringify({ event: "infoDelivery", info: { currentTime: seconds } }),
      }),
    )
  })
}

function mount(node = createElement(VideoWatchPage, { video })) {
  act(() => {
    root.render(node)
  })
}

function unmount() {
  act(() => {
    root.unmount()
  })
}

beforeEach(() => {
  localStorage.clear()
  push.mockClear()
  videoPlayerIframeRef.current = null
  useVideoPlayerStore.setState({
    activeVideoId: null,
    activeVideoTitle: null,
    activeVideoMeta: null,
    isMinimized: false,
    isPlaying: false,
    playbackRate: 1,
    queue: [],
    startTime: 0,
    theaterVideoId: null,
    getCurrentTimeRef: null,
  })
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  container.remove()
})

describe("VideoWatchPage playback handoff", () => {
  it("claims playback and the shared iframe handle on mount", () => {
    mount()

    // The floating player reads `theaterVideoId` to stand down; without this
    // there would be two embeds playing the same video at once.
    expect(store().theaterVideoId).toBe(VIDEO_ID)
    expect(store().activeVideoId).toBe(VIDEO_ID)
    expect(store().activeVideoTitle).toBe("Round 3 — Dartmouth vs Michigan")
    // `sendYouTubeCommand` posts to this handle — the toolbar and the
    // slow-the-spread toggle drive whichever embed owns it.
    expect(videoPlayerIframeRef.current).not.toBeNull()
    expect(container.querySelector("iframe")?.getAttribute("src")).toContain(
      `/embed/${VIDEO_ID}`,
    )

    unmount()
  })

  it("opens the embed at the video's saved second", () => {
    saveVideoTimestamp(VIDEO_ID, 128)
    mount()

    const src = container.querySelector("iframe")?.getAttribute("src") ?? ""
    expect(new URL(src).searchParams.get("start")).toBe("128")

    unmount()
  })

  it("hands the tracked position back to the popout player on the way out", () => {
    mount()
    reportPlaybackTime(96.5)
    unmount()

    // Released, so the floating player renders again...
    expect(store().theaterVideoId).toBeNull()
    // ...and resumes where this page left off rather than restarting.
    expect(store().activeVideoId).toBe(VIDEO_ID)
    expect(store().startTime).toBe(96.5)
  })

  it("pops out at the video's saved second, not 0, when toggled before any playback report arrives", () => {
    // Moving the iframe into the PiP window forces it to reload, so the embed
    // is rebuilt from `resumeSeconds` — seeded from `currentTimeRef` at the
    // moment of the toggle. Only `infoDelivery` broadcasts ever advance that
    // ref past its initial value, so toggling PiP in the gap before the first
    // one arrives must not lose the second the video actually opened at.
    Object.defineProperty(window, "documentPictureInPicture", {
      configurable: true,
      value: { window: null, requestWindow: () => new Promise<Window>(() => {}) },
    })
    saveVideoTimestamp(VIDEO_ID, 128)
    mount()

    // No `reportPlaybackTime` here — the embed's first `infoDelivery`
    // broadcast never arrives before PiP is toggled.
    act(() => {
      container.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click()
    })
    const pipButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Picture-in-picture"]',
    )
    expect(pipButton).not.toBeNull()
    act(() => {
      pipButton!.click()
    })

    const src = container.querySelector("iframe")?.getAttribute("src") ?? ""
    expect(new URL(src).searchParams.get("start")).toBe("128")

    unmount()
    Reflect.deleteProperty(window, "documentPictureInPicture")
  })

  it("navigates when something else makes a different video active", async () => {
    mount()

    // A related card, or the queue advancing, goes through the same store
    // action — the page follows it into that video's URL instead of swapping
    // the embed behind an address that no longer describes it.
    await act(async () => {
      store().setActiveVideo("dQw4w9WgXcQ", "Round 4")
    })

    expect(push).toHaveBeenCalledWith(videoWatchHref("Round 4"))

    unmount()
  })
})

describe("VideoWatchPage fullscreen", () => {
  it("fullscreens the video wrapper alone, not the surrounding title/description stage", () => {
    // jsdom has no real Fullscreen API — record which element each call was
    // made on so the test can tell "the video" from "the whole left column".
    const requestedOn: HTMLElement[] = []
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: function requestFullscreen(this: HTMLElement) {
        requestedOn.push(this)
        return Promise.resolve()
      },
    })

    mount()

    const videoWrapper = container.querySelector("iframe")!.parentElement as HTMLElement
    const stage = videoWrapper.parentElement as HTMLElement

    act(() => {
      container.querySelector<HTMLButtonElement>('[aria-label="Open"]')!.click()
    })
    const fullscreenButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Fullscreen"]',
    )
    expect(fullscreenButton).not.toBeNull()
    act(() => {
      fullscreenButton!.click()
    })

    expect(requestedOn).toEqual([videoWrapper])
    expect(requestedOn).not.toContain(stage)

    unmount()
    Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen")
  })
})

describe("VideoWatchPage round badge", () => {
  const roundVideo = (level: string) =>
    [VIDEO_ID, "Round", "2022-03-25", "NDT", 1234, "A debate round.", 1, "Harvard", level] as unknown as VideoType

  it("stacks the bracket size over the round name, directly under the tournament", () => {
    mount(createElement(VideoWatchPage, { video: roundVideo("Quarters") }))
    const top = [...container.querySelectorAll("span")].find((el) => el.textContent === "Top 8")
    expect(top).toBeTruthy()
    expect(top!.nextElementSibling?.textContent).toBe("Quarters")
    const column = top!.closest("div.flex-col")!
    expect(column.className).toContain("gap-0")
    expect(column.firstElementChild?.tagName).toBe("BUTTON")
    expect(column.children).toHaveLength(3)
    expect(column.lastElementChild?.getAttribute("data-testid")).toBe("watch-format-stack")
    unmount()
  })

  it("offers View tournament bracket when the tournament name is clicked", () => {
    mount(createElement(VideoWatchPage, { video: roundVideo("Finals") }))
    const tournamentButton = container.querySelector<HTMLButtonElement>('[data-testid="tournament-name-button"]')
    expect(tournamentButton).toBeTruthy()
    act(() => {
      tournamentButton!.click()
    })
    expect(document.querySelector('[data-testid="view-tournament-bracket"]')?.textContent).toBe("View tournament bracket")
    unmount()
  })

  it("keeps a final on a single row", () => {
    mount(createElement(VideoWatchPage, { video: roundVideo("Finals") }))
    const spans = [...container.querySelectorAll("span")]
    expect(spans.some((el) => el.textContent === "Final")).toBe(true)
    expect(spans.some((el) => /^Top \d+$/.test(el.textContent ?? ""))).toBe(false)
    unmount()
  })
});

describe("VideoWatchPage reveal decision", () => {
  const SPOILER_TEAM = "Kentucky AB";
  const round = (affWin: boolean | null, decision: string | null) =>
    [VIDEO_ID, "Round", "2022-03-25", "NDT", 1234, "A debate round.", 1, "Harvard", "Finals", "Harker LL", SPOILER_TEAM, affWin, decision] as unknown as VideoType;
  const lecture = [VIDEO_ID, "Lecture", "2022-03-25", "NDT", 1234, "A lecture.", "Kritiks"] as unknown as VideoType;

  let decisionRequests: string[];
  function stubDecision(body: unknown) {
    decisionRequests = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.startsWith("/api/videos/decision")) {
          decisionRequests.push(url);
          return new Response(JSON.stringify(body), { status: 200 });
        }
        if (url.startsWith("/api/videos/votes")) {
          return new Response(JSON.stringify({ aff: 0, neg: 0, signedIn: false, myVote: null }), { status: 200 });
        }
        throw new Error("offline");
      }),
    );
  }
  const scales = () => container.querySelector<HTMLButtonElement>('[aria-label="Reveal decision"]');
  const click = async (el: HTMLElement) => {
    await act(async () => {
      el.click();
    });
  };

  beforeEach(() => {
    resetRevealedDecisions();
    resetRoundDecisions();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers the scales button on a round with no stored decision, and asks nothing until it is clicked", async () => {
    stubDecision({ status: "unknown", source: null, affWin: null, decision: null, judges: [], url: null });
    mount(createElement(VideoWatchPage, { video: round(null, null) }));
    expect(scales()).not.toBeNull();
    expect(container.querySelector('[data-testid="watch-decision"]')).toBeNull();
    expect(decisionRequests).toEqual([]);
    unmount();
  });

  it("shows ? when no result can be found", async () => {
    stubDecision({ status: "unknown", source: null, affWin: null, decision: null, judges: [], url: null });
    mount(createElement(VideoWatchPage, { video: round(null, null) }));
    await click(scales()!);
    expect(decisionRequests).toEqual([`/api/videos/decision?id=${VIDEO_ID}`]);
    expect(container.querySelector('[data-testid="decision-unknown"]')?.textContent).toContain("?");
    expect(container.querySelector('[data-testid="decision-summary"]')).toBeNull();
    unmount();
  });

  it("shows a looked-up decision with each judge under the team card and beside Reveal Decision, and rings the winner", async () => {
    stubDecision({
      status: "known",
      source: "tabroom",
      affWin: false,
      decision: "2-1",
      judges: [
        { name: "Ann Lee", side: "neg", squirreled: false },
        { name: "Bo Kim", side: "neg", squirreled: false },
        { name: "Cy Diaz", side: "aff", squirreled: true },
      ],
      url: "https://www.tabroom.com/index/tourn/results/round_results.mhtml?tourn_id=1&round_id=2",
    });
    mount(createElement(VideoWatchPage, { video: round(null, null) }));
    await click(scales()!);
    const text = container.querySelector('[data-testid="watch-decision"]')?.textContent ?? "";
    expect(text).toContain(`${SPOILER_TEAM} (Neg)`);
    expect(text).toContain("2-1");
    const names = (side: string) =>
      [...container.querySelectorAll(`[data-testid="team-card-judges-${side}"] li`)].map((li) => li.textContent);
    expect(names("neg")).toEqual(["Ann Lee", "Bo Kim"]);
    expect(names("aff")).toEqual(["Cy Diaz*"]);
    const revealNames = (side: string) =>
      [...container.querySelectorAll(`[data-testid="decision-judges-${side}"] li`)].map((li) => li.textContent);
    expect(revealNames("neg")).toEqual(["Ann Lee", "Bo Kim"]);
    expect(revealNames("aff")).toEqual(["Cy Diaz*"]);
    // The result's Tabroom page is not linked.
    expect(container.querySelector('a[href*="tabroom.com"]')).toBeNull();
    const negBadge = container.querySelector<HTMLElement>(`a[title^="Negative: ${SPOILER_TEAM}"]`);
    expect(negBadge?.className).toContain("border-amber-400");
    unmount();
  });

  it("uses the stored decision right away and lists judges under the Aff/Neg team cards and beside Reveal Decision", async () => {
    stubDecision({
      status: "known",
      source: "stored",
      affWin: true,
      decision: "3-0 Aff",
      judges: [{ name: "Ann Lee", side: "aff", squirreled: false }],
      url: null,
    });
    mount(createElement(VideoWatchPage, { video: round(true, "3-0 Aff") }));
    expect(container.textContent).not.toContain("3-0");
    await click(scales()!);
    expect(container.querySelector('[data-testid="decision-summary"]')?.textContent).toBe("Harker LL (Aff)  3-0");
    expect(container.querySelector('[data-testid="team-card-judges-aff"]')?.textContent).toContain("Ann Lee");
    expect(container.querySelector('[data-testid="decision-judges-aff"]')?.textContent).toContain("Ann Lee");
    unmount();
  });

  it("splits a 3-2 panel under the Aff/Neg team cards and beside Reveal Decision", async () => {
    stubDecision({
      status: "known",
      source: "college-debate-results",
      affWin: true,
      decision: "3-2",
      judges: [
        { name: "Judge One", side: "aff", squirreled: false },
        { name: "Judge Two", side: "aff", squirreled: false },
        { name: "Judge Three", side: "aff", squirreled: false },
        { name: "Judge Four", side: "neg", squirreled: true },
        { name: "Judge Five", side: "neg", squirreled: true },
      ],
      url: null,
    });
    mount(
      createElement(VideoWatchPage, {
        video: [
          VIDEO_ID,
          "Round",
          "2026-03-30",
          "NDT",
          1234,
          "A debate round.",
          4,
          "NDT 2026",
          "Semifinals",
          "CSU Long Beach OM",
          "Georgetown AC",
          true,
          "3-2",
        ] as unknown as VideoType,
      }),
    );
    expect(container.querySelector('[data-testid="team-card-judges-aff"]')).toBeNull();
    await click(scales()!);
    expect(container.querySelector('[data-testid="decision-summary"]')?.textContent).toContain(
      "CSU Long Beach OM (Aff)",
    );
    expect(container.querySelector('[data-testid="decision-summary"]')?.textContent).toContain("3-2");
    const names = (side: string) =>
      [...container.querySelectorAll(`[data-testid="team-card-judges-${side}"] li`)].map((li) => li.textContent);
    expect(names("aff")).toEqual(["Judge One", "Judge Two", "Judge Three"]);
    expect(names("neg")).toEqual(["Judge Four*", "Judge Five*"]);
    const revealNames = (side: string) =>
      [...container.querySelectorAll(`[data-testid="decision-judges-${side}"] li`)].map((li) => li.textContent);
    expect(revealNames("aff")).toEqual(["Judge One", "Judge Two", "Judge Three"]);
    expect(revealNames("neg")).toEqual(["Judge Four*", "Judge Five*"]);
    const affList = container.querySelector('[data-testid="team-card-judges-aff"]');
    const negList = container.querySelector('[data-testid="team-card-judges-neg"]');
    expect(affList?.className).not.toMatch(/text-red/);
    expect(negList?.querySelector("li")?.className).toMatch(/text-red/);
    expect(affList?.querySelector("li")?.className).toMatch(/text-blue/);
    unmount();
  });

  it("is not offered on a lecture", () => {
    stubDecision({});
    mount(createElement(VideoWatchPage, { video: lecture }));
    expect(scales()).toBeNull();
    expect(container.querySelector('[data-testid="watch-round-vote"]')).toBeNull();
    unmount();
  });

  it("offers community voting in the judging panel after Reveal decision", async () => {
    stubDecision({ status: "unknown", source: null, affWin: null, decision: null, judges: [], url: null });
    mount(createElement(VideoWatchPage, { video: round(null, null) }));
    expect(container.querySelector('[data-testid="watch-round-vote"]')).toBeNull();
    await click(scales()!);
    expect(container.querySelector('[data-testid="watch-decision"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="watch-round-vote"]')).not.toBeNull();
    unmount();
  });

  it("offers community voting on a redo video without Reveal decision", async () => {
    stubDecision({});
    const redo = [
      VIDEO_ID,
      "Practice Speech 2AR | 2016 Tournament of Champions LD Round 4",
      "2016-08-26",
      "DebateDrills",
      608,
      "A redo.",
      "Judge & Tournament Skills",
    ] as unknown as VideoType;
    mount(createElement(VideoWatchPage, { video: redo }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(scales()).toBeNull();
    expect(container.querySelector('[data-testid="watch-round-vote"]')).not.toBeNull();
    unmount();
  });
});

describe("VideoWatchPage header stacks", () => {
  it("puts the format badge under the round level and views under the season/month column", () => {
    // A known Top Pick id from TOP_PICK_BADGES so the header renders the medal.
    const topPickId = "V9MaoDDhLjs"
    const video = [
      topPickId,
      "Round",
      "2026-11-14",
      "NDT",
      9876,
      "A debate round.",
      1,
      "Harvard",
      "Doubles",
      "Harker LL",
      "Damien AS",
    ] as unknown as VideoType
    mount(createElement(VideoWatchPage, { video }))

    const formatStack = container.querySelector('[data-testid="watch-format-stack"]')
    expect(formatStack).toBeTruthy()
    expect(formatStack!.querySelector('[data-testid="format-badge"]')?.textContent).toMatch(/Policy/i)
    expect(formatStack!.lastElementChild?.getAttribute("data-testid")).toBe("format-badge")
    // The format badge sits under the round level in the tournament/round
    // column, not in the Top Pick column.
    const roundName = [...container.querySelectorAll("span")].find((el) => el.textContent === "Doubles" && el.children.length === 0)
    expect(roundName).toBeTruthy()
    const roundColumn = roundName!.closest("div.flex-col")!
    expect(roundColumn.contains(formatStack!)).toBe(true)
    expect(roundColumn.querySelector('[data-testid="format-badge"]')?.textContent).toMatch(/Policy/i)
    expect(formatStack!.previousElementSibling?.contains(roundName!)).toBe(true)

    const seasonStack = container.querySelector('[data-testid="watch-season-views-stack"]')
    expect(seasonStack).toBeTruthy()
    expect(seasonStack!.querySelector('[data-testid="video-date-badge"]')).toBeTruthy()
    // ViewCount shortens 9876 → "9.9k" under the season/month badges.
    expect(seasonStack!.lastElementChild?.textContent).toMatch(/9\.9k/)
    // Follow lives in the add-to-playlist dropdown, not the header or a
    // standalone toolbar control after Open.
    expect(seasonStack!.querySelector('[data-testid="follow-channel"]')).toBeNull()
    expect(container.querySelector('[data-testid="follow-channel"]')).toBeNull()

    const playlist = container.querySelector<HTMLButtonElement>(
      '[aria-label="Add to playlist"], [aria-label="Add to playlist (in a playlist)"]',
    )
    expect(playlist).toBeTruthy()
    act(() => {
      playlist!.click()
    })
    const follow = container.querySelector('[data-testid="follow-channel"]')
    expect(follow).toBeTruthy()
    expect(follow!.getAttribute("aria-label")).toMatch(/Follow NDT/)
    expect(follow!.closest('[role="menu"]')?.getAttribute("aria-label")).toMatch(/playlist/i)

    unmount()
  })
})

describe("VideoWatchPage lecture meta", () => {
  const lecture = [
    VIDEO_ID,
    "How to refute a kritik",
    "2025-12-12T12:00:00Z",
    "Super Debate",
    1234,
    "A lecture.",
    "Open Super Debates",
  ] as unknown as VideoType

  it("puts category, a single-line date, views and channel under the player", () => {
    mount(createElement(VideoWatchPage, { video: lecture }))

    const meta = container.querySelector('[data-testid="watch-lecture-meta"]')
    expect(meta).toBeTruthy()
    const iframe = container.querySelector("iframe")
    expect(iframe).toBeTruthy()
    // Meta sits after the player wrapper in the stage column.
    expect(
      iframe!.parentElement!.compareDocumentPosition(meta!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    expect(meta!.querySelector('[data-testid="watch-lecture-category"]')?.textContent).toBe(
      "Open Super Debates",
    )
    const date = meta!.querySelector('[data-testid="watch-lecture-date"]')
    expect(date?.textContent).toMatch(/Dec/)
    expect(date?.textContent).toMatch(/12/)
    expect(date?.textContent).toMatch(/2025/)
    // One readable line — not the season stack split across "25-26" / "Dec".
    expect(date?.className).toContain("whitespace-nowrap")
    expect(container.querySelector('[data-testid="watch-season-views-stack"]')).toBeNull()
    expect(container.querySelector('[data-testid="video-date-badge"]')).toBeNull()
    expect(meta!.querySelector('[data-testid="watch-lecture-views"]')?.textContent).toMatch(
      /1\.2k/,
    )
    expect(meta!.querySelector('[data-testid="watch-lecture-channel"]')?.textContent).toBe(
      "Super Debate",
    )

    unmount()
  })

  it("left-aligns the control strip when there are no round badges, without a play/pause button", () => {
    mount(createElement(VideoWatchPage, { video: lecture }))

    const row = container.querySelector('[data-testid="watch-toolbar-row"]')
    expect(row).toBeTruthy()
    expect(row!.className).toContain("justify-start")
    expect(row!.className).not.toContain("justify-between")
    expect(row!.querySelector('[aria-label="Play video"], [aria-label="Pause video"]')).toBeNull()

    unmount()
  })

  it("toggles play/pause with Space, but not while typing in a field", () => {
    mount()
    // Mount may autoplay; pin a known starting state for the shortcut.
    act(() => {
      store().setIsPlaying(false)
    })
    expect(store().isPlaying).toBe(false)

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }))
    })
    expect(store().isPlaying).toBe(true)

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }))
    })
    expect(store().isPlaying).toBe(false)

    const input = document.createElement("input")
    container.appendChild(input)
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }))
    })
    expect(store().isPlaying).toBe(false)

    unmount()
  })

  it("does not put lecture meta under a round", () => {
    mount()
    expect(container.querySelector('[data-testid="watch-lecture-meta"]')).toBeNull()
    const row = container.querySelector('[data-testid="watch-toolbar-row"]')
    expect(row!.className).toContain("justify-between")
    unmount()
  })
})

describe("VideoWatchPage title", () => {
  it("does not repeat the title under the player, leaving only a screen-reader heading", () => {
    const titled = [
      VIDEO_ID,
      "2018 Barkley Forum HS Policy Final: Greenhill #5 Eckert & Grimsley vs MBA BJ",
      "2018-02-04",
      "Barkley Forum",
      1234,
      "A debate round.\nSecond description line.",
      1,
      "2018 Barkley Forum",
    ] as unknown as VideoType
    mount(createElement(VideoWatchPage, { video: titled }))

    const stage = container.querySelector("iframe")!.parentElement!.parentElement as HTMLElement
    const headings = [...stage.querySelectorAll("h1")]
    expect(headings).toHaveLength(1)
    expect(headings[0].className).toContain("sr-only")

    const visibleTitle = [...stage.querySelectorAll("*")].filter(
      (el) =>
        el.children.length === 0 &&
        !el.className.toString().includes("sr-only") &&
        el.tagName !== "IFRAME" &&
        el.textContent?.trim() === headings[0].textContent?.trim(),
    )
    expect(headings[0].textContent).toBeTruthy()
    expect(visibleTitle).toHaveLength(0)

    unmount()
  })
})
