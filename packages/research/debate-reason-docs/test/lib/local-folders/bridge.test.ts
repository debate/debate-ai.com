/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  addLocalFolder,
  bridgeErrorMessage,
  isLocalFoldersAvailable,
  listLocalFolders,
  onLocalFolderChange,
  readLocalDir,
  readLocalFile,
  removeLocalFolder,
  watchLocalDirs,
} from "../../../src/lib/local-folders/bridge"

type Win = { __TAURI__?: unknown }

afterEach(() => {
  delete (window as Win).__TAURI__
  vi.restoreAllMocks()
})

function installTauri(invoke = vi.fn(async (): Promise<unknown> => undefined)) {
  let handler: ((event: { payload: unknown }) => void) | undefined
  const unlisten = vi.fn()
  const listen = vi.fn(async (_name: string, fn: (event: { payload: unknown }) => void) => {
    handler = fn
    return unlisten
  })
  ;(window as Win).__TAURI__ = { core: { invoke }, event: { listen } }
  return { invoke, listen, unlisten, emit: (payload: unknown) => handler?.({ payload }) }
}

describe("isLocalFoldersAvailable", () => {
  it("is false in an ordinary browser", () => {
    expect(isLocalFoldersAvailable()).toBe(false)
  })

  it("is true inside the desktop wrapper", () => {
    installTauri()
    expect(isLocalFoldersAvailable()).toBe(true)
  })

  it("is false on a phone, even in the wrapper", () => {
    installTauri()
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14)")
    expect(isLocalFoldersAvailable()).toBe(false)
  })
})

describe("commands", () => {
  it("rejects outside the wrapper instead of throwing synchronously", async () => {
    await expect(listLocalFolders()).rejects.toThrow("desktop app")
  })

  it("sends each command with a folder id and relative path, never an absolute one the site chose", async () => {
    const { invoke } = installTauri()
    await listLocalFolders()
    await addLocalFolder()
    await removeLocalFolder("f1")
    await readLocalDir("f1", "a/b", true)
    await watchLocalDirs("f1", ["", "a"])
    expect(invoke.mock.calls).toEqual([
      ["local_folders_list", undefined],
      ["local_folders_add", undefined],
      ["local_folders_remove", { id: "f1" }],
      ["local_folders_read_dir", { id: "f1", path: "a/b", includeHidden: true }],
      ["local_folders_watch", { id: "f1", paths: ["", "a"] }],
    ])
  })

  it("reads a file as an ArrayBuffer whether the app answers with one or a byte array", async () => {
    const buffer = new Uint8Array([1, 2, 3]).buffer
    const { invoke } = installTauri(vi.fn(async () => buffer))
    expect(new Uint8Array(await readLocalFile("f", "a.bin"))).toEqual(new Uint8Array([1, 2, 3]))
    invoke.mockResolvedValueOnce([4, 5] as never)
    expect(new Uint8Array(await readLocalFile("f", "b.bin"))).toEqual(new Uint8Array([4, 5]))
  })
})

describe("bridgeErrorMessage", () => {
  it("reads the app's string errors and Error objects", () => {
    expect(bridgeErrorMessage("cannot open it")).toBe("cannot open it")
    expect(bridgeErrorMessage(new Error("boom"))).toBe("boom")
    expect(bridgeErrorMessage({})).toBe("Something went wrong.")
  })
})

describe("onLocalFolderChange", () => {
  it("does nothing outside the wrapper", () => {
    expect(() => onLocalFolderChange(vi.fn())()).not.toThrow()
  })

  it("passes well-formed change events on and ignores the rest", async () => {
    const tauri = installTauri()
    const handler = vi.fn()
    const stop = onLocalFolderChange(handler)
    await Promise.resolve()
    expect(tauri.listen).toHaveBeenCalledWith("local-folders-changed", expect.any(Function))
    tauri.emit({ id: "f1", path: "a" })
    tauri.emit({ id: 5 })
    tauri.emit(null)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({ id: "f1", path: "a" })
    stop()
    expect(tauri.unlisten).toHaveBeenCalled()
  })

  it("unlistens even if it was stopped before the subscription finished", async () => {
    const tauri = installTauri()
    const stop = onLocalFolderChange(vi.fn())
    stop()
    await Promise.resolve()
    await Promise.resolve()
    expect(tauri.unlisten).toHaveBeenCalled()
  })
})
