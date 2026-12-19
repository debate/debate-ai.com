import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"
import { parseNdtSchoolHistory } from "../../src/sync/ndt-school-history"

const mocks = vi.hoisted(() => ({
  readFileSync: vi.fn<(path: string, enc?: string) => string>(),
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
}))
vi.mock("node:fs", () => ({ readFileSync: mocks.readFileSync, writeFileSync: mocks.writeFileSync }))

const CLI = "../../src/sync/ndt-school-history-cli.ts"

const HTML = `<button class="accordion" aria-expanded="false">Harvard University (MA)</button>
<div class="panel"><div class="section"><p><strong>Years in Attendance (1): </strong><a href="x">1961</a></p></div></div>`

beforeEach(() => {
  mocks.readFileSync.mockReset()
  mocks.writeFileSync.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("ndt-school-history-cli", () => {
  it("prints usage without an input file", async () => {
    const run = await runCli(CLI)
    expect(run.exitCode).toBe(1)
    expect(run.errors).toEqual(["usage: bun run build-ndt-history -- <ndt-history.html>"])
    expect(mocks.readFileSync).not.toHaveBeenCalled()
  })

  it("parses the given export and writes the schools as JSON", async () => {
    mocks.readFileSync.mockReturnValue(HTML)
    const run = await runCli(CLI, ["export.html"])
    expect(mocks.readFileSync).toHaveBeenCalledWith("export.html", "utf8")
    const [target, body] = mocks.writeFileSync.mock.calls[0]!
    expect(String(target)).toMatch(/data\/ndt-school-history\.json$/)
    expect(JSON.parse(body)).toEqual(parseNdtSchoolHistory(HTML))
    expect(body.endsWith("\n")).toBe(true)
    expect(run.logs[0]).toMatch(/^Wrote 1 schools to .*ndt-school-history\.json$/)
  })

  it("propagates an unreadable input file without writing", async () => {
    mocks.readFileSync.mockImplementation(() => {
      throw new Error("ENOENT")
    })
    const run = await runCli(CLI, ["missing.html"])
    expect(run.threw).toEqual(new Error("ENOENT"))
    expect(mocks.writeFileSync).not.toHaveBeenCalled()
  })
})

describe("parseNdtSchoolHistory edge cases", () => {
  const school = (sections: string) => `<button class="accordion">Emory University (GA)</button><div class="panel">${sections}</div>`
  const section = (title: string, items: string[]) =>
    `<div class="section"><strong>${title}:</strong><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></div>`

  it("reads championships, at-large bids, Copeland winners with ranks, records and seeds", () => {
    const [result] = parseNdtSchoolHistory(
      school(
        section("Championships (1)", ['<a href="x">2019</a> Champion - Ann One &amp; Bo Two (12-1)']) +
          section("First Round At-Large Bids (1)", ["2018 - Cy Three &amp; Di Four (Rank: 7)"]) +
          section("Copeland Award Winners (2)", ["2017 Quarters - Ed Five &amp; Flo Six (8-2, Seed: 3)", "no year here"]) +
          section("Elim Qualifiers (1)", ["2016 - Solo Debater"]),
      ),
    )!
    expect(result.championships).toEqual([{ year: 2019, team: "Ann One & Bo Two", round: "Champion", record: "12-1" }])
    expect(result.atLargeBids).toEqual([{ year: 2018, team: "Cy Three & Di Four", rank: 7 }])
    expect(result.copelandWinners).toEqual([{ year: 2017, team: "Ed Five & Flo Six", round: "Quarters", record: "8-2", seed: 3 }])
    expect(result.elims).toEqual([{ year: 2016, team: "Solo Debater" }])
  })

  it("keeps speaker and coaching awards that parse, drops ones that do not, and ignores unknown sections", () => {
    const [result] = parseNdtSchoolHistory(
      school(
        section("Speaker Awards (3)", ["2015 - Gus Seven (3)", "2014 - Hal Eight", "garbled"]) +
          section("Coaching Awards (2)", ["2013 - Ivy Nine - Coach of the Year", "garbled"]) +
          section("Something Else (1)", ["2012 - ignored"]) +
          `<div class="section"><p>No title</p></div>`,
      ),
    )!
    expect(result.speakerAwards).toEqual([{ year: 2015, speaker: "Gus Seven", rank: 3 }, { year: 2014, speaker: "Hal Eight" }])
    expect(result.coachingAwards).toEqual([{ year: 2013, coach: "Ivy Nine", award: "Coach of the Year" }])
    expect(result.elims).toEqual([])
  })

  it("decodes entities in school names and leaves unknown ones alone", () => {
    const [result] = parseNdtSchoolHistory(`<button class="accordion">St. John&#039;s &amp; Co &#8217; &nbsp;(NY)</button><div></div>`)!
    expect(result.school).toBe("St. John's & Co ’ &nbsp;(NY)")
  })

  it("is empty for a page with no schools", () => {
    expect(parseNdtSchoolHistory("<p>nothing</p>")).toEqual([])
  })
})
