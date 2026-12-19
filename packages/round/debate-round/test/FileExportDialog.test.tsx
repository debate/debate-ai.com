// @vitest-environment jsdom
/**
 * @fileoverview `FileExportDialog`: downloading the store's flows as dated
 * JSON and importing a file with overwrite confirmation and validation. The
 * flow store is real; downloads and `confirm` are captured.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { act, createElement } from "react"
import { FileExportDialog } from "../src/dialogs/FileExportDialog"
import { useFlowStore } from "../src/state/store"
import type { Flow } from "../src/types/flow"
import { bodyText, buttonByText, captureDownloads, cleanup, click, flush, mount } from "./dom-helpers"

const flowOf = (id: number) => ({ id, index: id, content: `Flow ${id}` }) as unknown as Flow

beforeEach(() => {
  useFlowStore.setState({ flows: [] } as never)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function upload(text: string) {
  const input = document.getElementById("file-upload") as HTMLInputElement
  const file = new File([text], "flows.json", { type: "application/json" })
  Object.defineProperty(input, "files", { configurable: true, value: [file] })
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await flush(5)
  await new Promise((r) => setTimeout(r, 20))
  await flush()
}

describe("FileExportDialog", () => {
  it("renders nothing when closed", async () => {
    await mount(createElement(FileExportDialog, { open: false, onOpenChange: vi.fn() }))
    expect(bodyText()).not.toContain("File Management")
  })

  it("disables the download when there are no flows", async () => {
    await mount(createElement(FileExportDialog, { open: true, onOpenChange: vi.fn() }))
    expect(bodyText()).toContain("File Management")
    expect(buttonByText("Download Flows")!.disabled).toBe(true)
  })

  it("downloads every flow as a dated JSON file", async () => {
    useFlowStore.setState({ flows: [flowOf(1), flowOf(2)] } as never)
    const downloads = captureDownloads()
    await mount(createElement(FileExportDialog, { open: true, onOpenChange: vi.fn() }))
    await click(buttonByText("Download Flows"))
    expect(downloads.names).toHaveLength(1)
    expect(downloads.names[0]).toMatch(/^debate-flows-\d{4}-\d{2}-\d{2}\.json$/)
    const parsed = JSON.parse(await downloads.blobs[0].text())
    expect(parsed.map((f: Flow) => f.id)).toEqual([1, 2])
  })

  it("imports a valid file straight away when there are no flows, then closes", async () => {
    const onOpenChange = vi.fn()
    await mount(createElement(FileExportDialog, { open: true, onOpenChange }))
    await upload(JSON.stringify([flowOf(7)]))
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([7])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("asks before overwriting existing flows and keeps them when declined", async () => {
    useFlowStore.setState({ flows: [flowOf(1)] } as never)
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false)
    const onOpenChange = vi.fn()
    await mount(createElement(FileExportDialog, { open: true, onOpenChange }))
    await upload(JSON.stringify([flowOf(9)]))
    expect(confirmSpy).toHaveBeenCalledWith("This will overwrite your current flows. Continue?")
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([1])
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("overwrites existing flows when confirmed", async () => {
    useFlowStore.setState({ flows: [flowOf(1)] } as never)
    vi.spyOn(window, "confirm").mockReturnValue(true)
    await mount(createElement(FileExportDialog, { open: true, onOpenChange: vi.fn() }))
    await upload(JSON.stringify([flowOf(9)]))
    expect(useFlowStore.getState().flows.map((f) => f.id)).toEqual([9])
  })

  it("rejects JSON that is not a list of flows and unparseable files", async () => {
    await mount(createElement(FileExportDialog, { open: true, onOpenChange: vi.fn() }))
    await upload(JSON.stringify({ not: "an array" }))
    expect(bodyText()).toContain("Invalid file format")
    await upload("{broken")
    expect(bodyText()).toContain("Failed to parse file")
    expect(useFlowStore.getState().flows).toEqual([])
  })

  it("does nothing when the file picker is cancelled", async () => {
    const onOpenChange = vi.fn()
    await mount(createElement(FileExportDialog, { open: true, onOpenChange }))
    const input = document.getElementById("file-upload") as HTMLInputElement
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("opens the hidden file input from the upload button", async () => {
    await mount(createElement(FileExportDialog, { open: true, onOpenChange: vi.fn() }))
    const input = document.getElementById("file-upload") as HTMLInputElement
    const clicked = vi.spyOn(input, "click")
    await click(buttonByText("Upload Flows"))
    expect(clicked).toHaveBeenCalled()
  })
})
