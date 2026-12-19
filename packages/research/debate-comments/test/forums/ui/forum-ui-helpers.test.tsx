// @vitest-environment jsdom
/**
 * @fileoverview The pure pieces behind the forum UI — mention autocomplete,
 * optimistic reactions, the reply tree, which menu actions a reader gets —
 * plus the markdown editor's toolbar and preview mounted for real.
 */

import { useState } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { filterMentionCandidates, ForumMarkdownEditor, mentionQueryAt } from "../../../src/forums/ui/ForumMarkdownEditor";
import { forumPostActions } from "../../../src/forums/ui/ForumPostMenu";
import { applyReactionToggle } from "../../../src/forums/ui/ForumReactionBar";
import { buildReplyTree } from "../../../src/forums/ui/ForumReplyList";
import { reportedPostHref } from "../../../src/forums/ui/ForumReportsPanel";
import type { ForumReply } from "../../../src/forums/types";
import { button, click, cleanup, find, flush, mount } from "../../helpers/mount";

describe("mentionQueryAt", () => {
  it("finds the @query being typed before the caret", () => {
    expect(mentionQueryAt("hi @An", 6)).toEqual({ query: "An", start: 3 });
    expect(mentionQueryAt("@", 1)).toEqual({ query: "", start: 0 });
  });

  it("ignores an @ inside a word or already finished with a space", () => {
    expect(mentionQueryAt("mail@host", 9)).toBeNull();
    expect(mentionQueryAt("@Ana ", 5)).toBeNull();
    expect(mentionQueryAt("@[Ana](u1)", 10)).toBeNull();
  });
});

describe("filterMentionCandidates", () => {
  const people = [
    { id: "1", name: "Ben Ana" },
    { id: "2", name: "Ana Ruiz" },
    { id: "3", name: "Dana" },
    { id: "4", name: "Zed" },
  ].map((p) => ({ ...p, imageUrl: null }));

  it("ranks name prefix, then word prefix, then substring", () => {
    expect(filterMentionCandidates(people, "an").map((p) => p.name)).toEqual(["Ana Ruiz", "Ben Ana", "Dana"]);
  });

  it("lists everyone for an empty query, capped", () => {
    expect(filterMentionCandidates(people, "")).toHaveLength(4);
  });
});

describe("applyReactionToggle", () => {
  it("adds a new emoji in palette order", () => {
    expect(applyReactionToggle([{ emoji: "🔥", count: 2, viewerReacted: false }], "👍")).toEqual([
      { emoji: "👍", count: 1, viewerReacted: true },
      { emoji: "🔥", count: 2, viewerReacted: false },
    ]);
  });

  it("toggles the reader's own reaction and drops a chip that reaches zero", () => {
    expect(applyReactionToggle([{ emoji: "👍", count: 2, viewerReacted: false }], "👍")).toEqual([
      { emoji: "👍", count: 3, viewerReacted: true },
    ]);
    expect(applyReactionToggle([{ emoji: "👍", count: 1, viewerReacted: true }], "👍")).toEqual([]);
  });
});

function reply(id: string, parentId: string | null, deleted = false): ForumReply {
  return {
    id,
    threadId: "t",
    parentId,
    body: deleted ? "" : id,
    author: { id: "a", name: "A", imageUrl: null },
    likeCount: 0,
    viewerHasLiked: false,
    reactions: [],
    createdAt: 0,
    editedAt: null,
    deletedAt: deleted ? 1 : null,
  };
}

describe("buildReplyTree", () => {
  it("nests replies under their parents and lifts orphans to the top level", () => {
    const tree = buildReplyTree([reply("a", null), reply("b", "a"), reply("c", "b"), reply("orphan", "missing")]);
    expect(tree.map((n) => n.reply.id)).toEqual(["a", "orphan"]);
    expect(tree[0].children[0].reply.id).toBe("b");
    expect(tree[0].children[0].children[0].reply.id).toBe("c");
  });

  it("prunes deleted leaves but keeps deleted replies that have answers", () => {
    const tree = buildReplyTree([reply("gone", null, true), reply("kid", "gone"), reply("leaf", null, true)]);
    expect(tree.map((n) => n.reply.id)).toEqual(["gone"]);
  });
});

describe("forumPostActions", () => {
  const noop = () => undefined;
  const handlers = { onEdit: noop, onDelete: noop, onReport: noop, onTogglePin: noop, onToggleLock: noop, onCopyLink: noop };

  it("gives authors edit and delete, not report", () => {
    expect(forumPostActions({ ...handlers, isAuthor: true, canModerate: false, signedIn: true }).map((a) => a.id)).toEqual(["copy", "edit", "delete"]);
  });

  it("gives other members report only", () => {
    expect(forumPostActions({ ...handlers, isAuthor: false, canModerate: false, signedIn: true }).map((a) => a.id)).toEqual(["copy", "report"]);
  });

  it("gives moderators pin, lock and delete, labelled by the current state", () => {
    const actions = forumPostActions({ ...handlers, isAuthor: false, canModerate: true, signedIn: true, pinned: true, locked: false });
    expect(actions.map((a) => a.label)).toEqual(["Copy link", "Unpin", "Lock replies", "Report", "Delete"]);
  });

  it("offers nothing but the link on a deleted post, and no report signed out", () => {
    expect(forumPostActions({ ...handlers, isAuthor: true, canModerate: true, signedIn: true, deleted: true }).map((a) => a.id)).toEqual(["copy"]);
    expect(forumPostActions({ ...handlers, isAuthor: false, canModerate: false, signedIn: false }).map((a) => a.id)).toEqual(["copy"]);
  });
});

describe("reportedPostHref", () => {
  it("links a thread report to the thread and a reply report to the reply", () => {
    expect(reportedPostHref({ threadId: "t1", targetType: "thread", targetId: "t1" })).toBe("/practice/forums/t1");
    expect(reportedPostHref({ threadId: "t1", targetType: "reply", targetId: "r9" })).toBe("/practice/forums/t1#reply-r9");
  });
});

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <ForumMarkdownEditor id="ed" value={value} onChange={setValue} />;
}

describe("ForumMarkdownEditor", () => {
  afterEach(async () => {
    await cleanup();
  });

  it("wraps the selection with the toolbar's markers", async () => {
    const { container } = await mount(<Harness initial="make this loud" />);
    const textarea = find<HTMLTextAreaElement>(container, "#ed");
    await flush(() => textarea.setSelectionRange(10, 14));
    await click(button(container, "Bold"));
    expect(find<HTMLTextAreaElement>(container, "#ed").value).toBe("make this **loud**");
  });

  it("inserts a placeholder when nothing is selected, and quotes the current line", async () => {
    const { container } = await mount(<Harness initial="said it" />);
    const textarea = find<HTMLTextAreaElement>(container, "#ed");
    await flush(() => textarea.setSelectionRange(3, 3));
    await click(button(container, "Quote"));
    expect(find<HTMLTextAreaElement>(container, "#ed").value).toBe("> said it");
  });

  it("previews the rendered post", async () => {
    const { container } = await mount(<Harness initial="**hi**" />);
    await click(button(container, "preview"));
    expect(container.querySelector("#ed")).toBeNull();
    expect(find(container, "strong").textContent).toBe("hi");

    await click(button(container, "write"));
    expect(find<HTMLTextAreaElement>(container, "#ed").value).toBe("**hi**");
  });
});
