/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { SchoolClaimsPanel } from "../../../src/components/admin/users/SchoolClaimsPanel";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
} from "../../helpers/dom";

const API = "/api/admin/school-claims";

function claim(over: Record<string, unknown> = {}) {
  return {
    id: "c1",
    schoolSlug: "emory",
    schoolName: "Emory University",
    isNewSchool: false,
    role: "coach",
    schoolEmail: "coach@emory.edu",
    emailVerified: true,
    explanation: "I coach the policy team.",
    status: "pending",
    reviewNote: null,
    createdAt: Date.UTC(2026, 2, 1, 12),
    reviewedAt: null,
    userName: "Casey Coach",
    userEmail: "casey@example.com",
    currentOwners: [],
    ...over,
  };
}

const cards = () => [...document.querySelectorAll<HTMLElement>("div.rounded-lg.border")];

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SchoolClaimsPanel", () => {
  it("lists a claim with its claimant, verification, filing time and explanation", async () => {
    const { calls } = mockFetch([{ method: "GET", match: API, respond: { claims: [claim()] } }]);
    mount(<SchoolClaimsPanel />);
    expect(bodyText()).toContain("Loading…");
    await flush();
    expect(calls[0].init).toMatchObject({ cache: "no-store" });
    const text = cards()[0].textContent!;
    expect(text).toContain("Emory University");
    expect(text).toContain("Coach · Casey Coach (casey@example.com)");
    expect(text).toContain("Verified coach@emory.edu");
    expect(text).toContain(`Filed ${new Date(Date.UTC(2026, 2, 1, 12)).toLocaleString()}`);
    expect(text).toContain("I coach the policy team.");
    expect(text).not.toContain("New school");
    expect(text).not.toContain("Already managed");
    const link = cards()[0].querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/@emory");
    expect(link.getAttribute("rel")).toBe("noreferrer");
  });

  it("flags new schools, administrators, unverified emails and existing owners", async () => {
    mockFetch([
      {
        method: "GET",
        match: API,
        respond: {
          claims: [
            claim({ id: "c2", isNewSchool: true, role: "admin", emailVerified: false, schoolEmail: null, explanation: null, currentOwners: ["Ann", "Bob"] }),
          ],
        },
      },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    const text = cards()[0].textContent!;
    expect(text).toContain("New school");
    expect(text).toContain("Administrator · Casey Coach");
    expect(text).toContain("No school email");
    expect(text).not.toContain("Verified");
    expect(text).toContain("Already managed by Ann, Bob");
    expect(cards()[0].querySelector("p.whitespace-pre-wrap")).toBeNull();
  });

  it("shows the empty state", async () => {
    mockFetch([{ method: "GET", match: API, respond: { claims: [] } }]);
    mount(<SchoolClaimsPanel />);
    await flush();
    expect(bodyText()).toContain("No claims waiting.");
    expect(bodyText()).not.toContain("Loading…");
  });

  it("shows the server's error or the fallback when the list fails", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "Moderators only" }, status: 403 }]);
    mount(<SchoolClaimsPanel />);
    await flush();
    expect(bodyText()).toContain("Moderators only");
    expect(bodyText()).not.toContain("Loading…");
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: new Response("x", { status: 500 }) }]);
    mount(<SchoolClaimsPanel />);
    await flush();
    expect(bodyText()).toContain("Couldn't load school claims.");
  });

  it("approves a claim with a trimmed note via PATCH and removes only that claim", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: { claims: [claim(), claim({ id: "c2", schoolName: "Other School", schoolSlug: "other" })] } },
      { method: "PATCH", match: API, respond: { claim: claim({ status: "approved" }) } },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    const first = cards()[0];
    change(first.querySelector("input")!, "  Welcome aboard  ");
    await clickAsync(button("Approve", first));
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).toEqual({ id: "c1", decision: "approve", note: "Welcome aboard" });
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain("Other School");
  });

  it("rejects without a note, omitting it from the request", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: { claims: [claim()] } },
      { method: "PATCH", match: API, respond: { claim: claim({ status: "rejected" }) } },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    change(document.querySelector("input")!, "   ");
    await clickAsync(button("Reject"));
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ id: "c1", decision: "reject" });
    expect(bodyText()).toContain("No claims waiting.");
  });

  it("keeps notes per claim", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: API, respond: { claims: [claim(), claim({ id: "c2", schoolName: "Other", schoolSlug: "other" })] } },
      { method: "PATCH", match: API, respond: { claim: {} } },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    change(cards()[1].querySelector("input")!, "second only");
    expect(cards()[0].querySelector("input")!.value).toBe("");
    await clickAsync(button("Approve", cards()[0]));
    expect((calls.find((c) => c.method === "PATCH")!.body as any).note).toBeUndefined();
  });

  it("disables the buttons while deciding", async () => {
    let release!: (r: Response) => void;
    globalThis.fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "PATCH") return new Promise<Response>((resolve) => (release = resolve));
      return jsonResponse({ claims: [claim()] });
    }) as unknown as typeof fetch;
    mount(<SchoolClaimsPanel />);
    await flush();
    await clickAsync(button("Approve"));
    expect(button("Approve").disabled).toBe(true);
    expect(button("Reject").disabled).toBe(true);
    await act(async () => release(jsonResponse({ claim: {} })));
    await flush();
    expect(bodyText()).toContain("No claims waiting.");
  });

  it("keeps the claim and shows the error when the review fails", async () => {
    mockFetch([
      { method: "GET", match: API, respond: { claims: [claim()] } },
      { method: "PATCH", match: API, respond: { error: "Already reviewed" }, status: 409 },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    await clickAsync(button("Approve"));
    expect(bodyText()).toContain("Already reviewed");
    expect(cards()).toHaveLength(1);
    expect(button("Approve").disabled).toBe(false);
  });

  it("falls back to a generic review error", async () => {
    mockFetch([
      { method: "GET", match: API, respond: { claims: [claim()] } },
      { method: "PATCH", match: API, respond: new Response("", { status: 500 }) },
    ]);
    mount(<SchoolClaimsPanel />);
    await flush();
    await clickAsync(button("Reject"));
    expect(bodyText()).toContain("Couldn't review the claim.");
  });
});
