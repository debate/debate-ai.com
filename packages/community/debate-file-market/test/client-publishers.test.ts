import { describe, expect, it, vi } from "vite-plus/test";

import {
  copyPublishedFile,
  createPublisher,
  fetchFileMetadata,
  fetchPublisherFollow,
  fetchPublisherPage,
  saveFileMetadata,
  setPublisherFollow,
  subscribeToPublisher,
  updatePublisher,
} from "../src/client";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function fetchStub(...responses: Response[]) {
  const fn = vi.fn();
  for (const response of responses) fn.mockResolvedValueOnce(response);
  return fn;
}

const request = {
  name: "Westwood Lab",
  description: "",
  researchGroup: "",
  students: ["Ana"],
  years: "2026",
  website: "",
  priceCents: 500,
};

describe("publisher client calls", () => {
  it("loads a publisher page by encoded slug", async () => {
    const fetchImpl = fetchStub(json({ publisher: { slug: "a b" }, files: [] }));
    const page = await fetchPublisherPage("a b", { fetchImpl });
    expect(page.publisher.slug).toBe("a b");
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/market/publishers/a%20b");
  });

  it("surfaces the server's message when a publisher page fails, else the fallback", async () => {
    await expect(fetchPublisherPage("x", { fetchImpl: fetchStub(json({ error: "No such publisher" }, 404)) })).rejects.toThrow(
      "No such publisher",
    );
    await expect(fetchPublisherPage("x", { fetchImpl: fetchStub(json({ error: "" }, 500)) })).rejects.toThrow(
      "Could not load that publisher.",
    );
    await expect(fetchPublisherPage("x", { fetchImpl: fetchStub(json({ error: 42 }, 500)) })).rejects.toThrow(
      "Could not load that publisher.",
    );
  });

  it("creates a publisher with a POST body and unwraps the publisher", async () => {
    const fetchImpl = fetchStub(json({ publisher: { id: "p1", slug: "westwood-lab" } }));
    const publisher = await createPublisher(request, { fetchImpl });
    expect(publisher.slug).toBe("westwood-lab");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/market/publishers");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(request);
    expect(init.headers["Content-Type"]).toBe("application/json");
  });

  it("reports a create failure with its fallback message", async () => {
    const fetchImpl = fetchStub(new Response("boom", { status: 500 }));
    await expect(createPublisher(request, { fetchImpl })).rejects.toThrow("Could not create that publisher.");
  });

  it("updates a publisher with PUT at its encoded slug", async () => {
    const fetchImpl = fetchStub(json({ publisher: { id: "p1", name: "New" } }));
    const publisher = await updatePublisher("my/slug", request, { fetchImpl });
    expect(publisher.name).toBe("New");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/market/publishers/my%2Fslug");
    expect(init.method).toBe("PUT");
    await expect(updatePublisher("x", request, { fetchImpl: fetchStub(json({}, 403)) })).rejects.toThrow(
      "Could not save that publisher.",
    );
  });

  it("subscribes with a bodiless POST", async () => {
    const fetchImpl = fetchStub(json({ subscription: { active: true } }));
    const page = await subscribeToPublisher("westwood-lab", { fetchImpl });
    expect(page.subscription).toEqual({ active: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/market/publishers/westwood-lab/subscribe");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBeUndefined();
    await expect(
      subscribeToPublisher("westwood-lab", { fetchImpl: fetchStub(json({ error: "Not enough money" }, 402)) }),
    ).rejects.toThrow("Not enough money");
    await expect(subscribeToPublisher("x", { fetchImpl: fetchStub(json(null, 500)) })).rejects.toThrow("Could not subscribe.");
  });

  it("copies a published file by slug and document id", async () => {
    const fetchImpl = fetchStub(json({ documentId: 99 }));
    await expect(copyPublishedFile("westwood-lab", 7, { fetchImpl })).resolves.toEqual({ documentId: 99 });
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/market/publishers/westwood-lab/files/7/copy");
    await expect(copyPublishedFile("x", 1, { fetchImpl: fetchStub(json({}, 403)) })).rejects.toThrow(
      "Could not save a copy of that file.",
    );
  });
});

describe("file metadata calls", () => {
  it("reads metadata from the documents API, not the market base path", async () => {
    const fetchImpl = fetchStub(json({ metadata: {}, publisher: null, publishers: [] }));
    await fetchFileMetadata(12, { fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/doc/documents/12/metadata");
  });

  it("lets a caller override the base path", async () => {
    const fetchImpl = fetchStub(json({}));
    await fetchFileMetadata(12, { fetchImpl, basePath: "/x" });
    expect(fetchImpl.mock.calls[0][0]).toBe("/x/12/metadata");
  });

  it("saves metadata with PUT and reports failures", async () => {
    const fetchImpl = fetchStub(json({ ok: true }));
    const metadata = { author: "Ana" } as unknown as Parameters<typeof saveFileMetadata>[1];
    await saveFileMetadata(3, metadata, { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/doc/documents/3/metadata");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ author: "Ana" });
    await expect(saveFileMetadata(3, metadata, { fetchImpl: fetchStub(json({}, 500)) })).rejects.toThrow(
      "Could not save this file's details.",
    );
    await expect(fetchFileMetadata(3, { fetchImpl: fetchStub(json({}, 500)) })).rejects.toThrow(
      "Could not load this file's details.",
    );
  });
});

describe("publisher follows", () => {
  const state = { followers: 3, following: true, signedIn: true };

  it("asks /api/follows for a publisher's state", async () => {
    const fetchImpl = fetchStub(json(state));
    await expect(fetchPublisherFollow("camp-ddi", fetchImpl)).resolves.toEqual(state);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/follows?kind=publisher&slug=camp-ddi");
    expect(init.credentials).toBe("same-origin");
  });

  it("throws on a failed lookup", async () => {
    await expect(fetchPublisherFollow("camp-ddi", fetchStub(json({}, 500)))).rejects.toThrow("Couldn't load followers.");
    await expect(fetchPublisherFollow("camp-ddi", fetchStub(json({ error: "Nope" }, 401)))).rejects.toThrow("Nope");
  });

  it("follows and unfollows with the publisher's name", async () => {
    const fetchImpl = fetchStub(json(state), json({ ...state, following: false }));
    await expect(setPublisherFollow({ slug: "camp-ddi", name: "DDI" }, true, fetchImpl)).resolves.toEqual(state);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/follows");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ kind: "publisher", slug: "camp-ddi", name: "DDI", follow: true });
    const next = await setPublisherFollow({ slug: "camp-ddi", name: "DDI" }, false, fetchImpl);
    expect(next.following).toBe(false);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).follow).toBe(false);
  });

  it("uses a different fallback message for follow and unfollow failures", async () => {
    const who = { slug: "camp-ddi", name: "DDI" };
    await expect(setPublisherFollow(who, true, fetchStub(json({}, 500)))).rejects.toThrow("Couldn't follow.");
    await expect(setPublisherFollow(who, false, fetchStub(json({}, 500)))).rejects.toThrow("Couldn't unfollow.");
    await expect(setPublisherFollow(who, true, fetchStub(json({ error: "Sign in" }, 401)))).rejects.toThrow("Sign in");
  });
});
