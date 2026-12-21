/**
 * @fileoverview The Wikipedia link behind a school's website: an icon plus a
 * link that opens the school's Wikipedia search page (which lands on its article).
 *
 * @module schools/school-wikipedia-link
 */

export function schoolWikipediaUrl(school: string): string | null {
  if (!school || !school.trim()) return null
  const encoded = encodeURIComponent(school.trim())
  return `https://en.wikipedia.org/w/index.php?search=${encoded}`
}
