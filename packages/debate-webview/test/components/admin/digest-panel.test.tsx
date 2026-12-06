/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { DigestPanel } from "../../../src/components/admin/users/DigestPanel";
import { EmailsPanel } from "../../../src/components/admin/users/EmailsPanel";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, mockFetch, mount, toggle } from "../../helpers/dom";

const status = (over: Record<string, unknown> = {}) => ({
  enabled: false,
  lastSentAt: null,
  lastRunAt: null,
  lastStatus: null,
  lastRecipientCount: null,
  nextSendAt: "2026-12-08T15:00:00.000Z",
  schedule: { cron: "0 15 * * TUE", intervalDays: 7 },
  canSend: true,
  nothingNew: false,
  since: "2026-11-24T15:00:00.000Z",
  counts: { files: 2, videos: 3, rounds: 4, drills: 1 },
  preview: {
    subject: "What's new on Debate AI: Nov 24 – Dec 1",
    html: "<p>digest html</p>",
    text: "digest plain text",
  },
  recipients: [
    { email: "alex@example.com", name: "Alex" },
    { email: "sam@example.org", name: "Sam" },
  ],
  ...over,
});

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DigestPanel", () => {
  it("shows the weekly schedule as off, the counts, recipients, and the rendered preview", async () => {
    mockFetch([{ match: "/api/admin/emails/digest", method: "GET", respond: status() }]);
    mount(<DigestPanel />);
    await flush();
    const text = bodyText();
    expect(text).toContain("Weekly digest");
    expect(text).toContain("Off");
    expect(text).toContain("Never");
    expect(text).toContain("Paused");
    expect(text).toContain("2 files, 3 videos, 4 rounds, 1 drills");
    expect(text).toContain("What's new on Debate AI: Nov 24 – Dec 1");
    expect(text).toContain("Alex");
    expect(text).toContain("alex@example.com");
    expect(text).toContain("2 selected");
    expect(document.querySelector("iframe")!.getAttribute("srcdoc")).toBe("<p>digest html</p>");
    await clickAsync(button("Plain text"));
    expect(bodyText()).toContain("digest plain text");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("turns the schedule on with a PATCH and reloads", async () => {
    let enabled = false;
    const { calls } = mockFetch([
      { match: "/api/admin/emails/digest", method: "PATCH", respond: (call: { body: unknown }) => {
        enabled = (call.body as { enabled: boolean }).enabled;
        return { ok: true, enabled };
      } },
      { match: "/api/admin/emails/digest", method: "GET", respond: () => status({ enabled }) },
    ]);
    mount(<DigestPanel />);
    await flush();
    await clickAsync(button("Turn schedule on"));
    await flush();
    expect(calls.find((call) => call.method === "PATCH")!.body).toEqual({ enabled: true });
    expect(button("Turn schedule off")).toBeTruthy();
  });

  it("sends the digest to the selected recipients", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { calls } = mockFetch([
      { match: "/api/admin/emails/digest", method: "POST", respond: { ok: true, to: ["alex@example.com"], sent: 1, failed: 0 } },
      { match: "/api/admin/emails/digest", method: "GET", respond: status() },
    ]);
    mount(<DigestPanel />);
    await flush();
    const boxes = Array.from(document.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
    expect(boxes).toHaveLength(2);
    toggle(boxes[1]); // uncheck Sam
    await flush();
    await clickAsync(button("Send digest to 1 recipient"));
    await flush();
    expect(confirmSpy).toHaveBeenCalled();
    expect(calls.find((call) => call.method === "POST")!.body).toEqual({ recipients: ["alex@example.com"] });
    expect(bodyText()).toContain("Digest sent to 1 recipient.");
  });

  it("adds an extra email address to the recipient list", async () => {
    mockFetch([{ match: "/api/admin/emails/digest", method: "GET", respond: status() }]);
    mount(<DigestPanel />);
    await flush();
    const input = document.querySelector('input[aria-label="Add email address"]') as HTMLInputElement;
    change(input, "coach@school.edu");
    await clickAsync(button("Add"));
    await flush();
    expect(bodyText()).toContain("coach@school.edu");
    expect(bodyText()).toContain("3 selected");
  });

  it("disables the send with no provider or nothing new, and says so", async () => {
    mockFetch([
      {
        match: "/api/admin/emails/digest",
        method: "GET",
        respond: status({
          canSend: false,
          nothingNew: true,
          preview: null,
          enabled: true,
          lastSentAt: "2026-11-24T15:00:00.000Z",
          lastRecipientCount: 40,
          recipients: [],
        }),
      },
    ]);
    mount(<DigestPanel />);
    await flush();
    expect(button("Send digest to 0 recipients").disabled).toBe(true);
    expect(bodyText()).toContain("No email provider is configured");
    expect(bodyText()).toContain("Nothing new since the last send");
    expect(bodyText()).toContain("(40 recipients)");
    expect(bodyText()).toContain("Nothing new to show.");
  });

  it("shows a load error", async () => {
    mockFetch([{ match: "/api/admin/emails/digest", method: "GET", respond: { error: "Forbidden" }, status: 403 }]);
    mount(<DigestPanel />);
    await flush();
    expect(bodyText()).toContain("Forbidden");
  });
});

describe("EmailsPanel digest tab", () => {
  it("adds a Digest tab", async () => {
    mockFetch([
      { match: "/api/admin/emails/digest", respond: status() },
      { match: "/api/admin/emails", respond: { templates: [] } },
    ]);
    mount(<EmailsPanel />);
    await flush();
    expect(button("Digest")).toBeTruthy();
  });
});
