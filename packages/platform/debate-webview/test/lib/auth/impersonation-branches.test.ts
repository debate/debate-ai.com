import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const client = vi.hoisted(() => ({
  impersonateUser: vi.fn(),
  stopImpersonating: vi.fn(),
}))
vi.mock("../../../src/lib/auth/client", () => ({ authClient: { admin: client } }))

import { impersonatedByOf, impersonateUser, stopImpersonating } from "../../../src/lib/auth/impersonation"

const assign = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("window", { location: { assign } })
})

describe("impersonateUser", () => {
  it("redirects home by default and to a custom target", async () => {
    client.impersonateUser.mockResolvedValue({ error: null })
    await impersonateUser("u1")
    expect(client.impersonateUser).toHaveBeenCalledWith({ userId: "u1" })
    expect(assign).toHaveBeenLastCalledWith("/")
    await impersonateUser("u1", "/dash")
    expect(assign).toHaveBeenLastCalledWith("/dash")
  })

  it("throws the server message or a default", async () => {
    client.impersonateUser.mockResolvedValue({ error: { message: "nope" } })
    await expect(impersonateUser("u1")).rejects.toThrow("nope")
    client.impersonateUser.mockResolvedValue({ error: {} })
    await expect(impersonateUser("u1")).rejects.toThrow("Failed to impersonate user")
    expect(assign).not.toHaveBeenCalled()
  })
})

describe("stopImpersonating", () => {
  it("returns to the admin page by default", async () => {
    client.stopImpersonating.mockResolvedValue({ error: null })
    await stopImpersonating()
    expect(assign).toHaveBeenLastCalledWith("/admin")
    await stopImpersonating("/x")
    expect(assign).toHaveBeenLastCalledWith("/x")
  })

  it("throws the server message or a default", async () => {
    client.stopImpersonating.mockResolvedValue({ error: { message: "denied" } })
    await expect(stopImpersonating()).rejects.toThrow("denied")
    client.stopImpersonating.mockResolvedValue({ error: {} })
    await expect(stopImpersonating()).rejects.toThrow("Failed to stop impersonating")
  })
})

describe("impersonatedByOf", () => {
  it("reads a non-empty string only", () => {
    expect(impersonatedByOf({ session: { impersonatedBy: "admin1" } })).toBe("admin1")
    expect(impersonatedByOf({ session: { impersonatedBy: "" } })).toBeNull()
    expect(impersonatedByOf({ session: { impersonatedBy: 4 } })).toBeNull()
    expect(impersonatedByOf({ session: {} })).toBeNull()
    expect(impersonatedByOf({})).toBeNull()
    expect(impersonatedByOf(null)).toBeNull()
    expect(impersonatedByOf(undefined)).toBeNull()
  })
})
