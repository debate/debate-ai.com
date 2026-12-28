"use client";

/**
 * @fileoverview The forum's channel list, Discord-style: channels grouped
 * under section headings, each with its icon, an unread dot and count, and the
 * moderators' report queue at the bottom. On narrow screens the same list
 * slides in as a drawer from the left ({@link ForumChannelDrawer}).
 *
 * Channels are plain links (`forumFeedHref`) so they work from the thread page
 * too, where there is no feed state to change; the feed passes `onSelect` to
 * switch channels in place without a navigation.
 *
 * @module debate-comments/forums/ui/ForumChannelSidebar
 */

import { useEffect, type ComponentType, type MouseEvent, type ReactNode } from "react";
import {
  Brain,
  CheckCheck,
  ClipboardList,
  Coffee,
  FileText,
  Flame,
  GraduationCap,
  Hash,
  Landmark,
  Lightbulb,
  Lock,
  Megaphone,
  MessagesSquare,
  Mic,
  Newspaper,
  Rss,
  Scale,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from "lucide-react";

import { cn } from "../../cn";
import { forumFeedHref, forumNewsFeedHref, newsAreaHref, type NewsAreaSection } from "../format";
import {
  FORUM_CATEGORIES,
  FORUM_CHANNEL_GROUPS,
  type ForumCategoryId,
  type ForumChannelIcon,
} from "../types";

type IconComponent = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;

/** Top of the `/news` sidebar: News stream, caselist Newsfeed, then Forums. */
const NEWS_AREA_NAV: readonly {
  id: NewsAreaSection;
  label: string;
  icon: IconComponent;
}[] = [
  { id: "news", label: "News", icon: Rss },
  { id: "newsfeed", label: "Newsfeed", icon: Newspaper },
  { id: "forums", label: "Forums", icon: MessagesSquare },
];

const CHANNEL_ICONS: Record<ForumChannelIcon, IconComponent> = {
  megaphone: Megaphone,
  lightbulb: Lightbulb,
  hash: Hash,
  coffee: Coffee,
  scale: Scale,
  brain: Brain,
  users: Users,
  mic: Mic,
  landmark: Landmark,
  "graduation-cap": GraduationCap,
  "file-text": FileText,
  trophy: Trophy,
  clipboard: ClipboardList,
};

/** The lucide icon for a channel icon name. */
export function ForumChannelGlyph({ icon, className }: { icon: ForumChannelIcon; className?: string }) {
  const Icon = CHANNEL_ICONS[icon] ?? Hash;
  return <Icon className={cn("h-4 w-4 shrink-0", className)} aria-hidden="true" />;
}

export interface ForumChannelSidebarProps {
  /**
   * Which top-level `/news` view is open. Channels only highlight when this is
   * `"forums"` (the default), so News / Newsfeed do not look like a channel.
   */
  activeSection?: NewsAreaSection;
  /**
   * Switch News / Newsfeed / Forums in place (the `/news` shell). Without it,
   * each section is a plain link — what the thread page needs.
   */
  onSelectSection?: (section: NewsAreaSection) => void;
  /** The channel being read, `null` for every channel. */
  category: ForumCategoryId | null;
  /** Threads with unread activity per channel. */
  unreadByCategory?: Partial<Record<ForumCategoryId, number>>;
  /** Switch channels in place; without it, each channel is a plain link. */
  onSelect?: (category: ForumCategoryId | null) => void;
  /** Whether the Forums News Feed (stories & voting) view is open. */
  newsFeedActive?: boolean;
  /** Switch to the Forums News Feed in place; without it, the sidebar item is a plain link. */
  onOpenNewsFeed?: () => void;
  /** Shows the report queue entry. */
  canModerate?: boolean;
  /** Whether the report queue is the view on screen. */
  reportsActive?: boolean;
  onOpenReports?: () => void;
  /** Shows "Mark all read" when there is anything unread. */
  onMarkAllRead?: () => void;
  className?: string;
}

function ChannelLink({
  href,
  active,
  /** When set, overrides whether `aria-current` follows `active` (Forums shares the highlight with a channel leaf). */
  ariaCurrent,
  onClick,
  children,
  label,
}: {
  href: string;
  active: boolean;
  ariaCurrent?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  children: ReactNode;
  label?: string;
}) {
  const current = ariaCurrent ?? active;
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      title={label}
      className={cn(
        "group flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors",
        active
          ? "bg-accent font-semibold text-foreground"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      {children}
    </a>
  );
}

/** A plain left click, which the feed handles in place; anything else (new tab) is left to the browser. */
function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function ForumChannelSidebar({
  activeSection = "forums",
  onSelectSection,
  category,
  unreadByCategory = {},
  onSelect,
  newsFeedActive = false,
  onOpenNewsFeed,
  canModerate = false,
  reportsActive = false,
  onOpenReports,
  onMarkAllRead,
  className,
}: ForumChannelSidebarProps) {
  const totalUnread = Object.values(unreadByCategory).reduce((sum, count) => sum + (count ?? 0), 0);
  const forumsOpen = activeSection === "forums";

  const select = (next: ForumCategoryId | null) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onSelect || !isPlainClick(event)) return;
    event.preventDefault();
    onSelect(next);
  };

  const openNewsFeed = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpenNewsFeed || !isPlainClick(event)) return;
    event.preventDefault();
    onOpenNewsFeed();
  };

  const selectSection = (section: NewsAreaSection) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onSelectSection || !isPlainClick(event)) return;
    event.preventDefault();
    onSelectSection(section);
  };

  return (
    <nav aria-label="Forum channels" className={cn("flex flex-col gap-4 text-sm", className)}>
      <div className="flex flex-col gap-0.5">
        {NEWS_AREA_NAV.map((entry) => {
          const Icon = entry.icon;
          const sectionActive = activeSection === entry.id && !reportsActive;
          // Forums shares the sidebar with channel leaves — only News / Newsfeed
          // (and All channels / a channel when Forums is open) own aria-current.
          const sectionCurrent = sectionActive && entry.id !== "forums";
          return (
            <ChannelLink
              key={entry.id}
              href={newsAreaHref(entry.id)}
              active={sectionActive}
              ariaCurrent={sectionCurrent}
              onClick={selectSection(entry.id)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{entry.label}</span>
            </ChannelLink>
          );
        })}
      </div>

      <div className="flex flex-col gap-0.5">
        <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Channels
        </h3>
        <ChannelLink
          href={forumFeedHref(null)}
          active={forumsOpen && category === null && !reportsActive && !newsFeedActive}
          onClick={select(null)}
        >
          <Hash className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">All channels</span>
          {totalUnread > 0 ? <UnreadCount count={totalUnread} /> : null}
        </ChannelLink>
        <ChannelLink
          href={forumNewsFeedHref()}
          active={forumsOpen && newsFeedActive && !reportsActive}
          onClick={openNewsFeed}
          label="Browse debate stories and vote on your favorites"
        >
          <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Stories</span>
        </ChannelLink>
        {onMarkAllRead && totalUnread > 0 ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="flex h-7 items-center gap-2 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Mark all read
          </button>
        ) : null}
      </div>

      {FORUM_CHANNEL_GROUPS.map((group) => {
        const channels = FORUM_CATEGORIES.filter((entry) => entry.group === group.id);
        return (
          <div key={group.id} className="flex flex-col gap-0.5">
            <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {group.label}
            </h3>
            <ul className="flex flex-col gap-0.5">
              {channels.map((entry) => {
                const unread = unreadByCategory[entry.id] ?? 0;
                const active = forumsOpen && category === entry.id && !reportsActive && !newsFeedActive;
                return (
                  <li key={entry.id}>
                    <ChannelLink
                      href={forumFeedHref(entry.id)}
                      active={active}
                      onClick={select(entry.id)}
                      label={entry.description}
                    >
                      <ForumChannelGlyph icon={entry.icon} />
                      <span className={cn("min-w-0 flex-1 truncate", unread > 0 && !active && "font-semibold text-foreground")}>
                        {entry.label}
                      </span>
                      {"staffOnly" in entry && entry.staffOnly ? (
                        <Lock className="h-3 w-3 shrink-0 opacity-60" aria-label="Staff post only" />
                      ) : null}
                      {unread > 0 ? <UnreadCount count={unread} /> : null}
                    </ChannelLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {canModerate && onOpenReports ? (
        <div className="flex flex-col gap-0.5 border-t border-border pt-3">
          <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Moderation
          </h3>
          <button
            type="button"
            onClick={onOpenReports}
            aria-pressed={reportsActive}
            className={cn(
              "flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors",
              reportsActive
                ? "bg-accent font-semibold text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Report queue
          </button>
        </div>
      ) : null}
    </nav>
  );
}

function UnreadCount({ count }: { count: number }) {
  return (
    <span
      aria-label={`${count} unread`}
      className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export interface ForumChannelDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The channel list as a drawer for narrow screens: a dimmed backdrop and a
 * panel from the left, closed by the backdrop, the close button or Escape.
 */
export function ForumChannelDrawer({ open, onClose, children }: ForumChannelDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Forum channels">
      <button
        type="button"
        aria-label="Close channels"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-[1px]"
      />
      <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-3 overflow-y-auto border-r border-border bg-background p-3 shadow-xl">
        <div className="flex items-center justify-between">
          <span className="px-2 text-sm font-semibold text-foreground">Channels</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channels"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
