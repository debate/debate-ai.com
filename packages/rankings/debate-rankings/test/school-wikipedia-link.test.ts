import { describe, expect, it } from "vite-plus/test"
import { schoolWikipediaUrl } from "../src/schools/school-wikipedia-link"

describe("schoolWikipediaUrl", () => {
  it("builds a Wikipedia search link from a school name", () => {
    expect(schoolWikipediaUrl("Strake Jesuit College Prep")).toBe(
      "https://en.wikipedia.org/w/index.php?search=Strake%20Jesuit%20College%20Prep",
    )
    expect(schoolWikipediaUrl("Greenhill")).toBe("https://en.wikipedia.org/w/index.php?search=Greenhill")
    expect(schoolWikipediaUrl("  trimmed  ")).toBe("https://en.wikipedia.org/w/index.php?search=trimmed")
    expect(schoolWikipediaUrl("")).toBeNull()
    expect(schoolWikipediaUrl("   ")).toBeNull()
  })
})
