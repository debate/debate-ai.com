/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { EmailsPanel } from "../../../src/components/admin/users/EmailsPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, jsonResponse, mockFetch, mount } from "../../helpers/dom";

const TEMPLATES = [
  { id: "welcome", name: "Welcome", description: "Greets a new account.", sentFrom: null },
  { id: "file-invite", name: "File collaboration invite", description: "A share.", sentFrom: "POST /api/card-shares" },
];

type Route = Parameters<typeof mockFetch>[0][number];

function routes(extra: Route[] = [], list: unknown = { templates: TEMPLATES }) {
  return mockFetch([
    ...extra,
    { match: "/api/admin/emails?template=welcome", respond: { subject: "Welcome to Debate AI", html: "<p>welcome</p>", text: "welcome text" } },
    { match: "/api/admin/emails?template=file-invite", respond: { subject: "You were invited", html: "<p>invite</p>", text: "invite text" } },
    { match: "/api/admin/emails", method: "GET", respond: list },
  ]);
}

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EmailsPanel templates", () => {
  it("lists templates with how each is sent, selecting the first and previewing it", async () => {
    routes();
    mount(<EmailsPanel />);
    expect(bodyText()).toContain("Rendered with sample data.");
    await flush();
    const text = bodyText();
    expect(text).toContain("Not sent automatically");
    expect(text).toContain("Sent by POST /api/card-shares");
    expect(text).toContain("Subject: Welcome to Debate AI");
    expect(document.querySelector("iframe")!.getAttribute("srcdoc")).toBe("<p>welcome</p>");
    expect(document.querySelector("iframe")!.getAttribute("title")).toBe("Welcome preview");
  });

  it("switches templates, clearing the preview until the new one renders", async () => {
    const { calls } = routes();
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button(/File collaboration invite/));
    await flush();
    expect(calls.some((c) => c.url === "/api/admin/emails?template=file-invite")).toBe(true);
    expect(bodyText()).toContain("Subject: You were invited");
    expect(document.querySelector("iframe")!.getAttribute("srcdoc")).toBe("<p>invite</p>");
  });

  it("toggles between the HTML and plain-text views", async () => {
    routes();
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Plain text"));
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector("pre")!.textContent).toBe("welcome text");
    await clickAsync(button("HTML"));
    expect(document.querySelector("pre")).toBeNull();
    expect(document.querySelector("iframe")).not.toBeNull();
  });

  it("shows the template list error", async () => {
    mockFetch([{ match: "/api/admin/emails", respond: { error: "Admins only" }, status: 403 }]);
    mount(<EmailsPanel />);
    await flush();
    expect(bodyText()).toContain("Admins only");
    cleanup();

    mockFetch([{ match: "/api/admin/emails", respond: {}, status: 500 }]);
    mount(<EmailsPanel />);
    await flush();
    expect(bodyText()).toContain("Failed to load email templates");
  });

  it("shows a render error and stays on Rendering…", async () => {
    mockFetch([
      { match: "/api/admin/emails?template=", respond: { error: "Template crashed" }, status: 500 },
      { match: "/api/admin/emails", respond: { templates: TEMPLATES } },
    ]);
    mount(<EmailsPanel />);
    await flush();
    expect(bodyText()).toContain("Template crashed");
    expect(bodyText()).toContain("Rendering…");
  });

  it("falls back to a generic render error", async () => {
    mockFetch([
      { match: "/api/admin/emails?template=", respond: {}, status: 500 },
      { match: "/api/admin/emails", respond: { templates: TEMPLATES } },
    ]);
    mount(<EmailsPanel />);
    await flush();
    expect(bodyText()).toContain("Failed to render the email");
  });

  it("does not select anything when there are no templates", async () => {
    const { calls } = routes([], { templates: [] });
    mount(<EmailsPanel />);
    await flush();
    expect(calls).toHaveLength(1);
    expect(bodyText()).toContain("Emails");
    expect(bodyText()).toContain("Rendering…");
    expect(button("Send test to me").disabled).toBe(true);
  });
});

describe("EmailsPanel send test", () => {
  it("sends the selected template to the admin and reports the address", async () => {
    const { calls } = routes([{ match: "/api/admin/emails", method: "POST", respond: { ok: true, to: "admin@example.com" } }]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ template: "welcome" });
    expect(bodyText()).toContain("Sent to admin@example.com.");
    expect(button("Send test to me").disabled).toBe(false);
  });

  it("shows Sending… while in flight", async () => {
    let release!: (r: Response) => void;
    routes([{ match: "/api/admin/emails", method: "POST", respond: () => new Promise<Response>((resolve) => (release = resolve)) }]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(button("Sending…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ to: "a@b.c" })));
    await flush();
    expect(bodyText()).toContain("Sent to a@b.c.");
  });

  it("shows the server's error or a fallback when the send is refused", async () => {
    routes([{ match: "/api/admin/emails", method: "POST", respond: { error: "Resend rejected the key" }, status: 502 }]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(bodyText()).toContain("Resend rejected the key");
    cleanup();

    routes([{ match: "/api/admin/emails", method: "POST", respond: {}, status: 500 }]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(bodyText()).toContain("Failed to send the test email.");
  });

  it("shows a thrown network error", async () => {
    routes([
      {
        match: "/api/admin/emails",
        method: "POST",
        respond: () => {
          throw new Error("offline");
        },
      },
    ]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(bodyText()).toContain("offline");
    expect(button("Send test to me").disabled).toBe(false);
  });

  it("is disabled, with an explanation, when the deployment cannot send", async () => {
    routes([], { templates: TEMPLATES, canSend: false });
    mount(<EmailsPanel />);
    await flush();
    expect(button("Send test to me").disabled).toBe(true);
    expect(bodyText()).toContain("Sending is off: this deployment has no RESEND_API_KEY secret.");
  });

  it("clears a previous send result when another template is chosen", async () => {
    routes([{ match: "/api/admin/emails", method: "POST", respond: { to: "a@b.c" } }]);
    mount(<EmailsPanel />);
    await flush();
    await clickAsync(button("Send test to me"));
    expect(bodyText()).toContain("Sent to a@b.c.");
    await clickAsync(button(/File collaboration invite/));
    await flush();
    expect(bodyText()).not.toContain("Sent to a@b.c.");
  });
});
