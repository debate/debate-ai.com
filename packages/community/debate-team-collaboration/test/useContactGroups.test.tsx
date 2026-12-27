// @vitest-environment jsdom
/**
 * @fileoverview Simulates `useContactGroups` against a mock
 * `/api/contacts/groups` client: the first load, the shared change event
 * that keeps every mounted copy in step, sign-out clearing the list, and the
 * two races fixed here — a load that answers after sign-out must not restore
 * the previous user's groups, and an older load that answers last must not
 * replace a newer one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { mount } from "./helpers/mount";
import { settle } from "./helpers/render-hook";

const m = vi.hoisted(() => ({
  fetchContactGroups: vi.fn(),
  createContactGroup: vi.fn(),
  updateContactGroup: vi.fn(),
  deleteContactGroup: vi.fn(),
}));

vi.mock("../src/state/contactGroups", () => m);

import { CONTACT_GROUPS_CHANGED_EVENT, useContactGroups, type UseContactGroupsResult } from "../src/hooks/useContactGroups";
import type { ContactGroup } from "../src/state/contactGroups";

const VARSITY: ContactGroup = { id: 1, name: "Varsity", memberIds: ["a", "b"] };
const NOVICE: ContactGroup = { id: 2, name: "Novice", memberIds: ["c"] };

/** Mounts the hook with a controllable `enabled` and exposes its latest result. */
async function renderGroups(enabled: boolean) {
  const result = { current: undefined as unknown as UseContactGroupsResult };
  function Probe({ on }: { on: boolean }): null {
    result.current = useContactGroups(on);
    return null;
  }
  const mounted = await mount(<Probe on={enabled} />);
  return { result, setEnabled: (on: boolean) => mounted.rerender(<Probe on={on} />), unmount: mounted.unmount };
}

/** A pending groups load the test resolves when it chooses. */
function deferredLoad() {
  let resolve!: (value: ContactGroup[] | null) => void;
  m.fetchContactGroups.mockReturnValueOnce(new Promise<ContactGroup[] | null>((r) => (resolve = r)));
  return (value: ContactGroup[] | null) => act(async () => resolve(value));
}

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.fetchContactGroups.mockResolvedValue([VARSITY]);
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("useContactGroups", () => {
  it("doesn't load while signed out", async () => {
    const hook = await renderGroups(false);
    expect(hook.result.current).toMatchObject({ groups: [], loading: false, loaded: false });
    await hook.result.current.refresh();
    expect(m.fetchContactGroups).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("loads the groups once signed in", async () => {
    const hook = await renderGroups(true);
    await settle();
    expect(hook.result.current).toMatchObject({ groups: [VARSITY], loading: false, loaded: true });
    await hook.unmount();
  });

  it("keeps the groups it has when a reload fails", async () => {
    const hook = await renderGroups(true);
    await settle();
    m.fetchContactGroups.mockResolvedValueOnce(null);
    await act(() => hook.result.current.refresh());
    expect(hook.result.current).toMatchObject({ groups: [VARSITY], loading: false, loaded: true });
    await hook.unmount();
  });

  it("reports a first load that failed until one succeeds, and forgets it on sign-out", async () => {
    m.fetchContactGroups.mockResolvedValueOnce(null);
    const hook = await renderGroups(true);
    await settle();
    expect(hook.result.current).toMatchObject({ groups: [], loaded: true, failed: true });
    await hook.setEnabled(false);
    expect(hook.result.current.failed).toBe(false);
    await hook.setEnabled(true);
    await settle();
    expect(hook.result.current).toMatchObject({ groups: [VARSITY], failed: false });
    await hook.unmount();
  });

  it("refetches every mounted copy after a write", async () => {
    const first = await renderGroups(true);
    const second = await renderGroups(true);
    await settle();
    m.fetchContactGroups.mockResolvedValue([VARSITY, NOVICE]);
    m.createContactGroup.mockResolvedValueOnce(NOVICE);

    let created: ContactGroup | null = null;
    await act(async () => {
      created = await first.result.current.create({ name: "Novice", memberIds: ["c"] });
    });
    await settle();

    expect(created).toEqual(NOVICE);
    expect(m.createContactGroup).toHaveBeenCalledWith({ name: "Novice", memberIds: ["c"] });
    expect(first.result.current.groups).toEqual([VARSITY, NOVICE]);
    expect(second.result.current.groups).toEqual([VARSITY, NOVICE]);
    await first.unmount();
    await second.unmount();
  });

  it("passes update and remove through and refetches after each", async () => {
    const hook = await renderGroups(true);
    await settle();
    m.updateContactGroup.mockResolvedValueOnce({ ...VARSITY, name: "Varsity A" });
    m.deleteContactGroup.mockResolvedValueOnce(undefined);
    const loadsBefore = m.fetchContactGroups.mock.calls.length;

    await act(async () => {
      await hook.result.current.update({ id: 1, name: "Varsity A" });
      await hook.result.current.remove(1);
    });
    await settle();

    expect(m.updateContactGroup).toHaveBeenCalledWith({ id: 1, name: "Varsity A" });
    expect(m.deleteContactGroup).toHaveBeenCalledWith(1);
    expect(m.fetchContactGroups.mock.calls.length).toBe(loadsBefore + 2);
    await hook.unmount();
  });

  it("rethrows a failed write without refetching", async () => {
    const hook = await renderGroups(true);
    await settle();
    m.deleteContactGroup.mockRejectedValueOnce(new Error("Could not delete that group."));
    const loadsBefore = m.fetchContactGroups.mock.calls.length;

    await expect(hook.result.current.remove(1)).rejects.toThrow("Could not delete that group.");
    expect(m.fetchContactGroups.mock.calls.length).toBe(loadsBefore);
    await hook.unmount();
  });

  it("clears the list on sign-out and stops listening for changes", async () => {
    const hook = await renderGroups(true);
    await settle();
    await hook.setEnabled(false);
    expect(hook.result.current).toMatchObject({ groups: [], loading: false, loaded: false });

    const loadsBefore = m.fetchContactGroups.mock.calls.length;
    await act(async () => window.dispatchEvent(new Event(CONTACT_GROUPS_CHANGED_EVENT)));
    expect(m.fetchContactGroups.mock.calls.length).toBe(loadsBefore);
    await hook.unmount();
  });

  it("drops a load that answers after sign-out", async () => {
    const finishLoad = deferredLoad();
    const hook = await renderGroups(true);
    expect(hook.result.current.loading).toBe(true);

    await hook.setEnabled(false);
    await finishLoad([VARSITY]);

    expect(hook.result.current).toMatchObject({ groups: [], loading: false, loaded: false });
    await hook.unmount();
  });

  it("keeps the newest load when an older one answers last", async () => {
    const finishFirst = deferredLoad();
    const hook = await renderGroups(true);
    const finishSecond = deferredLoad();
    await act(async () => window.dispatchEvent(new Event(CONTACT_GROUPS_CHANGED_EVENT)));

    await finishSecond([VARSITY, NOVICE]);
    expect(hook.result.current).toMatchObject({ groups: [VARSITY, NOVICE], loading: false, loaded: true });

    await finishFirst([VARSITY]);
    expect(hook.result.current.groups).toEqual([VARSITY, NOVICE]);
    await hook.unmount();
  });
});
