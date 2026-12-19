import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const mocks = vi.hoisted(() => ({
  getBackupBucket: vi.fn(),
  getBackupKv: vi.fn(),
  createR2Backup: vi.fn(),
  getDBFromContext: vi.fn(),
  getCorpusDBFromContext: vi.fn(),
}))

vi.mock("@/lib/database/context", () => ({ getDBFromContext: mocks.getDBFromContext, getCorpusDBFromContext: mocks.getCorpusDBFromContext }))
vi.mock("../../src/lib/db-backup-r2", () => ({
  getBackupBucket: mocks.getBackupBucket,
  getBackupKv: mocks.getBackupKv,
  createR2Backup: mocks.createR2Backup,
}))

import { BACKUP_GROUPS } from "../../src/lib/db-backup"
import { DB_BACKUP_CRON, runWeeklyDbBackup } from "../../src/lib/weekly-db-backup"

const result = (over: Record<string, unknown> = {}) => ({
  backup: { key: "db-backups/weekly/a.sql.gz", size: 1234, sevenZip: null },
  stats: { totalRows: 99, missing: [] },
  pruned: [],
  sevenZipSkipped: "KV not bound",
  ...over,
})

let log: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset())
  log = vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe("runWeeklyDbBackup", () => {
  it("schedules on Sundays", () => {
    expect(DB_BACKUP_CRON).toBe("0 7 * * SUN")
  })

  it("skips with a warning when no bucket is bound", async () => {
    mocks.getBackupBucket.mockReturnValue(null)
    expect(await runWeeklyDbBackup()).toBeNull()
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("no R2 bucket"))
    expect(mocks.createR2Backup).not.toHaveBeenCalled()
  })

  it("backs up every group and logs a minimal summary", async () => {
    const bucket = {}
    const kv = {}
    const db = {}
    const now = new Date("2026-11-01T07:00:00Z")
    mocks.getBackupBucket.mockReturnValue(bucket)
    mocks.getBackupKv.mockReturnValue(kv)
    mocks.getDBFromContext.mockResolvedValue(db)
    mocks.getCorpusDBFromContext.mockResolvedValue(db)
    mocks.createR2Backup.mockResolvedValue(result())

    expect(await runWeeklyDbBackup(now)).toEqual(result())
    expect(mocks.createR2Backup).toHaveBeenCalledWith(db, bucket, BACKUP_GROUPS, "weekly", now, kv)
    const line = log.mock.calls[0]![0] as string
    expect(line).toContain("1234 bytes, 99 rows")
    expect(line).not.toContain("missing tables")
    expect(line).not.toContain("pruned")
    expect(line).toContain("no 7z copy: KV not bound")
  })

  it("logs missing tables, pruned backups and the KV copy", async () => {
    mocks.getBackupBucket.mockReturnValue({})
    mocks.getBackupKv.mockReturnValue({})
    mocks.getDBFromContext.mockResolvedValue({})
    mocks.getCorpusDBFromContext.mockResolvedValue({})
    mocks.createR2Backup.mockResolvedValue(
      result({
        backup: { key: "k", size: 5, sevenZip: { key: "k.7z", size: 3 } },
        stats: { totalRows: 1, missing: ["a", "b"] },
        pruned: ["old1", "old2", "old3"],
      }),
    )
    await runWeeklyDbBackup()
    const line = log.mock.calls[0]![0] as string
    expect(line).toContain("missing tables: a, b")
    expect(line).toContain("pruned 3 old backups")
    expect(line).toContain("7z copy k.7z (3 bytes) in KV")
  })
})
