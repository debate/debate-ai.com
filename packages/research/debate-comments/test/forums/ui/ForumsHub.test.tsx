// @vitest-environment jsdom
/**
 * @fileoverview `ForumsHub` mounted for real: it reads its channel, order,
 * search and view off the URL, fetches the feed, pages it by cursor, shows
 * pinned and unread threads, files new threads, and marks channels read.
 *
 * The forum client is mocked at the module boundary — its own request/response
 * handling is covered in `client.test.ts` — so these tests assert what the
 * page asks for and what it shows for each answer.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ForumsHub } from "../../../src/forums/ui/ForumsHub";
import type {
  ForumFeedResponse,
  ForumThreadSummary,
  ForumViewer,
} from "../../../src/forums/types";
import { button, click, cleanup, find, findAll, flush, mount, setValue } from "../../helpers/mount";

vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const fetchThreads = vi.fn();
const createThread = vi.fn();
const markChannelRead = vi.fn();
const fetchReports = vi.fn();
const fetchNewsStories = vi.fn();
vi.mock("../../../src/forums/client", () => ({
  fetchForumThreads: (...args: unknown[]) => fetchThreads(...args),
  createForumThread: (...args: unknown[]) => createThread(...args),
  markForumChannelRead: (...args: unknown[]) => markChannelRead(...args),
  fetchForumReports: (...args: unknown[]) => fetchReports(...args),
  setForumReportStatus: vi.fn(),
  toggleForumThreadLike: vi.fn(),
}));
vi.mock("../../../src/forums/news-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/forums/news-client")>();
  return {
    ...actual,
    fetchForumNewsStories: (...args: unknown[]) => fetchNewsStories(...args),
  };
});

const VIEWER: ForumViewer = { id: "me", name: "Me", imageUrl: null, canModerate: false };
const MODERATOR: ForumViewer = { ...VIEWER, canModerate: true };

function thread(id: string, overrides: Partial<ForumThreadSummary> = {}): ForumThreadSummary {
  return {
    id,
    title: `Thread ${id}`,
    excerpt: `excerpt ${id}`,
    category: "general",
    author: { id: "u1", name: "Ana Ruiz", imageUrl: null },
    likeCount: 0,
    viewerHasLiked: false,
    replyCount: 0,
    createdAt: 1_700_000_000,
    lastActivityAt: 1_700_000_000,
    ...overrides,
  };
}

function feed(
  threads: ForumThreadSummary[],
  overrides: Partial<ForumFeedResponse> = {},
): ForumFeedResponse {
  return { threads, viewer: VIEWER, nextCursor: null, category: null, sort: "active", ...overrides };
}

/** Thread titles in the feed, pinned section first. */
function titles(container: HTMLElement): string[] {
  return findAll(container, "li h3").map((heading) => heading.textContent?.replace("(unread)", "") ?? "");
}

function sidebar(container: HTMLElement): HTMLElement {
  return find(container, "nav[aria-label='Forum channels']");
}

function channelLink(container: HTMLElement, label: string): HTMLAnchorElement {
  const link = findAll<HTMLAnchorElement>(sidebar(container), "a").find((anchor) => anchor.textContent?.includes(label));
  if (!link) throw new Error(`No channel link "${label}"`);
  return link;
}

async function submit(form: HTMLElement) {
  await flush(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("ForumsHub", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/news?section=forums");
  });

  afterEach(async () => {
    await cleanup();
    vi.useRealTimers();
    fetchThreads.mockReset();
    createThread.mockReset();
    markChannelRead.mockReset();
    fetchReports.mockReset();
    fetchNewsStories.mockReset();
  });

  it("shows a loading state, then the feed", async () => {
    let resolve!: (value: ForumFeedResponse) => void;
    fetchThreads.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(container.textContent).toContain("Loading threads…");

    await flush(() => resolve(feed([thread("a"), thread("b")])));

    expect(container.textContent).not.toContain("Loading threads…");
    expect(titles(container)).toEqual(["Thread a", "Thread b"]);
    expect(fetchThreads).toHaveBeenCalledWith({ limit: 25, category: null, sort: "active" });
  });

  it("lists every channel group in the sidebar, with the staff-only channel marked", async () => {
    fetchThreads.mockResolvedValue(feed([]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    const nav = sidebar(container);
    for (const label of ["News", "Newsfeed", "Forums", "Announcements", "General", "Cards & evidence", "Tournaments", "Coaches & judges", "Feature requests", "Off-topic", "Policy", "Lincoln-Douglas"]) {
      expect(nav.textContent).toContain(label);
    }
    expect(channelLink(container, "News").getAttribute("href")).toBe("/news");
    expect(channelLink(container, "Newsfeed").getAttribute("href")).toBe("/news?section=newsfeed");
    expect(channelLink(container, "Forums").className).toContain("bg-accent");
    expect(channelLink(container, "Announcements").querySelector("[aria-label='Staff post only']")).not.toBeNull();
    expect(channelLink(container, "All channels").getAttribute("aria-current")).toBe("page");
  });

  it("opens on the channel, order and search the URL names, over the props", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=policy&sort=top&q=kritik");
    fetchThreads.mockResolvedValue(feed([thread("a", { category: "policy" })], { q: "kritik" }));

    const { container } = await mount(
      <ForumsHub isAuthenticated initialCategory="college" initialSort="new" />,
    );

    expect(fetchThreads).toHaveBeenCalledTimes(1);
    expect(fetchThreads).toHaveBeenCalledWith({ limit: 25, category: "policy", sort: "top", q: "kritik" });
    expect(container.textContent).toContain("Affs, DAs, counterplans, Ks and the topic.");
    expect(find<HTMLInputElement>(container, "input[type=search]").value).toBe("kritik");
    expect(container.textContent).toContain("Results for “kritik” in Policy");
  });

  it("treats category=all in the URL as every channel, and ignores unknown values", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=all&sort=bogus");
    fetchThreads.mockResolvedValue(feed([thread("a")]));

    await mount(<ForumsHub isAuthenticated initialCategory="college" />);

    expect(fetchThreads).toHaveBeenCalledWith({ limit: 25, category: null, sort: "active" });
  });

  it("falls back to the props when the URL names neither", async () => {
    fetchThreads.mockResolvedValue(feed([]));

    await mount(<ForumsHub isAuthenticated initialCategory="college" initialSort="new" />);

    expect(fetchThreads).toHaveBeenCalledWith({ limit: 25, category: "college", sort: "new" });
  });

  it("switches channel in place from the sidebar and rewrites the query string", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    fetchThreads.mockResolvedValueOnce(feed([thread("p", { category: "policy" })]));
    await click(channelLink(container, "Policy"));

    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: "policy", sort: "active" });
    expect(titles(container)).toEqual(["Thread p"]);
    expect(find(container, "header h2").textContent).toContain("Policy");
    expect(channelLink(container, "Policy").getAttribute("aria-current")).toBe("page");
    const params = new URLSearchParams(window.location.search);
    expect(params.get("category")).toBe("policy");
    expect(params.get("section")).toBe("forums");

    await click(channelLink(container, "All channels"));
    expect(new URLSearchParams(window.location.search).has("category")).toBe(false);
  });

  it("refetches when the order changes, keeping the default order out of the URL", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    const sorts = find(container, "[aria-label='Sort threads']");

    await click(button(sorts, "Unanswered"));
    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: null, sort: "unanswered" });
    expect(new URLSearchParams(window.location.search).get("sort")).toBe("unanswered");

    await click(button(sorts, "Latest"));
    expect(new URLSearchParams(window.location.search).has("sort")).toBe(false);
  });

  it("searches on submit and clears the search", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await setValue(find<HTMLInputElement>(container, "input[type=search]"), "  framework ");
    await submit(find(container, "form[role=search]"));

    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: null, sort: "active", q: "framework" });
    expect(new URLSearchParams(window.location.search).get("q")).toBe("framework");

    fetchThreads.mockResolvedValueOnce(feed([]));
    await click(button(container, "Clear search"));
    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: null, sort: "active" });
    expect(new URLSearchParams(window.location.search).has("q")).toBe(false);
  });

  it("searches after the reader pauses typing", async () => {
    vi.useFakeTimers();
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await setValue(find<HTMLInputElement>(container, "input[type=search]"), "cards");
    expect(fetchThreads).toHaveBeenCalledTimes(1);
    await flush(() => {
      vi.advanceTimersByTime(450);
    });
    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: null, sort: "active", q: "cards" });
  });

  it("shows a search-specific empty state", async () => {
    window.history.replaceState(null, "", "/news?section=forums&q=zzz");
    fetchThreads.mockResolvedValue(feed([], { q: "zzz" }));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(container.textContent).toContain("No threads match that search.");
  });

  it("shows pinned threads in their own section above the feed", async () => {
    fetchThreads.mockResolvedValue(
      feed([thread("a")], { pinned: [thread("rules", { title: "Read the rules", pinned: true })] }),
    );
    const { container } = await mount(<ForumsHub isAuthenticated />);

    const pinned = find(container, "section[aria-label='Pinned threads']");
    expect(pinned.textContent).toContain("Read the rules");
    expect(pinned.querySelector("[aria-label='Pinned']")).not.toBeNull();
    expect(titles(container)).toEqual(["Read the rules", "Thread a"]);
  });

  it("marks unread threads and badges channels with unread activity", async () => {
    fetchThreads.mockResolvedValue(
      feed([thread("a", { unread: true }), thread("b")], { unreadByCategory: { general: 1, policy: 3 } }),
    );
    const { container } = await mount(<ForumsHub isAuthenticated />);

    const rows = findAll(container, "li[data-unread='true']");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("Thread a");
    expect(channelLink(container, "Policy").querySelector("[aria-label='3 unread']")).not.toBeNull();
    expect(channelLink(container, "All channels").querySelector("[aria-label='4 unread']")).not.toBeNull();
  });

  it("marks everything read from the sidebar", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a", { unread: true })], { unreadByCategory: { general: 1 } }));
    markChannelRead.mockResolvedValue({ unreadByCategory: {} });
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await click(button(sidebar(container), "Mark all read"));

    expect(markChannelRead).toHaveBeenCalledWith(null);
    expect(findAll(container, "li[data-unread='true']")).toHaveLength(0);
    expect(sidebar(container).querySelector("[aria-label$='unread']")).toBeNull();
  });

  it("marks one channel read from its header", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=policy");
    fetchThreads.mockResolvedValue(
      feed([thread("a", { category: "policy", unread: true })], { category: "policy", unreadByCategory: { policy: 1, general: 2 } }),
    );
    markChannelRead.mockResolvedValue({ unreadByCategory: { general: 2 } });
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await click(button(container, "Mark channel read"));

    expect(markChannelRead).toHaveBeenCalledWith("policy");
    expect(channelLink(container, "Policy").querySelector("[aria-label$='unread']")).toBeNull();
    expect(channelLink(container, "General").querySelector("[aria-label='2 unread']")).not.toBeNull();
  });

  it("appends the next page from the cursor and hides the button at the end", async () => {
    fetchThreads.mockResolvedValueOnce(feed([thread("a")], { nextCursor: "cur-1" }));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    fetchThreads.mockResolvedValueOnce(feed([thread("b")], { nextCursor: null }));
    await click(button(container, "Load more"));

    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, cursor: "cur-1", category: null, sort: "active" });
    expect(titles(container)).toEqual(["Thread a", "Thread b"]);
    expect(container.textContent).not.toContain("Load more");
  });

  it("keeps the rows and shows the error when loading more fails", async () => {
    fetchThreads.mockResolvedValueOnce(feed([thread("a")], { nextCursor: "cur-1" }));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    fetchThreads.mockRejectedValueOnce(new Error("Rate limited"));
    await click(button(container, "Load more"));

    expect(find(container, "[role=alert]").textContent).toContain("Rate limited");
    expect(titles(container)).toEqual(["Thread a"]);
    expect(button(container, "Load more").disabled).toBe(false);
  });

  it("offers a retry when the first load fails", async () => {
    fetchThreads.mockRejectedValueOnce(new Error("Offline"));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(find(container, "[role=alert]").textContent).toContain("Offline");

    fetchThreads.mockResolvedValueOnce(feed([thread("a")]));
    await click(button(container, "Try again"));

    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(titles(container)).toEqual(["Thread a"]);
  });

  it("uses a generic message when the first load fails without an Error", async () => {
    fetchThreads.mockRejectedValueOnce(undefined);
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(find(container, "[role=alert]").textContent).toContain("Could not load the forum.");
  });

  it("shows an empty state that depends on the channel and on who is reading", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=policy");
    fetchThreads.mockResolvedValueOnce(feed([]));
    const signedIn = await mount(<ForumsHub isAuthenticated />);
    expect(signedIn.container.textContent).toContain("No threads in Policy yet. Start the first one.");

    window.history.replaceState(null, "", "/news?section=forums");
    fetchThreads.mockResolvedValueOnce(feed([], { viewer: null }));
    const anonymous = await mount(<ForumsHub isAuthenticated={false} />);
    expect(anonymous.container.textContent).toContain("No threads yet. Sign in to start the discussion.");
  });

  it("shows a sign-in prompt and no composer when signed out", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")], { viewer: null }));
    const { container } = await mount(<ForumsHub isAuthenticated={false} />);

    expect(container.querySelector("#forum-thread-title")).toBeNull();
    expect(container.textContent).not.toContain("New thread");
    expect(find<HTMLAnchorElement>(container, "a[href='/login']").textContent).toBe("Sign in");
  });

  it("opens the composer and files a new thread at the top of the feed", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    createThread.mockResolvedValue(thread("new", { title: "Brand new" }));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(container.querySelector("#forum-thread-title")).toBeNull();

    await click(button(container, "New thread"));
    await setValue(find<HTMLInputElement>(container, "#forum-thread-title"), "Brand new");
    await setValue(find<HTMLTextAreaElement>(container, "#forum-thread-body"), "Body text");
    await submit(find(container, "section[aria-label='Start a thread'] form"));

    expect(createThread).toHaveBeenCalledWith({ title: "Brand new", body: "Body text", category: "general" });
    expect(titles(container)).toEqual(["Brand new", "Thread a"]);
    expect(container.querySelector("#forum-thread-title")).toBeNull();
  });

  it("does not show a new thread filed under another channel in the channel being browsed", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=policy");
    fetchThreads.mockResolvedValue(feed([thread("a", { category: "policy" })]));
    createThread.mockResolvedValue(thread("new", { category: "general" }));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await click(button(container, "New thread"));
    const select = find<HTMLSelectElement>(container, "section[aria-label='Start a thread'] select");
    expect(select.value).toBe("policy");
    await setValue(select, "general");
    await setValue(find<HTMLInputElement>(container, "#forum-thread-title"), "Elsewhere");
    await setValue(find<HTMLTextAreaElement>(container, "#forum-thread-body"), "Body");
    await submit(find(container, "section[aria-label='Start a thread'] form"));

    expect(createThread).toHaveBeenCalledTimes(1);
    expect(titles(container)).toEqual(["Thread a"]);
  });

  it("hides the composer in a staff-only channel for members, and offers it to moderators", async () => {
    window.history.replaceState(null, "", "/news?section=forums&category=announcements");
    fetchThreads.mockResolvedValueOnce(feed([], { category: "announcements" }));
    const member = await mount(<ForumsHub isAuthenticated />);
    expect(member.container.textContent).not.toContain("New thread");
    await member.unmount();

    fetchThreads.mockResolvedValueOnce(feed([], { category: "announcements", viewer: MODERATOR }));
    const moderator = await mount(<ForumsHub isAuthenticated />);
    await click(button(moderator.container, "New thread"));
    const options = findAll<HTMLOptionElement>(moderator.container, "section[aria-label='Start a thread'] option").map((o) => o.value);
    expect(options).toContain("announcements");
  });

  it("keeps staff-only channels out of a member's composer", async () => {
    fetchThreads.mockResolvedValue(feed([]));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    await click(button(container, "New thread"));
    const options = findAll<HTMLOptionElement>(container, "section[aria-label='Start a thread'] option").map((o) => o.value);
    expect(options).not.toContain("announcements");
    expect(options).toContain("general");
  });

  it("gives moderators the report queue, opened from the sidebar and kept in the URL", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")], { viewer: MODERATOR }));
    fetchReports.mockResolvedValue({ reports: [] });
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await click(button(sidebar(container), "Report queue"));

    expect(fetchReports).toHaveBeenCalledWith("open");
    expect(container.textContent).toContain("Nothing to review.");
    expect(new URLSearchParams(window.location.search).get("view")).toBe("reports");
  });

  it("does not show the report queue to members, even with view=reports", async () => {
    window.history.replaceState(null, "", "/news?section=forums&view=reports");
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    expect(container.textContent).not.toContain("Report queue");
    expect(fetchReports).not.toHaveBeenCalled();
    expect(titles(container)).toEqual(["Thread a"]);
  });

  it("opens the channel list as a drawer on small screens and closes it on selection", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);
    expect(document.querySelector("[role=dialog]")).toBeNull();

    await click(button(container, "Open channels"));
    const drawer = find(container, "[role=dialog][aria-label='Forum channels']");
    const link = findAll<HTMLAnchorElement>(drawer, "a").find((anchor) => anchor.textContent?.includes("Tournaments"))!;
    await click(link);

    expect(container.querySelector("[role=dialog]")).toBeNull();
    expect(fetchThreads).toHaveBeenLastCalledWith({ limit: 25, category: "tournaments", sort: "active" });
  });

  it("updates a row's like state in place when its like button settles", async () => {
    const { toggleForumThreadLike } = await import("../../../src/forums/client");
    vi.mocked(toggleForumThreadLike).mockResolvedValueOnce({ liked: true, likeCount: 1 });
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    const { container } = await mount(<ForumsHub isAuthenticated />);

    await click(find(container, 'button[aria-label$="this thread"]'));

    const like = find(container, 'button[aria-label$="this thread"]');
    expect(like.getAttribute("aria-pressed")).toBe("true");
    expect(like.textContent).toBe("1");
  });

  it("switches to the Forums News Feed from the header switcher and restores ?view=news", async () => {
    fetchThreads.mockResolvedValue(feed([thread("a")]));
    fetchNewsStories.mockResolvedValue({
      stories: [
        {
          id: "10000000-0000-4000-8000-000000000001",
          title: "Season Topic Breakdown",
          summary: "Core Aff and Neg ground for this season.",
          url: "/topics",
          sourceName: "Debate AI",
          topic: "topics",
          author: { id: "editorial", name: "Debate AI Editorial", imageUrl: null },
          voteCount: 5,
          viewerHasVoted: false,
          featured: true,
          createdAt: 1_766_700_000,
        },
      ],
      viewer: VIEWER,
      nextCursor: null,
      topic: null,
      sort: "trending",
    });

    const { container } = await mount(<ForumsHub isAuthenticated />);
    await click(button(container, "News feed"));

    expect(new URLSearchParams(window.location.search).get("view")).toBe("news");
    expect(container.querySelector('[data-testid="forum-news-feed"]')).not.toBeNull();
    expect(container.textContent).toContain("Season Topic Breakdown");

    await click(button(container, "Threads"));
    expect(new URLSearchParams(window.location.search).get("view")).toBeNull();
    expect(titles(container)).toEqual(["Thread a"]);
  });
});
