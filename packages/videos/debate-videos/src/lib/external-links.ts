/**
 * The web app does not link out to Tabroom or openCaselist. Data read from
 * those sites still carries their page URLs; these checks let the UI show
 * such rows as plain text instead of links.
 */

function hostIs(href: string, domain: string): boolean {
  try {
    const host = new URL(href).hostname.toLowerCase()
    return host === domain || host.endsWith(`.${domain}`)
  } catch {
    return false
  }
}

/** True for a URL on tabroom.com or opencaselist.com (any subdomain). */
export function isTabroomOrCaselistUrl(href: string | null | undefined): boolean {
  if (!href) return false
  return hostIs(href, "tabroom.com") || hostIs(href, "opencaselist.com")
}

/** `href` unless it points at Tabroom or openCaselist, else `null`. */
export function linkableUrl(href: string | null | undefined): string | null {
  return href && !isTabroomOrCaselistUrl(href) ? href : null
}
