/**
 * @fileoverview Discord-style secondary column for Practice (`/practice/debates`):
 * channel-like groups under Practice Debates and Practice (after Topics), beside the app icon
 * rail — the page's section nav (Teamwork / Videos-style: no in-page tab strip
 * on desktop).
 *
 * Visual language matches `TeamworkSidebarNav`: muted uppercase group headings,
 * `h-8` rows, accent fill when active, Lucide icons at `h-4 w-4`. Links use
 * `/practice/debates?section=<id>` so they drive the hub's `useHubSection` URL
 * sync. `PracticeDebates` also mounts this below `md` when the shell column is
 * not drawn.
 *
 * @module components/layout/app-sidebar/PracticeSidebarNav
 */

"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { cn } from "../../../ui/lib/utils"
import { practiceSidebarGroups, type PracticeSidebarSection } from "./practice-sidebar-sections"

export interface PracticeSidebarNavProps {
  className?: string
  /** Fallback active section when `?section=` is absent (e.g. a legacy route wrapper). */
  fallbackActiveId?: string
}

/**
 * Secondary Practice nav. Reads `?section=` under Suspense so the shell does
 * not CSR-bailout on the hub route.
 */
export function PracticeSidebarNav({ className, fallbackActiveId }: PracticeSidebarNavProps) {
  return (
    <Suspense fallback={<PracticeSidebarNavChrome className={className} activeId={fallbackActiveId ?? null} />}>
      <PracticeSidebarNavInner className={className} fallbackActiveId={fallbackActiveId} />
    </Suspense>
  )
}

function PracticeSidebarNavInner({ className, fallbackActiveId }: PracticeSidebarNavProps) {
  const params = useSearchParams()
  const section = params.get("section") ?? fallbackActiveId ?? null
  return <PracticeSidebarNavChrome className={className} activeId={section} />
}

function PracticeSidebarNavChrome({
  className,
  activeId,
}: {
  className?: string
  activeId: string | null
}) {
  const groups = practiceSidebarGroups()
  // No `?section=` (and no fallback section) highlights the first row so the
  // column still shows where the hub opens by default.
  const resolvedActive = activeId ?? groups[0]?.sections[0]?.id ?? null

  return (
    <nav
      aria-label="Practice sections"
      data-practice-sidebar
      className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1 text-sm", className)}
    >
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5" data-practice-group={group.label}>
          <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label}
          </h3>
          <ul className="flex flex-col gap-0.5">
            {group.sections.map((section) => (
              <li key={section.id}>
                <PracticeSidebarLink section={section} active={section.id === resolvedActive} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function PracticeSidebarLink({
  section,
  active,
}: {
  section: PracticeSidebarSection
  active: boolean
}) {
  const Icon = section.icon
  return (
    <Link
      href={section.href}
      aria-current={active ? "page" : undefined}
      title={section.description ?? section.label}
      data-practice-section={section.id}
      className={cn(
        "group flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors",
        active
          ? "bg-accent font-semibold text-foreground"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{section.label}</span>
    </Link>
  )
}
