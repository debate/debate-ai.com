/** @vitest-environment jsdom */
/**
 * @fileoverview The editor screen: which document it hands the editor, the
 * save-failure line, empty-state messages and read-aloud's next-file hand-off.
 */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const hoisted = vi.hoisted(() => ({
  docs: {} as Record<string, unknown>,
  editorProps: [] as Array<Record<string, unknown>>,
  tabStripProps: [] as Array<Record<string, unknown>>,
}));

vi.mock("@debate-ai/editor", () => ({
  EditorWithToolbar: (props: Record<string, unknown>) => {
    hoisted.editorProps.push(props);
    return <div data-editor={String(props.contentKey)}>{String(props.content)}</div>;
  },
}));
vi.mock("@debate-ai/editor/read-voice", () => ({ READ_NEXT_FILE_EVENT: "pmd-read-next-file" }));
vi.mock("../../src/docs/ReasonDocsProvider", () => ({ useReasonDocs: () => hoisted.docs }));
vi.mock("../../src/docs/ReasonDocsSidebarPanels", () => ({ ReasonDocsSidebarPanels: () => <div data-sidebar /> }));
vi.mock("../../src/docs/ReasonDocsRouteSync", () => ({ ReasonDocsRouteSync: () => <div data-route-sync /> }));
vi.mock("../../src/editor/ShareWithContacts", () => ({
  SharedCardOpener: () => <div data-shared-opener />,
  ShareWithContacts: (props: { open?: boolean; onOpenChange?: (open: boolean) => void }) =>
    props.open ? (
      <div data-share-dialog>
        <button type="button" data-share-close onClick={() => props.onOpenChange?.(false)} />
      </div>
    ) : null,
}));
vi.mock("../../src/editor/EditorTabStrip", () => ({
  EditorTabStrip: (props: Record<string, unknown>) => {
    hoisted.tabStripProps.push(props);
    return <div data-tab-strip />;
  },
}));
vi.mock("../../src/lib/topic-starters/content", () => ({
  topicStarterHtml: (item: { title: string }) => `<p>topic:${item.title}</p>`,
}));

import { ReasonEditorScreen } from "../../src/editor/ReasonEditorScreen";
import { editorContentKey, topicTabId } from "../../src/lib/reason-docs/tab-ids";
import { bodyText, cleanup, installDomShims, mount } from "../helpers/dom";

beforeAll(installDomShims);

const doc = (id: number, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  content: "",
  format: "html",
  parentId: null,
  isFolder: false,
  updatedAt: 0,
  ...extra,
});

function makeDocs(overrides: Record<string, unknown> = {}) {
  return {
    documents: [doc(1, "Alpha"), doc(2, "Beta", { format: "cmir" })],
    openTabs: [1],
    activeTab: 1,
    topicDocument: null,
    tabTitle: vi.fn(),
    loading: false,
    saving: false,
    unsaved: false,
    saveFailed: false,
    ensureLoaded: vi.fn(),
    selectTab: vi.fn(),
    closeTab: vi.fn(),
    closeOtherTabs: vi.fn(),
    closeTabsToRight: vi.fn(),
    closeAllTabs: vi.fn(),
    closeTabs: vi.fn(),
    reopenClosedTab: vi.fn(),
    canReopenTab: false,
    suspendedTabs: [] as number[],
    updateContent: vi.fn(),
    documentHtml: vi.fn((d: { title: string }) => `<p>html:${d.title}</p>`),
    openDocument: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  hoisted.editorProps.length = 0;
  hoisted.tabStripProps.length = 0;
  hoisted.docs = makeDocs();
});
afterEach(cleanup);

const lastEditor = () => hoisted.editorProps.at(-1)!;

describe("ReasonEditorScreen", () => {
  it("loads the files and gives the editor the active document's html", () => {
    mount(<ReasonEditorScreen />);
    expect((hoisted.docs.ensureLoaded as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
    expect(document.querySelector("[data-shared-opener]")).not.toBeNull();
    expect(document.querySelector("[data-route-sync]")).not.toBeNull();
    expect(document.querySelector("[data-sidebar]")).not.toBeNull();
    expect(document.querySelector("[data-tab-strip]")).not.toBeNull();
    expect(lastEditor()).toMatchObject({
      content: "<p>html:Alpha</p>",
      title: "Alpha",
      showAiTools: true,
      defaultReadMode: false,
    });
    expect(lastEditor().contentKey).toBe(editorContentKey(1));
  });

  it("opens the share dialog from the editor's share control", () => {
    mount(<ReasonEditorScreen />);
    expect(document.querySelector("[data-share-dialog]")).toBeNull();
    act(() => (lastEditor().onShareClick as () => void)());
    expect(document.querySelector("[data-share-dialog]")).not.toBeNull();
    act(() => {
      document.querySelector<HTMLButtonElement>("[data-share-close]")!.click();
    });
    expect(document.querySelector("[data-share-dialog]")).toBeNull();
  });

  it("opens a stored .cmir in read mode and forwards edits to the provider", () => {
    hoisted.docs = makeDocs({ activeTab: 2 });
    mount(<ReasonEditorScreen />);
    expect(lastEditor().defaultReadMode).toBe(true);
    (lastEditor().onChange as (html: string) => void)("<p>edited</p>");
    expect(hoisted.docs.updateContent).toHaveBeenCalledWith(2, "<p>edited</p>");
  });

  it("shows a topic starter read-only, without AI tools or an edit callback", () => {
    hoisted.docs = makeDocs({ topicDocument: { id: 7, title: "Solar Aff" }, activeTab: 1_000_007 });
    mount(<ReasonEditorScreen />);
    expect(lastEditor()).toMatchObject({
      content: "<p>topic:Solar Aff</p>",
      title: "Solar Aff",
      showAiTools: false,
      defaultReadMode: true,
      onChange: undefined,
    });
    expect(lastEditor().contentKey).toBe(editorContentKey(topicTabId(7)));
  });

  it("renders the failed-save status line only when a save failed", () => {
    mount(<ReasonEditorScreen />);
    expect(document.querySelector("[data-doc-save-state]")).toBeNull();
    cleanup();
    hoisted.docs = makeDocs({ saveFailed: true });
    mount(<ReasonEditorScreen />);
    const status = document.querySelector<HTMLElement>("[data-doc-save-state]")!;
    expect(status.dataset.docSaveState).toBe("failed");
    expect(status.textContent!.length).toBeGreaterThan(0);
  });

  it("omits the tab strip when no tab is open and shows the empty-state messages", () => {
    hoisted.docs = makeDocs({ openTabs: [], activeTab: null });
    mount(<ReasonEditorScreen />);
    expect(document.querySelector("[data-tab-strip]")).toBeNull();
    expect(document.querySelector("[data-editor]")).toBeNull();
    expect(bodyText()).toContain("Select a file to open it.");
    cleanup();

    hoisted.docs = makeDocs({ documents: [], openTabs: [], activeTab: null });
    mount(<ReasonEditorScreen />);
    expect(bodyText()).toContain("Create a document to start writing.");
    cleanup();

    hoisted.docs = makeDocs({ openTabs: [], activeTab: null, loading: true });
    mount(<ReasonEditorScreen />);
    expect(document.querySelector(".animate-spin")).not.toBeNull();
    expect(bodyText()).not.toContain("Select a file");
  });

  it("wires the tab strip's close-suspended action to the suspended tabs", () => {
    hoisted.docs = makeDocs({ suspendedTabs: [5, 6] });
    mount(<ReasonEditorScreen />);
    (hoisted.tabStripProps.at(-1)!.onCloseSuspended as () => void)();
    expect(hoisted.docs.closeTabs).toHaveBeenCalledWith([5, 6]);
  });

  it("opens the next file when read-aloud finishes a document, and unclaims at the end", () => {
    hoisted.docs = makeDocs({ documents: [doc(1, "A 1"), doc(2, "A 2")], activeTab: 1 });
    mount(<ReasonEditorScreen />);
    const first = new Event("pmd-read-next-file", { cancelable: true });
    act(() => void window.dispatchEvent(first));
    expect(first.defaultPrevented).toBe(true);
    expect(hoisted.docs.openDocument).toHaveBeenCalledWith(2);
    cleanup();

    (hoisted.docs.openDocument as ReturnType<typeof vi.fn>).mockClear();
    hoisted.docs = makeDocs({ documents: [doc(1, "A 1"), doc(2, "A 2")], activeTab: 2 });
    mount(<ReasonEditorScreen />);
    const last = new Event("pmd-read-next-file", { cancelable: true });
    act(() => void window.dispatchEvent(last));
    expect(last.defaultPrevented).toBe(false);
    expect(hoisted.docs.openDocument).not.toHaveBeenCalled();
  });

  it("stops listening for read-aloud after unmount", () => {
    hoisted.docs = makeDocs({ documents: [doc(1, "A 1"), doc(2, "A 2")] });
    const view = mount(<ReasonEditorScreen />);
    view.unmount();
    window.dispatchEvent(new Event("pmd-read-next-file", { cancelable: true }));
    expect(hoisted.docs.openDocument).not.toHaveBeenCalled();
  });

  it("stays on the host page when embedded: no route sync and no docs strip", () => {
    mount(<ReasonEditorScreen embedded />);
    expect(document.querySelector("[data-route-sync]")).toBeNull();
    expect(document.querySelector("[data-sidebar]")).toBeNull();
    expect(document.querySelector("[data-shared-opener]")).not.toBeNull();
    expect(document.querySelector("[data-editor]")).not.toBeNull();
    expect(document.querySelector(".h-full")).not.toBeNull();
  });
});
