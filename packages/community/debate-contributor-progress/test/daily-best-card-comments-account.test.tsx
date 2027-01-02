// @vitest-environment jsdom
/**
 * @fileoverview The real Daily Best Card page and its stores against a fake
 * account that keeps comments: a deleted comment stays deleted when its request
 * fails, when it is made while the account is still loading, and when it was
 * made on another device. Each `open()` re-imports the panel, like a page load.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import type { AttributedContribution } from "@debate-ai/research-evidence/src/lib/contribution-leaderboard";
import { saveContribution } from "@debate-ai/research-evidence/src/state/contributions";
import { announceDailyBestCard } from "../src/state/dailyBestCardAnnouncements";
import {
  listAllDailyBestCardComments,
  postDailyBestCardComment,
  type DailyBestCardComment,
} from "../src/state/dailyBestCardComments";
import { buttonByText, buttonsByText, click, flush, mount, type Mounted } from "./helpers/mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = "2026-04-06";
const DAY_TIME = new Date(`${DAY}T12:00:00Z`).getTime();

/** What each account holds, by user id. */
let accounts: Record<string, Map<string, DailyBestCardComment>>;
let signedInAs: string | null;
let failing: Set<string>;
/** When set, the next request of that method waits for it. */
let hold: { method: string; until: Promise<void> } | null;
let requests: string[];
let view: Mounted | null = null;

const comment = (id: string, text = id): DailyBestCardComment => ({ id, dayKey: DAY, authorId: "alex", text, postedAt: 1 });
const inAccount = (user = "alex") => [...accounts[user].keys()];
const here = () => listAllDailyBestCardComments().map(({ id }) => id);

async function fakeAccount(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  const id = decodeURIComponent(String(input).split("/api/daily-best-card-comments/")[1] ?? "");
  requests.push(id ? `${method} ${id}` : method);
  if (hold?.method === method) {
    const { until } = hold;
    hold = null;
    await until;
  }
  if (failing.has(method)) return Response.json({ error: "busy" }, { status: 503 });
  if (!signedInAs) return Response.json({ error: "Sign in" }, { status: 401 });
  const saved = accounts[signedInAs];
  if (method === "PUT") saved.set(id, JSON.parse(String(init?.body)).comment);
  if (method === "DELETE") saved.delete(id);
  return method === "GET"
    ? Response.json([...saved.values()], { headers: { "X-Account-Id": signedInAs } })
    : Response.json({ success: true });
}

const settle = () => flush(() => new Promise((resolve) => setTimeout(resolve, 0)));

async function open(): Promise<HTMLElement> {
  await view?.unmount();
  vi.resetModules();
  const { DailyBestCardPanel } = await import("../src/panels/DailyBestCardPanel");
  view = await mount(createElement(DailyBestCardPanel));
  await settle();
  return view.container;
}

/** Presses Delete on the page's only comment. */
async function deleteOnly(page: HTMLElement): Promise<void> {
  await click(buttonByText(page, "Delete"));
  await settle();
}

const alertOf = (page: HTMLElement) => page.querySelector("[role='alert']");

/** Holds the next `method` request until the returned function is called. */
function holdNext(method: string): () => void {
  let release = () => {};
  hold = { method, until: new Promise<void>((resolve) => (release = resolve)) };
  return () => release();
}

beforeEach(() => {
  localStorage.clear();
  accounts = { alex: new Map(), sam: new Map() };
  signedInAs = "alex";
  failing = new Set();
  hold = null;
  requests = [];
  vi.stubGlobal("fetch", vi.fn(fakeAccount));
  saveContribution({
    id: "monday-card",
    contributorId: "bob",
    kind: "card",
    likes: 1,
    saves: 2,
    qualitySignals: [1],
    reviewerEndorsements: [],
    submittedAt: DAY_TIME,
  } as AttributedContribution & { submittedAt: number });
  announceDailyBestCard(DAY_TIME);
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("a deleted comment", () => {
  it("stays deleted after its request failed, and is sent again on the next page load", async () => {
    accounts.alex.set("c1", comment("c1"));
    let page = await open();
    expect(here()).toEqual(["c1"]);

    failing.add("DELETE");
    await deleteOnly(page);
    expect(alertOf(page)?.textContent).toContain("1 comment couldn't be removed from your account");
    expect(inAccount()).toEqual(["c1"]);

    failing.clear();
    page = await open();
    expect(here()).toEqual([]);
    expect(inAccount()).toEqual([]);
    expect(alertOf(page)).toBeNull();
  });

  it("goes through on Try again", async () => {
    accounts.alex.set("c1", comment("c1"));
    const page = await open();
    failing.add("DELETE");
    await deleteOnly(page);
    failing.clear();
    await click(buttonByText(page, "Try again"));
    await settle();
    expect(inAccount()).toEqual([]);
    expect(alertOf(page)).toBeNull();
  });

  it("isn't brought back by an account load already under way", async () => {
    accounts.alex.set("c1", comment("c1"));
    await open();
    const release = holdNext("GET");
    const page = await open();
    await deleteOnly(page);
    release();
    await settle();
    expect(here()).toEqual([]);
    expect(inAccount()).toEqual([]);
  });

  it("loads the account again on Try again when that is what failed", async () => {
    accounts.alex.set("c1", comment("c1"));
    await open();
    failing.add("GET");
    const page = await open();
    await deleteOnly(page);
    expect(alertOf(page)).not.toBeNull();
    failing.clear();
    await click(buttonByText(page, "Try again"));
    await settle();
    expect(here()).toEqual([]);
    expect(inAccount()).toEqual([]);
    expect(alertOf(page)).toBeNull();
  });

  it("is removed even if its own save lands after the delete", async () => {
    postDailyBestCardComment({ dayKey: DAY, authorId: "alex", text: "Oops" });
    const [id] = here();
    const release = holdNext("PUT");
    const page = await open();
    await deleteOnly(page);
    release();
    await settle();
    expect(requests.filter((request) => request.endsWith(id))).toEqual([`PUT ${id}`, `DELETE ${id}`, `DELETE ${id}`]);
    expect(inAccount()).toEqual([]);
  });

  it("waits for its own account when someone else signs in", async () => {
    accounts.alex.set("c1", comment("c1"));
    accounts.sam.set("c1", comment("c1"));
    const page = await open();
    failing.add("DELETE");
    await deleteOnly(page);
    failing.clear();

    signedInAs = "sam";
    await open();
    expect(inAccount("sam")).toEqual(["c1"]);
    expect(inAccount("alex")).toEqual(["c1"]);

    signedInAs = "alex";
    await open();
    expect(inAccount("alex")).toEqual([]);
    expect(here()).toEqual([]);
  });
});

describe("a comment deleted on another device or in Settings", () => {
  it("is dropped here instead of being uploaded again", async () => {
    accounts.alex.set("c1", comment("c1"));
    accounts.alex.set("c2", comment("c2"));
    await open();
    accounts.alex.delete("c1");
    requests = [];
    const page = await open();
    expect(here()).toEqual(["c2"]);
    expect(buttonsByText(page, "Delete")).toHaveLength(1);
    expect(requests).toEqual(["GET"]);
  });

  it("is also recognised when it was posted on this browser", async () => {
    postDailyBestCardComment({ dayKey: DAY, authorId: "alex", text: "Mine" });
    await open();
    expect(inAccount()).toHaveLength(1);
    accounts.alex.clear();
    await open();
    expect(here()).toEqual([]);
    expect(inAccount()).toEqual([]);
  });

  it("isn't assumed of a comment whose save never got there", async () => {
    await open();
    failing.add("PUT");
    postDailyBestCardComment({ dayKey: DAY, authorId: "alex", text: "Not saved yet" });
    await open();
    expect(inAccount()).toEqual([]);
    failing.clear();
    await open();
    expect(here()).toHaveLength(1);
    expect(inAccount()).toEqual(here());
  });

  it("isn't assumed of a comment the account holds in an unreadable copy", async () => {
    accounts.alex.set("c1", comment("c1"));
    await open();
    accounts.alex.set("c1", { ...comment("c1"), text: "" });
    await open();
    expect(listAllDailyBestCardComments()).toEqual([comment("c1")]);
  });
});
