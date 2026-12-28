import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import type { SpeechSendLogEntry } from "@debate-ai/editor/engine"
import {
  buildSpeechSendOpenHref,
  deleteSavedSpeechSendLogEntryFromAccount,
  listSavedSpeechSendLog,
  saveSpeechSendLogEntryToAccount,
} from "../../src/lib/speech-send-log-client"

const entry = { id: "a/b", text: "t", preview: "t", atEnd: false, sentAt: 1 } as SpeechSendLogEntry

function respond(init: { ok?: boolean; status?: number; body?: unknown; badJson?: boolean; accountId?: string }) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    headers: new Headers(init.accountId ? { "X-Account-Id": init.accountId } : {}),
    json: async () => {
      if (init.badJson) throw new Error("not json")
      return init.body
    },
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe("speech send log client", () => {
  it("builds deep links", () => {
    expect(buildSpeechSendOpenHref("a b")).toBe("/speech-documents?entry=a%20b")
  })

  it("lists entries, returns null for 401 and throws other failures", async () => {
    const fetchMock = respond({ body: [entry], accountId: "alex" })
    await expect(listSavedSpeechSendLog()).resolves.toEqual({ entries: [entry], accountId: "alex" })
    expect(fetchMock).toHaveBeenCalledWith("/api/speech-send-log")
    respond({ body: [entry] })
    await expect(listSavedSpeechSendLog()).resolves.toEqual({ entries: [entry], accountId: null })
    respond({ ok: false, status: 401 })
    await expect(listSavedSpeechSendLog("/x")).resolves.toBeNull()
    respond({ ok: false, status: 500, body: { error: "db down" } })
    await expect(listSavedSpeechSendLog()).rejects.toThrow("db down")
    respond({ ok: false, status: 500, body: {} })
    await expect(listSavedSpeechSendLog()).rejects.toThrow("Failed to load")
    respond({ ok: false, status: 500, badJson: true })
    await expect(listSavedSpeechSendLog()).rejects.toThrow("Failed to load")
    respond({ ok: false, status: 500, body: null })
    await expect(listSavedSpeechSendLog()).rejects.toThrow("Failed to load")
  })

  it("saves with an encoded id and surfaces failures", async () => {
    const fetchMock = respond({})
    await saveSpeechSendLogEntryToAccount(entry)
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/speech-send-log/a%2Fb")
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT" })
    await saveSpeechSendLogEntryToAccount(entry, "/custom")
    expect(fetchMock.mock.calls[1]![0]).toBe("/custom/a%2Fb")
    respond({ ok: false, body: { error: "nope" } })
    await expect(saveSpeechSendLogEntryToAccount(entry)).rejects.toThrow("nope")
    respond({ ok: false, badJson: true })
    await expect(saveSpeechSendLogEntryToAccount(entry)).rejects.toThrow("Failed to sync")
  })

  it("deletes with an encoded id and surfaces failures", async () => {
    const fetchMock = respond({})
    await deleteSavedSpeechSendLogEntryFromAccount("a/b")
    expect(fetchMock).toHaveBeenCalledWith("/api/speech-send-log/a%2Fb", { method: "DELETE" })
    await deleteSavedSpeechSendLogEntryFromAccount("c", "/custom")
    expect(fetchMock).toHaveBeenLastCalledWith("/custom/c", { method: "DELETE" })
    respond({ ok: false, body: { error: "gone" } })
    await expect(deleteSavedSpeechSendLogEntryFromAccount("x")).rejects.toThrow("gone")
    respond({ ok: false, body: {} })
    await expect(deleteSavedSpeechSendLogEntryFromAccount("x")).rejects.toThrow("Failed to remove")
  })
})
