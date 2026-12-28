/**
 * @fileoverview Discord-style secondary column for Teamwork (`/research`):
 * channel-like groups under Team & Research, Round Prep, Coaching, and
 * Progress & Rewards, beside the app icon rail — the page's section nav
 * (Videos-style: no in-page tab strip on desktop).
 *
 * Visual language matches the forum channel list and the tool tree: muted
 * uppercase group headings, `h-8` rows, accent fill when active, Lucide icons
 * at `h-4 w-4`. Links use `/research?section=<id>` so they drive the hub's
 * `useHubSection` URL sync. `ResearchHub` also mounts this below `md` when
 * the shell column is not drawn.
 *
 * @module components/layout/app-sidebar/TeamworkSidebarNav
 */

"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { cn } from "../../../ui/lib/utils"
import {
  activeTeamworkSidebarSectionId,
  teamworkSidebarGroups,
  type TeamworkSidebarSection,
} from "./teamwork-sidebar-sections"
import { preferredPracticeSection } from "../../research/practice-preferred-section"

export interface TeamworkSidebarNavProps {
  className?: string
}

/**
 * Secondary Teamwork nav. Reads `?section=` under Suspense so the shell does
 * not CSR-bailout on the hub route.
 */
export function TeamworkSidebarNav({ className }: TeamworkSidebarNavProps) {
  return (
    <Suspense fallback={<TeamworkSidebarNavChrome className={className} activeId={null} />}>
      <TeamworkSidebarNavInner className={className} />
    </Suspense>
  )
}

function TeamworkSidebarNavInner({ className }: TeamworkSidebarNavProps) {
  const pathname = usePathname()
  const params = useSearchParams()
  // An old Practice link highlights nothing here while ResearchHub redirects it.
  const section = preferredPracticeSection(params) ?? params.get("section")
  return (
    <TeamworkSidebarNavChrome
      className={className}
      activeId={activeTeamworkSidebarSectionId(pathname, section)}
    />
  )
}

function TeamworkSidebarNavChrome({
  className,
  activeId,
}: {
  className?: string
  activeId: string | null
}) {
  const groups = teamworkSidebarGroups()
  // No `?section=` (and no remembered tab yet) highlights the first row so the
  // column still shows where the hub opens by default.
  const resolvedActive = activeId ?? groups[0]?.sections[0]?.id ?? null

  return (
    <nav
      aria-label="Teamwork sections"
      data-teamwork-sidebar
      className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1 text-sm", className)}
    >
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5" data-teamwork-group={group.label}>
          <h3 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label}
          </h3>
          <ul className="flex flex-col gap-0.5">
            {group.sections.map((section) => (
              <li key={section.id}>
                <TeamworkSidebarLink section={section} active={section.id === resolvedActive} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function TeamworkSidebarLink({
  section,
  active,
}: {
  section: TeamworkSidebarSection
  active: boolean
}) {
  const Icon = section.icon
  return (
    <Link
      href={section.href}
      aria-current={active ? "page" : undefined}
      title={section.description ?? section.label}
      data-teamwork-section={section.id}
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
