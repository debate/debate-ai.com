import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../helpers/cli"

const fsMock = vi.hoisted(() => ({
  existsSync: vi.fn<(path: string) => boolean>(),
  readdirSync: vi.fn<(path: string) => string[]>(),
  readFileSync: vi.fn<(path: string | URL, enc?: string) => string>(),
  writeFileSync: vi.fn<(path: string | URL, data: string) => void>(),
}))
vi.mock("node:fs", () => fsMock)

const CLI = "../../src/sync/championship-side-bias-csv-cli.ts"

const prelim = "Round,Aff,Neg,Aff Points,Win\n1,A,B,28,Aff\n2,C,D,27,Neg\n"
const elim = "Round,Aff,Neg,Win\nQuarters,A,B,Con\n"

const existingRecords = [
  { format: "pf", year: 2024, tabroomId: 1, rounds: 4, affWins: 2, elimRounds: 0, elimAffWins: 0 },
]

function arrange(dirs: Record<string, Record<string, string>>) {
  fsMock.existsSync.mockImplementation((path) => path in dirs)
  fsMock.readdirSync.mockImplementation((path) => Object.keys(dirs[path] ?? {}))
  fsMock.readFileSync.mockImplementation((path) => {
    const p = String(path)
    if (p.endsWith("championship-side-bias.json")) return JSON.stringify({ generatedAt: null, records: existingRecords })
    for (const [dir, files] of Object.entries(dirs)) {
      for (const [name, text] of Object.entries(files)) if (p === `${dir}/${name}`) return text
    }
    throw new Error(`unexpected read ${p}`)
  })
}

beforeEach(() => {
  fsMock.existsSync.mockReset()
  fsMock.readdirSync.mockReset()
  fsMock.readFileSync.mockReset()
  fsMock.writeFileSync.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("championship-side-bias-csv-cli", () => {
  it("requires a season in YYYY-YY form", async () => {
    const run = await runCli(CLI, ["--season", "2025"])
    expect(run.exitCode).toBe(1)
    expect(run.errors).toEqual(["--season is required, as in 2025-26"])
    expect(fsMock.writeFileSync).not.toHaveBeenCalled()
  })

  it("requires --season at all", async () => {
    const run = await runCli(CLI, [])
    expect(run.exitCode).toBe(1)
    expect(fsMock.readFileSync).not.toHaveBeenCalled()
  })

  it("imports present formats, skips absent ones, and keeps other seasons", async () => {
    const root = "/sync"
    const pf = `${root}/archive/2025-26/tournaments/hspf/toc`
    const college = `${root}/archive/2025-26/tournaments/cpd/ndt`
    const policy = `${root}/archive/2025-26/tournaments/hscx/toc`
    arrange({
      [pf]: { "Tabroom-2.csv": elim, "Tabroom-1.csv": prelim, "notes.txt": "ignored" },
      [college]: { "Tabroom-1.csv": "Round,Aff,Neg\n1,A,B\n" },
      [policy]: { "Tabroom-1.csv": "" },
    })

    const run = await runCli(CLI, ["--season", "2025-26", "--rankings-dir", root])

    expect(run.threw).toBeUndefined()
    expect(run.logs).toContain("pf 2026: 3 rounds (1 elim) from 2 round files")
    expect(run.logs).toContain(`ld 2026: no ${root}/archive/2025-26/tournaments/hsld/toc`)
    expect(run.logs).toContain(`policy 2026: no decided rounds in ${policy}`)
    expect(run.logs).toContain(`college 2026: no decided rounds in ${college}`)
    expect(run.logs.at(-1)).toBe("wrote 2 season rows")

    expect(fsMock.writeFileSync).toHaveBeenCalledOnce()
    const [target, body] = fsMock.writeFileSync.mock.calls[0]!
    expect(String(target)).toMatch(/data\/championship-side-bias\.json$/)
    const written = JSON.parse(body)
    expect(written.generatedAt).toEqual(expect.any(String))
    expect(written.records.map((r: { format: string; year: number }) => `${r.format}${r.year}`)).toEqual(["pf2024", "pf2026"])
    expect(written.records[1]).toMatchObject({ rounds: 3, affWins: 1, elimRounds: 1, elimAffWins: 0 })
  })

  it("defaults the rankings dir to the sibling sync-data repository", async () => {
    arrange({})
    const run = await runCli(CLI, ["--season", "2025-26"])
    expect(run.logs[0]).toMatch(/^pf 2026: no .*debate-rankings-sync-data\/archive\/2025-26\/tournaments\/hspf\/toc$/)
    expect(run.logs.at(-1)).toBe("wrote 1 season rows")
  })
})
