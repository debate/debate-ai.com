// @vitest-environment jsdom
/**
 * @fileoverview `useSavedArgumentCollections` against a stubbed
 * `/api/settings`: a change whose save failed is still there after the page is
 * loaded again. Each load re-imports the hook, so its once-per-page state
 * starts fresh.
 */

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { UseSavedArgumentCollectionsResult } from "../src/hooks/useSavedArgumentCollections";

const econ = { name: "Econ", tags: ["growth"] };
let saveStatus = 200;
let puts: unknown[] = [];
let root: Root | undefined;

async function openPage() {
  if (root) await act(async () => root?.unmount());
  vi.resetModules();
  const { useSavedArgumentCollections } = await import("../src/hooks/useSavedArgumentCollections");
  const page = {} as { current: UseSavedArgumentCollectionsResult };
  function Probe() {
    page.current = useSavedArgumentCollections();
    return null;
  }
  root = createRoot(document.createElement("div"));
  await act(async () => root?.render(createElement(Probe)));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return page;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveStatus = 200;
  puts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PUT") {
        return Response.json({ savedArgumentCollections: [econ] }, { headers: { "X-Account-Id": "alex" } });
      }
      puts.push(JSON.parse(init.body as string));
      return Response.json(saveStatus === 200 ? {} : { error: "no" }, { status: saveStatus });
    }),
  );
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
});

it("keeps a collection whose save failed through a reload and sends it again", async () => {
  let page = await openPage();
  saveStatus = 503;
  await act(async () => {
    expect(page.current.addCollection(" Warming ", ["climate"])).toBeNull();
  });
  const add = { addSavedArgumentCollection: { name: "Warming", tags: ["climate"] } };
  expect(puts).toEqual([add]);

  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(page.current.accountStatus.unsent).toBe("failed");

  saveStatus = 200;
  page = await openPage();
  expect(page.current.collections).toEqual([econ, { name: "Warming", tags: ["climate"] }]);
  expect(puts).toEqual([add, add]);
});

it("puts the account's list back and says why when a change is refused", async () => {
  let page = await openPage();
  saveStatus = 400;
  await act(async () => {
    page.current.removeCollection("Econ");
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(page.current.collections).toEqual([econ]);
  expect(page.current.accountStatus.refusals).toEqual([
    { op: { removeSavedArgumentCollection: "Econ" }, reason: "no" },
  ]);
  await act(async () => page.current.dismissRefusals());
  expect(page.current.accountStatus.refusals).toEqual([]);

  page = await openPage();
  expect(page.current.collections).toEqual([econ]);
  expect(puts).toHaveLength(1);
});
