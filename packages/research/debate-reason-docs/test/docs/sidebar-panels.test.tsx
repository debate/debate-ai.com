/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  pathname: "/research/cards",
  search: new URLSearchParams(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
}));

const docsState = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("../../src/docs/ReasonDocsProvider", () => ({
  useReasonDocs: () => docsState.value,
}));

const session = vi.hoisted(() => ({ value: { isAuthenticated: true, user: { name: "Ada" } } as Record<string, unknown> }));
vi.mock("../../src/session", () => ({ useReasonSession: () => session.value }));

const team = vi.hoisted(() => ({
  contacts: [] as unknown[],
  groups: [] as unknown[],
  contactsApi: {
    request: vi.fn(),
    accept: vi.fn(),
    decline: vi.fn(),
    remove: vi.fn(),
  },
  groupsApi: {
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  share: vi.fn(),
  onOpen: undefined as undefined | ((share: unknown) => void),
  fetchCardShares: vi.fn(),
  markCardShareOpened: vi.fn(),
}));
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  AddContactSearch: () => <div data-add-contact-search />,
  ContactAvatar: ({ user }: { user: { name: string } }) => <span data-avatar>{user.name.charAt(0)}</span>,
  fetchCardShares: team.fetchCardShares,
  markCardShareOpened: team.markCardShareOpened,
  sortContacts: (rows: Array<{ online: boolean; user: { name: string } }>) =>
    [...rows].sort((a, b) => Number(b.online) - Number(a.online) || a.user.name.localeCompare(b.user.name)),
  useContacts: () => ({
    contacts: team.contacts,
    incoming: [],
    outgoing: [],
    organization: null,
    loaded: true,
    ...team.contactsApi,
  }),
  useContactGroups: () => ({ groups: team.groups, loaded: true, ...team.groupsApi }),
  useCardShares: (_enabled: boolean, options: { onOpen?: (share: unknown) => void }) => {
    team.onOpen = options.onOpen;
    return { share: team.share };
  },
}));

const bridge = vi.hoisted(() => ({
  collabSeamsReady: vi.fn(() => true),
  collabAvailable: vi.fn(() => true),
  activeCollabShare: vi.fn(() => null as null | { shareCode: string; guestPass: string }),
  startCollabSession: vi.fn(async () => ({ shareCode: "cmshare1", guestPass: "pass1" }) as null | { shareCode: string; guestPass: string }),
  joinCollabShare: vi.fn(async () => true),
  seedCollabDisplayName: vi.fn(),
}));
vi.mock("@debate-ai/editor/collab-bridge", () => bridge);

const toast = vi.hoisted(() => ({
  loading: vi.fn(() => "toast-id"),
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

// The File manager dialog lazy-loads SVAR; a stand-in keeps these tests about the sidebar.
vi.mock("../../src/docs/file-manager/FileManagerView", () => ({
  default: () => <div data-testid="file-manager-view" />,
}));

import { ReasonDocsSidebarPanels } from "../../src/docs/ReasonDocsSidebarPanels";
import { FileTree } from "../../src/docs/file-manager/FileTree";
import { TopicStarterTree, type TopicStarterItem } from "../../src/docs/topic-starters/TopicStarterTree";
import { SharedCardOpener, ShareWithContacts } from "../../src/editor/ShareWithContacts";
import type { ReasonDocument } from "../../src/docs/types";
import {
  allByText,
  bodyText,
  button,
  change,
  cleanup,
  click,
  flush,
  installDomShims,
  keyDown,
  mount,
} from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  localStorage.clear();
  nav.pathname = "/research/cards";
  nav.search = new URLSearchParams();
  session.value = { isAuthenticated: true, user: { name: "Ada" } };
  team.contacts = [];
  team.groups = [];
});
afterEach(() => {
  cleanup();
  delete (window as { __TAURI__?: unknown }).__TAURI__;
  vi.clearAllMocks();
  bridge.collabSeamsReady.mockImplementation(() => true);
  bridge.collabAvailable.mockImplementation(() => true);
  bridge.activeCollabShare.mockImplementation(() => null);
  bridge.startCollabSession.mockImplementation(async () => ({ shareCode: "cmshare1", guestPass: "pass1" }));
  bridge.joinCollabShare.mockImplementation(async () => true);
});

function doc(overrides: Partial<ReasonDocument>): ReasonDocument {
  return { id: 1, title: "Doc", content: "", format: "html", parentId: null, isFolder: false, updatedAt: 0, ...overrides } as ReasonDocument;
}

const DOCS = [
  doc({ id: 1, title: "Case.docx" }),
  doc({ id: 2, title: "Folder", isFolder: true }),
  doc({ id: 3, title: "Child", parentId: 2 }),
  doc({ id: 4, title: "Sub", parentId: 2, isFolder: true }),
];

const TOPICS: TopicStarterItem[] = [
  { id: 10, title: "Energy", content: "", parentId: null, isFolder: true, tags: "[]" },
  { id: 11, title: "Solar Aff", content: "x", parentId: 10, isFolder: false, tags: '["aff"]' },
  { id: 12, title: "Nuclear Neg", content: "y", parentId: 10, isFolder: false, tags: "not json" },
];

function makeDocs(overrides: Record<string, unknown> = {}) {
  return {
    documents: DOCS,
    topicItems: TOPICS,
    openTabs: [1, 3],
    activeId: 1,
    loading: false,
    filesLoading: false,
    importing: false,
    ensureLoaded: vi.fn(),
    openDocument: vi.fn(),
    selectTab: vi.fn(),
    closeTab: vi.fn(),
    createDocument: vi.fn(async () => true),
    deleteDocument: vi.fn(async () => {}),
    moveDocument: vi.fn(async () => {}),
    saveRefusal: null,
    dismissSaveRefusal: vi.fn(),
    unsavedCopies: [],
    downloadUnsavedCopies: vi.fn(async () => ({ ok: true })),
    updateTitle: vi.fn(),
    selectTopicDocument: vi.fn(),
    importFiles: vi.fn(async () => ({ created: [], failures: [] })),
    downloadDocument: vi.fn(async () => ({ ok: true })),
    downloadTopicDocument: vi.fn(async () => ({ ok: true })),
    copyTopicToDocuments: vi.fn(async () => ({ ok: true, created: [doc({ id: 60, title: "Solar Aff", parentId: null })] })),
    duplicateDocument: vi.fn(async () => ({ ok: true, created: [] })),
    publishToTopics: vi.fn(async () => ({ ok: true, pending: false, title: "Case.docx" })),
    moveTopicStarter: vi.fn(async () => ({ ok: true, pending: true })),
    renameTopicStarter: vi.fn(async () => ({ ok: true, pending: false })),
    deleteTopicStarter: vi.fn(async () => ({ ok: true, pending: true })),
    createTopicFolder: vi.fn(async () => ({ ok: true, pending: true })),
    proposeTopicChange: vi.fn(async () => ({ ok: true, pending: true })),
    organizeTopicStarters: vi.fn(async () => ({ ok: true, change: { kind: "reorganize", assignments: [{ itemId: 11, side: "aff", type: "case" }] }, summary: "Organize 1 file by argument (Aff/Case 1)", moves: 1 })),
    ...overrides,
  };
}

/** Opens a Radix dropdown from its trigger the way a keyboard user would. */
function openMenu(trigger: Element) {
  keyDown(trigger, "Enter");
}

function menuItem(text: string) {
  const item = allByText(text, "[role=menuitem]")[0];
  if (!item) throw new Error(`No menu item ${text}`);
  return item;
}

function rowOf(title: string) {
  return allByText(title, "div.group").at(-1)!.querySelector<HTMLElement>("div") ?? allByText(title, "div.group").at(-1)!;
}

function dropEvent(type: string, data: { files?: File[]; id?: number; topicId?: number }) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      files: data.files ?? [],
      getData: (key: string) =>
        key === "text/reason-document-id" && data.id
          ? String(data.id)
          : key === "text/topic-starter-id" && data.topicId
            ? String(data.topicId)
            : "",
      setData: vi.fn(),
    },
  });
  return event;
}

/** Right-clicks `el` — the row's context menu. */
function rightClick(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
}

describe("FileTree", () => {
  const handlers = () => ({
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onMove: vi.fn(),
    onUpload: vi.fn(),
    onDownload: vi.fn(),
  });

  it("selects files and toggles folders, with no format badge on any row", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={1} {...h} />);
    expect(bodyText()).toContain("Child");
    // Every file is a Debate Editor file however it arrived — no DOCX/CMIR label.
    expect(bodyText()).not.toContain("DOCX");
    expect(bodyText()).not.toContain("CMIR");

    click(byTitle("Case.docx"));
    expect(h.onSelect).toHaveBeenCalledWith(1);

    click(byTitle("Folder"));
    expect(bodyText()).not.toContain("Child");
    click(byTitle("Folder").querySelector("button")!);
    expect(bodyText()).toContain("Child");
  });

  it("renames on double-click, committing with Enter and cancelling with Escape", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    act(() => {
      byTitle("Child").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    const input = document.querySelector<HTMLInputElement>("input")!;
    expect(input.value).toBe("Child");
    change(input, "Renamed child");
    keyDown(input, "Enter");
    expect(h.onRename).toHaveBeenCalledWith(3, "Renamed child");

    act(() => {
      byTitle("Child").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    keyDown(document.querySelector("input")!, "Escape");
    expect(document.querySelector("input")).toBeNull();
  });

  it("offers per-row menu actions", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    const folderMenu = byTitle("Folder").querySelectorAll("button")[1];
    openMenu(folderMenu);
    click(menuItem("New File"));
    expect(h.onAdd).toHaveBeenCalledWith(2, false);

    openMenu(byTitle("Folder").querySelectorAll("button")[1]);
    click(menuItem("New Folder"));
    expect(h.onAdd).toHaveBeenCalledWith(2, true);

    openMenu(byTitle("Case.docx").querySelector("button")!);
    click(menuItem("Download as .docx"));
    expect(h.onDownload).toHaveBeenCalledWith(1);

    openMenu(byTitle("Case.docx").querySelector("button")!);
    click(menuItem("Delete"));
    expect(h.onDelete).not.toHaveBeenCalled();
    expect(bodyText()).toContain("Delete “Case.docx”?");
    click(button("Cancel"));
    expect(h.onDelete).not.toHaveBeenCalled();
    openMenu(byTitle("Case.docx").querySelector("button")!);
    click(menuItem("Delete"));
    click(button("Delete"));
    expect(h.onDelete).toHaveBeenCalledWith(1);

    openMenu(byTitle("Folder").querySelectorAll("button")[1]);
    click(menuItem("Delete"));
    expect(bodyText()).toContain("Delete “Folder” and everything in it?");
    click(button("Cancel"));
    expect(h.onDelete).toHaveBeenCalledTimes(1);

    openMenu(byTitle("Case.docx").querySelector("button")!);
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>("input")!;
    change(input, "   ");
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(h.onRename).not.toHaveBeenCalled();
  });

  it("re-files dragged rows and imports dropped files", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    const folder = byTitle("Folder");

    act(() => {
      folder.dispatchEvent(dropEvent("dragover", {}));
    });
    act(() => {
      folder.dispatchEvent(dropEvent("drop", { id: 1 }));
    });
    expect(h.onMove).toHaveBeenCalledWith(1, 2);

    // A folder cannot go into its own subtree, and a row already there is left alone.
    act(() => {
      byTitle("Sub").dispatchEvent(dropEvent("drop", { id: 2 }));
    });
    act(() => {
      folder.dispatchEvent(dropEvent("drop", { id: 3 }));
    });
    expect(h.onMove).toHaveBeenCalledTimes(1);

    const file = new File(["x"], "drop.docx");
    act(() => {
      byTitle("Child").dispatchEvent(dropEvent("drop", { files: [file] }));
    });
    expect(h.onUpload).toHaveBeenCalledWith([file], 2);

    const root = document.querySelector<HTMLElement>(".overflow-auto")!;
    act(() => {
      root.dispatchEvent(dropEvent("dragover", {}));
    });
    act(() => {
      root.dispatchEvent(dropEvent("drop", { id: 3 }));
    });
    expect(h.onMove).toHaveBeenLastCalledWith(3, null);
  });

  it("opens the row's menu on right-click, with open, edit, share, duplicate, move and publish", () => {
    const h = { ...handlers(), onDuplicate: vi.fn(), onShare: vi.fn(), onPublish: vi.fn() };
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);

    rightClick(byTitle("Child"));
    click(menuItem("Edit"));
    expect(h.onSelect).toHaveBeenCalledWith(3);

    rightClick(byTitle("Child"));
    click(menuItem("Open"));
    expect(h.onSelect).toHaveBeenCalledTimes(2);

    rightClick(byTitle("Child"));
    click(menuItem("Share…"));
    expect(h.onShare).toHaveBeenCalledWith(3);

    rightClick(byTitle("Child"));
    click(menuItem("Duplicate"));
    expect(h.onDuplicate).toHaveBeenCalledWith(3);

    rightClick(byTitle("Child"));
    click(menuItem("Add to Topic Starters"));
    expect(h.onPublish).toHaveBeenCalledWith(3);

    // Folders get New File / New Folder instead of open, edit and share.
    rightClick(byTitle("Folder"));
    expect(allByText("Share…", "[role=menuitem]")).toHaveLength(0);
    click(menuItem("New File"));
    expect(h.onAdd).toHaveBeenCalledWith(2, false);
  });

  it("moves a row to any folder, or the top level, from the menu", () => {
    const h = handlers();
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    rightClick(byTitle("Child"));
    // A Radix sub-menu opens from its trigger with the arrow key.
    keyDown(menuItem("Move to"), "ArrowRight");
    // Where the row already is can't be picked.
    expect(menuItem("Folder").getAttribute("aria-disabled")).toBe("true");
    click(menuItem("Folder / Sub"));
    expect(h.onMove).toHaveBeenCalledWith(3, 4);

    rightClick(byTitle("Folder"));
    keyDown(menuItem("Move to"), "ArrowRight");
    // A folder can't go into its own subtree.
    expect(menuItem("Folder / Sub").getAttribute("aria-disabled")).toBe("true");
    rightClick(byTitle("Child"));
    keyDown(menuItem("Move to"), "ArrowRight");
    click(menuItem("Top level"));
    expect(h.onMove).toHaveBeenLastCalledWith(3, null);
  });

  it("copies a topic starter dropped on the tree into the folder it lands on", () => {
    const h = { ...handlers(), onImportTopic: vi.fn() };
    mount(<FileTree documents={DOCS} activeId={null} {...h} />);
    act(() => {
      byTitle("Folder").dispatchEvent(dropEvent("drop", { topicId: 11 }));
    });
    expect(h.onImportTopic).toHaveBeenCalledWith(11, 2);
    act(() => {
      document.querySelector("[data-testid=file-tree]")!.dispatchEvent(dropEvent("drop", { topicId: 12 }));
    });
    expect(h.onImportTopic).toHaveBeenLastCalledWith(12, null);
    expect(h.onMove).not.toHaveBeenCalled();
  });

  it("sorts by the chosen order and keeps rows whose folder is gone", () => {
    const rows = [
      doc({ id: 1, title: "Alpha", updatedAt: 1 }),
      doc({ id: 2, title: "Beta", updatedAt: 3 }),
      doc({ id: 3, title: "Stray", parentId: 99, updatedAt: 2 }),
    ];
    const h = handlers();
    mount(<FileTree documents={rows} activeId={null} sort="updated" {...h} />);
    const titles = () => [...document.querySelectorAll("span.flex-1")].map((el) => el.textContent);
    expect(titles()).toEqual(["Beta", "Stray", "Alpha"]);
    cleanup();
    mount(<FileTree documents={rows} activeId={null} sort="name-desc" {...h} />);
    expect(titles()).toEqual(["Stray", "Beta", "Alpha"]);
  });

  it("opens folders that arrive after it mounts", () => {
    const h = handlers();
    const { rerender } = mount(<FileTree documents={[]} activeId={null} {...h} />);
    rerender(<FileTree documents={DOCS} activeId={null} {...h} />);
    expect(bodyText()).toContain("Child");
  });

  function byTitle(title: string): HTMLElement {
    const span = [...document.querySelectorAll("span.flex-1")].find((s) => s.textContent === title);
    if (!span) throw new Error(`No row ${title}`);
    return span.parentElement as HTMLElement;
  }
});

describe("TopicStarterTree", () => {
  it("expands folders, selects files, filters by title and tag, and downloads", () => {
    const onSelect = vi.fn();
    const onDownload = vi.fn();
    mount(<TopicStarterTree items={TOPICS} onSelect={onSelect} onDownload={onDownload} />);
    expect(bodyText()).toContain("Solar Aff");

    click(button("Solar Aff"));
    expect(onSelect).toHaveBeenCalledWith(TOPICS[1]);

    click(button("Energy"));
    expect(bodyText()).not.toContain("Solar Aff");
    click(button("Energy"));

    change(document.querySelector("input")!, "nuclear");
    expect(bodyText()).toContain("Nuclear Neg");
    expect(bodyText()).not.toContain("Solar Aff");
    // By tag, too, though tags are no longer drawn on the row.
    change(document.querySelector("input")!, "aff");
    expect(bodyText()).toContain("Solar Aff");
    expect(bodyText()).not.toContain("Nuclear Neg");
    change(document.querySelector("input")!, "zzz");
    expect(bodyText()).not.toContain("Energy");
    // A word that only appears in a row's JSON (its keys) matches nothing.
    change(document.querySelector("input")!, "isfolder");
    expect(bodyText()).not.toContain("Energy");
    change(document.querySelector("input")!, "");

    const solarRow = button("Solar Aff").parentElement!;
    openMenu(solarRow.querySelectorAll("button")[1]);
    click(menuItem("Download as .docx"));
    expect(onDownload).toHaveBeenCalledWith(TOPICS[1]);
  });

  it("draws no format badge, and shows rows whose folder the capped catalogue left out", () => {
    const items: TopicStarterItem[] = [
      ...TOPICS,
      { id: 13, title: "Orphan Neg", content: "z", parentId: 404, isFolder: false, tags: '["cmir","public"]' },
    ];
    mount(<TopicStarterTree items={items} onSelect={() => {}} />);
    expect(bodyText()).toContain("Orphan Neg");
    expect(bodyText()).not.toContain("cmir");
  });

  it("offers save, edit-a-copy and copy-link on right-click, and takes files dropped from Files", () => {
    const h = { onSelect: vi.fn(), onSaveCopy: vi.fn(), onEditCopy: vi.fn(), onCopyLink: vi.fn(), onPublish: vi.fn() };
    mount(<TopicStarterTree items={TOPICS} {...h} />);
    const solar = button("Solar Aff").parentElement!;
    rightClick(solar);
    click(menuItem("Edit a copy"));
    expect(h.onEditCopy).toHaveBeenCalledWith(TOPICS[1]);
    rightClick(solar);
    click(menuItem("Save to my files"));
    expect(h.onSaveCopy).toHaveBeenCalledWith(TOPICS[1]);
    rightClick(solar);
    click(menuItem("Copy link"));
    expect(h.onCopyLink).toHaveBeenCalledWith(TOPICS[1]);
    rightClick(solar);
    click(menuItem("Open"));
    expect(h.onSelect).toHaveBeenCalledWith(TOPICS[1]);

    // A folder can be saved whole, but has nothing to open.
    rightClick(button("Energy").parentElement!);
    expect(allByText("Open", "[role=menuitem]")).toHaveLength(0);
    click(menuItem("Save to my files"));
    expect(h.onSaveCopy).toHaveBeenLastCalledWith(TOPICS[0]);

    // A drag carries the row out, and a file from Files dropped in is published.
    const setData = vi.fn();
    const start = new Event("dragstart", { bubbles: true });
    Object.defineProperty(start, "dataTransfer", { value: { setData } });
    act(() => {
      solar.dispatchEvent(start);
    });
    expect(setData).toHaveBeenCalledWith("text/topic-starter-id", "11");
    act(() => {
      button("Energy").parentElement!.dispatchEvent(dropEvent("drop", { id: 1 }));
    });
    expect(h.onPublish).toHaveBeenCalledWith(1, 10);
  });

  it("renames, deletes, adds folders and moves rows by drag when the host allows edits", () => {
    const items: TopicStarterItem[] = [...TOPICS, { id: 14, title: "Neg", content: "", parentId: null, isFolder: true, tags: "[]" }];
    const h = { onSelect: vi.fn(), onMove: vi.fn(), onRename: vi.fn(), onDelete: vi.fn(), onCreateFolder: vi.fn() };
    mount(<TopicStarterTree items={items} {...h} />);

    rightClick(button("Solar Aff").parentElement!);
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Rename Solar Aff']")!;
    expect(input.value).toBe("Solar Aff");
    change(input, "Solar 1AC");
    keyDown(input, "Enter");
    expect(h.onRename).toHaveBeenCalledWith(11, "Solar 1AC");

    rightClick(button("Nuclear Neg").parentElement!);
    click(menuItem("Delete"));
    expect(h.onDelete).toHaveBeenCalledWith(12);

    rightClick(button("Energy").parentElement!);
    click(menuItem("New folder"));
    expect(h.onCreateFolder).toHaveBeenCalledWith(10);

    // A topic row dropped on another folder moves there; onto its own folder
    // (where it already is) or a folder into itself, nothing happens.
    act(() => {
      button("Neg").parentElement!.dispatchEvent(dropEvent("drop", { topicId: 12 }));
    });
    expect(h.onMove).toHaveBeenCalledWith(12, 14);
    act(() => {
      button("Energy").parentElement!.dispatchEvent(dropEvent("drop", { topicId: 11 }));
      button("Energy").parentElement!.dispatchEvent(dropEvent("drop", { topicId: 10 }));
    });
    expect(h.onMove).toHaveBeenCalledTimes(1);
  });

  it("offers no edit actions when the host passes none", () => {
    mount(<TopicStarterTree items={TOPICS} onSelect={() => {}} onSaveCopy={() => {}} />);
    rightClick(button("Solar Aff").parentElement!);
    expect(allByText("Rename", "[role=menuitem]")).toHaveLength(0);
    expect(allByText("Delete", "[role=menuitem]")).toHaveLength(0);
  });

  it("shows the empty catalogue", () => {
    mount(<TopicStarterTree items={[]} onSelect={() => {}} />);
    expect(bodyText()).toContain("No public topic starters yet.");
  });
});

describe("ReasonDocsSidebarPanels", () => {
  it("loads on mount and shows Topic Starters above My Personal Documents, with no Open Tabs", () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels fill />);
    expect(docs.ensureLoaded).toHaveBeenCalled();
    const text = bodyText();
    expect(text).not.toContain("Open Tabs");
    expect(text.indexOf("Topic Starters")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Topic Starters")).toBeLessThan(text.indexOf("My Personal Documents"));
    expect(text).toContain("Solar Aff");
    expect(text).toContain("Case.docx");
  });

  describe("local folders", () => {
    const entry = (name: string, extra: Record<string, unknown> = {}) => ({
      name,
      isDir: false,
      isSymlink: false,
      blocked: false,
      size: 5,
      modifiedMs: 7,
      ...extra,
    });

    /** The desktop app with one remembered folder holding a text file and a PDF. */
    function installDesktop() {
      const invoke = vi.fn(async (command: string, args?: Record<string, unknown>): Promise<unknown> => {
        if (command === "local_folders_list") return [{ id: "f1", name: "Cases", path: "/disk/Cases", available: true }];
        if (command === "local_folders_read_dir") return { entries: [entry("notes.txt"), entry("brief.pdf")], truncated: false };
        if (command === "local_folders_read_file") return new TextEncoder().encode("hello").buffer;
        void args;
        return undefined;
      });
      (window as { __TAURI__?: unknown }).__TAURI__ = { core: { invoke }, event: { listen: async () => () => {} } };
      return invoke;
    }

    it("is absent in a browser: no add button, no tree", async () => {
      docsState.value = makeDocs();
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();
      expect(document.querySelector("button[aria-label='Add local folder']")).toBeNull();
      expect(document.querySelector("[data-testid=local-folders]")).toBeNull();
      expect(bodyText()).not.toContain("On this computer");
    });

    it("adds a local-folder button and a tree under the files in the desktop app", async () => {
      const invoke = installDesktop();
      docsState.value = makeDocs();
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();
      expect(document.querySelector("button[aria-label='Add local folder']")).not.toBeNull();
      expect(bodyText()).toContain("On this computer");
      expect(bodyText()).toContain("Cases");
      expect(bodyText()).toContain("notes.txt");
      click(document.querySelector("button[aria-label='Add local folder']")!);
      expect(invoke).toHaveBeenCalledWith("local_folders_add", undefined);
    });

    it("opens a file the editor can import by importing a copy, and reopens that copy next time", async () => {
      installDesktop();
      const imported = doc({ id: 90, title: "notes.txt", parentId: 5 });
      const importToImportedFolder = vi.fn(async (_files: File[]) => ({ created: [imported], failures: [] as string[] }));
      const docs = makeDocs({ importToImportedFolder });
      docsState.value = docs;
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();

      click(allByText("notes.txt", "[data-local-row]").at(-1)!);
      await flush();
      expect(importToImportedFolder).toHaveBeenCalledTimes(1);
      const [[files]] = importToImportedFolder.mock.calls;
      expect(files[0]!.name).toBe("notes.txt");
      expect(await files[0]!.text()).toBe("hello");
      expect(nav.replace.mock.calls.length + nav.push.mock.calls.length).toBeGreaterThan(0);

      // The copy is now one of the reader's files, so the next click reopens it.
      docsState.value = { ...docs, documents: [...DOCS, imported] };
      cleanup();
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();
      click(allByText("notes.txt", "[data-local-row]").at(-1)!);
      await flush();
      expect(importToImportedFolder).toHaveBeenCalledTimes(1);
      expect(docs.openDocument).toHaveBeenCalledWith(90);
    });

    it("opens any other file in its default app, and reports a refusal", async () => {
      const invoke = installDesktop();
      docsState.value = makeDocs();
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();
      click(allByText("brief.pdf", "[data-local-row]").at(-1)!);
      await flush();
      expect(invoke).toHaveBeenCalledWith("local_folders_open_external", { id: "f1", path: "brief.pdf" });

      invoke.mockImplementation(async (command: string) => {
        if (command === "local_folders_open_external") throw "programs and scripts are not opened from here";
        return undefined;
      });
      click(allByText("brief.pdf", "[data-local-row]").at(-1)!);
      await flush();
      expect(toast.error).toHaveBeenCalledWith("Could not open brief.pdf: programs and scripts are not opened from here");
    });

    it("tells the user when a file cannot be imported", async () => {
      installDesktop();
      docsState.value = makeDocs({ importToImportedFolder: vi.fn(async () => ({ created: [], failures: ["notes.txt could not be uploaded."] })) });
      mount(<ReasonDocsSidebarPanels fill />);
      await flush();
      click(allByText("notes.txt", "[data-local-row]").at(-1)!);
      await flush();
      expect(toast.error).toHaveBeenCalledWith("notes.txt could not be uploaded.");
    });
  });

  it("puts an Evidence Library link above Topic Starters that opens the card search", () => {
    nav.pathname = "/reason-editor";
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    const text = bodyText();
    expect(text.indexOf("Evidence Library")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Evidence Library")).toBeLessThan(text.indexOf("Topic Starters"));
    const link = document.querySelector<HTMLAnchorElement>("a[href='/research/cards']")!;
    expect(link.getAttribute("aria-current")).toBeNull();
    click(link);
    expect(nav.push).toHaveBeenCalledWith("/research/cards");
  });

  it("marks the Evidence Library link current inside the Research Workspace", () => {
    nav.pathname = "/research/cards/library";
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("a[href='/research/cards']")!.getAttribute("aria-current")).toBe("page");
  });

  it("routes a picked file to the editor", () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const childRow = [...document.querySelectorAll("span.flex-1")].find((s) => s.textContent === "Child")!.parentElement!;
    click(childRow);
    expect(docs.openDocument).toHaveBeenCalledWith(3);
    expect(nav.push).toHaveBeenCalledWith("/reason-editor?doc=folder/child");
  });

  it("opens a picked file in place on the live round without leaving FIAT", () => {
    nav.pathname = "/debate/2015-ndt/northwestern-mv-michigan-ap";
    const docs = makeDocs();
    docsState.value = docs;
    const onOpenedInPlace = vi.fn();
    mount(<ReasonDocsSidebarPanels sections={["files"]} openInPlace onOpenedInPlace={onOpenedInPlace} />);
    const childRow = [...document.querySelectorAll("span.flex-1")].find((s) => s.textContent === "Child")!.parentElement!;
    click(childRow);
    expect(docs.openDocument).toHaveBeenCalledWith(3);
    expect(onOpenedInPlace).toHaveBeenCalledTimes(1);
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();

    click(document.querySelector("button[title='New document']")!);
    expect(docs.createDocument).toHaveBeenCalledWith(null, false);
    expect(onOpenedInPlace).toHaveBeenCalledTimes(2);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("opens a file on the editor route without a Next soft navigation", () => {
    nav.pathname = "/reason-editor";
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const childRow = [...document.querySelectorAll("span.flex-1")].find((s) => s.textContent === "Child")!.parentElement!;
    click(childRow);
    // Provider opens the file; ReasonDocsRouteSync renames the address bar.
    // Routing here remounts Debate Editor and races lean Topic Starter loads.
    expect(docs.openDocument).toHaveBeenCalledWith(3);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
    expect(document.querySelector("button[aria-label='Share with contacts']")).not.toBeNull();

    click(document.querySelector("button[title='New document']")!);
    expect(docs.createDocument).toHaveBeenCalledWith(null, false);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("opens a Topic Starter on a topic address without router.replace", () => {
    nav.pathname = "/vcx27/aff/aff-case/1ac-planless-ddi-2026-dkt";
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    click(button("Solar Aff"));
    expect(docs.selectTopicDocument).toHaveBeenCalledWith(TOPICS[1]);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("creates documents and folders from the header row", () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    click(document.querySelector("button[title='New document']")!);
    expect(docs.createDocument).toHaveBeenCalledWith(null, false);
    expect(nav.push).toHaveBeenCalledWith("/reason-editor");
    click(document.querySelector("button[title='New folder']")!);
    expect(docs.createDocument).toHaveBeenCalledWith(null, true);
    expect(docs.createDocument).toHaveBeenCalledTimes(2);
  });

  it("offers the host's account download in the files header while signed in", () => {
    docsState.value = makeDocs();
    const href = "/api/settings/saved-data?export=tool&collection=quickCards&kind=docs";
    session.value = { isAuthenticated: true, user: { name: "Ada" }, accountExportHref: href };
    mount(<ReasonDocsSidebarPanels />);
    const link = document.querySelector<HTMLAnchorElement>("a[data-tool-data-export]");
    expect(link?.getAttribute("href")).toBe(href);
    expect(link?.hasAttribute("download")).toBe(true);
    expect(link?.getAttribute("aria-label")).toBe("Download my saved documents");
  });

  it("shows no account download signed out, or when the host gives no link", () => {
    docsState.value = makeDocs();
    session.value = { isAuthenticated: false, user: null, accountExportHref: "/api/settings/saved-data?export=tool" };
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("a[data-tool-data-export]")).toBeNull();
    cleanup();
    session.value = { isAuthenticated: true, user: { name: "Ada" } };
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("a[data-tool-data-export]")).toBeNull();
  });

  it("collapses each section on its own and remembers it", () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    click(button("Topic Starters"));
    expect(button("Topic Starters").getAttribute("aria-expanded")).toBe("false");
    expect(localStorage.getItem("reason-editor-sidebar-topics-open")).toBe("false");
    expect(bodyText()).not.toContain("Solar Aff");
    expect(bodyText()).toContain("Case.docx");
    cleanup();

    mount(<ReasonDocsSidebarPanels />);
    expect(button("Topic Starters").getAttribute("aria-expanded")).toBe("false");
    click(button("My Personal Documents"));
    expect(localStorage.getItem("reason-editor-sidebar-files-open")).toBe("false");
    expect(bodyText()).not.toContain("Case.docx");
    expect(document.querySelector("button[title='New document']")).toBeNull();
  });

  it("embeds only My Personal Documents when asked for the files section", () => {
    nav.pathname = "/debate";
    const docs = makeDocs();
    docsState.value = docs;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    mount(<ReasonDocsSidebarPanels sections={["files"]} />);
    const text = bodyText();
    expect(docs.ensureLoaded).toHaveBeenCalled();
    expect(text).toContain("My Personal Documents");
    expect(text).toContain("Case.docx");
    expect(text).not.toContain("Topic Starters");
    expect(text).not.toContain("Evidence Library");
    expect(document.querySelector("[data-topic-split-handle]")).toBeNull();
    expect(document.querySelector("button[title='New document']")).not.toBeNull();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("/api/admin/me"))).toBe(false);
    fetchSpy.mockRestore();
  });

  it("shares the files section's collapse choice with the full sidebar", () => {
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels sections={["files"]} />);
    click(button("My Personal Documents"));
    expect(localStorage.getItem("reason-editor-sidebar-files-open")).toBe("false");
    cleanup();
    mount(<ReasonDocsSidebarPanels />);
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("false");
  });

  it("expands My Personal Documents when My Outlines (/reason-editor) opens", () => {
    localStorage.setItem("reason-editor-sidebar-files-open", "false");
    docsState.value = makeDocs();
    nav.pathname = "/research/cards";
    const view = mount(<ReasonDocsSidebarPanels />);
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("false");

    nav.pathname = "/reason-editor";
    view.rerender(<ReasonDocsSidebarPanels />);
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("true");
    expect(localStorage.getItem("reason-editor-sidebar-files-open")).toBe("true");
  });

  it("opens My Personal Documents on a cold My Outlines load even when last collapsed", () => {
    localStorage.setItem("reason-editor-sidebar-files-open", "false");
    docsState.value = makeDocs();
    nav.pathname = "/reason-editor";
    mount(<ReasonDocsSidebarPanels />);
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("true");
    expect(localStorage.getItem("reason-editor-sidebar-files-open")).toBe("true");
  });

  it("keeps a collapse while already on My Outlines", () => {
    docsState.value = makeDocs();
    nav.pathname = "/reason-editor";
    const view = mount(<ReasonDocsSidebarPanels />);
    click(button("My Personal Documents"));
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("false");

    nav.pathname = "/reason-editor/case";
    view.rerender(<ReasonDocsSidebarPanels />);
    expect(button("My Personal Documents").getAttribute("aria-expanded")).toBe("false");
  });

  it("fetches nothing while the only shown section is collapsed", () => {
    localStorage.setItem("reason-editor-sidebar-files-open", "false");
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels sections={["files"]} />);
    expect(docs.ensureLoaded).not.toHaveBeenCalled();
  });

  it("fetches nothing while both sections are collapsed", () => {
    localStorage.setItem("reason-editor-sidebar-topics-open", "false");
    localStorage.setItem("reason-editor-sidebar-files-open", "false");
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    expect(docs.ensureLoaded).not.toHaveBeenCalled();
  });

  it("says why a save was refused, and dismisses it", () => {
    const docs = makeDocs({ saveRefusal: "That move wasn't saved: That folder no longer exists. The file is back where it was." });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const alert = document.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("That move wasn't saved: That folder no longer exists.");
    click(alert!.querySelector("button[aria-label=Dismiss]")!);
    expect(docs.dismissSaveRefusal).toHaveBeenCalledTimes(1);
  });

  it("offers the edit of a file deleted elsewhere as a download, and shows a failed one", async () => {
    const downloadUnsavedCopies = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: "Your copy of Case could not be downloaded (x)." });
    const docs = makeDocs({
      saveRefusal: "\u201cCase\u201d was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.",
      unsavedCopies: [{ id: 1, title: "Case", html: "<p>aff</p>" }],
      downloadUnsavedCopies,
    });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const alert = document.querySelector("[role=alert]")!;
    const download = Array.from(alert.querySelectorAll("button")).find((b) => b.textContent === "Download your unsaved copy");
    expect(download).toBeDefined();
    click(download!);
    await flush();
    expect(downloadUnsavedCopies).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("could not be downloaded");
    click(download!);
    await flush();
    expect(document.body.textContent).toContain("Your copy of Case could not be downloaded (x).");
  });

  it("offers no download with a refusal that kept no copy", () => {
    docsState.value = makeDocs({ saveRefusal: "That move wasn't saved, so the file is back where it was." });
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("[role=alert]")!.textContent).not.toContain("unsaved cop");
  });

  it("shows no refusal line when nothing was refused", () => {
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("[role=alert] button[aria-label=Dismiss]")).toBeNull();
  });

  it("explains a refusal inside the File manager dialog, not only under the tree", async () => {
    const docs = makeDocs({
      saveRefusal: "\u201cCase\u201d was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.",
      unsavedCopies: [{ id: 1, title: "Case", html: "<p>aff</p>" }],
    });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    click(document.querySelector("button[title='File manager']")!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await flush();
    const dialog = document.querySelector("[role=dialog]")!;
    expect(dialog.querySelector("[data-testid=file-manager-view]")).not.toBeNull();
    const alert = dialog.querySelector("[role=alert]")!;
    expect(alert.textContent).toContain("was deleted elsewhere");
    const download = Array.from(alert.querySelectorAll("button")).find((b) => b.textContent === "Download your unsaved copy")!;
    click(download);
    await flush();
    expect(docs.downloadUnsavedCopies).toHaveBeenCalledTimes(1);
    click(alert.querySelector("button[aria-label=Dismiss]")!);
    expect(docs.dismissSaveRefusal).toHaveBeenCalledTimes(1);
  });

  it("shows no notices in the File manager dialog when nothing failed", async () => {
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    click(document.querySelector("button[title='File manager']")!);
    await flush();
    const dialog = document.querySelector("[role=dialog]")!;
    expect(dialog.querySelector("[data-testid=file-notices]")).toBeNull();
  });

  it("selects topic starters and shows download failures", async () => {
    const docs = makeDocs({
      downloadDocument: vi.fn(async () => ({ ok: false, error: "Case could not be downloaded (x)." })),
      downloadTopicDocument: vi.fn(async () => ({ ok: false, error: "Solar Aff could not be downloaded (y)." })),
    });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    click(button("Solar Aff"));
    expect(docs.selectTopicDocument).toHaveBeenCalledWith(TOPICS[1]);
    expect(nav.push).toHaveBeenCalledWith("/vcx27/energy/solar-aff");

    openMenu(button("Solar Aff").parentElement!.querySelectorAll("button")[1]);
    click(menuItem("Download as .docx"));
    await flush();
    expect(bodyText()).toContain("Solar Aff could not be downloaded (y).");

    const caseRow = [...document.querySelectorAll("span.flex-1")].find((s) => s.textContent === "Case.docx")!.parentElement!;
    openMenu(caseRow.querySelector("button")!);
    click(menuItem("Download as .docx"));
    await flush();
    expect(bodyText()).toContain("Case could not be downloaded (x).");
  });

  it("uploads files from the hidden input, reports failures and opens the first import", async () => {
    const created = [doc({ id: 50, title: "Imported.docx" })];
    const docs = makeDocs({ importFiles: vi.fn(async () => ({ created, failures: ["bad.pdf is not supported."] })) });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["x"], "Imported.docx");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    act(() => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(docs.importFiles).toHaveBeenCalledWith([file], null);
    expect(bodyText()).toContain("bad.pdf is not supported.");
    expect(nav.push).toHaveBeenCalledWith("/reason-editor?doc=imported");
  });

  it("copies a topic starter dropped on Files, and publishes a file dropped on Topic Starters", async () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const folderRow = [...document.querySelectorAll("span.flex-1")].find((el) => el.textContent === "Folder")!.parentElement!;
    act(() => {
      folderRow.dispatchEvent(dropEvent("drop", { topicId: 11 }));
    });
    await flush();
    expect(docs.copyTopicToDocuments).toHaveBeenCalledWith(TOPICS[1], 2);
    expect(toast.success).toHaveBeenCalledWith("Saved Solar Aff to your files.");

    act(() => {
      button("Energy").parentElement!.dispatchEvent(dropEvent("drop", { id: 1 }));
    });
    await flush();
    expect(docs.publishToTopics).toHaveBeenCalledWith(1, 10, "vcx27");
    expect(toast.success).toHaveBeenLastCalledWith("Added Case.docx to Topic Starters.");
  });

  it("explains a publish the server refuses and a copy that fails", async () => {
    const docs = makeDocs({
      publishToTopics: vi.fn(async () => ({ ok: false, error: "Only admins can add files to Topic Starters." })),
      copyTopicToDocuments: vi.fn(async () => ({ ok: false, error: "Energy could not be copied (x)." })),
    });
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const caseRow = [...document.querySelectorAll("span.flex-1")].find((el) => el.textContent === "Case.docx")!.parentElement!;
    rightClick(caseRow);
    click(menuItem("Add to Topic Starters"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("Only admins can add files to Topic Starters.");

    rightClick(button("Energy").parentElement!);
    click(menuItem("Save to my files"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Energy could not be copied (x).");
  });

  it("sends Topic Starters edits and says when they went to the moderators", async () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    rightClick(button("Nuclear Neg").parentElement!);
    click(menuItem("Delete"));
    await flush();
    expect(docs.deleteTopicStarter).toHaveBeenCalledWith(12);
    expect(toast.success).toHaveBeenLastCalledWith("Delete Nuclear Neg? Sent to the moderators for approval.");

    rightClick(button("Solar Aff").parentElement!);
    click(menuItem("Rename"));
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Rename Solar Aff']")!;
    change(input, "Solar 1AC");
    keyDown(input, "Enter");
    await flush();
    expect(docs.renameTopicStarter).toHaveBeenCalledWith(11, "Solar 1AC");
    expect(toast.success).toHaveBeenLastCalledWith("Renamed to Solar 1AC.");
  });

  it("proposes an AI organization by argument and sends it on confirm", async () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    await act(async () => {
      document.querySelector<HTMLButtonElement>("button[aria-label='Organize by argument']")!.click();
    });
    await flush();
    expect(docs.organizeTopicStarters).toHaveBeenCalled();
    expect(bodyText()).toContain("Organize 1 file by argument (Aff/Case 1)");
    expect(docs.proposeTopicChange).not.toHaveBeenCalled();
    click(button("Send for approval"));
    await flush();
    expect(docs.proposeTopicChange).toHaveBeenCalledWith({ kind: "reorganize", assignments: [{ itemId: 11, side: "aff", type: "case" }] });
    expect(toast.success).toHaveBeenLastCalledWith("Reorganization sent to the moderators for approval.");
  });

  it("hides Topic Starters edits from a signed-out reader", () => {
    session.value = { isAuthenticated: false };
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    expect(document.querySelector("button[aria-label='Organize by argument']")).toBeNull();
    rightClick(button("Solar Aff").parentElement!);
    expect(allByText("Rename", "[role=menuitem]")).toHaveLength(0);
  });

  it("edits a copy of a topic starter by opening the copy", async () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    rightClick(button("Solar Aff").parentElement!);
    click(menuItem("Edit a copy"));
    await flush();
    expect(docs.copyTopicToDocuments).toHaveBeenCalledWith(TOPICS[1], null);
    expect(docs.openDocument).toHaveBeenCalledWith(60);
    expect(nav.push).toHaveBeenCalledWith("/reason-editor?doc=solar-aff");
  });

  it("copies a topic starter's public link", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    rightClick(button("Solar Aff").parentElement!);
    click(menuItem("Copy link"));
    await flush();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/vcx27/energy/solar-aff`);
    expect(toast.success).toHaveBeenCalledWith("Link copied.");
  });

  it("shares a file from its menu by opening it with the share dialog up", () => {
    const docs = makeDocs();
    docsState.value = docs;
    mount(<ReasonDocsSidebarPanels />);
    const childRow = [...document.querySelectorAll("span.flex-1")].find((el) => el.textContent === "Child")!.parentElement!;
    rightClick(childRow);
    click(menuItem("Share…"));
    expect(docs.openDocument).toHaveBeenCalledWith(3);
    expect(nav.push).toHaveBeenCalledWith("/reason-editor?doc=folder/child&shareOpen=1");

    rightClick(childRow);
    click(menuItem("Duplicate"));
    expect(docs.duplicateDocument).toHaveBeenCalledWith(3, undefined);
  });

  it("sorts the tree from the Files header and remembers the order", () => {
    localStorage.setItem("reason-editor-sidebar-sort", "name-desc");
    docsState.value = makeDocs();
    mount(<ReasonDocsSidebarPanels />);
    const sortButton = document.querySelector("button[aria-label='Sort files']")!;
    expect(sortButton.getAttribute("title")).toBe("Sort: Name (Z–A)");
    openMenu(sortButton);
    click(menuItem("Last modified"));
    expect(localStorage.getItem("reason-editor-sidebar-sort")).toBe("updated");
    expect(document.querySelector("button[aria-label='Sort files']")!.getAttribute("title")).toBe("Sort: Last modified");
  });

  it("shows a spinner while My Personal Documents has nothing to show yet", () => {
    docsState.value = makeDocs({ loading: true, filesLoading: true, documents: [] });
    mount(<ReasonDocsSidebarPanels />);
    expect(bodyText()).not.toContain("Open Tabs");
    expect(document.querySelector(".animate-spin")).not.toBeNull();
  });

  it("shows the cached tree while the Topic Starters catalogue is still loading", () => {
    docsState.value = makeDocs({ loading: true, filesLoading: false, topicItems: [] });
    mount(<ReasonDocsSidebarPanels />);
    expect(bodyText()).toContain("Case.docx");
    expect(bodyText()).toContain("Folder");
  });
});

const CONTACTS = [
  { user: { id: "u2", name: "Zed", email: "zed@x.dev" }, online: false },
  { user: { id: "u1", name: "Bea", email: "bea@x.dev" }, online: true },
];

describe("ShareWithContacts", () => {
  beforeEach(() => {
    docsState.value = makeDocs();
  });

  it("renders nothing when signed out", () => {
    session.value = { isAuthenticated: false, user: null };
    mount(<ShareWithContacts title="Case" />);
    expect(document.body.innerHTML).toBe("<div></div>");
  });

  it("points to the contacts page when there are no contacts", () => {
    mount(<ShareWithContacts title="" />);
    click(button("Share with contacts"));
    expect(bodyText()).toContain("Starts a live co-editing session on “Untitled”");
    click(button("Add some"));
    expect(document.querySelector("[data-add-contact-search]")).not.toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("opens the manage-contacts modal over the share dialog", () => {
    team.contacts = CONTACTS;
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    click(button("Manage contacts"));
    expect(document.querySelectorAll("[role=dialog]")).toHaveLength(2);
    expect(bodyText()).toContain("Add people and organize them into groups");
    expect(document.querySelector("[data-add-contact-search]")).not.toBeNull();
    expect(document.querySelector("button[aria-label='Remove Bea']")).not.toBeNull();
    click(document.querySelector("button[aria-label='Remove Bea']")!);
    expect(team.contactsApi.remove).toHaveBeenCalled();
  });

  it("creates a group in the modal from the contacts it ticks", async () => {
    team.contacts = CONTACTS;
    team.groupsApi.create.mockResolvedValue({ id: 9, name: "Squad", memberIds: ["u1"] });
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    click(button("Manage contacts"));
    click(document.querySelector("[role=tab]:nth-child(2)")!);
    click(button("New group"));
    change(document.querySelector("input[aria-label='Group name']")!, "Squad");
    click(document.querySelector("input[aria-label='Include Bea']")!);
    click(button("Create group"));
    await flush();
    expect(team.groupsApi.create).toHaveBeenCalledWith({ name: "Squad", memberIds: ["u1"] });
    expect(toast.success).toHaveBeenCalledWith("Group created.");
  });

  it("edits and deletes an existing group", async () => {
    team.contacts = CONTACTS;
    team.groups = [{ id: 4, name: "Lab", memberIds: ["u1", "gone"] }];
    team.groupsApi.update.mockResolvedValue({ id: 4, name: "Lab 2", memberIds: ["u1", "u2"] });
    team.groupsApi.remove.mockResolvedValue(undefined);
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    click(button("Manage contacts"));
    click(document.querySelector("[role=tab]:nth-child(2)")!);
    expect(bodyText()).toContain("1 contact");
    click(document.querySelector("button[aria-label='Edit Lab']")!);
    change(document.querySelector("input[aria-label='Group name']")!, "Lab 2");
    click(document.querySelector("input[aria-label='Include Zed']")!);
    click(button("Save"));
    await flush();
    expect(team.groupsApi.update).toHaveBeenCalledWith({ id: 4, name: "Lab 2", memberIds: ["u1", "u2"] });

    click(document.querySelector("button[aria-label='Delete Lab']")!);
    await flush();
    expect(team.groupsApi.remove).toHaveBeenCalledWith(4);
  });

  it("picks every member of a group with its chip, and unpicks them on a second click", () => {
    team.contacts = CONTACTS;
    team.groups = [
      { id: 1, name: "Squad", memberIds: ["u1", "u2", "gone"] },
      { id: 2, name: "Empty", memberIds: ["gone"] },
    ];
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    const chip = (name: string) =>
      [...document.querySelectorAll("[aria-label='Contact groups'] button")].find((el) =>
        el.textContent?.includes(name),
      ) as HTMLButtonElement;
    expect(chip("Empty").disabled).toBe(true);
    click(chip("Squad"));
    expect(button("Share with 2")).toBeTruthy();
    expect(chip("Squad").getAttribute("aria-pressed")).toBe("true");
    click(chip("Squad"));
    expect(button("Share").disabled).toBe(true);
  });

  it("shares a new session with the picked contacts", async () => {
    team.contacts = CONTACTS;
    team.share.mockResolvedValue({ shared: [{}, {}], skipped: [{}] });
    mount(<ShareWithContacts title="Case" variant="icon" />);
    click(document.querySelector("button[aria-label='Share with contacts']")!);
    const names = [...document.querySelectorAll("label .truncate")].map((el) => el.textContent);
    expect(names).toEqual(["Bea", "Zed"]);
    expect(bodyText()).toContain("Online now");
    expect(bodyText()).toContain("Away");
    expect(button("Share").disabled).toBe(true);

    click(document.querySelector("input[aria-label='Share with Bea']")!);
    click(document.querySelector("input[aria-label='Share with Zed']")!);
    click(document.querySelector("input[aria-label='Share with Zed']")!);
    click(document.querySelector("input[aria-label='Share with Zed']")!);
    change(document.querySelector("input[aria-label='Note to send with the share']")!, "Look at this");
    click(button("Share with 2"));
    await flush();

    expect(bridge.startCollabSession).toHaveBeenCalled();
    expect(team.share).toHaveBeenCalledWith({
      shareCode: "cmshare1",
      guestPass: "pass1",
      title: "Case",
      message: "Look at this",
      recipientIds: ["u1", "u2"],
    });
    expect(toast.success).toHaveBeenCalledWith("Shared with 2 contacts.");
    expect(toast.warning).toHaveBeenCalledWith("1 recipient(s) couldn't be shared with (not a contact, or blocked).");
    expect(bodyText()).not.toContain("Online now");
  });

  it("reuses an active session and reports single shares", async () => {
    team.contacts = CONTACTS;
    bridge.activeCollabShare.mockReturnValue({ shareCode: "existing", guestPass: "gp" });
    team.share.mockResolvedValue({ shared: [{}], skipped: [] });
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    click(document.querySelector("input[aria-label='Share with Bea']")!);
    click(button("Share with 1"));
    await flush();
    expect(bridge.startCollabSession).not.toHaveBeenCalled();
    expect(team.share.mock.calls[0][0].shareCode).toBe("existing");
    expect(toast.success).toHaveBeenCalledWith("Shared — it's now available on their account.");
  });

  it("explains why nothing was shared", async () => {
    team.contacts = CONTACTS;
    mount(<ShareWithContacts title="Case" />);
    click(button("Share with contacts"));
    click(document.querySelector("input[aria-label='Share with Bea']")!);

    bridge.collabAvailable.mockReturnValueOnce(false);
    click(button("Share with 1"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Live co-editing needs the desktop layout — open this on a computer.");

    bridge.startCollabSession.mockResolvedValueOnce(null);
    click(button("Share with 1"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("No co-editing session was started, so nothing was shared.");

    team.share.mockRejectedValueOnce(new Error("Server said no"));
    click(button("Share with 1"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Server said no");

    team.share.mockRejectedValueOnce("weird");
    click(button("Share with 1"));
    await flush();
    expect(toast.error).toHaveBeenLastCalledWith("Could not share this card.");
  });

  it("opens from ?shareOpen=1 with nobody picked, and strips the parameter", () => {
    nav.search = new URLSearchParams("doc=case&shareOpen=1");
    window.history.replaceState(null, "", "/reason-editor?doc=case&shareOpen=1");
    mount(<ShareWithContacts title="Case" />);
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(window.location.search).toBe("?doc=case");
  });

  it("opens preselected from ?shareWith= and strips the parameter", () => {
    team.contacts = CONTACTS;
    window.history.replaceState(null, "", "/reason-editor/Case?shareWith=u2&x=1");
    nav.search = new URLSearchParams("shareWith=u2&x=1");
    mount(<ShareWithContacts title="Case" />);
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Share with Zed']")!.checked).toBe(true);
    expect(window.location.search).toBe("?x=1");
    expect(window.location.pathname).toBe("/reason-editor/Case");
  });

  it("joins a card opened from the share toast into a fresh document", async () => {
    const docs = makeDocs();
    docs.createDocument = vi.fn(async () => {
      docs.activeId = 77;
      docsState.value = { ...docs };
      return true;
    });
    docsState.value = docs;
    const { rerender } = mount(<ShareWithContacts title="Case" />);
    const share = { id: 5, title: "Shared Case", shareCode: "c", guestPass: "g", user: { name: "", email: "bea@x.dev" } };
    act(() => team.onOpen!(share));
    rerender(<ShareWithContacts title="Case" />);
    await vi.waitFor(() => expect(bridge.joinCollabShare).toHaveBeenCalledWith("c", "g"));
    await flush();
    expect(toast.loading).toHaveBeenCalledWith('Opening "Shared Case" from bea@x.dev…');
    expect(docs.updateTitle).toHaveBeenCalledWith(77, "Shared Case");
    expect(toast.success).toHaveBeenCalledWith('Joined "Shared Case"');
    expect(team.markCardShareOpened).toHaveBeenCalledWith(5);
    expect(toast.dismiss).toHaveBeenCalledWith("toast-id");
  });

  it("doesn't join a shared card into the open file when no new file could be created", async () => {
    const docs = makeDocs();
    docs.createDocument = vi.fn(async () => {
      // Another file opens meanwhile: it must not be taken for the new one.
      docsState.value = { ...docs, activeId: 78 };
      return false;
    });
    docsState.value = docs;
    const { rerender } = mount(<ShareWithContacts title="Case" />);
    const share = { id: 5, title: "Shared Case", shareCode: "c", guestPass: "g", user: { name: "Bea", email: "bea@x.dev" } };
    act(() => team.onOpen!(share));
    rerender(<ShareWithContacts title="Case" />);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("a new file couldn't be created")));
    await flush();
    expect(bridge.joinCollabShare).not.toHaveBeenCalled();
    expect(docs.updateTitle).not.toHaveBeenCalled();
    expect(team.markCardShareOpened).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("toast-id");
  });
});

describe("SharedCardOpener", () => {
  it("seeds the presence name and joins the share named in ?share=", async () => {
    const docs = makeDocs({ activeId: null });
    docs.createDocument = vi.fn(async () => {
      docsState.value = { ...docs, activeId: 9 };
      return true;
    });
    docsState.value = docs;
    window.history.replaceState(null, "", "/reason-editor?share=5");
    nav.search = new URLSearchParams("share=5");
    team.fetchCardShares.mockResolvedValue({
      received: [{ id: 5, title: "Room", shareCode: "rc", guestPass: "rg", user: { name: "Bea", email: "bea@x.dev" } }],
    });
    bridge.collabAvailable.mockReturnValue(false);
    const { rerender } = mount(<SharedCardOpener />);
    await flush();
    rerender(<SharedCardOpener />);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("Live co-editing needs the desktop layout — open this on a computer."));
    expect(bridge.seedCollabDisplayName).toHaveBeenCalledWith("Ada");
    expect(window.location.search).toBe("");
    expect(toast.loading).toHaveBeenCalledWith('Opening "Room" from Bea…');
  });

  it("reports a share that is gone", async () => {
    docsState.value = makeDocs();
    nav.search = new URLSearchParams("share=404");
    team.fetchCardShares.mockResolvedValue({ received: [] });
    mount(<SharedCardOpener />);
    await flush();
    expect(toast.error).toHaveBeenCalledWith("That shared card is no longer available.");
  });

  it("doesn't call a share gone when the list couldn't be loaded", async () => {
    docsState.value = makeDocs();
    nav.search = new URLSearchParams("share=5");
    team.fetchCardShares.mockResolvedValue(null);
    mount(<SharedCardOpener />);
    await flush();
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't load that shared card. Open it again from Contacts in a moment.",
    );
  });

  it("does nothing while signed out", async () => {
    session.value = { isAuthenticated: false, user: null };
    docsState.value = makeDocs();
    nav.search = new URLSearchParams("share=5");
    mount(<SharedCardOpener />);
    await flush();
    expect(team.fetchCardShares).not.toHaveBeenCalled();
    expect(bridge.seedCollabDisplayName).not.toHaveBeenCalled();
  });
});
