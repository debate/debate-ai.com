/** @vitest-environment jsdom */
/**
 * @fileoverview An official camp's info card and its Follow button: the
 * follower lookup, the signed-out guard, and toggling through /api/follows.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { findCampPublisher } from "../../src";
import { CampFollowButton, CampPublisherDetails } from "../../src/ui";
import { bodyText, button, cleanup, click, flush, installDomShims, mockFetch, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ddi = findCampPublisher("DDI")!;
const endi = findCampPublisher("ENDI")!;
const cndi = findCampPublisher("CNDI")!;

describe("CampPublisherDetails", () => {
  it("shows the camp's facts, email link, and its outside pages", async () => {
    mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    mount(<CampPublisherDetails camp={endi} />);
    await flush();
    const text = bodyText();
    expect(text).toContain(endi.name);
    expect(text).toContain(endi.location);
    expect(text).toContain(endi.deadline);
    expect(document.querySelector(`a[href="mailto:${endi.contact.email}"]`)).not.toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    const site = document.querySelector<HTMLAnchorElement>(`a[href="${endi.website}"]`)!;
    expect(site.rel).toContain("noopener");
    expect(site.textContent).toContain("Camp website");
    expect(document.querySelector(`a[href="${endi.openevUrl}"]`)).toBeNull();
    expect(bodyText()).not.toContain("Openev files");
    expect(document.querySelector("img")!.src).toContain("barkleyforum.emory.edu");
  });

  it("omits contact rows a camp does not list and can hide its heading", async () => {
    mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    mount(<CampPublisherDetails camp={cndi} hideHeading />);
    await flush();
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(document.querySelector("h2")).toBeNull();
    expect(bodyText()).toContain(cndi.about);
  });

  it("shows a contact name when the camp lists one", async () => {
    mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    const camp = { ...cndi, contact: { name: "Coach", email: "coach@example.com" } };
    mount(<CampPublisherDetails camp={camp} />);
    await flush();
    expect(bodyText()).toContain("Coach");
    expect(document.querySelector('a[href="mailto:coach@example.com"]')).not.toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it("falls back to the raw text when the website is not a URL", async () => {
    mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    mount(<CampPublisherDetails camp={{ ...ddi, website: "not a url" }} />);
    await flush();
    expect(document.querySelector("img")!.src).toContain("domain=not");
  });
});

describe("CampFollowButton", () => {
  it("is disabled until the follow state arrives, then offers Follow", async () => {
    mockFetch([{ match: "/api/follows", respond: { followers: 5, following: false, signedIn: true } }]);
    mount(<CampFollowButton camp={ddi} />);
    expect(button("Follow").disabled).toBe(true);
    await flush();
    expect(button("Follow").disabled).toBe(false);
    expect(button("Follow").getAttribute("aria-pressed")).toBe("false");
  });

  it("follows and then unfollows, announcing each", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/follows", respond: { followers: 5, following: false, signedIn: true } },
      {
        method: "PUT",
        match: "/api/follows",
        respond: (call: { body: unknown }) => ({
          followers: 6,
          following: (call.body as { follow: boolean }).follow,
          signedIn: true,
        }),
      },
    ]);
    mount(<CampFollowButton camp={ddi} />);
    await flush();
    click(button("Follow"));
    await flush();
    expect(toast.success).toHaveBeenCalledWith(`Following ${ddi.name}.`);
    expect(button("Following").getAttribute("aria-pressed")).toBe("true");
    click(button("Following"));
    await flush();
    expect(toast.success).toHaveBeenCalledWith(`Unfollowed ${ddi.name}.`);
    const puts = calls.filter((c) => c.method === "PUT").map((c) => (c.body as { follow: boolean }).follow);
    expect(puts).toEqual([true, false]);
  });

  it("asks a signed-out reader to sign in without calling the API", async () => {
    const { calls } = mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: false } }]);
    mount(<CampFollowButton camp={ddi} />);
    await flush();
    click(button("Follow"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Sign in to follow publishers.");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("treats a failed lookup as not following, and shows a failed update's message", async () => {
    mockFetch([
      { method: "GET", match: "/api/follows", respond: { error: "down" }, status: 500 },
      { method: "PUT", match: "/api/follows", respond: { error: "Rate limited" }, status: 429 },
    ]);
    mount(<CampFollowButton camp={ddi} />);
    await flush();
    expect(button("Follow").disabled).toBe(false);
    click(button("Follow"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Rate limited");
    expect(button("Follow").disabled).toBe(false);
  });

  it("reloads the state when the camp changes", async () => {
    const { calls } = mockFetch([{ match: "/api/follows", respond: { followers: 0, following: false, signedIn: true } }]);
    const view = mount(<CampFollowButton camp={ddi} />);
    await flush();
    view.rerender(<CampFollowButton camp={endi} />);
    await flush();
    expect(calls.map((c) => c.url)).toEqual([
      "/api/follows?kind=publisher&slug=camp-ddi",
      "/api/follows?kind=publisher&slug=camp-endi",
    ]);
  });
});
