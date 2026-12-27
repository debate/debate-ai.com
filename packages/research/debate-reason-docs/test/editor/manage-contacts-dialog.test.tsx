/** @vitest-environment jsdom */
/**
 * @fileoverview The "Manage contacts" modal: answering requests, removing
 * contacts, creating, editing and deleting groups, and how failures surface.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  AddContactSearch: () => <div data-add-contact-search />,
  ContactAvatar: ({ user }: { user: { name: string } }) => <span data-avatar>{user.name.charAt(0)}</span>,
  sortContacts: (rows: Array<{ user: { name: string } }>) => [...rows].sort((a, b) => a.user.name.localeCompare(b.user.name)),
}));

import { ManageContactsDialog } from "../../src/editor/ManageContactsDialog";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mount, toggle } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
});
afterEach(cleanup);

const person = (id: string, name: string, email = `${id}@x.org`) => ({ id: `c-${id}`, online: false, user: { id, name, email } });

function makeContacts(overrides: Record<string, unknown> = {}) {
  return {
    contacts: [person("u2", "Zed"), person("u1", "Ann"), person("u3", "", "nameless@x.org")],
    incoming: [] as Array<{ id: string; user: { name: string; email: string } }>,
    outgoing: [] as unknown[],
    organization: null as null | { name: string },
    loaded: true,
    request: vi.fn(),
    accept: vi.fn(async () => {}),
    decline: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    ...overrides,
  };
}

function makeGroups(overrides: Record<string, unknown> = {}) {
  return {
    groups: [] as Array<{ id: number; name: string; memberIds: string[] }>,
    loaded: true,
    create: vi.fn(async () => {}),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    ...overrides,
  };
}

function open(contacts = makeContacts(), groups = makeGroups(), props: Record<string, unknown> = {}) {
  const onOpenChange = vi.fn();
  mount(<ManageContactsDialog open onOpenChange={onOpenChange} contacts={contacts as never} groups={groups as never} {...props} />);
  return { contacts, groups, onOpenChange };
}

describe("contacts tab", () => {
  it("lists contacts alphabetically, falling back to the email, and removes one", async () => {
    const { contacts } = open();
    const names = [...document.querySelectorAll("section[aria-label='Your contacts'] .truncate")].map((el) => el.textContent);
    expect(names).toEqual(["nameless@x.org", "Ann", "Zed"]);

    click(document.querySelector<HTMLButtonElement>("button[aria-label='Remove Ann']")!);
    await flush();
    expect(contacts.remove).toHaveBeenCalledWith("c-u1");
    expect(toast.success).toHaveBeenCalledWith("Contact removed.");
  });

  it("answers incoming requests", async () => {
    const contacts = makeContacts({
      incoming: [{ id: "r1", user: { name: "Bea", email: "bea@x.org" } }, { id: "r2", user: { name: "", email: "anon@x.org" } }],
    });
    open(contacts);
    expect(bodyText()).toContain("Requests for you");
    expect(bodyText()).toContain("anon@x.org");
    click(button("Accept"));
    await flush();
    expect(contacts.accept).toHaveBeenCalledWith("r1");
    expect(toast.success).toHaveBeenCalledWith("Contact added.");
    click(button("Decline"));
    await flush();
    expect(contacts.decline).toHaveBeenCalledWith("r1");
  });

  it("reports a failed action with the error message, or a generic one", async () => {
    const contacts = makeContacts({
      incoming: [{ id: "r1", user: { name: "Bea", email: "bea@x.org" } }],
      accept: vi.fn().mockRejectedValueOnce(new Error("Already added")).mockRejectedValueOnce("boom"),
    });
    open(contacts);
    click(button("Accept"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Already added");
    click(button("Accept"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Something went wrong.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows empty and loading states and the pending-request note", () => {
    open(makeContacts({ contacts: [], loaded: false, outgoing: [{}] }));
    expect(bodyText()).toContain("Loading contacts…");
    expect(bodyText()).toContain("1 request waiting to be accepted.");
    cleanup();
    open(makeContacts({ contacts: [], outgoing: [{}, {}] }));
    expect(bodyText()).toContain("No contacts yet — search above to send a request.");
    expect(bodyText()).toContain("2 requests waiting to be accepted.");
  });

  it("names an organization's roster and offers no removal", () => {
    open(makeContacts({ organization: { name: "Westwood HS" } }));
    expect(bodyText()).toContain("Members of Westwood HS");
    expect(document.querySelector("button[aria-label^='Remove']")).toBeNull();
  });
});

describe("groups tab", () => {
  const groupsTab = () => click(document.querySelector<HTMLElement>("[role=tab]:nth-child(2)")!);

  it("starts on the Groups tab when asked, with a count in its label", () => {
    open(makeContacts(), makeGroups({ groups: [{ id: 1, name: "Varsity", memberIds: ["u1", "gone"] }] }), { initialTab: "groups" });
    expect(document.querySelector("[role=tab][aria-selected=true]")!.textContent).toBe("Groups (1)");
    expect(bodyText()).toContain("Varsity");
    expect(bodyText()).toContain("1 contact");
  });

  it("shows loading and empty messages", () => {
    open(makeContacts(), makeGroups({ loaded: false }));
    groupsTab();
    expect(bodyText()).toContain("Loading groups…");
    cleanup();
    open();
    groupsTab();
    expect(bodyText()).toContain("No groups yet.");
  });

  it("offers Try again when the groups or contacts couldn't load", () => {
    const refresh = vi.fn(async () => {});
    open(makeContacts(), makeGroups({ failed: true, refresh }));
    groupsTab();
    expect(bodyText()).toContain("Couldn't load your groups.");
    expect(bodyText()).not.toContain("No groups yet.");
    click(button("Try again"));
    expect(refresh).toHaveBeenCalledTimes(1);
    cleanup();

    open(makeContacts({ contacts: [], failed: true }));
    expect(bodyText()).toContain("Couldn't load your contacts.");
    expect(bodyText()).not.toContain("No contacts yet");
  });

  it("doesn't let a group be edited while its contacts are unknown, which would save it empty", () => {
    const groups = makeGroups({ groups: [{ id: 1, name: "Varsity", memberIds: ["u1"] }] });
    const edit = () => document.querySelector<HTMLButtonElement>("button[aria-label='Edit Varsity']")!;
    open(makeContacts({ contacts: [], failed: true }), groups);
    groupsTab();
    expect(edit().disabled).toBe(true);
    expect(bodyText()).not.toContain("0 contacts");
    cleanup();
    open(makeContacts(), groups);
    groupsTab();
    expect(edit().disabled).toBe(false);
  });

  it("creates a group from the checked contacts and closes the editor", async () => {
    const { groups } = open();
    groupsTab();
    click(button("New group"));
    const save = button("Create group");
    expect(save.disabled).toBe(true);
    change(document.querySelector("input[aria-label='Group name']")!, "Squad");
    toggle(document.querySelector<HTMLInputElement>("input[aria-label='Include Ann']")!);
    toggle(document.querySelector<HTMLInputElement>("input[aria-label='Include Zed']")!);
    toggle(document.querySelector<HTMLInputElement>("input[aria-label='Include Zed']")!);
    click(button("Create group"));
    await flush();
    expect(groups.create).toHaveBeenCalledWith({ name: "Squad", memberIds: ["u1"] });
    expect(toast.success).toHaveBeenCalledWith("Group created.");
    expect(document.querySelector("input[aria-label='Group name']")).toBeNull();
  });

  it("keeps the editor open when saving fails", async () => {
    const groups = makeGroups({ create: vi.fn().mockRejectedValue(new Error("Name taken")) });
    open(makeContacts(), groups);
    groupsTab();
    click(button("New group"));
    change(document.querySelector("input[aria-label='Group name']")!, "Squad");
    click(button("Create group"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Name taken");
    expect(document.querySelector("input[aria-label='Group name']")).not.toBeNull();
    click(button("Cancel"));
    expect(document.querySelector("input[aria-label='Group name']")).toBeNull();
  });

  it("explains that a group needs contacts first", () => {
    open(makeContacts({ contacts: [] }));
    groupsTab();
    click(button("New group"));
    expect(bodyText()).toContain("Add contacts on the Contacts tab first");
  });

  it("edits a group, dropping members who are no longer contacts, and deletes one", async () => {
    const groups = makeGroups({ groups: [{ id: 4, name: "Lab", memberIds: ["u2", "gone"] }] });
    open(makeContacts(), groups);
    groupsTab();
    click(document.querySelector<HTMLButtonElement>("button[aria-label='Edit Lab']")!);
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Include Zed']")!.checked).toBe(true);
    change(document.querySelector("input[aria-label='Group name']")!, "Lab 2");
    click(button("Save"));
    await flush();
    expect(groups.update).toHaveBeenCalledWith({ id: 4, name: "Lab 2", memberIds: ["u2"] });
    expect(toast.success).toHaveBeenCalledWith("Group saved.");

    click(document.querySelector<HTMLButtonElement>("button[aria-label='Delete Lab']")!);
    await flush();
    expect(groups.remove).toHaveBeenCalledWith(4);
    expect(toast.success).toHaveBeenCalledWith("Group deleted.");
  });
});

describe("dialog chrome", () => {
  it("switches tabs and closes from Done", () => {
    const { onOpenChange } = open();
    expect(document.querySelector("[role=tab][aria-selected=true]")!.textContent).toBe("Contacts");
    click(button("Done"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
