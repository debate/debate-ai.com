/** @vitest-environment jsdom */
/**
 * @fileoverview Settings → MCP server & API: the endpoint, the setup-guide
 * link, and creating / listing / showing / resetting / revoking API keys
 * through /api/mcp/keys.
 */
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { MCP_SETUP_DOCS_URL, McpServerSection } from "../../../src/components/settings/sections/McpServerSection"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = { id: "k1", name: "Claude Desktop", hint: "abcd", createdAt: "2026-10-25T00:00:00Z", expiresAt: "2027-10-25T00:00:00Z" }

afterEach(() => {
  document.body.innerHTML = ""
  vi.unstubAllGlobals()
})

async function mount(signedIn: boolean) {
  const host = document.createElement("div")
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<McpServerSection signedIn={signedIn} />))
  await act(async () => {})
  return host
}

describe("McpServerSection", () => {
  it("shows this origin's MCP URL and links the setup guide", async () => {
    vi.stubGlobal("fetch", vi.fn())
    const host = await mount(false)
    expect(host.textContent).toContain(`${window.location.origin}/api/mcp`)
    expect(host.querySelector(`a[href="${MCP_SETUP_DOCS_URL}"]`)).not.toBeNull()
    expect(host.textContent).toContain("Sign in")
    expect(fetch).not.toHaveBeenCalled()
  })

  it("creates a key, shows it with a ready config, and lists it", async () => {
    let keys: (typeof KEY)[] = []
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        keys = [KEY]
        return Response.json({ key: "dai_secret1234", summary: KEY })
      }
      return Response.json({ keys })
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount(true)
    expect(host.textContent).toContain("No API keys yet.")

    const form = host.querySelector("form")!
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    })
    await act(async () => {})
    expect(host.textContent).toContain("dai_secret1234")
    expect(host.textContent).toContain("Bearer dai_secret1234")
    expect(host.textContent).toContain("Claude Desktop")
    expect(host.textContent).toContain("…abcd")
  })

  it("revokes a key only after confirming", async () => {
    let keys = [KEY]
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        expect(url).toBe("/api/mcp/keys?id=k1")
        keys = []
        return Response.json({ ok: true })
      }
      return Response.json({ keys })
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount(true)
    const revoke = host.querySelector('button[aria-label="Revoke Claude Desktop"]') as HTMLButtonElement
    await act(async () => revoke.click())
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false)
    expect(host.querySelector('[role="alertdialog"]')?.textContent).toContain("Revoke “Claude Desktop”?")
    const confirm = [...host.querySelectorAll("button")].find((b) => b.textContent === "Revoke key") as HTMLButtonElement
    await act(async () => confirm.click())
    await act(async () => {})
    expect(host.textContent).toContain("No API keys yet.")
  })

  it("shows a listed key again and copies it", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === "/api/mcp/keys?id=k1" ? Response.json({ key: "dai_fullkey0001" }) : Response.json({ keys: [KEY] }),
    )
    const writeText = vi.fn(async () => {})
    vi.stubGlobal("fetch", fetchMock)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    const host = await mount(true)
    expect(host.textContent).not.toContain("dai_fullkey0001")
    await act(async () => (host.querySelector('button[aria-label="Show Claude Desktop"]') as HTMLButtonElement).click())
    expect(host.textContent).toContain("dai_fullkey0001")
    await act(async () => (host.querySelector('button[aria-label="Copy Claude Desktop"]') as HTMLButtonElement).click())
    expect(writeText).toHaveBeenCalledWith("dai_fullkey0001")
    await act(async () => (host.querySelector('button[aria-label="Hide Claude Desktop"]') as HTMLButtonElement).click())
    expect(host.textContent).not.toContain("dai_fullkey0001")
  })

  it("resets a key only after confirming, then shows the new one", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        expect(url).toBe("/api/mcp/keys?id=k1")
        return Response.json({ key: "dai_newkey9999", summary: { ...KEY, hint: "9999" } })
      }
      return Response.json({ keys: [KEY] })
    })
    vi.stubGlobal("fetch", fetchMock)
    const host = await mount(true)
    await act(async () => (host.querySelector('button[aria-label="Reset Claude Desktop"]') as HTMLButtonElement).click())
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false)
    expect(host.textContent).toContain("old key stops working")
    const confirm = [...host.querySelectorAll("button")].find((b) => b.textContent === "Reset key") as HTMLButtonElement
    await act(async () => confirm.click())
    await act(async () => {})
    expect(host.textContent).toContain("dai_newkey9999")
    expect(host.textContent).not.toContain("old key stops working")
  })

  describe("when the server is busy or unreachable", () => {
    const BUSY = "The server is busy. Try again in a few seconds."
    const busy = () => Response.json({ error: BUSY, busy: true }, { status: 503 })
    const offline = () => Promise.reject(new TypeError("Failed to fetch"))
    const button = (host: HTMLElement, name: string) =>
      [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name) as HTMLButtonElement
    const click = async (host: HTMLElement, name: string) => {
      await act(async () => button(host, name).click())
      await act(async () => {})
    }
    const submit = async (host: HTMLElement) => {
      await act(async () => {
        host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
      })
      await act(async () => {})
    }
    /** Answers the list from `keys()`, and everything else from `change`. */
    const stub = (keys: () => unknown, change: (init: RequestInit, url: string) => unknown) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init: RequestInit) => (init.method === "GET" && !url.includes("?") ? keys() : change(init, url))),
      )

    it.each([
      ["busy", busy, BUSY],
      ["offline", offline, "The server didn't answer."],
    ])("says the list couldn't load (%s), then loads it on Try again", async (_name, fail, reason) => {
      let down = true
      stub(() => (down ? fail() : Response.json({ keys: [KEY] })), busy)
      const host = await mount(true)
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(`Couldn't load your API keys. ${reason}`)
      expect(host.textContent).not.toContain("No API keys yet.")
      expect(host.textContent).not.toContain("Loading your API keys")

      down = false
      await click(host, "Try again")
      expect(host.textContent).toContain("Claude Desktop")
      expect(host.querySelector('[role="alert"]')).toBeNull()
    })

    it("shows that the list is loading until it arrives", async () => {
      let answer: (res: Response) => void = () => {}
      stub(() => new Promise<Response>((resolve) => (answer = resolve)), busy)
      const host = await mount(true)
      expect(host.textContent).toContain("Loading your API keys")
      await act(async () => answer(Response.json({ keys: [] })))
      await act(async () => {})
      expect(host.textContent).not.toContain("Loading your API keys")
      expect(host.textContent).toContain("No API keys yet.")
    })

    it.each([
      ["busy", busy],
      ["offline", offline],
    ])("keeps a key listed, and warns it may still work, when revoking fails (%s)", async (_name, fail) => {
      stub(() => Response.json({ keys: [KEY] }), fail)
      const host = await mount(true)
      await click(host, "Revoke Claude Desktop")
      await click(host, "Revoke key")
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("“Claude Desktop” was revoked, so it may still work.")
      // The prompt stays open, so revoking again is one click.
      expect(button(host, "Revoke key").disabled).toBe(false)
    })

    it("counts a key the server no longer has as revoked, even if the list then can't refresh", async () => {
      let down = false
      stub(
        () => (down ? busy() : Response.json({ keys: [KEY] })),
        () => {
          down = true
          return Response.json({ error: "No such key." }, { status: 404 })
        },
      )
      const host = await mount(true)
      await click(host, "Revoke Claude Desktop")
      await click(host, "Revoke key")
      expect(button(host, "Revoke Claude Desktop")).toBeUndefined()
      expect(host.textContent).not.toContain("No such key.")
    })

    it("stops offering a new key's secret and config once that key is revoked", async () => {
      let keys: (typeof KEY)[] = []
      stub(
        () => Response.json({ keys }),
        (init) => {
          keys = init.method === "POST" ? [KEY] : []
          return init.method === "POST" ? Response.json({ key: "dai_secret1234", summary: KEY }) : Response.json({ ok: true })
        },
      )
      const host = await mount(true)
      await submit(host)
      expect(host.textContent).toContain("dai_secret1234")
      await click(host, "Revoke Claude Desktop")
      await click(host, "Revoke key")
      expect(host.textContent).not.toContain("dai_secret1234")
      expect(host.textContent).toContain("No API keys yet.")
    })

    it("hides the old secret when a reset gets no answer, since it may be dead", async () => {
      stub(
        () => Response.json({ keys: [KEY] }),
        (init) => (init.method === "PATCH" ? offline() : Response.json({ key: "dai_oldkey0001" })),
      )
      const host = await mount(true)
      await click(host, "Show Claude Desktop")
      expect(host.textContent).toContain("dai_oldkey0001")
      await click(host, "Reset Claude Desktop")
      await click(host, "Reset key")
      expect(host.textContent).not.toContain("dai_oldkey0001")
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("Choose Show to see the current key.")
    })

    it("lists a key whose create answer was lost, and says to check first", async () => {
      let keys: (typeof KEY)[] = []
      stub(
        () => Response.json({ keys }),
        () => {
          keys = [KEY]
          return offline()
        },
      )
      const host = await mount(true)
      await submit(host)
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("Check the list before creating another.")
      expect(host.textContent).toContain("Claude Desktop")
    })

    it("passes on a refusal as it is", async () => {
      stub(
        () => Response.json({ keys: [KEY] }),
        () => Response.json({ error: "An account can hold at most 20 API keys." }, { status: 409 }),
      )
      const host = await mount(true)
      await submit(host)
      expect(host.querySelector('[role="alert"]')?.textContent).toBe("Couldn't create the key. An account can hold at most 20 API keys.")
    })
  })
})
