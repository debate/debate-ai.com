"use client"
/**
 * @file reference-backlinks.tsx
 * @description The small icon button at the start of a cited References entry
 * that jumps to where the entry is cited.
 *
 * Injected by `lib/mdx/rehype-citation-cards.ts` before the citation text of
 * each cited entry of a References page; the pages and their citation anchors
 * come from scanning the paper's pages at build time
 * (`lib/mdx/citation-backlinks.ts`), never from a hand-kept list. The button
 * is a plain link to the first citation, so it works in reading mode and with
 * scripting off. An entry cited in more than one place also gets a small
 * chevron beside it that opens a menu of every citing page and citation.
 */
import { ChevronDown, CornerUpLeft } from "lucide-react"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import type { PageBacklinks } from "../../lib/mdx/citation-backlinks"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip"
import { cn } from "../../lib/utils"

/** The `pages` attribute, parsed; anything malformed or empty reads as no pages. */
export function parseBacklinkPages(pages: string | PageBacklinks[] | undefined): PageBacklinks[] {
  let parsed: unknown = pages
  if (typeof pages === "string") {
    try {
      parsed = JSON.parse(pages)
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed.filter(
    (page): page is PageBacklinks =>
      !!page && typeof page.url === "string" && Array.isArray(page.anchors) && page.anchors.length > 0,
  )
}

interface Place {
  href: string
  title: string
  /** `citation 2` on a page that cites the entry more than once. */
  detail?: string
}

/** Every citing place, in the order of the pages and of the citations on each. */
function places(list: PageBacklinks[]): Place[] {
  return list.flatMap((page) =>
    page.anchors.map((anchor, n) => ({
      href: `${page.url}#${anchor}`,
      title: page.title,
      detail: page.anchors.length > 1 ? `citation ${n + 1}` : undefined,
    })),
  )
}

const BUTTON =
  "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center text-fd-muted-foreground no-underline transition-colors hover:bg-fd-muted hover:text-fd-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fd-ring"

const ITEM =
  "flex cursor-pointer items-baseline gap-1.5 rounded-sm px-2 py-1.5 text-sm text-popover-foreground no-underline outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"

export function ReferenceBacklinks({ pages }: { pages?: string | PageBacklinks[] }) {
  const list = parseBacklinkPages(pages)
  if (list.length === 0) return null
  const all = places(list)
  const first = all[0]!
  const more = all.length > 1
  const label = `Jump to where this is cited: ${first.title}`
  return (
    <span className="reference-backlinks mr-1.5 inline-flex shrink-0 translate-y-[2px] items-center align-baseline" data-reference-backlinks="">
      <Tooltip delayDuration={100}>
        <TooltipTrigger asChild>
          <a
            href={first.href}
            aria-label={label}
            data-reference-backlink=""
            className={cn(BUTTON, more ? "rounded-l-full" : "rounded-full")}
          >
            <CornerUpLeft className="size-3.5" strokeWidth={2} aria-hidden />
          </a>
        </TooltipTrigger>
        <TooltipContent side="top" className="z-[75] max-w-64 text-center">
          {label}
        </TooltipContent>
      </Tooltip>
      {more ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              aria-label={`All ${all.length} places this is cited`}
              title={`All ${all.length} places this is cited`}
              data-reference-backlinks-menu=""
              className={cn(BUTTON, "w-3.5 rounded-r-full")}
              onClick={(event) => {
                // Inside a <summary>: pressing the button must not fold the entry.
                event.stopPropagation()
              }}
            >
              <ChevronDown className="size-3" strokeWidth={2.5} aria-hidden />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="start"
              sideOffset={4}
              collisionPadding={8}
              aria-label="Where this is cited"
              data-reference-backlinks-list=""
              className="z-[100] max-h-72 w-64 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            >
              <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                Cited in {all.length} places
              </DropdownMenu.Label>
              {all.map((place) => (
                <DropdownMenu.Item key={place.href} asChild>
                  <a href={place.href} className={ITEM}>
                    <span className="flex-1">{place.title}</span>
                    {place.detail ? <span className="text-xs text-muted-foreground">{place.detail}</span> : null}
                  </a>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : null}
    </span>
  )
}
