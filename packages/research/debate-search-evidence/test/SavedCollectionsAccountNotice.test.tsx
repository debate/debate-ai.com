// @vitest-environment jsdom
/** @fileoverview The Argument Library's notice for saved collections the account doesn't have. */

import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { SavedCollectionsAccountNotice } from "../src/panels/SavedCollectionsAccountNotice";
import { ArgumentLibraryPanel } from "../src/panels/ArgumentLibraryPanel";
import { saveEvidenceLibraryEntry } from "../src/state/evidenceLibraryEntries";
import type { SavedArgumentCollectionsStatus } from "../src/state/savedArgumentCollectionsSync";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

let view: Mounted;
const onRetry = vi.fn();
const onDismiss = vi.fn();

const button = (text: string) =>
  [...view.container.querySelectorAll("button")].find((el) => el.textContent?.trim() === text) as HTMLButtonElement;
const show = async (status: Partial<SavedArgumentCollectionsStatus>) => {
  view = await mount(
    <SavedCollectionsAccountNotice
      status={{ refusals: [], unsent: "none", ...status }}
      onRetry={onRetry}
      onDismiss={onDismiss}
    />,
  );
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(async () => {
  await view.unmount();
  vi.unstubAllGlobals();
});

it("renders nothing when the account has every change", async () => {
  await show({});
  expect(view.container.innerHTML).toBe("");
});

it("describes each kind of refused change with the account's reason", async () => {
  await show({
    refusals: [
      { op: { addSavedArgumentCollection: { name: "A", tags: ["x"] } }, reason: "Taken." },
      { op: { renameSavedArgumentCollection: { oldName: "B", newName: "C" } }, reason: "" },
      { op: { removeSavedArgumentCollection: "D" }, reason: "" },
      { op: { updateSavedArgumentCollectionTags: { name: "E", tags: ["x"] } }, reason: "" },
    ],
  });
  expect([...view.container.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
    '"A" wasn\'t saved to your account. Taken.',
    '"B" wasn\'t renamed to "C" in your account.',
    '"D" wasn\'t removed from your account.',
    'Your change to "E" wasn\'t saved to your account.',
  ]);
  await click(button("Dismiss"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("offers another try for waiting changes, and asks for a sign-in only when the login ended", async () => {
  await show({ unsent: "failed" });
  expect(view.container.textContent).toContain("aren\'t saved to your account yet");
  expect(view.container.textContent).not.toContain("Sign in");
  await click(button("Try again"));
  expect(onRetry).toHaveBeenCalledTimes(1);

  await view.unmount();
  await show({ unsent: "login-ended" });
  expect(view.container.textContent).toContain("Sign in again");

  await view.unmount();
  await show({ unsent: "retrying" });
  expect(button("Saving…").disabled).toBe(true);
});

it("shows in the Argument Library, replaces its \"Saved\" message, and restores the list", async () => {
  const settle = () => flush(() => new Promise((resolve) => setTimeout(resolve, 0)));
  let saveStatus = 400;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? Response.json({ error: "Your list is full." }, { status: saveStatus })
        : Response.json({ savedArgumentCollections: [] }, { headers: { "X-Account-Id": "alex" } }),
    ),
  );
  saveEvidenceLibraryEntry({
    id: "e1",
    argBlock: "Warming DA",
    wordCount: 5,
    topic: "Climate",
    caseArea: "Neg",
    tags: ["warming"],
    kind: "card",
    text: "Ice melts.",
    cite: "Smith 24",
  });
  view = await mount(<ArgumentLibraryPanel />);
  await settle();
  const save = async () => {
    await type(view.container.querySelector("#save-collection-name") as HTMLInputElement, "Mine");
    await click(button("Save collection"));
    await settle();
  };

  await click(button("warming (1)"));
  await save();
  expect(view.container.querySelector("[role=alert]")?.textContent).toContain(
    '"Mine" wasn\'t saved to your account. Your list is full.',
  );
  expect(view.container.textContent).not.toContain('Saved "Mine"');
  expect(button("Mine (1)")).toBeUndefined();

  saveStatus = 503;
  await save();
  expect(view.container.textContent).not.toContain("Your list is full.");
  expect(button("Mine (1)")).toBeDefined();

  saveStatus = 200;
  await click(button("Try again"));
  await settle();
  expect(view.container.querySelector("[role=alert]")).toBeNull();
  expect(button("Mine (1)")).toBeDefined();
});
