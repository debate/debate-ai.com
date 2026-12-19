/**
 * @vitest-environment jsdom
 *
 * @fileoverview Turning uploaded files and editor HTML into the stored
 * base64 `.cmir`, and back. Uses the real Debate Editor engine.
 */

import { describe, expect, it, vi } from "vite-plus/test"
import { base64ToCmir, cmirToBase64, looksLikeNative } from "@debate-ai/editor/engine"
import {
  DebateEditorImportError,
  fileToStoredCmir,
  htmlToDocxBytes,
  htmlToStoredCmir,
  htmlToStoredCmirSync,
  storedContentToHtml,
} from "../../../src/lib/debate-editor/stored-cmir"
import { loadStoredCmir, storedCmirIfLoaded } from "../../../src/lib/debate-editor/lazy-stored-cmir"

const fileOf = (name: string, bytes: Uint8Array | string): File => {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes
  return { name, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) } as File
}

const textOf = (stored: string) => storedContentToHtml({ content: stored, format: "cmir" })

describe("htmlToStoredCmir", () => {
  it("encodes HTML as base64 .cmir that reads back to the same text", async () => {
    const stored = await htmlToStoredCmir("<p>Deterrence fails</p>")
    expect(looksLikeNative(base64ToCmir(stored))).toBe(true)
    expect(textOf(stored)).toContain("Deterrence fails")
  })

  it("has a synchronous twin for the page-going-away flush", () => {
    const stored = htmlToStoredCmirSync("<p>Last second edit</p>")
    expect(looksLikeNative(base64ToCmir(stored))).toBe(true)
    expect(textOf(stored)).toContain("Last second edit")
  })
})

describe("fileToStoredCmir", () => {
  it("refuses a name it does not import, listing what it does", async () => {
    const error = await fileToStoredCmir(fileOf("slides.pptx", "x")).catch((e) => e)
    expect(error).toBeInstanceOf(DebateEditorImportError)
    expect(error.message).toContain("slides.pptx isn’t a file Debate Editor can open")
    expect(error.message).toContain(".docx, .cmir, .html, .htm, .md, .txt")
  })

  it("refuses an empty file with a hint about cloud drives", async () => {
    await expect(fileToStoredCmir(fileOf("Brief.docx", new Uint8Array()))).rejects.toThrow(/Brief\.docx is empty.*Dropbox or iCloud/)
  })

  it("keeps each text line as its own paragraph for .txt and .md", async () => {
    for (const name of ["notes.txt", "NOTES.MD"]) {
      const imported = await fileToStoredCmir(fileOf(name, "line one\r\nline <two> & three\n\nlast"))
      expect(imported).toMatchObject({ title: name, format: "cmir" })
      const html = textOf(imported.content)
      expect(html).toContain("line one")
      expect(html).toContain("line &lt;two&gt; &amp; three")
      expect(html.match(/<p/g)?.length).toBe(4)
    }
  })

  it("imports HTML files as markup rather than escaping them", async () => {
    for (const name of ["page.html", "page.htm"]) {
      const imported = await fileToStoredCmir(fileOf(name, "<h1>Pocket</h1><p>Body text</p>"))
      const html = textOf(imported.content)
      expect(html).toContain("Pocket")
      expect(html).toContain("Body text")
      expect(html).not.toContain("&lt;h1")
    }
  })

  it("converts a .docx and keeps the uploaded file name as the title", async () => {
    const docx = await htmlToDocxBytes("<p>Uniqueness card text</p>")
    const imported = await fileToStoredCmir(fileOf("1AC Warming.docx", docx))
    expect(imported.title).toBe("1AC Warming.docx")
    expect(textOf(imported.content)).toContain("Uniqueness card text")
  })

  it("explains how to repair a .docx that cannot be converted", async () => {
    const error = await fileToStoredCmir(fileOf("broken.docx", "not a zip at all")).catch((e) => e)
    expect(error).toBeInstanceOf(DebateEditorImportError)
    expect(error.message).toMatch(/broken\.docx could not be converted to a Debate Editor file \(.+\)\. Open it in Word and use Save As/)
  })

  it("refuses a .docx with no text in it", async () => {
    const docx = await htmlToDocxBytes("")
    await expect(fileToStoredCmir(fileOf("blank.docx", docx))).rejects.toThrow(/blank\.docx opened but contains no text/)
  })

  it("keeps the bytes of a real .cmir exactly", async () => {
    const stored = await htmlToStoredCmir("<p>Native card</p>")
    const bytes = base64ToCmir(stored)
    const imported = await fileToStoredCmir(fileOf("Native.cmir", bytes))
    expect(imported.content).toBe(cmirToBase64(bytes))
    expect(imported.title).toBe("Native.cmir")
  })

  it("refuses a file named .cmir that is not one", async () => {
    await expect(fileToStoredCmir(fileOf("fake.cmir", "plain text"))).rejects.toThrow(
      "fake.cmir is named .cmir but isn’t a Debate Editor file.",
    )
  })
})

describe("storedContentToHtml", () => {
  it("passes HTML rows through and treats missing content as empty", () => {
    expect(storedContentToHtml({ content: "<p>Legacy</p>", format: "html" })).toBe("<p>Legacy</p>")
    expect(storedContentToHtml({ content: null, format: "html" })).toBe("")
    expect(storedContentToHtml({})).toBe("")
  })

  it("shows a notice, escaped, for a .cmir row that will not parse", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const gzipHeaderOnly = btoa(String.fromCharCode(0x1f, 0x8b, 8, 0, 0, 0, 0, 0))
    const html = storedContentToHtml({ content: gzipHeaderOnly, format: "cmir" })
    expect(html).toMatch(/^<p>This file could not be opened \(.+\)\.<\/p>$/)
    expect(html).not.toMatch(/<(script|img)/)
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})

describe("lazy loader", () => {
  it("answers synchronously once the engine has registered and resolves to the same conversions", async () => {
    const loaded = storedCmirIfLoaded()
    expect(loaded).not.toBeNull()
    expect(loaded?.storedContentToHtml).toBe(storedContentToHtml)
    expect(await loadStoredCmir()).toBe(loaded)
  })
})

describe("lazy loader on a fresh page", () => {
  it("loads the engine once on demand and shares the promise", async () => {
    vi.resetModules()
    const lazy = await import("../../../src/lib/debate-editor/lazy-stored-cmir")
    expect(lazy.storedCmirIfLoaded()).toBeNull()
    const first = lazy.loadStoredCmir()
    expect(lazy.loadStoredCmir()).toBe(first)
    const conversions = await first
    expect(typeof conversions.fileToStoredCmir).toBe("function")
    expect(lazy.storedCmirIfLoaded()).toBe(conversions)
    expect(await lazy.loadStoredCmir()).toBe(conversions)
  })
})
