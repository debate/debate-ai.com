/**
 * @fileoverview UptimeRobot status badge for the site footer legal row.
 *
 * Renders the same light/dark `<picture>` embed UptimeRobot provides, sized
 * to sit beside the fine-print Terms / Privacy / Docs links.
 *
 * @module components/layout/footer/StatusBadgeLink
 */

import {
  STATUS_BADGE_ALT,
  STATUS_BADGE_SRC_DARK,
  STATUS_BADGE_SRC_LIGHT,
  STATUS_PAGE_URL,
} from "../../../lib/ui/features/status-badge";

/**
 * Status badge that opens the UptimeRobot status page in a new tab.
 *
 * @param className - Optional classes on the anchor (footer fine-print hover).
 */
export function StatusBadgeLink({ className }: { className?: string }) {
  return (
    <a
      href={STATUS_PAGE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label="Status"
      title="Status"
    >
      <picture>
        <source media="(prefers-color-scheme: dark)" srcSet={STATUS_BADGE_SRC_DARK} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={STATUS_BADGE_SRC_LIGHT}
          alt={STATUS_BADGE_ALT}
          className="block h-4 w-auto"
          loading="lazy"
          decoding="async"
        />
      </picture>
    </a>
  );
}
