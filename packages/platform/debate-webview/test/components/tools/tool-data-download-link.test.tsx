/** @vitest-environment jsdom */
/**
 * @fileoverview A tool page header's **Download** link: shown only while
 * signed in (the published sync snapshot), only for tools one export file
 * covers (synced data and SQL rows together where a tool keeps both), and
 * pointing at that export.
 */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it } from "vite-plus/test"

import { ToolDataDownloadLink } from "../../../src/components/tools/ToolDataDownloadLink"
import { ToolPageHeader } from "../../../src/components/tools/ToolPageHeader"
import { toolDataExportHref } from "../../../src/lib/tools/tool-data-export"
import { publishToolSyncSnapshot, resetToolSyncSnapshot } from "../../../src/lib/tools/tool-sync-store"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ""
  act(() => resetToolSyncSnapshot())
})

function signIn() {
  act(() => publishToolSyncSnapshot({ enabled: true, reconciled: true, results: [], resync: () => {} }))
}

async function mount(href: string, title?: string) {
  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => root.render(<ToolPageHeader href={href} backHref="/tools" backLabel="tools" title={title} />))
  return host
}

const download = (host: HTMLElement) => host.querySelector<HTMLAnchorElement>("a[data-tool-data-export]")

describe("ToolPageHeader Download link", () => {
  it("is hidden while signed out", async () => {
    expect(download(await mount("/outline"))).toBeNull()
  })

  it("links the tool's export signed in, as a download named after the tool", async () => {
    signIn()
    const host = await mount("/outline", "My outline")
    const link = download(host)
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe(toolDataExportHref("/outline", "My outline"))
    expect(link!.hasAttribute("download")).toBe(true)
    expect(link!.textContent).toContain("Download")
    expect(link!.title).toContain("My outline")
  })

  it("appears when the user signs in after the page opened", async () => {
    const host = await mount("/annotations")
    expect(download(host)).toBeNull()
    signIn()
    expect(download(host)).not.toBeNull()
  })

  it("is absent for tools no single export covers, even signed in", async () => {
    signIn()
    for (const href of ["/rank"]) {
      expect(download(await mount(href)), href).toBeNull()
    }
  })

  it("links one file with the synced data and SQL rows of the Reason Editor and Prep", async () => {
    signIn()
    for (const [href, title] of [["/reason-editor", "Reason Editor"], ["/research", "Prep"]] as const) {
      const link = download(await mount(href, title))
      expect(link, href).not.toBeNull()
      expect(link!.getAttribute("href"), href).toBe(toolDataExportHref(href, title))
    }
    const params = new URL(download(await mount("/reason-editor", "Reason Editor"))!.href, "http://localhost").searchParams
    expect(params.getAll("kind")).toEqual(["docs"])
  })

  it("links Word Count's and Speech Documents' own saved work kind", async () => {
    signIn()
    expect(download(await mount("/word-count", "Word Count"))!.getAttribute("href")).toBe(
      "/api/settings/saved-data?export=kind&kind=wordCountRounds",
    )
    expect(download(await mount("/speech-documents", "Speech Documents"))!.getAttribute("href")).toBe(
      "/api/settings/saved-data?export=kind&kind=speeches",
    )
  })

  it("links the Notifications page's own export mode", async () => {
    signIn()
    const link = download(await mount("/notifications", "Notifications"))
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe("/api/settings/saved-data?export=notifications")
    expect(link!.hasAttribute("download")).toBe(true)
  })

  it("links the Contacts page's own export mode", async () => {
    signIn()
    const link = download(await mount("/contacts", "Contacts"))
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe("/api/settings/saved-data?export=contacts")
    expect(link!.hasAttribute("download")).toBe(true)
  })

  it("links the File Market page's own export mode", async () => {
    signIn()
    const link = download(await mount("/research/market", "File Market"))
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe("/api/settings/saved-data?export=fileMarket")
    expect(link!.hasAttribute("download")).toBe(true)
  })

  it("links one Practice Debates file with all its lists", async () => {
    signIn()
    const link = download(await mount("/practice/debates", "Practice Debates"))
    expect(link).not.toBeNull()
    expect(link!.getAttribute("href")).toBe("/api/settings/saved-data?export=practiceDebates")
    expect(link!.hasAttribute("download")).toBe(true)
  })
})

describe("ToolDataDownloadLink sizes", () => {
  async function mountLink(size?: "default" | "sm" | "xs") {
    const host = document.createElement("div")
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(<ToolDataDownloadLink href="/x" label="X" size={size} />))
    return download(host)!
  }

  it("matches the tool header's h-9 controls by default and a host's sm buttons with size=sm", async () => {
    signIn()
    expect((await mountLink()).className).toContain("h-9")
    const small = await mountLink("sm")
    expect(small.className).toContain("h-8")
    expect(small.className).not.toContain("h-9")
  })

  it("matches an open round's h-7 top bar controls with size=xs", async () => {
    signIn()
    const tiny = await mountLink("xs")
    expect(tiny.className).toContain("h-7")
    expect(tiny.className).not.toContain("h-8")
    expect(tiny.className).not.toContain("h-9")
  })
})
