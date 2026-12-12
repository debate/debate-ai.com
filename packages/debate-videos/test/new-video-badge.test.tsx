// @vitest-environment jsdom
/**
 * @fileoverview Result New badge dismiss behaviour and results controls menu.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { click, mount, type Mounted } from "./helpers/mount";
import { NewVideoBadge } from "../src/components/videos/card/NewVideoBadge";
import { LibraryResultsControls } from "../src/components/videos/search/LibraryResultsControls";
import { TooltipProvider } from "../src/ui/primitives/tooltip";
import {
  clearAllNewBadgeDismissals,
  clearedNewVideoIds,
} from "../src/state/videoNewBadgeDismissals";
import {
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

describe("LibraryResultsControls", () => {
  it("clears visible new ids, hides a category, and resets", async () => {
    view = await mount(
      <TooltipProvider>
        <LibraryResultsControls visibleNewVideoIds={["vid-a", "vid-b"]} />
      </TooltipProvider>,
    );

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="clear-all-new"]')!);
    expect(clearedNewVideoIds().has("vid-a")).toBe(true);
    expect(clearedNewVideoIds().has("vid-b")).toBe(true);

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="hide-categories"]')!);
    const list = document.querySelector('[data-testid="hide-categories-list"]');
    expect(list).toBeTruthy();
    const pf = Array.from(document.querySelectorAll("label")).find((el) =>
      el.textContent?.includes("PF"),
    );
    const checkbox = pf?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await click(checkbox);
    expect(readVideoResultsPreferences().hiddenStyles).toContain(2);

    await click(view.container.querySelector('[data-testid="library-results-controls"]')!);
    await click(view.container.querySelector('[data-testid="reset-results-defaults"]')!);
    expect(clearedNewVideoIds().size).toBe(0);
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([]);
  });
});
