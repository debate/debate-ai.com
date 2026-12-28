import { describe, expect, it } from "vite-plus/test"
import {
  canonicalCategoryHref,
  canonicalCategoryPathname,
} from "../../src/routes/category-paths"

describe("canonicalCategoryPathname", () => {
  it.each([
    ["/cards", "/research/cards"],
    ["/cards/coverage", "/research/cards/coverage"],
    ["/cards/level", "/practice/level"],
    ["/cards/leaderboard/abc", "/coaching/leaderboard/abc"],
    ["/cards/progress-tracking", "/coaching/progress"],
    ["/practice/statistics", "/topics"],
    ["/research/topics", "/topics"],
    ["/doc", "/research/docs"],
    ["/doc/cp-answer-to-states", "/research/docs/cp-answer-to-states"],
    ["/practice-round", "/practice"],
    ["/practice-partners", "/practice/partners"],
    ["/rules", "/docs/debate-basics/formats-rules"],
    ["/practice/rules", "/docs/debate-basics/formats-rules"],
    ["/versus-ai", "/practice/versus-ai"],
    ["/forums/t1", "/practice/forums/t1"],
    ["/practice/tournaments", "/tournament"],
    ["/practice/tournaments/40242/results", "/tournament/40242/results"],
    ["/practice/tournaments/host", "/tournament/host"],
    ["/practice/tournaments-beta/38436/rounds", "/tournament/38436/rounds"],
    ["/tournaments", "/tournament"],
    ["/tournaments/2026/yale-invitational/results", "/tournament/2026/yale-invitational/results"],
    ["/tournaments/host", "/tournament/host"],
    ["/judge-decision", "/practice/judge-decision"],
    ["/judges", "/practice/judges"],
    ["/videos/dictionary", "/docs/debate-basics/glossary"],
    ["/practice/glossary", "/docs/debate-basics/glossary"],
    ["/videos/rankings", "/rank"],
    ["/practice/rankings", "/rank"],
    ["/videos/stats", "/topics"],
    ["/videos/topPicks", "/videos/goat"],
    ["/videos/toppicks", "/videos/goat"],
    ["/videos/lectures", "/lectures"],
    ["/videos/topic_lectures", "/lectures/topic_lectures"],
    ["/lectures/congress", "/videos/congress"],
    ["/coach", "/coaching"],
    ["/coach-materials", "/coaching/materials"],
    ["/coaching-programs", "/coaching/programs"],
    ["/outcomes", "/coaching/outcomes"],
    ["/coaching/rankings", "/rank"],
  ])("%s → %s", (from, to) => {
    expect(canonicalCategoryPathname(from)).toBe(to)
  })

  it.each([
    "/",
    "/videos",
    "/videos/pf",
    "/videos/goat",
    "/videos/congress",
    "/videos/parli",
    "/lectures/parli",
    "/videos/mock_trial",
    "/videos/watch/some-slug",
    "/videos/college/2024/finals",
    "/research",
    "/research/cards",
    "/practice",
    "/practice/drills",
    "/topics",
    "/tournament",
    "/tournament/2026/yale-invitational/results",
    "/coaching",
    "/coaching/ai-coach",
    "/lectures",
    "/rankings",
    "/rank",
    "/rank/VCX",
    "/cardsx",
    "/docs/features/drills",
    "/docs",
    "/api/tournaments",
    "/debate",
    "/documents",
    "/research/docs",
  ])("leaves %s alone", (path) => {
    expect(canonicalCategoryPathname(path)).toBeNull()
  })
})

describe("canonicalCategoryHref", () => {
  it("keeps the query and hash", () => {
    expect(canonicalCategoryHref("/practice-partners#judge")).toBe("/practice/partners#judge")
    expect(canonicalCategoryHref("/cards?q=nato")).toBe("/research/cards?q=nato")
  })

  it("returns an unmoved href unchanged", () => {
    expect(canonicalCategoryHref("/reason-editor")).toBe("/reason-editor")
  })
})
