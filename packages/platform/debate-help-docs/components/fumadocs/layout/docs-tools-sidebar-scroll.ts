/**
 * @file docs-tools-sidebar-scroll.ts
 * @description Keep wheel / touch deltas on the MDX tools sidepane instead of
 * chaining to the document. CSS `overscroll-behavior: contain` covers most
 * browsers at the edges; this listener also absorbs gestures when the pointer
 * is over sidebar chrome that is not itself the scrollport (toolbar padding,
 * empty host) and when the panel has no overflow left to consume.
 */

export type SidebarScrollportGetter = () => HTMLElement | null

/**
 * Bind non-passive wheel (and edge touchmove) listeners on `root` so scrolling
 * stays inside the sidepane while the pointer is over it.
 *
 * @param root - Element that owns the gesture (host or in-flow panel).
 * @param getScrollport - Overflow element to scroll; defaults to `root`.
 * @returns Disposer that removes the listeners.
 */
export function containSidebarWheel(
  root: HTMLElement,
  getScrollport: SidebarScrollportGetter = () => root,
): () => void {
  let touchY = 0

  const resolvePort = () => getScrollport() ?? root

  const onWheel = (event: WheelEvent) => {
    if (event.deltaY === 0 && event.deltaX === 0) return
    const port = resolvePort()
    const dy = event.deltaY
    const { scrollTop, scrollHeight, clientHeight } = port
    const max = Math.max(0, scrollHeight - clientHeight)

    if (max > 0) {
      const next = Math.min(max, Math.max(0, scrollTop + dy))
      if (next !== scrollTop) {
        port.scrollTop = next
        if (event.cancelable) event.preventDefault()
        event.stopPropagation()
        return
      }
    }

    // No overflow, or already at the edge that this delta would leave —
    // still own the gesture so the article / page does not move.
    if (event.cancelable) event.preventDefault()
    event.stopPropagation()
  }

  const onTouchStart = (event: TouchEvent) => {
    touchY = event.touches[0]?.clientY ?? 0
  }

  const onTouchMove = (event: TouchEvent) => {
    const y = event.touches[0]?.clientY ?? 0
    const dy = touchY - y
    touchY = y
    if (dy === 0) return

    const port = resolvePort()
    const { scrollTop, scrollHeight, clientHeight } = port
    const max = Math.max(0, scrollHeight - clientHeight)
    if (max <= 0) {
      if (event.cancelable) event.preventDefault()
      return
    }
    const leavingTop = dy < 0 && scrollTop <= 0
    const leavingBottom = dy > 0 && scrollTop >= max - 1
    if (leavingTop || leavingBottom) {
      if (event.cancelable) event.preventDefault()
    }
  }

  root.addEventListener("wheel", onWheel, { passive: false })
  root.addEventListener("touchstart", onTouchStart, { passive: true })
  root.addEventListener("touchmove", onTouchMove, { passive: false })

  return () => {
    root.removeEventListener("wheel", onWheel)
    root.removeEventListener("touchstart", onTouchStart)
    root.removeEventListener("touchmove", onTouchMove)
  }
}

/** Open panel inside a tools sidebar host, if any. */
export function openDocsToolsSidebarPanel(
  host: HTMLElement,
): HTMLElement | null {
  return host.querySelector<HTMLElement>(
    "[data-docs-tools-sidebar-panel]:not([hidden])",
  )
}
