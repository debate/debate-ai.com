/**
 * @fileoverview Category labels above the watch page's related videos.
 *
 * Jump filters for the relatedness passes (same tournament, same format,
 * more videos). "All" keeps the merged list the server walks first.
 * @module components/videos/watch/RelatedVideoCategoryTabs
 */

"use client"

import { cn } from "../../../ui/lib/utils"
import type {
  RelatedVideoCategory,
  RelatedVideoCategoryKey,
} from "../../../data/related-videos"

export type RelatedVideoCategoryTabsProps = {
  categories: RelatedVideoCategory[]
  /** Active filter; `null` is All. */
  active: RelatedVideoCategoryKey | null
  onChange: (category: RelatedVideoCategoryKey | null) => void
  className?: string
}

/**
 * Labels above the related list so the reader can jump to a category.
 *
 * @param props - Categories for the watched video and the active filter.
 */
export function RelatedVideoCategoryTabs({
  categories,
  active,
  onChange,
  className,
}: RelatedVideoCategoryTabsProps) {
  if (categories.length <= 1) return null

  return (
    <div
      role="tablist"
      aria-label="Related video categories"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      <CategoryTab
        selected={active === null}
        onClick={() => onChange(null)}
        label="All"
      />
      {categories.map((category) => (
        <CategoryTab
          key={category.key}
          selected={active === category.key}
          onClick={() => onChange(category.key)}
          label={category.label}
        />
      ))}
    </div>
  )
}

function CategoryTab({
  selected,
  onClick,
  label,
}: {
  selected: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
        selected
          ? "border-foreground/20 bg-accent text-foreground"
          : "border-border text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      {label}
    </button>
  )
}
