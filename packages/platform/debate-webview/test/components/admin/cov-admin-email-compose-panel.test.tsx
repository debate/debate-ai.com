/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { EmailComposePanel } from "../../../src/components/admin/users/EmailComposePanel";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount } from "../../helpers/dom";
import type { FetchCall } from "../../helpers/dom";

const T1 = { id: "t1", name: "News", subject: "Big news", body: "Hello" };
const T2 = { id: "t2", name: "Promo", subject: "Sale", body: "Buy" };
const LIST = { id: "l1", name: "Coaches", count: 3 };
const STARTER = { name: "Welcome", subject: "Welcome to Debate AI", body: "# Welcome" };
const DIGEST_STARTER = {
  name: "Welcome + digest",
  subject: "Welcome to Debate AI — here's what's new",
  body: "# Welcome to Debate AI!\n\n# Here's what's new\n\n[Open Debate AI](/)",
};
const STARTERS = [STARTER, DIGEST_STARTER];
const READY = { resend: { ready: true, batchSize: 100 }, cloudflare: { ready: false, batchSize: 25 } };

const field = (label: string) =>
  document.querySelector(`[aria-label='${label}']`) as HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement;

type Route = Parameters<typeof mockFetch>[0][number];

function baseRoutes(opts: { templates?: unknown[]; providers?: unknown; lists?: unknown[]; extra?: Route[] } = {}) {
  return mockFetch([
    ...(opts.extra ?? []),
    { match: "/campaign", method: "GET", respond: { providers: opts.providers ?? READY } },
    {
      match: "/templates",
      method: "GET",
      respond: { templates: opts.templates ?? [T1], starter: STARTER, starters: STARTERS },
    },
    { match: "/lists", method: "GET", respond: { lists: opts.lists ?? [LIST] } },
  ]);
}

const batch = (emails: string[], nextOffset: number | null, total = 3, status = "sent") => ({
  results: emails.map((email) => ({ email, status })),
  totals: { sent: emails.length, failed: 0, skipped: 0 },
  total,
  nextOffset,
});

beforeAll(installDomShims);
beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EmailComposePanel loading", () => {
  it("shows the load error", async () => {
    mockFetch([{ match: "/templates", respond: { error: "Admins only" }, status: 403 }, { match: "/lists", respond: { lists: [] } }, { match: "/campaign", respond: { providers: READY } }]);
    mount(<EmailComposePanel />);
    await flush();
    expect(bodyText()).toContain("Admins only");
  });

  it("falls back to Cloudflare when Resend is not ready, and flags unready providers", async () => {
    baseRoutes({ providers: { resend: { ready: false, batchSize: 100 }, cloudflare: { ready: true, batchSize: 25 } } });
    mount(<EmailComposePanel />);
    await flush();
    expect(field("Provider").value).toBe("cloudflare");
    const labels = [...field("Provider").options].map((o) => o.textContent);
    expect(labels).toEqual(["Resend (not set up)", "Cloudflare Worker"]);
  });

  it("keeps Resend selected and explains the missing key when no provider is ready", async () => {
    baseRoutes({ providers: { resend: { ready: false, batchSize: 100 }, cloudflare: { ready: false, batchSize: 25 } } });
    mount(<EmailComposePanel />);
    await flush();
    expect(field("Provider").value).toBe("resend");
    expect(bodyText()).toContain("Resend needs the RESEND_API_KEY secret");
  });

  it("lists templates, or says there are none", async () => {
    baseRoutes({ templates: [T1, T2] });
    mount(<EmailComposePanel />);
    await flush();
    expect(bodyText()).toContain("Big news");
    expect(bodyText()).toContain("Sale");
    expect(bodyText()).not.toContain("No saved templates yet.");
    cleanup();

    baseRoutes({ templates: [] });
    mount(<EmailComposePanel />);
    await flush();
    expect(bodyText()).toContain("No saved templates yet.");
  });

  it("shows Welcome and Welcome + digest starters after they load", async () => {
    baseRoutes();
    mount(<EmailComposePanel />);
    expect(document.body.textContent).not.toContain("Start from Welcome email");
    await flush();
    expect(button("Start from Welcome email").disabled).toBe(false);
    expect(button("Start from Welcome + digest email").disabled).toBe(false);
  });
});

describe("EmailComposePanel template editing", () => {
  it("saves a new template, then switches to editing it", async () => {
    const { calls } = baseRoutes({
      templates: [],
      extra: [{ match: "/templates", method: "POST", respond: { template: T2 } }],
    });
    mount(<EmailComposePanel />);
    await flush();
    expect(button("Save template").disabled).toBe(true);
    expect(button("Preview").disabled).toBe(true);
    change(field("Template name"), "Promo");
    change(field("Subject"), "Sale");
    change(field("Email body"), "Buy");
    await clickAsync(button("Save template"));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ name: "Promo", subject: "Sale", body: "Buy" });
    expect(bodyText()).toContain("Template saved.");
    expect(bodyText()).toContain("Edit template");
    expect(button("Save changes").disabled).toBe(true);
    expect(bodyText()).toContain("Promo");
  });

  it("updates an existing template in place and clears the notice on the next edit", async () => {
    const updated = { ...T1, subject: "Bigger news" };
    const { calls } = baseRoutes({
      templates: [T1, T2],
      extra: [{ match: "/templates", method: "POST", respond: { template: updated } }],
    });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    expect(field("Subject").value).toBe("Big news");
    expect(button("Save changes").disabled).toBe(true);
    change(field("Subject"), "Bigger news");
    expect(button("Save changes").disabled).toBe(false);
    await clickAsync(button("Save changes"));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ id: "t1", name: "News", subject: "Bigger news", body: "Hello" });
    expect(bodyText()).toContain("Template saved.");
    expect(bodyText()).toContain("Promo");
    expect(document.body.textContent).not.toContain("Big news");
    change(field("Subject"), "Another");
    expect(bodyText()).not.toContain("Template saved.");
  });

  it("shows save errors and keeps the draft", async () => {
    baseRoutes({ extra: [{ match: "/templates", method: "POST", respond: { error: "Name taken" }, status: 409 }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    change(field("Subject"), "Changed");
    await clickAsync(button("Save changes"));
    expect(bodyText()).toContain("Name taken");
    expect(field("Subject").value).toBe("Changed");
    expect(button("Save changes").disabled).toBe(false);
  });

  it("deletes a template after confirming and returns to a blank draft", async () => {
    const { calls } = baseRoutes({ extra: [{ match: "/templates", method: "DELETE", respond: { ok: true } }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("Delete"));
    expect(window.confirm).toHaveBeenCalledWith('Delete the template "News"?');
    expect(calls.find((c) => c.method === "DELETE")!.url).toContain("/api/admin/emails/templates?id=t1");
    expect(bodyText()).toContain("No saved templates yet.");
    expect(field("Subject").value).toBe("");
    expect(bodyText()).toContain("New template");
  });

  it("does not delete when the confirm is declined, and offers no Delete for an unsaved draft", async () => {
    const { calls } = baseRoutes();
    mount(<EmailComposePanel />);
    await flush();
    expect(bodyText()).not.toContain("Delete");
    await clickAsync(button(/News/));
    vi.mocked(window.confirm).mockReturnValue(false);
    await clickAsync(button("Delete"));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    expect(bodyText()).toContain("Edit template");
  });

  it("shows delete errors", async () => {
    baseRoutes({ extra: [{ match: "/templates", method: "DELETE", respond: { error: "In use" }, status: 409 }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("Delete"));
    expect(bodyText()).toContain("In use");
    expect(bodyText()).toContain("Edit template");
  });

  it("shows preview errors, and drops a stale preview when the draft changes", async () => {
    let fail = true;
    baseRoutes({
      extra: [
        {
          match: "/templates",
          method: "POST",
          respond: () => (fail ? jsonResponse({ error: "Render failed" }, 500) : { subject: "Big news", html: "<p>x</p>", text: "x" }),
        },
      ],
    });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("Preview"));
    expect(bodyText()).toContain("Render failed");
    fail = false;
    await clickAsync(button("Preview"));
    expect(bodyText()).toContain("Subject: Big news");
    expect(document.querySelector("iframe")!.getAttribute("sandbox")).toBe("allow-popups allow-popups-to-escape-sandbox");
    change(field("Email body"), "Different");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("New template clears the editor and any selection", async () => {
    baseRoutes();
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("New template"));
    expect(field("Template name").value).toBe("");
    expect((field("Template") as HTMLSelectElement).value).toBe("");
  });

  it("starting from the Welcome email names the copy and leaves it unsaved", async () => {
    baseRoutes();
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button("Start from Welcome email"));
    expect(field("Template name").value).toBe("Welcome (copy)");
    expect(button("Save template").disabled).toBe(false);
    expect(button("Review and send").disabled).toBe(true);
  });

  it("starting from Welcome + digest fills subject and body without a personal greeting", async () => {
    baseRoutes();
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button("Start from Welcome + digest email"));
    expect(field("Template name").value).toBe("Welcome + digest (copy)");
    expect(field("Subject").value).toBe(DIGEST_STARTER.subject);
    expect(field("Email body").value).toBe(DIGEST_STARTER.body);
    expect(field("Email body").value).not.toMatch(/^#?\s*Hi\b/i);
    expect(button("Save template").disabled).toBe(false);
    expect(button("Review and send").disabled).toBe(true);
  });
});

describe("EmailComposePanel sending", () => {
  async function ready(extra: Route[] = []) {
    const api = baseRoutes({ extra });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    change(field("List"), "l1");
    return api;
  }

  it("cancels the confirmation without sending", async () => {
    const { calls } = await ready();
    await clickAsync(button("Review and send"));
    expect(bodyText()).toContain("This can't be undone.");
    await clickAsync(button("Cancel"));
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(calls.some((c) => c.url.includes("/campaign") && c.method === "POST")).toBe(false);
  });

  it("uses singular wording for a one-address list", async () => {
    baseRoutes({ lists: [{ id: "l1", name: "Solo", count: 1 }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    change(field("List"), "l1");
    await clickAsync(button("Review and send"));
    expect(bodyText()).toContain("to 1 address in Solo");
    expect(button("Send to 1 address")).toBeTruthy();
  });

  it("changing list or provider discards a pending confirmation", async () => {
    await ready();
    await clickAsync(button("Review and send"));
    change(field("List"), "");
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(button("Review and send").disabled).toBe(true);
  });

  it("stops after the current batch, then resumes from the next address", async () => {
    let release!: (r: Response) => void;
    const offsets: number[] = [];
    const { calls } = await ready([
      {
        match: "/campaign",
        method: "POST",
        respond: (call: FetchCall) => {
          const { offset } = call.body as { offset: number };
          offsets.push(offset);
          if (offset === 0) return new Promise<Response>((resolve) => (release = resolve));
          return batch(["c@x.com"], null);
        },
      },
    ]);
    await clickAsync(button("Review and send"));
    await clickAsync(button("Send to 3 addresses"));
    expect(bodyText()).toContain("Sending… 0 of 3");
    expect(button("Send to all current customers").disabled).toBe(true);
    await clickAsync(button("Stop after this batch"));
    await act(async () => release(jsonResponse(batch(["a@x.com", "b@x.com"], 2))));
    await flush();

    expect(offsets).toEqual([0]);
    expect(bodyText()).toContain("Stopped.");
    expect(bodyText()).toContain("Finished. 2 of 3");
    expect(bodyText()).toContain("Sent 2, failed 0, skipped 0.");
    await clickAsync(button("Resume from address 3"));
    await flush();
    expect(offsets).toEqual([0, 2]);
    expect(bodyText()).toContain("Finished. 3 of 3");
    expect(bodyText()).toContain("Sent 3, failed 0, skipped 0.");
    expect(bodyText()).not.toContain("Stopped.");
    expect(bodyText()).not.toContain("Resume from address");
    expect(calls.filter((c) => c.url.includes("/campaign") && c.method === "POST")).toHaveLength(2);
  });

  it("keeps earlier results and offers resume when a batch request fails", async () => {
    let n = 0;
    await ready([
      {
        match: "/campaign",
        method: "POST",
        respond: () => {
          n += 1;
          if (n === 1) return batch(["a@x.com"], 1);
          if (n === 2) return jsonResponse({ error: "Provider rate limit" }, 429);
          return batch(["b@x.com", "c@x.com"], null);
        },
      },
    ]);
    await clickAsync(button("Review and send"));
    await clickAsync(button("Send to 3 addresses"));
    await flush();
    expect(bodyText()).toContain("Provider rate limit");
    expect(bodyText()).toContain("Sent 1, failed 0, skipped 0.");
    await clickAsync(button("Resume from address 2"));
    await flush();
    expect(bodyText()).toContain("Sent 3, failed 0, skipped 0.");
    expect(bodyText()).not.toContain("Provider rate limit");
  });

  it("shows a 0% bar for an empty total", async () => {
    await ready([{ match: "/campaign", method: "POST", respond: batch([], null, 0) }]);
    await clickAsync(button("Review and send"));
    await clickAsync(button("Send to 3 addresses"));
    await flush();
    const bar = document.querySelector<HTMLElement>(".bg-primary.h-full")!;
    expect(bar.style.width).toBe("0%");
    expect(bodyText()).toContain("Sent 0, failed 0, skipped 0.");
  });

  it("colours failed results as errors and leaves skipped ones muted", async () => {
    await ready([
      {
        match: "/campaign",
        method: "POST",
        respond: {
          results: [
            { email: "a@x.com", status: "failed", error: "bounced" },
            { email: "b@x.com", status: "skipped", error: "unsubscribed" },
            { email: "c@x.com", status: "sent" },
          ],
          totals: { sent: 1, failed: 1, skipped: 1 },
          total: 3,
          nextOffset: null,
        },
      },
    ]);
    await clickAsync(button("Review and send"));
    await clickAsync(button("Send to 3 addresses"));
    await flush();
    const items = [...document.querySelectorAll("[data-testid=send-results] li")];
    expect(items.map((li) => li.textContent)).toEqual(["a@x.com (failed): bounced", "b@x.com (skipped): unsubscribed"]);
    expect(items[0].className).toContain("text-destructive");
    expect(items[1].className).toContain("text-muted-foreground");
  });
});

describe("EmailComposePanel send to all customers", () => {
  it("shows a refresh failure and does not ask for confirmation", async () => {
    baseRoutes({ extra: [{ match: "/lists/import", method: "POST", respond: { error: "Import failed" }, status: 500 }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("Send to all current customers"));
    await flush();
    expect(bodyText()).toContain("Import failed");
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect(button("Send to all current customers").disabled).toBe(false);
  });

  it("shows Refreshing customers… while the import runs", async () => {
    let release!: (r: Response) => void;
    baseRoutes({ extra: [{ match: "/lists/import", method: "POST", respond: () => new Promise<Response>((resolve) => (release = resolve)) }] });
    mount(<EmailComposePanel />);
    await flush();
    await clickAsync(button(/News/));
    await clickAsync(button("Send to all current customers"));
    expect(button("Refreshing customers…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ error: "x" }, 500)));
    await flush();
  });
});
