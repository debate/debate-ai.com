import { describe, expect, it } from "vite-plus/test"
import { isPracticeHubPath, PRACTICE_HUB_ROUTE } from "../../src/lib/practice-hub-path"

describe("isPracticeHubPath", () => {
  it("matches only the exact Practice hub route", () => {
    expect(PRACTICE_HUB_ROUTE).toBe("/practice/debates")
    expect(isPracticeHubPath("/practice/debates")).toBe(true)
    expect(isPracticeHubPath("/practice/debates/")).toBe(true)
    expect(isPracticeHubPath("/practice/debates?section=practice")).toBe(true)
    expect(isPracticeHubPath("/practice/debates#panel-practice-vs-ai")).toBe(true)
  })

  it("ignores other practice routes and non-practice routes", () => {
    expect(isPracticeHubPath("/practice/versus-ai")).toBe(false)
    expect(isPracticeHubPath("/practice/features")).toBe(false)
    expect(isPracticeHubPath("/practice/judge-decision")).toBe(false)
    expect(isPracticeHubPath("/research")).toBe(false)
    expect(isPracticeHubPath(null)).toBe(false)
    expect(isPracticeHubPath(undefined)).toBe(false)
  })
})
