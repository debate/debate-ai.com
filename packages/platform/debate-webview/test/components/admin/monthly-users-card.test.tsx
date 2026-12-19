/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { MonthlyUsersCard } from "../../../src/components/admin/users/MonthlyUsersCard";
import { fetchAmplitudeConnection, fetchMonthlyUsers } from "../../../src/lib/admin/amplitude-users";
import {
  bodyText,
  button,
  byText,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  selectOption,
} from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const URL_RE = /\/api\/admin\/amplitude\/monthly-users/;
const CONNECTION_RE = /\/api\/admin\/amplitude\/connection/;
const points = [
  { label: "2026-01-15", users: 1200 },
  { label: "2026-02-14", users: 1500 },
  { label: "2026-03-16", users: 900 },
];

const connectionStatus = {
  apiKey: { status: "missing" as const },
  secretKey: { status: "missing" as const, usingAmplitudeSecretAlias: false },
  host: { configured: false, value: "https://amplitude.com", region: "us" as const },
  api: { status: "skipped" as const, message: "Skipped until both keys are set." },
  workerHint: "Production serves two Workers.",
};

const query = (url: string) => Object.fromEntries(new URL(url, "http://x").searchParams);

describe("MonthlyUsersCard", () => {
  it("shows a loading state, then a line chart with tooltips", async () => {
    let release: (value: unknown) => void = () => {};
    mockFetch([{ match: URL_RE, respond: () => new Promise((resolve) => (release = resolve)) }]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(bodyText()).toContain("Loading Amplitude data");

    release({ metric: "active", points });
    await flush();
    expect(bodyText()).not.toContain("Loading Amplitude data");
    expect(document.querySelector("[data-testid='daily-users-summary']")).not.toBeNull();
    expect(bodyText()).toContain("Latest");
    expect(bodyText()).toContain("Peak");
    expect(bodyText()).toContain("Average");
    expect(bodyText()).toContain("Active days");
    const svg = document.querySelector("svg[role=img]")!;
    expect(svg.getAttribute("aria-label")).toBe("Active users per day");
    // One visible marker + one hit-target circle per point.
    expect(svg.querySelectorAll("circle")).toHaveLength(6);
    expect(svg.querySelector("polyline")!.getAttribute("points")!.split(" ")).toHaveLength(3);
    expect(svg.querySelector("path")).not.toBeNull();
    expect([...svg.querySelectorAll("title")].map((title) => title.textContent)).toEqual([
      "Jan 15, 2026: 1,200 users",
      "Feb 14, 2026: 1,500 users",
      "Mar 16, 2026: 900 users",
    ]);
    expect(svg.textContent).toContain("Jan 15");
    expect(svg.textContent).toContain("2,000");
  });

  it("asks for 12 active months first, then re-queries when the metric or window changes", async () => {
    const { calls } = mockFetch([{ match: URL_RE, respond: ({ url }: { url: string }) => ({ metric: query(url).metric, points }) }]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(query(calls[0].url)).toEqual({ metric: "active", months: "12" });
    expect(button("Active").getAttribute("aria-pressed")).toBe("true");

    await clickAsync(button("New"));
    await flush();
    expect(query(calls[1].url)).toEqual({ metric: "new", months: "12" });
    expect(button("New").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("svg[role=img]")!.getAttribute("aria-label")).toBe("New users per day");

    selectOption(document.querySelector("[aria-label=Months]")!, "36 months");
    await flush();
    expect(query(calls[2].url)).toEqual({ metric: "new", months: "36" });
  });

  it("shows a live connection debug checklist when Amplitude is not configured", async () => {
    const { calls } = mockFetch([
      { match: URL_RE, respond: { error: "amplitude_not_configured", message: "x" }, status: 503 },
      { match: CONNECTION_RE, respond: connectionStatus },
    ]);
    mount(<MonthlyUsersCard />);
    await flush();
    const text = bodyText();
    expect(text).not.toContain("Amplitude isn't connected yet");
    expect(text).toContain("Amplitude connection");
    expect(text).toContain("AMPLITUDE_API_KEY");
    expect(text).toContain("AMPLITUDE_SECRET_KEY");
    expect(text).toContain("AMPLITUDE_API_HOST");
    expect(text).toContain("Dashboard REST API");
    expect(text).toContain("Missing");
    expect(text).toContain("Using default");
    expect(text).toContain("Skipped");
    expect(text).toContain("Production serves two Workers");
    expect(document.querySelector("svg[role=img]")).toBeNull();
    expect(calls.some((call) => CONNECTION_RE.test(call.url))).toBe(true);
  });

  it("notes when the Worker uses the AMPLITUDE_SECRET alias", async () => {
    mockFetch([
      { match: URL_RE, respond: { error: "amplitude_not_configured" }, status: 503 },
      {
        match: CONNECTION_RE,
        respond: {
          ...connectionStatus,
          apiKey: { status: "set" },
          secretKey: { status: "set", usingAmplitudeSecretAlias: true },
          api: { status: "unauthorized", httpStatus: 401, message: "Amplitude rejected the credentials." },
        },
      },
    ]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(bodyText()).toContain("Using AMPLITUDE_SECRET as an alias");
  });

  it("retests the connection checklist on demand", async () => {
    const { calls } = mockFetch([
      { match: URL_RE, respond: { error: "amplitude_not_configured" }, status: 503 },
      {
        match: CONNECTION_RE,
        respond: connectionStatus,
        once: true,
      },
      {
        match: CONNECTION_RE,
        respond: {
          ...connectionStatus,
          apiKey: { status: "set" },
          secretKey: { status: "set", usingAmplitudeSecretAlias: false },
          api: { status: "ok", httpStatus: 200, message: "Dashboard REST API accepted the credentials." },
        },
      },
    ]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(bodyText()).toContain("Missing");
    await clickAsync(button("Retest"));
    await flush();
    expect(calls.filter((call) => CONNECTION_RE.test(call.url)).length).toBeGreaterThanOrEqual(2);
    expect(bodyText()).toContain("Working");
  });

  it("shows the server's error, connection debug, and retries on demand", async () => {
    const { calls } = mockFetch([
      { match: URL_RE, respond: { error: "amplitude_error", message: "Amplitude responded with 429." }, status: 429, once: true },
      { match: CONNECTION_RE, respond: { ...connectionStatus, api: { status: "error", httpStatus: 429, message: "Amplitude responded with 429." } } },
      { match: URL_RE, respond: { metric: "active", points } },
    ]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(byText("Amplitude responded with 429.").getAttribute("role")).toBe("alert");
    expect(bodyText()).toContain("Amplitude connection");

    await clickAsync(button("Retry"));
    await flush();
    expect(calls.filter((call) => URL_RE.test(call.url))).toHaveLength(2);
    expect(document.querySelector("svg[role=img]")).not.toBeNull();
    expect(bodyText()).not.toContain("429");
  });

  it("falls back to a generic message when a failure carries no Error", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw "offline";
    }) as unknown as typeof fetch;
    mount(<MonthlyUsersCard />);
    await flush();
    expect(bodyText()).toContain("Failed to load Amplitude data");
  });

  it("says so when Amplitude has no data for the period", async () => {
    mockFetch([{ match: URL_RE, respond: { metric: "active", points: [] } }]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(bodyText()).toContain("Amplitude has no user data for this period.");
    expect(document.querySelector("svg[role=img]")).toBeNull();
  });

  it("draws a single point, all-zero counts and non-date labels", async () => {
    mockFetch([{ match: URL_RE, respond: { metric: "active", points: [{ label: "Week 1", users: 0 }] } }]);
    mount(<MonthlyUsersCard />);
    await flush();
    const svg = document.querySelector("svg[role=img]")!;
    // Visible marker + hit-target circle.
    expect(svg.querySelectorAll("circle")).toHaveLength(2);
    expect(svg.textContent).toContain("Week 1");
    expect(svg.querySelector("title")!.textContent).toBe("Week 1: 0 users");
  });

  it("rounds the y-axis up to a tidy maximum", async () => {
    mockFetch([{ match: URL_RE, respond: { metric: "active", points: [{ label: "2026-01-01", users: 4300 }, { label: "2026-02-01", users: 12 }] } }]);
    mount(<MonthlyUsersCard />);
    await flush();
    expect(document.querySelector("svg[role=img]")!.textContent).toContain("5,000");
  });

  it("labels every Nth point on a long series", async () => {
    const long = Array.from({ length: 36 }, (_, index) => ({ label: `2024-${String((index % 12) + 1).padStart(2, "0")}-01`, users: index * 10 }));
    mockFetch([{ match: URL_RE, respond: { metric: "active", points: long } }]);
    mount(<MonthlyUsersCard />);
    await flush();
    const svg = document.querySelector("svg[role=img]")!;
    // Visible markers + hit-target circles.
    expect(svg.querySelectorAll("circle")).toHaveLength(72);
    expect(svg.querySelectorAll("text").length).toBeLessThan(5 + 12);
  });

  it("ignores a response that arrives after a newer request", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    mockFetch([{ match: URL_RE, respond: () => new Promise((resolve) => resolvers.push(resolve)) }]);
    mount(<MonthlyUsersCard />);
    await flush();
    await clickAsync(button("New"));
    await flush();
    resolvers[1]({ metric: "new", points: [{ label: "2026-05-01", users: 7 }] });
    await flush();
    resolvers[0]({ metric: "active", points: [{ label: "2026-05-01", users: 99999 }] });
    await flush();
    expect(document.querySelector("svg[role=img]")!.textContent).not.toContain("99,999");
    expect(document.querySelector("title")!.textContent).toBe("May 1, 2026: 7 users");
  });
});

describe("fetchMonthlyUsers", () => {
  it("requests the metric and months and returns the points", async () => {
    const { calls } = mockFetch([{ match: URL_RE, respond: { metric: "new", points } }]);
    await expect(fetchMonthlyUsers("new", 24)).resolves.toEqual({ metric: "new", points });
    expect(calls[0].url).toBe("/api/admin/amplitude/monthly-users?metric=new&months=24");
    expect(calls[0].init?.credentials).toBe("include");
  });

  it("defaults an unrecognised metric in the body to active", async () => {
    mockFetch([{ match: URL_RE, respond: { points: [] } }]);
    await expect(fetchMonthlyUsers("active", 6)).resolves.toEqual({ metric: "active", points: [] });
  });

  it("rejects with the server's message, its error code, or the status", async () => {
    mockFetch([{ match: URL_RE, respond: { message: "Amplitude responded with 401." }, status: 401, once: true }, { match: URL_RE, respond: { error: "Forbidden" }, status: 403, once: true }]);
    await expect(fetchMonthlyUsers("active", 12)).rejects.toThrow("Amplitude responded with 401.");
    await expect(fetchMonthlyUsers("active", 12)).rejects.toThrow("Forbidden");
    globalThis.fetch = vi.fn(async () => new Response("oops", { status: 500 })) as unknown as typeof fetch;
    await expect(fetchMonthlyUsers("active", 12)).rejects.toThrow("Request failed (500)");
  });

  it("rejects a not-configured answer with a recognisable error", async () => {
    mockFetch([{ match: URL_RE, respond: { error: "amplitude_not_configured" }, status: 503 }]);
    await expect(fetchMonthlyUsers("active", 12)).rejects.toMatchObject({ name: "AmplitudeNotConfiguredError" });
  });

  it("rejects a body without points", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({ ok: true })) as unknown as typeof fetch;
    await expect(fetchMonthlyUsers("active", 12)).rejects.toThrow("Unexpected response");
    globalThis.fetch = vi.fn(async () => new Response("null")) as unknown as typeof fetch;
    await expect(fetchMonthlyUsers("active", 12)).rejects.toThrow("Unexpected response");
  });
});

describe("fetchAmplitudeConnection", () => {
  it("requests the connection debug endpoint and normalises the payload", async () => {
    const { calls } = mockFetch([{ match: CONNECTION_RE, respond: connectionStatus }]);
    await expect(fetchAmplitudeConnection()).resolves.toEqual(connectionStatus);
    expect(calls[0].url).toBe("/api/admin/amplitude/connection");
    expect(calls[0].init?.credentials).toBe("include");
  });

  it("rejects with the server's message or status", async () => {
    mockFetch([{ match: CONNECTION_RE, respond: { message: "Forbidden" }, status: 403, once: true }]);
    await expect(fetchAmplitudeConnection()).rejects.toThrow("Forbidden");
    globalThis.fetch = vi.fn(async () => new Response("oops", { status: 500 })) as unknown as typeof fetch;
    await expect(fetchAmplitudeConnection()).rejects.toThrow("Request failed (500)");
  });

  it("rejects a body missing required fields", async () => {
    mockFetch([{ match: CONNECTION_RE, respond: { ok: true } }]);
    await expect(fetchAmplitudeConnection()).rejects.toThrow("Unexpected response");
  });
});
