/**
 * @fileoverview The forum wire format — what `/api/forums` sends and what the
 * forum UI reads.
 *
 * ## What a forum is made of
 *
 * A thread is a title, an opening post and a list of replies. The replies are
 * not part of this format: they are ordinary comments on the `comments` table,
 * keyed on the thread's id (`resource_type = 'thread'`), and the thread page
 * renders them with the same `CommentSection` every other discussion uses. So
 * everything here is about the thread row and the counts derived from it.
 *
 * ## Why the feed carries an excerpt and not the body
 *
 * A feed is read for its titles; the opening post is read once, on the thread's
 * own page. Sending every post in full would make the feed's payload grow with
 * the forum rather than with its page size, so the feed truncates
 * {@link FORUM_EXCERPT_LENGTH} characters and the detail read returns the post
 * whole. The cut is made on the server, at a character boundary, so the client
 * never has to decide where a preview ends.
 *
 * The types live in the web package because that is where both ends of them
 * meet: the UI imports them, and the app's `lib/forums` imports the limits from
 * here rather than restating them, so a longer title cannot be accepted by the
 * API and truncated by the UI.
 *
 * @module debate-comments/forums/types
 */

/** The longest a thread title may be, in characters. */
export const MAX_THREAD_TITLE_LENGTH = 140;

/**
 * The longest an opening post may be, in characters.
 *
 * Longer than a comment's 5,000 on purpose: an opening post is the thing being
 * discussed, where a comment is a turn in a discussion that already has one,
 * and the field it is typed into is a multi-line box rather than a single line.
 */
export const MAX_THREAD_BODY_LENGTH = 20_000;

/**
 * How much of an opening post the feed shows, in characters.
 *
 * About three lines of the UI's text size — enough to tell two threads with the
 * same title apart, which is the only reason the feed shows one at all.
 */
export const FORUM_EXCERPT_LENGTH = 280;

/** How many threads one feed read returns when the caller names no limit. */
export const DEFAULT_FEED_LIMIT = 25;

/** The most a caller may ask for in one read, whatever it asks for. */
export const MAX_FEED_LIMIT = 50;

/**
 * The sidebar sections the channels are grouped under, Discord-style, in the
 * order the sidebar shows them.
 */
export const FORUM_CHANNEL_GROUPS = [
  { id: "info", label: "Information" },
  { id: "community", label: "Community" },
  { id: "formats", label: "Formats" },
  { id: "prep", label: "Prep & competition" },
] as const;

export type ForumChannelGroupId = (typeof FORUM_CHANNEL_GROUPS)[number]["id"];

/**
 * The icon a channel shows in the sidebar, by name. Names rather than
 * components so this module stays free of React and can be imported by the
 * server; the UI maps each name to a lucide icon.
 */
export type ForumChannelIcon =
  | "megaphone"
  | "lightbulb"
  | "hash"
  | "coffee"
  | "scale"
  | "brain"
  | "users"
  | "mic"
  | "landmark"
  | "graduation-cap"
  | "file-text"
  | "trophy"
  | "clipboard";

/** One channel (board) of the forum. */
export interface ForumCategoryConfig {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly group: ForumChannelGroupId;
  readonly icon: ForumChannelIcon;
  /** Only moderators may open threads here; everyone may still reply. */
  readonly staffOnly?: boolean;
}

/**
 * The channels a thread can be filed under.
 *
 * A fixed list rather than a table: a channel is a page of the forum with its
 * own URL, and a list members could add to would fill with near-duplicates
 * ("LD", "Lincoln Douglas", "lincoln-douglas") faster than anyone could merge
 * them. Adding a channel is a one-line change here; the server validates
 * against the same list, so a client can never file a thread somewhere with no
 * page. Ids are stored on `forum_threads.category`, so an id is never renamed —
 * only its label.
 */
export const FORUM_CATEGORIES = [
  {
    id: "announcements",
    label: "Announcements",
    description: "Product updates and community news from the team. Staff post here; everyone can reply.",
    group: "info",
    icon: "megaphone",
    staffOnly: true,
  },
  {
    id: "feature-requests",
    label: "Feature requests",
    description: "Ideas, wishlists and bug reports for debate-ai.",
    group: "info",
    icon: "lightbulb",
  },
  { id: "general", label: "General", description: "Anything debate that fits nowhere else.", group: "community", icon: "hash" },
  { id: "off-topic", label: "Off-topic", description: "Everything else.", group: "community", icon: "coffee" },
  { id: "policy", label: "Policy", description: "Affs, DAs, counterplans, Ks and the topic.", group: "formats", icon: "scale" },
  {
    id: "lincoln-douglas",
    label: "Lincoln-Douglas",
    description: "Values, frameworks, phil and LD theory.",
    group: "formats",
    icon: "brain",
  },
  {
    id: "public-forum",
    label: "Public Forum",
    description: "PF cases, rebuttal blocks and the monthly topics.",
    group: "formats",
    icon: "users",
  },
  {
    id: "parliamentary",
    label: "Parli & Worlds",
    description: "NPDA, BP and Worlds Schools: motions, cases and prep time.",
    group: "formats",
    icon: "mic",
  },
  {
    id: "congress",
    label: "Congress",
    description: "Bills, resolutions, speeches and presiding officer tips.",
    group: "formats",
    icon: "landmark",
  },
  {
    id: "college",
    label: "College",
    description: "NDT/CEDA, NPDA and college programs.",
    group: "formats",
    icon: "graduation-cap",
  },
  {
    id: "evidence",
    label: "Cards & evidence",
    description: "Card requests, cutting help and research tips.",
    group: "prep",
    icon: "file-text",
  },
  { id: "tournaments", label: "Tournaments", description: "Pairings, judging, travel and results.", group: "prep", icon: "trophy" },
  {
    id: "coaching",
    label: "Coaches & judges",
    description: "Paradigms, running a squad, teaching novices.",
    group: "prep",
    icon: "clipboard",
  },
] as const satisfies readonly ForumCategoryConfig[];

export type ForumCategoryId = (typeof FORUM_CATEGORIES)[number]["id"];

/** The config for one channel id, or `undefined` for an unknown one. */
export function forumCategoryConfig(id: string | null | undefined): ForumCategoryConfig | undefined {
  return FORUM_CATEGORIES.find((category) => category.id === id);
}

/** Whether only moderators may open threads in a channel. */
export function isStaffOnlyCategory(id: string | null | undefined): boolean {
  return forumCategoryConfig(id)?.staffOnly === true;
}

/** Where a thread lands when its author picks no board. */
export const DEFAULT_FORUM_CATEGORY: ForumCategoryId = "general";

/** Narrows an untrusted value (a query param, a JSON body) to a category id. */
export function isForumCategoryId(value: unknown): value is ForumCategoryId {
  return typeof value === "string" && FORUM_CATEGORIES.some((category) => category.id === value);
}

/** The display label for a category id; unknown ids fall back to the raw value. */
export function forumCategoryLabel(id: string): string {
  return FORUM_CATEGORIES.find((category) => category.id === id)?.label ?? id;
}

/**
 * The orders a feed can be read in.
 *
 * - `active` — most recently posted to first (a reply bumps a thread). The
 *   default, and the forum's "recent".
 * - `new` — most recently opened first; replies do not move a thread.
 * - `top` — most liked first.
 * - `unanswered` — threads nobody has replied to yet, newest first.
 */
export const FORUM_SORTS = ["active", "new", "top", "unanswered"] as const;

export type ForumSort = (typeof FORUM_SORTS)[number];

export const DEFAULT_FORUM_SORT: ForumSort = "active";

/** Narrows an untrusted value to a feed order. */
export function isForumSort(value: unknown): value is ForumSort {
  return typeof value === "string" && (FORUM_SORTS as readonly string[]).includes(value);
}

/** Who wrote a thread. Only ever the public fields — never an email. */
export interface ForumAuthor {
  id: string;
  name: string;
  imageUrl: string | null;
}

/**
 * The reader as the API sees them, or `null` signed out.
 *
 * The UI needs this to decide between the new-thread form and a sign-in prompt.
 * It rides along with the feed rather than costing a second request, for the
 * same reason `CommentThreadResponse.viewer` does.
 */
export interface ForumViewer {
  id: string;
  name: string;
  imageUrl: string | null;
  /**
   * Whether the reader is an admin or moderator: may pin, lock, move and
   * delete any thread or reply, post in staff-only channels, and read reports.
   * Optional on the wire for older responses; absent reads as `false`.
   */
  canModerate?: boolean;
}

/** One row in the feed: the thread, its author, and how busy it is. */
export interface ForumThreadSummary {
  id: string;
  title: string;
  /** The first {@link FORUM_EXCERPT_LENGTH} characters of the opening post. */
  excerpt: string;
  /** The board the thread was filed under — one of {@link FORUM_CATEGORIES}. */
  category: ForumCategoryId;
  author: ForumAuthor;
  /** How many members liked the thread itself (replies carry their own likes). */
  likeCount: number;
  /** Whether the viewer who fetched this feed has liked the thread. */
  viewerHasLiked: boolean;
  /**
   * Replies that are still visible. Deleted replies are excluded rather than
   * counted: the count on a feed row is "how much is left to read", and a
   * number that included removed posts would not be it.
   */
  replyCount: number;
  /** Unix seconds. */
  createdAt: number;
  /**
   * When the thread was last posted to, in Unix seconds — the feed's order, and
   * equal to `createdAt` for a thread nobody has replied to.
   */
  lastActivityAt: number;
  /** Pinned to the top of its channel by a moderator. */
  pinned?: boolean;
  /** Closed to new replies by a moderator. */
  locked?: boolean;
  /** When the author last edited the title or opening post (Unix seconds), or `null`. */
  editedAt?: number | null;
  /**
   * Whether there is activity the viewer has not seen: posted to since they
   * last opened it (or marked its channel read), within
   * {@link FORUM_UNREAD_WINDOW_SECONDS}. Always `false` signed out.
   */
  unread?: boolean;
}

/** A single thread, with its opening post whole. */
export interface ForumThreadDetail extends ForumThreadSummary {
  body: string;
  /** Emoji reactions on the opening post. */
  reactions?: ForumReactionSummary[];
  /** The reader, so the page knows what it may offer without a second request. */
  viewer?: ForumViewer | null;
}

/** What `GET /api/forums` returns. */
export interface ForumFeedResponse {
  threads: ForumThreadSummary[];
  /**
   * The channel's pinned threads, shown above the feed. Sent with the first
   * page of an unsearched feed only; when present, `threads` (on every page)
   * leaves them out so a pinned thread is never listed twice.
   */
  pinned?: ForumThreadSummary[];
  /** Threads with unread activity per channel, for the sidebar's badges. Empty signed out. */
  unreadByCategory?: Partial<Record<ForumCategoryId, number>>;
  /** The search this page was filtered by, or `null`. */
  q?: string | null;
  viewer: ForumViewer | null;
  /**
   * Where to resume, or `null` when this was the last page.
   *
   * A cursor rather than a page number: the feed is ordered by when a thread was
   * last posted to, and a reply landing between two requests would push a row
   * from page two onto page one, so an offset walk skips it. The cursor names
   * the last row of this page, and the next read starts strictly after it.
   */
  nextCursor: string | null;
  /** The board this page lists, or `null` for every board. */
  category: ForumCategoryId | null;
  /** The order this page was read in. */
  sort: ForumSort;
}

/** What `POST /api/forums/:id/like` returns: the state the rows hold afterwards. */
export interface ForumThreadLikeResult {
  liked: boolean;
  likeCount: number;
}

/**
 * How far back unread tracking looks, in seconds. Activity older than this is
 * never shown as unread, so a first visit is not a wall of badges for every
 * thread ever posted.
 */
export const FORUM_UNREAD_WINDOW_SECONDS = 14 * 24 * 60 * 60;

/** The longest a search may be, in characters. */
export const MAX_FORUM_SEARCH_LENGTH = 100;

/**
 * The emoji a post can be reacted with.
 *
 * A fixed palette rather than any emoji: every reaction is a row, and an open
 * set would let one member paint a post with hundreds of distinct chips.
 */
export const FORUM_REACTIONS = ["👍", "❤️", "😂", "🎉", "🤔", "👀", "🔥", "💯"] as const;

export type ForumReactionEmoji = (typeof FORUM_REACTIONS)[number];

/** Narrows an untrusted value to a reaction in the palette. */
export function isForumReaction(value: unknown): value is ForumReactionEmoji {
  return typeof value === "string" && (FORUM_REACTIONS as readonly string[]).includes(value);
}

/** What a reaction is on: a thread's opening post, or one reply. */
export type ForumReactionTarget = "thread" | "reply";

/** One emoji's tally on a post. */
export interface ForumReactionSummary {
  emoji: ForumReactionEmoji;
  count: number;
  viewerReacted: boolean;
}

/** What `POST /api/forums/reactions` returns: the post's reactions afterwards. */
export interface ForumReactionResult {
  targetType: ForumReactionTarget;
  targetId: string;
  reactions: ForumReactionSummary[];
}

/**
 * One reply in a thread, flat; `parentId` names the reply it answers, so the
 * page can show the list threaded or as one chronological channel.
 *
 * Stored as a `comments` row (`resource_type = 'thread'`), so a reply posted
 * from the old comment UI and one posted here are the same object.
 */
export interface ForumReply {
  id: string;
  threadId: string;
  parentId: string | null;
  /** Markdown. Empty once deleted. */
  body: string;
  author: ForumAuthor;
  likeCount: number;
  viewerHasLiked: boolean;
  reactions: ForumReactionSummary[];
  /** Unix seconds. */
  createdAt: number;
  /** When the author last edited it (Unix seconds), or `null`. */
  editedAt: number | null;
  /** When it was removed (Unix seconds), or `null`. */
  deletedAt: number | null;
}

/** What `GET /api/forums/:id/replies` returns. */
export interface ForumRepliesResponse {
  replies: ForumReply[];
  viewer: ForumViewer | null;
  /** The thread has more replies than one read sends; these are the newest. */
  truncated: boolean;
  /** The thread is closed to new replies. */
  locked: boolean;
}

/** Why a post was reported. */
export const FORUM_REPORT_REASONS = [
  { id: "spam", label: "Spam or advertising" },
  { id: "harassment", label: "Harassment or hate" },
  { id: "inappropriate", label: "Inappropriate content" },
  { id: "off-topic", label: "Off-topic or wrong channel" },
  { id: "other", label: "Something else" },
] as const;

export type ForumReportReason = (typeof FORUM_REPORT_REASONS)[number]["id"];

/** Narrows an untrusted value to a report reason. */
export function isForumReportReason(value: unknown): value is ForumReportReason {
  return typeof value === "string" && FORUM_REPORT_REASONS.some((reason) => reason.id === value);
}

/** The longest a report's free-text note may be, in characters. */
export const MAX_REPORT_DETAILS_LENGTH = 1000;

export type ForumReportStatus = "open" | "resolved" | "dismissed";

/** A report as moderators read it in the queue. */
export interface ForumReport {
  id: string;
  targetType: ForumReactionTarget;
  targetId: string;
  threadId: string;
  threadTitle: string;
  reason: ForumReportReason;
  details: string;
  status: ForumReportStatus;
  /** Unix seconds. */
  createdAt: number;
  reporter: ForumAuthor;
  /** Who wrote the reported post, or `null` if it is gone. */
  targetAuthor: ForumAuthor | null;
  /** The start of the reported post, as plain text; empty once it is deleted. */
  excerpt: string;
}

/** What `GET /api/forums/reports` returns. */
export interface ForumReportsResponse {
  reports: ForumReport[];
}

/** The fields `PATCH /api/forums/:id` accepts. */
export interface ForumThreadUpdate {
  /** Author only. */
  title?: string;
  /** Author only. */
  body?: string;
  /** Author or moderator. */
  category?: ForumCategoryId;
  /** Moderator only. */
  pinned?: boolean;
  /** Moderator only. */
  locked?: boolean;
}
