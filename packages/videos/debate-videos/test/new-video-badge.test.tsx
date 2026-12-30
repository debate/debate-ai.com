// @vitest-environment jsdom
/**
 * @fileoverview Result New badge dismiss behaviour and results controls menu.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { click, mount, type Mounted } from "./helpers/mount";
import { NewVideoBadge } from "../src/components/videos/card/NewVideoBadge";
import { LibraryResultsControls } from "../src/components/videos/search/LibraryResultsControls";
import { TooltipProvider } from "../src/ui/primitives/tooltip";
import {
  clearAllNewBadgeDismissals,
  clearedNewVideoIds,
} from "../src/state/videoNewBadgeDismissals";
import {
  markAllNewBadgesSeen,
  readVideoResultsPreferences,
  resetVideoResultsPreferences,
} from "../src/state/videoResultsPreferences";

vi.mock("@debate-ai/research-evidence/src/account-sync/tool-record-mirror", () => ({
  mirrorToolRecordSave: vi.fn(),
  mirrorToolRecordDelete: vi.fn(),
  mirrorToolRecordsClear: vi.fn(),
}));
vi.mock("@debate-ai/research-evidence/src/account-sync/sign-in-prompt", () => ({
  requireSignIn: vi.fn(),
}));

let view: Mounted | null = null;

beforeEach(() => {
  localStorage.clear();
  clearAllNewBadgeDismissals();
  resetVideoResultsPreferences();
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  localStorage.clear();
});

describe("NewVideoBadge", () => {
  it("calls onDismiss when clicked and stops bubbling", async () => {
    const onDismiss = vi.fn();
    const onParent = vi.fn();
    view = await mount(
      <div onClick={onParent}>
        <NewVideoBadge onDismiss={onDismiss} />
      </div>,
    );
    const badge = view.container.querySelector('[data-testid="video-new-badge"]') as HTMLButtonElement;
    await click(badge);
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onParent).not.toHaveBeenCalled();
  });
});

const SAMPLE_STATS = {
  summary: { totalViews: 100, totalVideos: 10, totalChannels: 2, totalDebateStyles: 4 },
  byChannel: [{ channel: "Test Channel", totalViews: 100, videoCount: 10, avgViewsPerVideo: 10 }],
  byDebateStyle: [],
  byYear: [{ year: "2024", totalViews: 100, videoCount: 10, avgViewsPerVideo: 10 }],
};

describe("LibraryResultsControls", () => {
  it("clears visible new ids, stamps seen-through, hides a category, and resets", async () => {
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls visibleNewVideoIds={["vid-a", "vid-b"]} />
      </TooltipProvider>,
    );

    const beforeClear = Date.now();
    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="clear-all-new"]')!);
    expect(clearedNewVideoIds().has("vid-a")).toBe(true);
    expect(clearedNewVideoIds().has("vid-b")).toBe(true);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBeGreaterThanOrEqual(beforeClear);

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="hide-categories"]')!);
    const list = document.querySelector('[data-testid="hide-categories-list"]');
    expect(list).toBeTruthy();
    expect(document.body.textContent).toContain("Debate formats");
    expect(document.body.textContent).toContain("Lecture categories");
    expect(document.querySelector('[data-testid="reset-results-defaults"]')?.textContent).toContain(
      "Reset all hidden",
    );
    const pf = Array.from(document.querySelectorAll("label")).find((el) =>
      el.textContent?.includes("PF"),
    );
    const checkbox = pf?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await click(checkbox);
    expect(readVideoResultsPreferences().hiddenStyles).toContain(2);

    const topic = Array.from(
      document.querySelectorAll('[data-testid="hide-lecture-categories-list"] label'),
    ).find((el) => el.textContent?.includes("Topic Lectures"));
    const topicCheckbox = topic?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await click(topicCheckbox);
    expect(readVideoResultsPreferences().hiddenLectureCategories).toContain("topic_lectures");

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    expect(view.container.querySelector('[data-testid="reset-results-defaults"]')).toBeNull();
    expect(view.container.querySelector('[role="menu"]')?.textContent).not.toContain("Reset all hidden");

    const reset = document.querySelector('[data-testid="reset-results-defaults"]') as HTMLButtonElement;
    expect(reset).toBeTruthy();
    expect(reset.textContent).toContain("Reset all hidden");
    await click(reset);
    expect(clearedNewVideoIds().size).toBe(0);
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([]);
    expect(readVideoResultsPreferences().hiddenLectureCategories).toEqual([]);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(0);
    expect(document.querySelector('[data-testid="hide-categories-list"]')).toBeNull();
  });

  it("markAllNewBadgesSeen advances the watermark without clearing per-id dismissals", () => {
    markAllNewBadgesSeen(1_700_000_000_000);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(1_700_000_000_000);
    markAllNewBadgesSeen(1_600_000_000_000);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(1_700_000_000_000);
  });

  it("opens Top Channels Stats and Add to the library from the results menu", async () => {
    const onSortChange = vi.fn();
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls
          youtubeStats={SAMPLE_STATS}
          sortOrder="Recency"
          onSortChange={onSortChange}
        />
      </TooltipProvider>,
    );

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    const menu = view.container.querySelector('[role="menu"]')!;
    const labels = [...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim());
    expect(labels).toEqual([
      "Sort by views",
      "Clear all new",
      "Hide categories…",
      "Top Channels Stats",
      "Add to the library",
    ]);
    expect(menu.textContent).not.toContain("Reset all hidden");
    expect(view.container.querySelector('[data-testid="switch-view-mode"]')).toBeNull();

    await click(view.container.querySelector('[data-testid="sort-by-date"]')!);
    expect(onSortChange).toHaveBeenCalledWith("Views");

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="top-channels-stats"]')!);
    expect(document.body.textContent).toContain("Top Channels Stats");

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="add-to-library"]')!);
    expect(document.body.textContent).toContain("Submissions go to the moderators");
  });

  it("labels the sort item for the other direction when sorted by views", async () => {
    const onSortChange = vi.fn();
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls sortOrder="Views" onSortChange={onSortChange} />
      </TooltipProvider>,
    );
    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    expect(view.container.querySelector('[data-testid="sort-by-date"]')?.textContent).toBe(
      "Sort by date",
    );
    await click(view.container.querySelector('[data-testid="sort-by-date"]')!);
    expect(onSortChange).toHaveBeenCalledWith("Recency");
  });

  it("omits the stats entry when youtube stats are unavailable", async () => {
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls />
      </TooltipProvider>,
    );
    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    expect(view.container.querySelector('[data-testid="top-channels-stats"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="sort-by-date"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="switch-view-mode"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="add-to-library"]')).toBeTruthy();
  });

  it("switches grid and row layout from the results controls menu", async () => {
    const onViewModeChange = vi.fn();
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls viewMode="list" onViewModeChange={onViewModeChange} />
      </TooltipProvider>,
    );

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    expect(view.container.querySelector('[role="menu"]')?.textContent).not.toContain("Reset all hidden");
    const item = view.container.querySelector('[data-testid="switch-view-mode"]');
    expect(item?.textContent).toBe("Switch to grid view");
    await click(item!);
    expect(onViewModeChange).toHaveBeenCalledWith("grid");
    expect(view.container.querySelector('[role="menu"]')).toBeNull();

    await view.rerender(
      <TooltipProvider>
        <LibraryResultsControls viewMode="grid" onViewModeChange={onViewModeChange} />
      </TooltipProvider>,
    );
    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    expect(view.container.querySelector('[data-testid="switch-view-mode"]')?.textContent).toBe(
      "Switch to row view",
    );
    await click(view.container.querySelector('[data-testid="switch-view-mode"]')!);
    expect(onViewModeChange).toHaveBeenCalledWith("list");
  });
});
