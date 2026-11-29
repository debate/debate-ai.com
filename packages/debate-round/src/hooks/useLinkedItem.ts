/**
 * @fileoverview `?<param>=<id>` deep-link handling for a list in this
 * package that Settings → Saved to your account links straight into (the
 * pairing schedule's `?pairing=`, the Scout-to-Strategy
 * history's `?strategy=`). Reads the id from the URL, reports whether
 * an item with that id is on this device, and scrolls the linked item into
 * view once — after it first renders, which can be after the account merge
 * adopts it.
 *
 * A copy of `@debate-ai/practice-rounds`' `hooks/useLinkedItem.ts`: packages
 * don't import each other's hooks, so each keeps its own.
 *
 * @module hooks/useLinkedItem
 */

"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useSearchParams } from "next/navigation";

/** What {@link useLinkedItem} returns. */
export interface LinkedItem<T extends HTMLElement> {
  /** The id named by the URL param (trimmed), or `null` when there is none. */
  linkedId: string | null;
  /** True when `linkedId` is set but no item on this device has that id. */
  missing: boolean;
  /** Attach to the linked item's element; it is scrolled into view once. */
  ref: RefObject<T | null>;
}

/**
 * Deep-link state for one list.
 *
 * @param param - The query param naming the item (`pairing`, `strategy`).
 * @param ids - The ids of the items the list currently shows, or `null` while they load.
 */
export function useLinkedItem<T extends HTMLElement = HTMLElement>(
  param: string,
  ids: readonly string[] | null,
): LinkedItem<T> {
  const searchParams = useSearchParams();
  const linkedId = searchParams?.get(param)?.trim() || null;
  const found = linkedId !== null && ids !== null && ids.includes(linkedId);
  const ref = useRef<T | null>(null);
  const scrolledTo = useRef<string | null>(null);

  useEffect(() => {
    if (!found || !linkedId || scrolledTo.current === linkedId) return;
    const node = ref.current;
    if (!node) return;
    scrolledTo.current = linkedId;
    node.scrollIntoView?.({ block: "center" });
  }, [found, linkedId]);

  return { linkedId, missing: linkedId !== null && ids !== null && !found, ref };
}
