"use client"

/**
 * @fileoverview Favorite References — the sources a reader starred from the
 * docs' References panel, listed on the Research Workspace's References tab
 * (`/research?section=references`).
 *
 * The favorites live in `@debate-ai/reading-mode/favorites` (`localStorage`,
 * mirrored to the account as the `docsFavoriteReferences` tool collection);
 * until this panel they were starred and synced but listed nowhere. Each row
 * shows the source's title, authors, year and publication, its citation, a
 * link to the source and to the docs page it was starred on, and buttons to
 * copy the citation or remove the favorite. A filter box narrows the list.
 *
 * A `?reference=<id>` link (`buildFavoriteReferenceOpenHref`, the link
 * Settings → Saved data → Manage gives each synced favorite) outlines that
 * favorite, marks it `aria-current` and scrolls to it once; an id that isn't
 * among this browser's favorites gets a note instead.
 *
 * @module components/research/FavoriteReferencesPanel
 */

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { BookMarked, Copy, ExternalLink, FileText, Trash2 } from "lucide-react"
import {
  FAVORITE_REFERENCE_LINK_PARAM,
  parseFavoriteReferenceId,
  readFavoriteReferences,
  removeFavoriteReference,
  subscribeFavoriteReferences,
  type FavoriteReference,
} from "@debate-ai/reading-mode/favorites"
import { Button } from "../../ui/primitives/button"
import { Input } from "../../ui/primitives/input"
import { EmptyState, PanelShell, Pill } from "../../ui/panels/panel-shell"
import { cn } from "../../ui/lib/utils"

/** The source link when it is an http(s) URL, else `null` (never a `javascript:` or relative link). */
export function favoriteSourceHref(favorite: Pick<FavoriteReference, "url">): string | null {
  const url = favorite.url?.trim() ?? ""
  return /^https?:\/\/[^\s]+$/i.test(url) ? url : null
}

/** The docs or journal page it was starred on, when it is one. */
export function favoriteStarredOnHref(favorite: Pick<FavoriteReference, "page">): string | null {
  const page = favorite.page?.trim() ?? ""
  return /^\/(?:docs|journal)(?:[/?#]|$)/.test(page) && !page.startsWith("//") ? page : null
}

/** "Authors · Year · Publication", leaving out what the favorite doesn't have. */
export function favoriteMetaLine(favorite: Pick<FavoriteReference, "authors" | "year" | "publication">): string {
  return [favorite.authors, favorite.year, favorite.publication]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" · ")
}

/** Whether `favorite` matches every word of `query` in its title, authors, year, publication or citation. */
export function favoriteMatches(favorite: FavoriteReference, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = [favorite.title, favorite.authors, favorite.year, favorite.publication, favorite.citation]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  return words.every((word) => haystack.includes(word))
}

/** Props for {@link FavoriteReferencesPanel}. */
export interface FavoriteReferencesPanelProps {
  /** The favorite to outline; defaults to the URL's `?reference=`. */
  linkedReferenceId?: string | null
}

/**
 * Lists, filters and removes the reader's favorite references.
 *
 * @param props - See {@link FavoriteReferencesPanelProps}.
 */
export function FavoriteReferencesPanel({ linkedReferenceId }: FavoriteReferencesPanelProps = {}) {
  const searchParams = useSearchParams()
  const linkedId = parseFavoriteReferenceId(
    linkedReferenceId === undefined ? searchParams?.get(FAVORITE_REFERENCE_LINK_PARAM) : linkedReferenceId,
  )
  /** `null` until the store has been read on mount (client-side only). */
  const [favorites, setFavorites] = useState<FavoriteReference[] | null>(null)
  const [query, setQuery] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const linkedRef = useRef<HTMLLIElement | null>(null)
  const scrolledTo = useRef<string | null>(null)

  useEffect(() => {
    const refresh = () => setFavorites(readFavoriteReferences())
    refresh()
    return subscribeFavoriteReferences(refresh)
  }, [])

  const visible = useMemo(() => {
    if (!favorites) return []
    const matching = favorites.filter((favorite) => favoriteMatches(favorite, query))
    // A linked favorite stays visible whatever the filter says.
    const linked = linkedId ? favorites.find((favorite) => favorite.id === linkedId) : undefined
    return linked && !matching.includes(linked) ? [linked, ...matching] : matching
  }, [favorites, query, linkedId])

  const linkedShown = linkedId !== null && visible.some((favorite) => favorite.id === linkedId)
  const linkedMissing = linkedId !== null && favorites !== null && !favorites.some((favorite) => favorite.id === linkedId)

  useEffect(() => {
    if (!linkedShown || !linkedId || scrolledTo.current === linkedId) return
    const node = linkedRef.current
    if (!node) return
    scrolledTo.current = linkedId
    node.scrollIntoView?.({ block: "center" })
  }, [linkedShown, linkedId])

  const copyCitation = async (favorite: FavoriteReference) => {
    try {
      await navigator.clipboard.writeText(favorite.citation)
      setCopiedId(favorite.id)
    } catch {
      setCopiedId(null)
    }
  }

  const total = favorites?.length ?? 0

  return (
    <PanelShell
      title="Favorite References"
      description="Sources you starred from a docs page's References panel. Signed in, they follow you to every device."
      icon={<BookMarked className="h-4 w-4" />}
      actions={total > 0 ? <Pill tone="info">{total === 1 ? "1 source" : `${total} sources`}</Pill> : null}
      data-testid="favorite-references-panel"
    >
      {linkedMissing ? (
        <p role="status" className="text-sm text-muted-foreground">
          The linked reference isn&apos;t among this browser&apos;s favorites. It may have been removed, or not synced to
          this device yet.
        </p>
      ) : null}

      {favorites !== null && total === 0 ? (
        <EmptyState
          icon={<BookMarked className="h-4 w-4" />}
          title="No favorite references yet"
          message="Open a docs or journal page's References panel and press the star beside a source to keep it here."
        />
      ) : null}

      {total > 0 ? (
        <>
          <Input
            type="search"
            aria-label="Filter favorite references"
            placeholder="Filter by title, author, year or publication"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {visible.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              No favorite matches &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Favorite references">
              {visible.map((favorite) => {
                const isLinked = favorite.id === linkedId
                const source = favoriteSourceHref(favorite)
                const starredOn = favoriteStarredOnHref(favorite)
                const meta = favoriteMetaLine(favorite)
                const heading = favorite.title?.trim() || favorite.citation
                return (
                  <li
                    key={favorite.id}
                    ref={isLinked ? linkedRef : undefined}
                    data-reference-id={favorite.id}
                    aria-current={isLinked ? "true" : undefined}
                    className={cn(
                      "flex flex-col gap-2 rounded-lg border border-border bg-background p-3",
                      isLinked && "ring-2 ring-primary",
                    )}
                  >
                    <div className="flex flex-col gap-0.5">
                      <p className="text-sm font-medium leading-snug">{heading}</p>
                      {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
                      {favorite.title?.trim() ? (
                        <p className="text-xs text-muted-foreground">{favorite.citation}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {source ? (
                        <Button asChild variant="outline" size="sm">
                          <a href={source} target="_blank" rel="noopener noreferrer">
                            <ExternalLink aria-hidden="true" />
                            Open source
                          </a>
                        </Button>
                      ) : null}
                      {starredOn ? (
                        <Button asChild variant="ghost" size="sm">
                          <Link href={starredOn}>
                            <FileText aria-hidden="true" />
                            Starred on
                          </Link>
                        </Button>
                      ) : null}
                      <Button variant="ghost" size="sm" onClick={() => void copyCitation(favorite)}>
                        <Copy aria-hidden="true" />
                        {copiedId === favorite.id ? "Copied" : "Copy citation"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${heading} from favorites`}
                        onClick={() => removeFavoriteReference(favorite.id)}
                      >
                        <Trash2 aria-hidden="true" />
                        Remove
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : null}
    </PanelShell>
  )
}
