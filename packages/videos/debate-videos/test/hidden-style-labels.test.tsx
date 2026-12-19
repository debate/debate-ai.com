// @vitest-environment jsdom
/**
 * @fileoverview Hidden debate styles drop their category labels from the
 * results gallery (format cards) as well as from the video feed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  isFormatsCategoryLabelHidden,
  isResultsLabelHidden,
} from "../src/lib/hidden-style-labels";
import {
  resetVideoResultsPreferences,
  setLectureCategoryHidden,
  setStyleHidden,
} from "../src/state/videoResultsPreferences";
import { mount, type Mounted } from "./helpers/mount";
import { FormatBadgeCards } from "../src/components/navigation/category-gallery/FormatBadgeCards";
import { LectureCategoryGridGallery } from "../src/components/navigation/category-gallery/LectureCategoryGridGallery";
import type { LectureCategoryFacet } from "../src/types/videos";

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

describe("LectureCategoryGridGallery with hidden lecture categories", () => {
  const categories: LectureCategoryFacet[] = [
    {
      key: "topic_lectures",
      label: "Topic Lectures",
      count: 4,
      newCount: 0,
      maxViews: 100,
    },
    {
      key: "critique___critical_theory",
      label: "Critique / Critical Theory",
      count: 2,
      newCount: 0,
      maxViews: 50,
    },
    {
      key: "demo_debates",
      label: "Demo Debates",
      count: 3,
      newCount: 0,
      maxViews: 80,
    },
  ];

  it("omits a lecture shelf card when its category is hidden", async () => {
    setLectureCategoryHidden("topic_lectures", true);
    view = await mount(<LectureCategoryGridGallery categories={categories} />);
    const html = view.container.innerHTML;
    expect(html).toContain("Critique");
    expect(html).toContain("Demo Debates");
    expect(html).not.toContain("Topic Lectures");
    expect(html).not.toContain('href="/lectures/topic_lectures"');
  });
});
