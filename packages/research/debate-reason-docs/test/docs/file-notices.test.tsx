/** @vitest-environment jsdom */
/**
 * @fileoverview The file notices the sidebar shows under its trees and the
 * File manager dialog shows above its widget.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"
import { FileNotices, SaveRefusalLine, hasFileNotices } from "../../src/docs/file-manager/FileNotices"
import { cleanup, click, installDomShims, mount } from "../helpers/dom"

beforeAll(installDomShims)
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const REFUSAL = "That move wasn't saved: That folder no longer exists. The file is back where it was."

function callbacks() {
  return { onDownloadUnsaved: vi.fn(), onDismiss: vi.fn() }
}

describe("hasFileNotices", () => {
  it("is false with no failures and no refusal", () => {
    expect(hasFileNotices({ importErrors: [], downloadErrors: [null, null], saveRefusal: null })).toBe(false)
    expect(hasFileNotices({ importErrors: [], downloadErrors: ["", null], saveRefusal: "" })).toBe(false)
  })

  it("is true for any import error, download error or refusal", () => {
    expect(hasFileNotices({ importErrors: ["a.pdf isn't supported."], downloadErrors: [], saveRefusal: null })).toBe(true)
    expect(hasFileNotices({ importErrors: [], downloadErrors: [null, "x failed"], saveRefusal: null })).toBe(true)
    expect(hasFileNotices({ importErrors: [], downloadErrors: [], saveRefusal: REFUSAL })).toBe(true)
  })
})

describe("SaveRefusalLine", () => {
  it("renders nothing without a message", () => {
    mount(<SaveRefusalLine message={null} unsavedCopyCount={2} {...callbacks()} />)
    expect(document.querySelector("[role=alert]")).toBeNull()
  })

  it("says why, dismisses, and offers the unsaved copies", () => {
    const cb = callbacks()
    mount(<SaveRefusalLine message={REFUSAL} unsavedCopyCount={2} {...cb} />)
    const alert = document.querySelector("[role=alert]")!
    expect(alert.textContent).toContain(REFUSAL)
    const download = Array.from(alert.querySelectorAll("button")).find((b) => b.textContent === "Download your 2 unsaved copies")
    expect(download).toBeDefined()
    click(download!)
    expect(cb.onDownloadUnsaved).toHaveBeenCalledTimes(1)
    click(alert.querySelector("button[aria-label=Dismiss]")!)
    expect(cb.onDismiss).toHaveBeenCalledTimes(1)
  })

  it("offers no download when no copy was kept", () => {
    mount(<SaveRefusalLine message={REFUSAL} unsavedCopyCount={0} {...callbacks()} />)
    const alert = document.querySelector("[role=alert]")!
    expect(alert.querySelectorAll("button")).toHaveLength(1)
  })
})

describe("FileNotices", () => {
  it("renders nothing when there is nothing to say", () => {
    mount(
      <FileNotices importErrors={[]} downloadErrors={[null, null]} saveRefusal={null} unsavedCopyCount={0} {...callbacks()} />,
    )
    expect(document.querySelector("[data-testid=file-notices]")).toBeNull()
  })

  it("lists upload and download failures, skipping blank ones, then the refusal", () => {
    mount(
      <FileNotices
        importErrors={["notes.pages isn't a file type this can open."]}
        downloadErrors={[null, "Solar Aff could not be downloaded (y)."]}
        saveRefusal={REFUSAL}
        unsavedCopyCount={0}
        {...callbacks()}
      />,
    )
    const block = document.querySelector("[data-testid=file-notices]")!
    const items = Array.from(block.querySelectorAll("li")).map((li) => li.textContent)
    expect(items).toEqual(["notes.pages isn't a file type this can open.", "Solar Aff could not be downloaded (y)."])
    expect(block.querySelector("[role=alert]")?.textContent).toContain(REFUSAL)
  })

  it("shows the refusal alone with no failure list", () => {
    mount(<FileNotices importErrors={[]} downloadErrors={[null]} saveRefusal={REFUSAL} unsavedCopyCount={1} {...callbacks()} />)
    const block = document.querySelector("[data-testid=file-notices]")!
    expect(block.querySelector("ul")).toBeNull()
    expect(block.textContent).toContain("Download your unsaved copy")
  })
})
