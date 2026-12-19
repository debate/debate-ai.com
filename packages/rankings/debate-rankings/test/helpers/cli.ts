import { vi } from "vite-plus/test"

export class ExitSignal extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`)
  }
}

export interface CliRun {
  logs: string[]
  errors: string[]
  warnings: string[]
  exitCode: number | undefined
  threw: unknown
}

const format = (args: unknown[]) => args.map(String).join(" ")

/** Imports a CLI module with the given argv, capturing console output and `process.exit`. */
export async function runCli(modulePath: string, args: string[] = []): Promise<CliRun> {
  const run: CliRun = { logs: [], errors: [], warnings: [], exitCode: undefined, threw: undefined }
  const argv = process.argv
  process.argv = ["node", "cli", ...args]
  vi.spyOn(console, "log").mockImplementation((...a) => void run.logs.push(format(a)))
  vi.spyOn(console, "error").mockImplementation((...a) => void run.errors.push(format(a)))
  vi.spyOn(console, "warn").mockImplementation((...a) => void run.warnings.push(format(a)))
  vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
    run.exitCode = code
    throw new ExitSignal(code)
  }) as typeof process.exit)
  vi.resetModules()
  try {
    await import(/* @vite-ignore */ modulePath)
  } catch (err) {
    if (!(err instanceof ExitSignal)) run.threw = err
  } finally {
    process.argv = argv
  }
  return run
}
