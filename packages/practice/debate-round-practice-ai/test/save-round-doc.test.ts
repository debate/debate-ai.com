/** @fileoverview `saveRoundAsDoc`: saving one Practice vs AI round to the user's REASON files. */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DEFAULT_DOCS_URL, reasonDocHref, saveRoundAsDoc } from "../src/client";

const reply = (status: number, body: unknown) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saveRoundAsDoc", () => {
  it("posts an HTML doc that must land in an account, and returns the editor link", async () => {
    const fetchMock = vi.fn(async () => reply(201, { id: 42, title: "Practice round: x" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(saveRoundAsDoc({ title: "Practice round: x", html: "<p>hi</p>" })).resolves.toEqual({
      id: 42,
      href: "/reason-editor?doc=42",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DEFAULT_DOCS_URL);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(String(init.body))).toEqual({
      title: "Practice round: x",
      content: "<p>hi</p>",
      format: "html",
      requireAccount: true,
    });
  });

  it("uses a custom docs URL", async () => {
    const fetchMock = vi.fn(async () => reply(201, { id: 7 }));
    vi.stubGlobal("fetch", fetchMock);
    await saveRoundAsDoc({ title: "t", html: "" }, { docsUrl: "/custom/docs" });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("/custom/docs");
  });

  it("says why when signed out (401)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(401, { error: "Sign in to save this to your files." })));
    await expect(saveRoundAsDoc({ title: "t", html: "" })).rejects.toThrow(
      "Couldn't save this round to your files: Sign in to save this to your files.",
    );
  });

  it("falls back to a plain message on a non-JSON error body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(500, "<html>oops</html>")));
    await expect(saveRoundAsDoc({ title: "t", html: "" })).rejects.toThrow(/^Couldn't save this round to your files$/);
  });

  it.each([
    ["no id", {}],
    ["a string id", { id: "42" }],
    ["a zero id", { id: 0 }],
    ["a fractional id", { id: 1.5 }],
  ])("rejects a success reply with %s", async (_label, body) => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(201, body)));
    await expect(saveRoundAsDoc({ title: "t", html: "" })).rejects.toThrow(/didn't return the new file/);
  });

  it("passes a network failure through as a rejection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(saveRoundAsDoc({ title: "t", html: "" })).rejects.toThrow("Failed to fetch");
  });
});

describe("reasonDocHref", () => {
  it("links the editor to a row id", () => {
    expect(reasonDocHref(3)).toBe("/reason-editor?doc=3");
  });
});
