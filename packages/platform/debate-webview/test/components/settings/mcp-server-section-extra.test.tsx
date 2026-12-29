/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { bodyText, button, cleanup, click, clickAsync, change, flush, installDomShims, mount, submit } from "../../helpers/dom"
import { McpServerSection } from "../../../src/components/settings/sections/McpServerSection"

const KEY = { id: "k1", name: "Claude Desktop", hint: "abcd", createdAt: "2026-10-25T00:00:00Z", expiresAt: "2027-10-25T00:00:00Z" }

type Route = (init?: RequestInit) => Response | Promise<Response>
const routes: { list: Route; post: Route; get: Route; patch: Route; del: Route } = {
  list: () => Response.json({ keys: [KEY] }),
  post: () => Response.json({ key: "dai_new", summary: KEY }),
  get: () => Response.json({ key: "dai_full" }),
  patch: () => Response.json({ key: "dai_reset" }),
  del: () => Response.json({}),
}

function installFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET"
      if (method === "POST") return routes.post(init)
      if (method === "PATCH") return routes.patch(init)
      if (method === "DELETE") return routes.del(init)
      return url.includes("?id=") ? routes.get(init) : routes.list(init)
    }),
  )
}

const failure = (status: number, body?: unknown) => () =>
  body === undefined ? new Response("not json", { status }) : Response.json(body, { status })

beforeAll(installDomShims)
beforeEach(() => {
  routes.list = () => Response.json({ keys: [KEY] })
  routes.post = () => Response.json({ key: "dai_new", summary: KEY })
  routes.get = () => Response.json({ key: "dai_full" })
  routes.patch = () => Response.json({ key: "dai_reset" })
  routes.del = () => Response.json({})
  installFetch()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open() {
  const view = mount(<McpServerSection signedIn />)
  await flush()
  return view
}

describe("McpServerSection error paths", () => {
  it("shows the server's message when the key list cannot load", async () => {
    routes.list = failure(403, { error: "Forbidden for you" })
    await open()
    expect(bodyText()).toContain("Forbidden for you")
  })

  it("falls back to a generic message when the list error has no body", async () => {
    routes.list = failure(500)
    await open()
    expect(bodyText()).toContain("Couldn't load your API keys. Something went wrong (HTTP 500).")
  })

  it("treats a list without keys as empty", async () => {
    routes.list = () => Response.json({})
    await open()
    expect(bodyText()).toContain("No API keys yet.")
  })

  it("reports a failed create with the server message, then the generic one", async () => {
    await open()
    routes.post = failure(400, { error: "Name too long" })
    submit(document.querySelector("form")!)
    await flush()
    expect(bodyText()).toContain("Name too long")
    routes.post = failure(500)
    submit(document.querySelector("form")!)
    await flush()
    expect(bodyText()).toContain("Couldn't confirm the key was created. Something went wrong (HTTP 500).")
  })

  it("sends the typed key name when creating", async () => {
    await open()
    change(document.querySelector('input[aria-label="API key name"]')!, "Cursor")
    submit(document.querySelector("form")!)
    await flush()
    const post = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "POST")!
    expect(JSON.parse(post[1]!.body as string)).toEqual({ name: "Cursor" })
    expect(bodyText()).toContain("dai_new")
    expect((document.querySelector('input[aria-label="API key name"]') as HTMLInputElement).value).toBe("")
  })

  it("reports a failed show with the server message and the generic fallback", async () => {
    await open()
    routes.get = failure(404, { error: "Key gone" })
    await clickAsync(button("Show"))
    expect(bodyText()).toContain("Key gone")
    routes.get = () => Response.json({ key: 42 })
    await clickAsync(button("Show"))
    expect(bodyText()).toContain("Couldn't show the key. Something went wrong (HTTP 200).")
  })

  it("reports a failed reset and keeps the confirmation open when refused, and closes it when unsure", async () => {
    await open()
    click(document.querySelector('button[aria-label="Reset Claude Desktop"]')!)
    routes.patch = failure(409, { error: "Already rotating" })
    await clickAsync(button("Reset key"))
    expect(bodyText()).toContain("Already rotating")
    expect(bodyText()).toContain("old key stops working")
    routes.patch = failure(500)
    await clickAsync(button("Reset key"))
    expect(bodyText()).toContain("Couldn't confirm the key was reset. Something went wrong (HTTP 500).")
    expect(bodyText()).not.toContain("old key stops working")
  })

  it("cancels a reset without calling the server", async () => {
    await open()
    click(document.querySelector('button[aria-label="Reset Claude Desktop"]')!)
    click(button("Cancel"))
    expect(bodyText()).not.toContain("old key stops working")
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false)
  })

  it("clears the just-created key banner when that key is reset", async () => {
    await open()
    submit(document.querySelector("form")!)
    await flush()
    expect(bodyText()).toContain("Your new key.")
    click(document.querySelector('button[aria-label="Reset Claude Desktop"]')!)
    await clickAsync(button("Reset key"))
    expect(bodyText()).not.toContain("Your new key.")
    expect(bodyText()).toContain("dai_reset")
  })

  it("reports a failed revoke with the server message and the generic fallback", async () => {
    await open()
    routes.del = failure(403, { error: "Not yours" })
    click(document.querySelector('button[aria-label="Revoke Claude Desktop"]')!)
    await clickAsync(button("Revoke key"))
    expect(bodyText()).toContain("Not yours")
    routes.del = failure(500)
    await clickAsync(button("Revoke key"))
    expect(bodyText()).toContain("may still work. Something went wrong (HTTP 500).")
  })

  it.each([
    ["Cancel", () => click(button("Cancel"))],
    [
      "Escape",
      () => act(() => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))),
    ],
  ])("backs out of a revoke on %s: nothing is sent and focus returns to Revoke", async (_name, backOut) => {
    await open()
    const revoke = document.querySelector('button[aria-label="Revoke Claude Desktop"]') as HTMLButtonElement
    click(revoke)
    expect(document.activeElement).toBe(button("Cancel"))
    backOut()
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(document.activeElement).toBe(revoke)
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false)
  })

  it("asks one question at a time when switching from Reset to Revoke", async () => {
    await open()
    click(document.querySelector('button[aria-label="Reset Claude Desktop"]')!)
    click(document.querySelector('button[aria-label="Revoke Claude Desktop"]')!)
    const prompts = document.querySelectorAll('[role="alertdialog"]')
    expect(prompts).toHaveLength(1)
    expect(prompts[0]!.getAttribute("aria-label")).toContain("Revoke “Claude Desktop”?")
    expect(document.activeElement).toBe(button("Cancel"))
  })

  it("flips a copy button to its confirmation and back, and tolerates no clipboard", async () => {
    vi.useFakeTimers()
    try {
      const writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
      mount(<McpServerSection signedIn={false} />)
      const copy = document.querySelector('button[aria-label="Copy MCP server URL"]') as HTMLButtonElement
      const before = copy.innerHTML
      click(copy)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(writeText).toHaveBeenCalled()
      expect(copy.innerHTML).not.toBe(before)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600)
      })
      expect(copy.innerHTML).toBe(before)

      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
      expect(() => click(copy)).not.toThrow()
    } finally {
      vi.useRealTimers()
    }
  })
})
