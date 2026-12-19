import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { fetchSchoolMessages, sendSchoolMessage } from "../../src/schools/school-messages"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("school-messages client", () => {
  it("POSTs a message body and returns the created message", async () => {
    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          message: {
            id: 9,
            body: "Hello",
            senderName: "Alex",
            senderId: "u1",
            createdAt: 1,
            readAt: null,
          },
        },
        { status: 201 },
      ),
    ) as typeof fetch
    await expect(sendSchoolMessage("strake-jesuit", "Hello")).resolves.toMatchObject({ id: 9, body: "Hello" })
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/schools/strake-jesuit/messages",
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("loads coach messages with markRead and returns [] when forbidden", async () => {
    globalThis.fetch = vi.fn(async () =>
      Response.json({ messages: [{ id: 1, body: "Hi", senderName: "A", senderId: "u", createdAt: 1, readAt: null }] }),
    ) as typeof fetch
    await expect(fetchSchoolMessages("strake-jesuit")).resolves.toHaveLength(1)
    expect(String((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain("markRead=1")

    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 403 })) as typeof fetch
    await expect(fetchSchoolMessages("strake-jesuit")).resolves.toEqual([])
  })
})
