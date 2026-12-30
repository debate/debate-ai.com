import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mockGetSession = vi.hoisted(() => vi.fn());
const mockHeaders = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: mockHeaders,
}));

vi.mock("../index", () => ({
  getAuth: vi.fn(async () => ({
    api: { getSession: mockGetSession },
  })),
}));

import { getSessionOrUnavailable, getUserId, getUserIdFromRequest, getUserIdOrUnavailable, headersForSessionLookup } from "../session";

const HEADERS_ERROR =
  "headers() can only be called from a Server Component, Route Handler, or Server Action. Make sure you're not calling it from a Client Component.";

describe("getUserIdFromRequest", () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockHeaders.mockReset();
    mockHeaders.mockRejectedValue(new Error(HEADERS_ERROR));
  });

  it("reads the session from the request when next/headers has no request context", async () => {
    mockGetSession.mockImplementation(async ({ headers }: { headers: Headers }) => {
      expect(headers.get("cookie")).toBe("session=abc");
      return {
        session: { id: "s", userId: "user-1", expiresAt: new Date() },
        user: { id: "user-1", name: "Ada", email: "ada@example.com" },
      };
    });

    const request = new Request("https://debate-ai.com/api/videos/watch-beacon", {
      method: "POST",
      headers: { cookie: "session=abc" },
    });

    await expect(getUserIdFromRequest(request)).resolves.toBe("user-1");
    expect(mockHeaders).not.toHaveBeenCalled();
    expect(mockGetSession).toHaveBeenCalledOnce();
  });

  it("returns null when the request has no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const request = new Request("https://debate-ai.com/api/videos/watch-beacon", { method: "POST" });

    await expect(getUserIdFromRequest(request)).resolves.toBeNull();
    expect(mockHeaders).not.toHaveBeenCalled();
  });

  it("returns null for getUserId when next/headers is outside a request", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(getUserId()).resolves.toBeNull();
    expect(mockHeaders).toHaveBeenCalledOnce();
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("Session retrieval error:", expect.stringContaining("headers() can only be called"));
    error.mockRestore();
  });
});

describe("getSessionOrUnavailable", () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockHeaders.mockReset();
    mockHeaders.mockResolvedValue(new Headers());
  });

  it("returns the session, or null when signed out", async () => {
    const session = {
      session: { id: "s", userId: "user-1", expiresAt: new Date() },
      user: { id: "user-1", name: "Ada", email: "ada@example.com" },
    };
    mockGetSession.mockResolvedValueOnce(session).mockResolvedValueOnce(null);
    await expect(getSessionOrUnavailable()).resolves.toEqual(session);
    await expect(getSessionOrUnavailable()).resolves.toBeNull();
  });

  it("throws SessionUnavailableError when the lookup fails, rather than reading as signed out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGetSession.mockRejectedValue(new Error("Failed to get session"));
    await expect(getSessionOrUnavailable()).rejects.toMatchObject({ name: "SessionUnavailableError" });
    await expect(getUserIdOrUnavailable()).rejects.toMatchObject({ name: "SessionUnavailableError" });
    error.mockRestore();
  });

  it("drops the card-sharing marker bearer so the session cookie still signs the caller in", async () => {
    mockHeaders.mockResolvedValue(
      new Headers({
        cookie: "session=abc",
        authorization: "Bearer account-session",
      }),
    );
    mockGetSession.mockImplementation(async ({ headers }: { headers: Headers }) => {
      expect(headers.get("authorization")).toBeNull();
      expect(headers.get("cookie")).toBe("session=abc");
      return {
        session: { id: "s", userId: "user-1", expiresAt: new Date() },
        user: { id: "user-1", name: "Ada", email: "ada@example.com" },
      };
    });
    await expect(getSessionOrUnavailable()).resolves.toMatchObject({ user: { id: "user-1" } });
  });

  it("keeps a real session bearer for the browser extension", () => {
    const headers = new Headers({ authorization: "Bearer real-session-token" });
    expect(headersForSessionLookup(headers).get("authorization")).toBe("Bearer real-session-token");
  });
});
