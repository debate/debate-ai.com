/**
 * @fileoverview Which pages reserve the room for the phone dock themselves.
 *
 * Below `md` the dock is a bar fixed to the bottom of the screen, and
 * `AppShell` pads the bottom of its scroller by the bar's height so the end of
 * a scrolling page is never hidden behind it. A page that fills exactly one
 * viewport (`/settings`: a sidebar and a pane that scrolls inside itself) must
 * not take that padding: it would be added to a page that is already a
 * viewport high, and the whole screen would scroll to reveal an empty strip.
 * Such a page keeps the room clear of the dock inside its own box instead.
 */

/**
 * Whether the page at `pathname` keeps clear of the dock on its own, so the
 * shell leaves off its bottom padding there.
 *
 * @param pathname - The current path, as `usePathname` reports it.
 */
export function managesOwnDockClearance(pathname: string | null | undefined): boolean {
  return pathname === "/settings" || pathname === "/settings/"
}
