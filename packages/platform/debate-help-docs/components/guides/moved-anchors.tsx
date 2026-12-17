"use client"
/**
 * @file moved-anchors.tsx
 * @description Forwards old `#section` links after a page was split in two.
 * A server redirect never sees the URL fragment, so the split-off sections
 * need a client hop. Placed on `/docs/learn/ld-ethics` (now the LD
 * Philosophers page), it sends any `#id` that page no longer has (`#determinism`,
 * `#answering-1`, …) on to `/docs/learn/ld-framework`, which holds them now.
 * Renders nothing. Registered in `mdx-components.tsx`.
 */
import { useEffect } from "react"

/**
 * Returns where `hash` now lives, or null when it stays on this page.
 * `hasId` says whether this page still has an element with that id. With
 * `only`, an id outside that list is never forwarded.
 */
export function movedAnchorTarget(
  hash: string,
  to: string,
  hasId: (id: string) => boolean,
  only?: readonly string[],
): string | null {
  const id = decodeURIComponent(hash.replace(/^#/, ""))
  if (only && !only.includes(id)) return null
  return id && !hasId(id) ? `${to}#${encodeURIComponent(id)}` : null
}

/**
 * On load and on hash change, replaces the URL when its `#id` is not on this page.
 * With `only`, just those ids are forwarded; any other `#id` is left alone.
 */
export function MovedAnchors({ to, only }: { to: string; only?: string[] }) {
  useEffect(() => {
    const forward = () => {
      const target = movedAnchorTarget(window.location.hash, to, (id) => document.getElementById(id) !== null, only)
      if (target) window.location.replace(target)
    }
    forward()
    window.addEventListener("hashchange", forward)
    return () => window.removeEventListener("hashchange", forward)
  }, [to, only])
  return null
}
