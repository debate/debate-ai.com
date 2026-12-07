/**
 * @fileoverview Shared `?<param>=<id>` deep-link handling for the panels that
 * Settings → Saved to your account links straight into (word-count rounds,
 * drill sets). Reads the id from the URL, reports whether an item with that id
 * is on this device, and scrolls the linked item into view once — after it
 * first renders, which can be after the account merge adopts it. Until the
 * panel's account merge has settled, an id that isn't found yet reads as
 * `pending`, not `missing`, so the "not here" note never flashes for an item
 * that is still on its way from the account.
 *
 * The panel owns the markup: it passes the ids it currently holds, attaches
 * `ref` to the matching item, outlines it, and shows a note while
 * `pending` or `missing` is true.
 *
 * @module hooks/useLinkedItem
 */

"use client"

import { useEffect, useRef, type RefObject } from "react"
import { useSearchParams } from "next/navigation"

/** What {@link useLinkedItem} returns. */
export interface LinkedItem<T extends HTMLElement> {
  /** The id named by the URL param (trimmed), or `null` when there is none. */
  linkedId: string | null
  /** True when `linkedId` is set, no item on this device has that id, and the account merge has settled. */
  missing: boolean
  /** True when `linkedId` is set and not found yet, but the account merge is still running. */
  pending: boolean
  /** Attach to the linked item's element; it is scrolled into view once. */
  ref: RefObject<T | null>
}

/**
 * Deep-link state for one panel.
 *
 * @param param - The query param naming the item (`round`, `drillSet`).
 * @param ids - The ids of the items this panel currently shows, or `null` while they load.
 * @param settled - Whether the panel's one-time account merge has finished (signed out or
 *   failed counts as finished). Defaults to `true` for a panel with no account merge of its own.
 */
export function useLinkedItem<T extends HTMLElement = HTMLDivElement>(
  param: string,
  ids: readonly string[] | null,
  settled = true,
): LinkedItem<T> {
  const searchParams = useSearchParams()
  const linkedId = searchParams?.get(param)?.trim() || null
  const found = linkedId !== null && ids !== null && ids.includes(linkedId)
  const ref = useRef<T | null>(null)
  const scrolledTo = useRef<string | null>(null)

  useEffect(() => {
    if (!found || !linkedId || scrolledTo.current === linkedId) return
    const node = ref.current
    if (!node) return
    scrolledTo.current = linkedId
    node.scrollIntoView?.({ block: "center" })
  }, [found, linkedId])

  const notFound = linkedId !== null && !found
  return {
    linkedId,
    missing: notFound && ids !== null && settled,
    pending: notFound && !settled,
    ref,
  }
}
