// @vitest-environment jsdom
/**
 * @fileoverview Hidden debate styles drop their category labels from the
 * results gallery (format cards) as well as from the video feed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isFormatsCategoryLabelHidden,
  isResultsLabelHidden,
} from "../src/lib/hidden-style-labels";
import {
  resetVideoResultsPreferences,
  setStyleHidden,
} from "../src/state/videoResultsPreferences";
import { mount, type Mounted } from "./helpers/mount";
import { FormatBadgeCards } from "../src/components/navigation/category-gallery/FormatBadgeCards";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: unknown }) => (
    <a href={href} {...rest}>
      {children as never}
    </a>
  ),
}));
vi.mock("@debate-ai/rankings/src/leaderboard/leaderboardUtils", () => ({
  DIVISION_CONFIG: [
    { value: "NDT", logoSrc: "/ndt.png" },
    { value: "VCX", logoSrc: "/vcx.png" },
    { value: "VPF", logoSrc: "/vpf.png" },
    { value: "VLD", logoSrc: "/vld.png" },
  ],
}));

let view: Mounted | null = null;

beforeEach(() => {
  localStorage.clear();
  resetVideoResultsPreferences();
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  localStorage.clear();
  resetVideoResultsPreferences();
});

describe("hidden-style-labels helpers", () => {
  it("maps format and collection ids onto debate styles", () => {
    expect(isResultsLabelHidden("pf", [2])).toBe(true);
    expect(isResultsLabelHidden("pf", [3])).toBe(false);
    expect(isResultsLabelHidden("speech", [2, 3, 5])).toBe(false);
    expect(isFormatsCategoryLabelHidden("WSD", [5])).toBe(true);
    expect(isFormatsCategoryLabelHidden("Demo Debates", [5])).toBe(false);
  });
});

describe("FormatBadgeCards with hidden styles", () => {
  it("omits a format card when its style is hidden", async () => {
    setStyleHidden(2, true);
    view = await mount(<FormatBadgeCards />);
    const html = view.container.innerHTML;
    expect(html).toContain("College Policy");
    expect(html).toContain("Individual");
    expect(html).not.toContain(">Forum<");
    expect(html).not.toContain('href="/videos/pf"');
  });
});
