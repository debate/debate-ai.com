/**
 * Famous Alumnae name links open LinkedIn people search (not Wikipedia), so
 * readers land on professional profiles. Keep every name on that pattern.
 */
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const ALUMNAE = path.join(
  import.meta.dirname,
  "../content/docs/debate-basics/debate-alumnae.mdx",
)
const LINKEDIN_PEOPLE =
  "https://www.linkedin.com/search/results/people/?keywords="

describe("debate alumnae LinkedIn name search", () => {
  it("looks up every alumna name on LinkedIn people search", () => {
    const source = readFileSync(ALUMNAE, "utf8")
    const nameLinks = [...source.matchAll(/\[([^\]]+)\]\((https?:[^)]+)\)/g)]

    expect(nameLinks.length).toBeGreaterThan(100)
    expect(source).not.toMatch(/en\.wikipedia\.org/)

    for (const [, label, href] of nameLinks) {
      expect(href.startsWith(LINKEDIN_PEOPLE), `${label} → ${href}`).toBe(true)
      const keywords = href.slice(LINKEDIN_PEOPLE.length)
      expect(keywords.length, `${label} has empty keywords`).toBeGreaterThan(0)
      expect(keywords, `${label} still uses Wikipedia go=Go`).not.toMatch(/go=Go/)
    }
  })
})
