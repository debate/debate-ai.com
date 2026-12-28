// @vitest-environment jsdom
/**
 * @fileoverview Render and interaction tests for `ForumNewsFeed`: fetching,
 * sorting, topic filtering, searching, upvoting, sharing a story, pagination,
 * deletion, and error recovery.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ForumNewsFeed } from "../../../src/forums/ui/ForumNewsFeed";
import type { ForumNewsFeedResponse, ForumNewsStory } from "../../../src/forums/news-types";
import type { ForumViewer } from "../../../src/forums/types";
import { button, cleanup, click, find, findAll, flush, mount, setValue } from "../../helpers/mount";

vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const fetchStories = vi.fn();
const createStory = vi.fn();
const toggleVote = vi.fn();
const deleteStory = vi.fn();

vi.mock("../../../src/forums/news-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/forums/news-client")>();
  return {
    ...actual,
    fetchForumNewsStories: (...args: unknown[]) => fetchStories(...args),
    createForumNewsStory: (...args: unknown[]) => createStory(...args),
    toggleForumNewsVote: (...args: unknown[]) => toggleVote(...args),
    deleteForumNewsStory: (...args: unknown[]) => deleteStory(...args),
  };
});

const VIEWER: ForumViewer = { id: "me", name: "Jordan", imageUrl: null, canModerate: false };

function story(id: string, overrides: Partial<ForumNewsStory> = {}): ForumNewsStory {
  return {
    id,
    title: `Story ${id}`,
    summary: `Summary for ${id}`,
    url: "/topics",
    sourceName: "Debate AI",
    topic: "topics",
    author: { id: "editorial", name: "Debate AI Editorial", imageUrl: null },
    voteCount: 3,
    viewerHasVoted: false,
    featured: false,
    createdAt: 1_766_700_000,
    ...overrides,
  };
}

function feed(
  stories: ForumNewsStory[],
  overrides: Partial<ForumNewsFeedResponse> = {},
): ForumNewsFeedResponse {
  return {
    stories,
    viewer: VIEWER,
    nextCursor: null,
    topic: null,
    sort: "trending",
    ...overrides,
  };
}

function storyTitles(container: HTMLElement): string[] {
  return findAll(container, '[data-testid="forum-news-story"] h3').map((el) => el.textContent?.trim() ?? "");
}

describe("ForumNewsFeed", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/news?section=forums&view=news");
  });

  afterEach(async () => {
    await cleanup();
    fetchStories.mockReset();
    createStory.mockReset();
    toggleVote.mockReset();
    deleteStory.mockReset();
  });

  it("loads stories, shows rank badges on Trending, and updates vote counts on click", async () => {
    fetchStories.mockResolvedValueOnce(
      feed([
        story("a", { title: "Policy Topic Memo", voteCount: 11, featured: true }),
        story("b", { title: "Circuit Bid List", topic: "tournaments", voteCount: 6 }),
      ]),
    );
    toggleVote.mockResolvedValueOnce({ storyId: "a", voted: true, voteCount: 12 });

    const { container } = await mount(<ForumNewsFeed isAuthenticated />);

    expect(storyTitles(container)).toEqual(["Policy Topic Memo", "Circuit Bid List"]);
    expect(container.textContent).toContain("#1");
    expect(container.textContent).toContain("Featured");

    const voteBtn = find(container, '[data-story-id="a"] button[aria-pressed]');
    await click(voteBtn);

    expect(toggleVote).toHaveBeenCalledWith("a");
    expect(voteBtn.getAttribute("aria-pressed")).toBe("true");
    expect(voteBtn.textContent).toContain("12");
  });

  it("switches sort orders and topic filters and syncs them to the URL", async () => {
    fetchStories
      .mockResolvedValueOnce(feed([story("a")]))
      .mockResolvedValueOnce(feed([story("b")], { sort: "top" }))
      .mockResolvedValueOnce(feed([story("c", { topic: "research" })], { topic: "research", sort: "top" }));

    const { container } = await mount(<ForumNewsFeed isAuthenticated />);

    await click(button(container, "Top voted"));
    expect(fetchStories).toHaveBeenLastCalledWith({ limit: 20, topic: null, sort: "top" });
    expect(window.location.search).toContain("storySort=top");

    const topicNav = find(container, 'nav[aria-label="Story topics"]');
    await click(button(topicNav, "Research"));
    expect(fetchStories).toHaveBeenLastCalledWith({ limit: 20, topic: "research", sort: "top" });
    expect(window.location.search).toContain("topic=research");
  });

  it("validates URLs and prepends a newly shared story", async () => {
    fetchStories.mockResolvedValueOnce(feed([story("a")]));
    createStory.mockResolvedValueOnce(
      story("new-1", {
        title: "Nationals Recap",
        summary: "Full elimination breakdown.",
        url: "https://example.org/recap",
        sourceName: "example.org",
        topic: "tournaments",
        author: { id: "me", name: "Jordan", imageUrl: null },
        voteCount: 0,
      }),
    );

    const onComposingChange = vi.fn();
    const { container } = await mount(
      <ForumNewsFeed isAuthenticated composing onComposingChange={onComposingChange} />,
    );

    await setValue(find(container, "#forum-news-title"), "Nationals Recap");
    await setValue(find(container, "#forum-news-summary"), "Full elimination breakdown.");
    await setValue(find(container, "#forum-news-url"), "javascript:alert(1)");

    const form = find(container, 'section[aria-label="Share a story"] form');
    await flush(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(createStory).not.toHaveBeenCalled();
    expect(find(container, '[role="alert"]').textContent).toContain("http://");

    await setValue(find(container, "#forum-news-url"), "https://example.org/recap");
    await flush(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(createStory).toHaveBeenCalledWith({
      title: "Nationals Recap",
      summary: "Full elimination breakdown.",
      url: "https://example.org/recap",
      sourceName: null,
      topic: "community",
    });
    expect(storyTitles(container)[0]).toBe("Nationals Recap");
    expect(onComposingChange).toHaveBeenCalledWith(false);
  });

  it("supports cursor load-more, author delete, and error retry", async () => {
    fetchStories
      .mockRejectedValueOnce(new Error("Feed unavailable"))
      .mockResolvedValueOnce(
        feed([story("mine", { author: { id: "me", name: "Jordan", imageUrl: null } })], { nextCursor: "page-2" }),
      )
      .mockResolvedValueOnce(feed([story("next-one")], { nextCursor: null }));
    deleteStory.mockResolvedValueOnce(undefined);

    const { container } = await mount(<ForumNewsFeed isAuthenticated />);
    expect(container.textContent).toContain("Feed unavailable");

    await click(button(container, "Try again"));
    expect(storyTitles(container)).toEqual(["Story mine"]);

    await click(button(container, "Load more stories"));
    expect(storyTitles(container)).toEqual(["Story mine", "Story next-one"]);

    await click(button(container, "Remove"));
    expect(deleteStory).toHaveBeenCalledWith("mine");
    expect(storyTitles(container)).toEqual(["Story next-one"]);
  });

  it("highlights the sign-in notice when a signed-out visitor clicks upvote", async () => {
    fetchStories.mockResolvedValueOnce(feed([story("a")], { viewer: null }));
    const { container } = await mount(<ForumNewsFeed isAuthenticated={false} />);

    const voteBtn = find(container, '[data-story-id="a"] button[aria-pressed]');
    await click(voteBtn);
    expect(toggleVote).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Sign in");
  });
});
