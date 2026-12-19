import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  MAX_DOCX_BYTES,
  base64ToBytes,
  docxNameFromUrl,
  ensureDocxName,
  fetchDocx,
  parseDocxImportParams,
  takeDocxFromExtension,
} from "../../../src/lib/my-files/docx-handoff"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("name handling", () => {
  it("falls back to Imported.docx for an empty, absent or bare-extension name", () => {
    expect(ensureDocxName(null)).toBe("Imported.docx")
    expect(ensureDocxName(undefined)).toBe("Imported.docx")
    expect(ensureDocxName("   ")).toBe("Imported.docx")
    expect(ensureDocxName(".docx")).toBe("Imported.docx")
  })

  it("replaces path separators and keeps an existing extension in any case", () => {
    expect(ensureDocxName("a/b\\c")).toBe("a-b-c.docx")
    expect(ensureDocxName("Case.DOCX")).toBe("Case.DOCX")
  })

  it("names a file from the link's last segment, decoded", () => {
    expect(docxNameFromUrl("https://x.org/files/Neg%20K")).toBe("Neg K.docx")
    expect(docxNameFromUrl("https://x.org/")).toBe("Imported.docx")
  })

  it("survives a link that cannot be parsed or decoded", () => {
    expect(docxNameFromUrl(null)).toBe("Imported.docx")
    expect(docxNameFromUrl("not a url")).toBe("Imported.docx")
    expect(docxNameFromUrl("https://x.org/%E0%A4%A")).toBe("Imported.docx")
  })

  it("accepts a URLSearchParams and derives the name from the url when none is given", () => {
    const params = new URLSearchParams({ url: "https://x.org/a/Aff.docx", handoff: "short" })
    expect(parseDocxImportParams(params)).toEqual({ handoff: null, url: "https://x.org/a/Aff.docx", name: "Aff.docx" })
  })

  it("decodes base64 into bytes", () => {
    expect([...base64ToBytes(btoa("AB\u00ff"))]).toEqual([65, 66, 255])
  })
})

describe("takeDocxFromExtension", () => {
  const reply = (response: unknown) => (_id: string, _message: unknown, callback: (r: unknown) => void) => callback(response)

  it("uses chrome.runtime.sendMessage by default and reports a browser that cannot message extensions", async () => {
    vi.stubGlobal("chrome", undefined)
    await expect(takeDocxFromExtension("ext", "handoff-1", "Fallback")).resolves.toEqual({
      ok: false,
      error: "The Debate AI extension can't hand files to this browser.",
    })
    const sendMessage = vi.fn(reply({ ok: true, base64: btoa("zip"), name: "From Ext" }))
    vi.stubGlobal("chrome", { runtime: { sendMessage } })
    const result = await takeDocxFromExtension("ext", "handoff-1", "Fallback")
    expect(sendMessage).toHaveBeenCalledWith("ext", expect.objectContaining({ op: "take", id: "handoff-1" }), expect.any(Function))
    expect(result.ok && result.file.name).toBe("From Ext.docx")
  })

  it("names the file from the fallback when the extension sends no name", async () => {
    const result = await takeDocxFromExtension("ext", "h", "Fallback", { sendMessage: reply({ ok: true, base64: btoa("zip") }) })
    expect(result.ok && result.file.name).toBe("Fallback.docx")
    expect(result.ok && result.file.size).toBe(3)
  })

  it("passes on the extension's own error, or a default when it gives none", async () => {
    await expect(takeDocxFromExtension("ext", "h", "F", { sendMessage: reply({ ok: false, error: "Expired" }) })).resolves.toEqual({ ok: false, error: "Expired" })
    await expect(takeDocxFromExtension("ext", "h", "F", { sendMessage: reply(undefined) })).resolves.toEqual({
      ok: false,
      error: "The Debate AI extension no longer has that file.",
    })
    await expect(takeDocxFromExtension("ext", "h", "F", { sendMessage: reply({ ok: true }) })).resolves.toEqual({
      ok: false,
      error: "The Debate AI extension no longer has that file.",
    })
  })

  it("reports a payload that is not valid base64", async () => {
    await expect(takeDocxFromExtension("ext", "h", "F", { sendMessage: reply({ ok: true, base64: "%%%" }) })).resolves.toEqual({
      ok: false,
      error: "The file from the extension could not be read.",
    })
  })

  it("reports an error thrown while sending, with a string fallback", async () => {
    await expect(
      takeDocxFromExtension("ext", "h", "F", {
        sendMessage: () => {
          throw new Error("Invalidated")
        },
      }),
    ).resolves.toEqual({ ok: false, error: "Invalidated" })
    await expect(
      takeDocxFromExtension("ext", "h", "F", {
        sendMessage: () => {
          throw "plain"
        },
      }),
    ).resolves.toEqual({ ok: false, error: "plain" })
  })

  it("times out, and ignores a late answer", async () => {
    vi.useFakeTimers()
    let late!: (r: unknown) => void
    const pending = takeDocxFromExtension("ext", "h", "F", {
      timeoutMs: 100,
      sendMessage: (_i, _m, cb) => {
        late = cb
      },
    })
    await vi.advanceTimersByTimeAsync(100)
    await expect(pending).resolves.toEqual({ ok: false, error: "The Debate AI extension did not answer." })
    expect(() => late({ ok: true, base64: btoa("x") })).not.toThrow()
  })
})

describe("fetchDocx", () => {
  it("refuses a file over the size limit", async () => {
    const big = { ok: true, status: 200, blob: async () => ({ size: MAX_DOCX_BYTES + 1 }) } as unknown as Response
    await expect(fetchDocx("https://x.org/a.docx", "a", vi.fn(async () => big))).resolves.toEqual({
      ok: false,
      error: "That file is larger than 25 MB.",
    })
  })

  it("reports the site's status and a blocked download", async () => {
    await expect(fetchDocx("https://x.org/a", "a", vi.fn(async () => ({ ok: false, status: 403 }) as Response))).resolves.toEqual({
      ok: false,
      error: "The file's site answered 403.",
    })
    await expect(
      fetchDocx("https://x.org/a", "a", vi.fn(async () => {
        throw new TypeError("Failed to fetch")
      })),
    ).resolves.toEqual({ ok: false, error: "The file's site does not let Debate AI download it directly." })
  })
})
