// @vitest-environment jsdom
/**
 * @fileoverview The channel sidebar's top News / Newsfeed / Forums links and
 * channel highlighting when those views are open.
 */

import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ForumChannelSidebar } from "../../../src/forums/ui/ForumChannelSidebar";
import { click, cleanup, find, findAll, mount } from "../../helpers/mount";

vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function sidebar(container: HTMLElement): HTMLElement {
  return find(container, "nav[aria-label='Forum channels']");
}

function navLink(container: HTMLElement, label: string): HTMLAnchorElement {
  const link = findAll<HTMLAnchorElement>(sidebar(container), "a").find((anchor) => {
    const text = anchor.textContent?.replace(/\s+/g, " ").trim() ?? "";
    return text === label || text.startsWith(`${label} `);
  });
  if (!link) throw new Error(`No sidebar link "${label}"`);
  return link;
}

describe("ForumChannelSidebar", () => {
  afterEach(async () => {
    await cleanup();
  });

  it("puts News, Newsfeed and Forums at the top with the right hrefs", async () => {
    const { container } = await mount(<ForumChannelSidebar category={null} />);

    expect(navLink(container, "News").getAttribute("href")).toBe("/news");
    expect(navLink(container, "Newsfeed").getAttribute("href")).toBe("/news?section=newsfeed");
    expect(navLink(container, "Forums").getAttribute("href")).toBe("/news?section=forums");
    expect(navLink(container, "All channels").getAttribute("href")).toBe("/news?section=forums");
    expect(navLink(container, "Stories").getAttribute("href")).toBe("/news?section=forums&view=news");
  });

  it("highlights Forums visually and leaves aria-current on All channels", async () => {
    const { container } = await mount(<ForumChannelSidebar category={null} />);

    expect(navLink(container, "Forums").className).toContain("bg-accent");
    expect(navLink(container, "Forums").getAttribute("aria-current")).toBeNull();
    expect(navLink(container, "News").getAttribute("aria-current")).toBeNull();
    expect(navLink(container, "All channels").getAttribute("aria-current")).toBe("page");
  });

  it("highlights News without marking a channel current", async () => {
    const { container } = await mount(<ForumChannelSidebar activeSection="news" category={null} />);

    expect(navLink(container, "News").getAttribute("aria-current")).toBe("page");
    expect(navLink(container, "Forums").getAttribute("aria-current")).toBeNull();
    expect(navLink(container, "All channels").getAttribute("aria-current")).toBeNull();
  });

  it("calls onSelectSection for a plain click on Newsfeed", async () => {
    const onSelectSection = vi.fn();
    const { container } = await mount(
      <ForumChannelSidebar activeSection="news" category={null} onSelectSection={onSelectSection} />,
    );

    await click(navLink(container, "Newsfeed"));
    expect(onSelectSection).toHaveBeenCalledWith("newsfeed");
  });

  it("keeps a selected channel current only while Forums is open", async () => {
    const { container, rerender } = await mount(
      <ForumChannelSidebar activeSection="forums" category="policy" />,
    );
    expect(navLink(container, "Policy").getAttribute("aria-current")).toBe("page");

    await rerender(<ForumChannelSidebar activeSection="newsfeed" category="policy" />);
    expect(navLink(container, "Policy").getAttribute("aria-current")).toBeNull();
    expect(navLink(container, "Newsfeed").getAttribute("aria-current")).toBe("page");
  });

  it("highlights Stories and calls onOpenNewsFeed when the news feed is active", async () => {
    const onOpenNewsFeed = vi.fn();
    const { container } = await mount(
      <ForumChannelSidebar activeSection="forums" category={null} newsFeedActive onOpenNewsFeed={onOpenNewsFeed} />,
    );

    expect(navLink(container, "Stories").getAttribute("aria-current")).toBe("page");
    expect(navLink(container, "All channels").getAttribute("aria-current")).toBeNull();

    await click(navLink(container, "Stories"));
    expect(onOpenNewsFeed).toHaveBeenCalledTimes(1);
  });
});
