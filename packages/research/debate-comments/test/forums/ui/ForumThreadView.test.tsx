// @vitest-environment jsdom
/**
 * @fileoverview `ForumThreadView` mounted for real: it fetches the thread and
 * its replies, marks the thread read, and lets the reader reply (threaded or
 * flat, with @mentions), react, like, edit, delete and report — and lets
 * moderators pin and lock.
 *
 * The forum client is mocked at the module boundary; its own request/response
 * handling is covered in `client.test.ts`.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ForumThreadView } from "../../../src/forums/ui/ForumThreadView";
import type { ForumReply, ForumRepliesResponse, ForumThreadDetail, ForumViewer } from "../../../src/forums/types";
import { button, click, cleanup, find, findAll, flush, mount, setValue } from "../../helpers/mount";

vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const client = {
  fetchForumThread: vi.fn(),
  fetchForumReplies: vi.fn(),
  markForumThreadRead: vi.fn(),
  createForumReply: vi.fn(),
  editForumReply: vi.fn(),
  deleteForumReply: vi.fn(),
  deleteForumThread: vi.fn(),
  updateForumThread: vi.fn(),
  toggleForumReaction: vi.fn(),
  reportForumPost: vi.fn(),
  toggleForumThreadLike: vi.fn(),
};
vi.mock("../../../src/forums/client", () => ({
  fetchForumThread: (...args: unknown[]) => client.fetchForumThread(...args),
  fetchForumReplies: (...args: unknown[]) => client.fetchForumReplies(...args),
  markForumThreadRead: (...args: unknown[]) => client.markForumThreadRead(...args),
  createForumReply: (...args: unknown[]) => client.createForumReply(...args),
  editForumReply: (...args: unknown[]) => client.editForumReply(...args),
  deleteForumReply: (...args: unknown[]) => client.deleteForumReply(...args),
  deleteForumThread: (...args: unknown[]) => client.deleteForumThread(...args),
  updateForumThread: (...args: unknown[]) => client.updateForumThread(...args),
  toggleForumReaction: (...args: unknown[]) => client.toggleForumReaction(...args),
  reportForumPost: (...args: unknown[]) => client.reportForumPost(...args),
  toggleForumThreadLike: (...args: unknown[]) => client.toggleForumThreadLike(...args),
}));

const toggleCommentLike = vi.fn();
vi.mock("../../../src/client", () => ({
  toggleCommentLike: (...args: unknown[]) => toggleCommentLike(...args),
}));

const ME: ForumViewer = { id: "me", name: "Me Myself", imageUrl: null, canModerate: false };
const MOD: ForumViewer = { id: "mod", name: "Mod", imageUrl: null, canModerate: true };
const ANA = { id: "u1", name: "Ana Ruiz", imageUrl: null };
const BEN = { id: "u2", name: "Ben Ode", imageUrl: null };

function detail(overrides: Partial<ForumThreadDetail> = {}): ForumThreadDetail {
  return {
    id: "t1",
    title: "Is the aff topical?",
    excerpt: "Walk me",
    body: "Walk me through it **slowly**.",
    category: "policy",
    author: ANA,
    likeCount: 2,
    viewerHasLiked: true,
    replyCount: 2,
    createdAt: 1_700_000_000,
    lastActivityAt: 1_700_000_000,
    reactions: [],
    viewer: ME,
    ...overrides,
  };
}

function reply(id: string, overrides: Partial<ForumReply> = {}): ForumReply {
  return {
    id,
    threadId: "t1",
    parentId: null,
    body: `Reply ${id}`,
    author: BEN,
    likeCount: 0,
    viewerHasLiked: false,
    reactions: [],
    createdAt: 1_700_000_100,
    editedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

function replies(list: ForumReply[], overrides: Partial<ForumRepliesResponse> = {}): ForumRepliesResponse {
  return { replies: list, viewer: ME, truncated: false, locked: false, ...overrides };
}

function load(thread: ForumThreadDetail, page: ForumRepliesResponse) {
  client.fetchForumThread.mockResolvedValue(thread);
  client.fetchForumReplies.mockResolvedValue(page);
}

function replyBox(container: HTMLElement): HTMLTextAreaElement {
  return find<HTMLTextAreaElement>(container, "#forum-reply-body");
}

function replyArticle(container: HTMLElement, id: string): HTMLElement {
  return find(container, `#reply-${id}`);
}

async function openMenu(scope: HTMLElement, target: "thread" | "reply") {
  await click(button(scope, `More actions for this ${target}`));
}

function menuItem(scope: HTMLElement, label: string): HTMLButtonElement {
  const item = findAll<HTMLButtonElement>(scope, "[role=menuitem]").find((entry) => entry.textContent?.includes(label));
  if (!item) throw new Error(`No menu item "${label}"`);
  return item;
}

async function keydown(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  await flush(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
}

describe("ForumThreadView", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/practice/forums/t1");
    client.markForumThreadRead.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await cleanup();
    for (const fn of Object.values(client)) fn.mockReset();
    toggleCommentLike.mockReset();
    vi.restoreAllMocks();
  });

  it("shows a loading state until the thread and replies arrive", async () => {
    let resolve!: (value: ForumThreadDetail) => void;
    client.fetchForumThread.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    client.fetchForumReplies.mockResolvedValue(replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    expect(container.textContent).toContain("Loading thread…");

    await flush(() => resolve(detail()));
    expect(container.textContent).not.toContain("Loading thread…");
    expect(client.fetchForumThread).toHaveBeenCalledWith("t1");
    expect(client.fetchForumReplies).toHaveBeenCalledWith("t1");
  });

  it("renders the opening post as markdown with its channel, author and like state, and marks it read", async () => {
    load(detail(), replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    const article = find(container, "article");
    expect(find(article, "h1").textContent).toBe("Is the aff topical?");
    expect(find(article, "strong").textContent).toBe("slowly");
    expect(article.textContent).toContain("Policy");
    expect(article.textContent).toContain("Ana Ruiz");
    expect(article.textContent).toContain("2 replies");
    const like = find(article, 'button[aria-pressed][aria-label$="this thread"]');
    expect(like.getAttribute("aria-pressed")).toBe("true");
    expect(client.markForumThreadRead).toHaveBeenCalledWith("t1");
  });

  it("does not mark the thread read for a signed-out reader, and offers sign-in instead of a reply box", async () => {
    load(detail({ viewer: null }), replies([reply("r1")], { viewer: null }));
    const { container } = await mount(<ForumThreadView threadId="t1" isAuthenticated={false} />);

    expect(client.markForumThreadRead).not.toHaveBeenCalled();
    expect(container.querySelector("#forum-reply-body")).toBeNull();
    expect(find<HTMLAnchorElement>(container, "a[href='/login']").textContent).toBe("Sign in");
    expect(container.querySelector("button[aria-label='Add reaction']")).toBeNull();
    expect(button(container, "Like reply").disabled).toBe(true);
  });

  it("links back to the thread's channel and highlights it in the sidebar", async () => {
    load(detail(), replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    const back = findAll<HTMLAnchorElement>(container, "a").find((a) => a.textContent?.startsWith("Back"))!;
    expect(back.getAttribute("href")).toBe("/news?section=forums&category=policy");
    const current = find(container, "nav[aria-label='Forum channels'] a[aria-current='page']");
    expect(current.textContent).toContain("Policy");
  });

  it("shows the server's message with a retry and a way back when the load fails", async () => {
    client.fetchForumThread.mockRejectedValueOnce(new Error("Gone fishing"));
    client.fetchForumReplies.mockResolvedValue(replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    expect(find(container, "[role=alert]").textContent).toBe("Gone fishing");
    const back = findAll<HTMLAnchorElement>(container, "a").find((a) => a.textContent === "Back to Forums");
    expect(back?.getAttribute("href")).toBe("/news?section=forums");

    client.fetchForumThread.mockResolvedValueOnce(detail());
    await click(button(container, "Try again"));
    expect(find(container, "h1").textContent).toBe("Is the aff topical?");
  });

  it("uses a generic message when the failure is not an Error", async () => {
    client.fetchForumThread.mockRejectedValueOnce("nope");
    client.fetchForumReplies.mockResolvedValue(replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    expect(find(container, "[role=alert]").textContent).toBe("Could not load that thread.");
  });

  it("loads the new thread, with a spinner, when the route changes, ignoring the old response", async () => {
    load(detail(), replies([]));
    const mounted = await mount(<ForumThreadView threadId="t1" />);

    let resolve!: (value: ForumThreadDetail) => void;
    client.fetchForumThread.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await mounted.rerender(<ForumThreadView threadId="t2" />);
    expect(mounted.container.textContent).toContain("Loading thread…");

    await flush(() => resolve(detail({ id: "t2", title: "Second" })));
    expect(find(mounted.container, "h1").textContent).toBe("Second");
  });

  it("nests replies under the ones they answer, and switches to a flat layout it remembers", async () => {
    load(detail(), replies([reply("r1"), reply("r2", { parentId: "r1", author: ANA, body: "Answering r1" })]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    expect(replyArticle(container, "r1").parentElement?.querySelector("ol #reply-r2")).not.toBeNull();
    expect(replyArticle(container, "r2").textContent).toContain("OP");

    await click(button(find(container, "[aria-label='Reply layout']"), "Flat"));
    expect(replyArticle(container, "r1").parentElement?.querySelector("#reply-r2")).toBeNull();
    const quote = find<HTMLAnchorElement>(replyArticle(container, "r2"), "a[href='#reply-r1']");
    expect(quote.textContent).toContain("Ben Ode");
    expect(window.localStorage.getItem("debate-forum-reply-layout")).toBe("flat");
  });

  it("keeps a deleted reply as a placeholder only while something answers it", async () => {
    load(
      detail(),
      replies([
        reply("gone", { deletedAt: 1_700_000_200, body: "" }),
        reply("child", { parentId: "gone" }),
        reply("lonely", { deletedAt: 1_700_000_300, body: "" }),
      ]),
    );
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    expect(replyArticle(container, "gone").textContent).toContain("This reply was deleted.");
    expect(container.querySelector("#reply-lonely")).toBeNull();
  });

  it("posts a reply, appends it, and bumps the count", async () => {
    load(detail({ replyCount: 0 }), replies([]));
    client.createForumReply.mockResolvedValue(reply("new", { author: ME, body: "My take", createdAt: 1_700_000_500 }));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    expect(container.textContent).toContain("No replies yet. Be the first to weigh in.");

    await setValue(replyBox(container), "My take");
    await click(button(container, "Post reply"));

    expect(client.createForumReply).toHaveBeenCalledWith("t1", { body: "My take", parentId: null });
    expect(replyArticle(container, "new").textContent).toContain("My take");
    expect(find(container, "article").textContent).toContain("1 reply");
    expect(replyBox(container).value).toBe("");
  });

  it("answers a specific reply, and keeps the text when posting fails", async () => {
    load(detail(), replies([reply("r1")]));
    client.createForumReply.mockRejectedValueOnce(new Error("Take a breather"));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await click(button(replyArticle(container, "r1"), "Reply"));
    expect(find(container, "section[aria-label='Write a reply']").textContent).toContain("Replying to Ben Ode");

    await setValue(replyBox(container), "Fair point");
    await click(button(container, "Post reply"));

    expect(client.createForumReply).toHaveBeenCalledWith("t1", { body: "Fair point", parentId: "r1" });
    expect(find(container, "section[aria-label='Write a reply'] [role=alert]").textContent).toBe("Take a breather");
    expect(replyBox(container).value).toBe("Fair point");
  });

  it("sends with Ctrl+Enter", async () => {
    load(detail(), replies([]));
    client.createForumReply.mockResolvedValue(reply("new", { author: ME }));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await setValue(replyBox(container), "Quick one");
    await keydown(replyBox(container), "Enter", { ctrlKey: true });
    expect(client.createForumReply).toHaveBeenCalledWith("t1", { body: "Quick one", parentId: null });
  });

  it("suggests people in the thread for @mentions and inserts the mention token", async () => {
    load(detail(), replies([reply("r1")]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await setValue(replyBox(container), "Thanks @An");
    const list = find(container, "[role=listbox]");
    expect(list.textContent).toContain("Ana Ruiz");
    expect(list.textContent).not.toContain("Ben Ode");
    expect(list.textContent).not.toContain("Me Myself");

    await keydown(replyBox(container), "Enter");
    await flush(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(replyBox(container).value).toBe("Thanks @[Ana Ruiz](u1) ");
    expect(client.createForumReply).not.toHaveBeenCalled();
  });

  it("closes a locked thread to members and says so, but lets moderators reply", async () => {
    load(detail({ locked: true }), replies([reply("r1")], { locked: true }));
    const member = await mount(<ForumThreadView threadId="t1" />);
    expect(member.container.textContent).toContain("This thread is locked. New replies are closed.");
    expect(member.container.querySelector("#forum-reply-body")).toBeNull();
    expect(() => button(replyArticle(member.container, "r1"), "Reply")).toThrow();
    await member.unmount();

    load(detail({ locked: true, viewer: MOD }), replies([reply("r1")], { locked: true, viewer: MOD }));
    const moderator = await mount(<ForumThreadView threadId="t1" />);
    expect(moderator.container.textContent).toContain("you can, as a moderator");
    expect(moderator.container.querySelector("#forum-reply-body")).not.toBeNull();
  });

  it("adds a reaction optimistically and settles on the server's tally", async () => {
    load(detail(), replies([]));
    let resolve!: (value: unknown) => void;
    client.toggleForumReaction.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    const article = find(container, "article");

    await click(button(article, "Add reaction"));
    await click(button(article, "React with 🔥"));
    expect(client.toggleForumReaction).toHaveBeenCalledWith({ targetType: "thread", targetId: "t1", emoji: "🔥" });
    expect(button(article, "🔥 1").getAttribute("aria-pressed")).toBe("true");

    await flush(() => resolve({ targetType: "thread", targetId: "t1", reactions: [{ emoji: "🔥", count: 3, viewerReacted: true }] }));
    expect(button(article, "🔥 3")).toBeTruthy();
  });

  it("rolls a reply reaction back when the server refuses it", async () => {
    load(detail(), replies([reply("r1", { reactions: [{ emoji: "👍", count: 1, viewerReacted: false }] })]));
    client.toggleForumReaction.mockRejectedValueOnce(new Error("Nope"));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await click(button(replyArticle(container, "r1"), "👍 1"));
    expect(button(replyArticle(container, "r1"), "👍 1").getAttribute("aria-pressed")).toBe("false");
    expect(container.textContent).toContain("Nope");
  });

  it("likes a reply through the comment like route", async () => {
    load(detail(), replies([reply("r1")]));
    toggleCommentLike.mockResolvedValue({ liked: true, likeCount: 5 });
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await click(button(replyArticle(container, "r1"), "Like reply"));
    expect(toggleCommentLike).toHaveBeenCalledWith("r1");
    expect(button(replyArticle(container, "r1"), "Unlike reply").textContent).toBe("5");
  });

  it("lets the author edit their reply in place", async () => {
    load(detail(), replies([reply("mine", { author: ME, body: "Frist" })]));
    client.editForumReply.mockResolvedValue(reply("mine", { author: ME, body: "First", editedAt: 1_700_000_900 }));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    const article = replyArticle(container, "mine");

    await openMenu(article, "reply");
    expect(() => menuItem(article, "Report")).toThrow();
    await click(menuItem(article, "Edit"));
    await setValue(find<HTMLTextAreaElement>(article, "textarea"), "First");
    await click(button(article, "Save"));

    expect(client.editForumReply).toHaveBeenCalledWith("t1", "mine", "First");
    expect(replyArticle(container, "mine").textContent).toContain("First");
    expect(replyArticle(container, "mine").textContent).toContain("(edited)");
  });

  it("deletes the author's reply after confirming", async () => {
    load(detail(), replies([reply("mine", { author: ME })]));
    client.deleteForumReply.mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await openMenu(replyArticle(container, "mine"), "reply");
    await click(menuItem(replyArticle(container, "mine"), "Delete"));

    expect(client.deleteForumReply).toHaveBeenCalledWith("t1", "mine");
    expect(container.querySelector("#reply-mine")).toBeNull();
    expect(find(container, "article").textContent).toContain("1 reply");
  });

  it("reports someone else's reply through the dialog", async () => {
    load(detail(), replies([reply("r1")]));
    client.reportForumPost.mockResolvedValue({ id: "rep1", duplicate: false });
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await openMenu(replyArticle(container, "r1"), "reply");
    expect(() => menuItem(replyArticle(container, "r1"), "Edit")).toThrow();
    await click(menuItem(replyArticle(container, "r1"), "Report"));

    const dialog = find(container, "[role=dialog][aria-labelledby='forum-report-title']");
    await click(find(dialog, "input[value=harassment]"));
    await setValue(find<HTMLTextAreaElement>(dialog, "#forum-report-details"), "Name-calling");
    await flush(() => {
      find(dialog, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(client.reportForumPost).toHaveBeenCalledWith({
      targetType: "reply",
      targetId: "r1",
      reason: "harassment",
      details: "Name-calling",
    });
    expect(dialog.textContent).toContain("the moderators will take a look");
  });

  it("lets a moderator pin and lock the thread from its menu", async () => {
    load(detail({ viewer: MOD }), replies([], { viewer: MOD }));
    client.updateForumThread.mockResolvedValueOnce(detail({ pinned: true, viewer: MOD }));
    const { container } = await mount(<ForumThreadView threadId="t1" />);
    const article = () => find(container, "article");

    await openMenu(article(), "thread");
    await click(menuItem(article(), "Pin to channel"));
    expect(client.updateForumThread).toHaveBeenCalledWith("t1", { pinned: true });
    expect(article().textContent).toContain("Pinned");

    client.updateForumThread.mockResolvedValueOnce(detail({ pinned: true, locked: true, viewer: MOD }));
    await openMenu(article(), "thread");
    await click(menuItem(article(), "Lock replies"));
    expect(client.updateForumThread).toHaveBeenLastCalledWith("t1", { locked: true });
    expect(article().textContent).toContain("Locked");
  });

  it("does not offer moderator actions to members", async () => {
    load(detail(), replies([]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await openMenu(find(container, "article"), "thread");
    const labels = findAll(container, "[role=menuitem]").map((item) => item.textContent);
    expect(labels).toEqual(["Copy link", "Report"]);
  });

  it("lets the author edit the title and opening post", async () => {
    load(detail({ author: ME }), replies([]));
    client.updateForumThread.mockResolvedValue(detail({ author: ME, title: "Is the aff T?", editedAt: 1_700_001_000 }));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    await openMenu(find(container, "article"), "thread");
    await click(menuItem(container, "Edit"));
    await setValue(find<HTMLInputElement>(container, "input[aria-label='Thread title']"), "Is the aff T?");
    await click(button(find(container, "article"), "Save"));

    expect(client.updateForumThread).toHaveBeenCalledWith("t1", { title: "Is the aff T?" });
    expect(find(container, "h1").textContent).toBe("Is the aff T?");
    expect(find(container, "article").textContent).toContain("(edited)");
  });

  it("highlights the reply named in the URL hash", async () => {
    window.history.replaceState(null, "", "/practice/forums/t1#reply-r2");
    load(detail(), replies([reply("r1"), reply("r2")]));
    const { container } = await mount(<ForumThreadView threadId="t1" />);

    expect(replyArticle(container, "r2").className).toContain("ring-1");
    expect(replyArticle(container, "r1").className).not.toContain("ring-1");
  });
});
