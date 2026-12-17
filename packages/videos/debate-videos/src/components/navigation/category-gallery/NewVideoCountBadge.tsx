/**
 * @fileoverview Yellow badge showing how many videos in a category were
 * published in the last two weeks and not yet watched. Only the number is
 * drawn — the title and aria-label carry the "new" meaning — and the badge is
 * omitted when the count is zero.
 */

import { cn } from "../../../ui/lib/utils";

interface NewVideoCountBadgeProps {
  /** Unwatched videos published in the last two weeks; hidden when missing or zero. */
  count?: number;
  /** Tighter padding for the four-column Formats pills. */
  compact?: boolean;
  className?: string;
}

/** Yellow pill with only the recent-upload count. */
export function NewVideoCountBadge({ count, compact = false, className }: NewVideoCountBadgeProps) {
  if (count == null || count <= 0) return null;
  const label = `${count} new in the last 2 weeks`;
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        "shrink-0 rounded-full border border-amber-500/70 bg-amber-400 font-bold text-amber-950",
        compact ? "px-0.5 py-px text-[10px] leading-tight" : "px-1.5 py-0.5 text-xs",
        className,
      )}
    >
      {count}
    </span>
  );
}
