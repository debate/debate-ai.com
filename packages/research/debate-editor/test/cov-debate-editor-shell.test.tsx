// @vitest-environment jsdom
/**
 * Render tests for the React shell: `DebateEditor` (claiming the page
 * singleton, boot failure, nav-pane defaults, the imperative handle),
 * `ReadOnlyPreview`, the `index` wrappers and `DebateEditorSettingsSection`.
 */
import { createRef } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DebateEditor, type LexicalEditorHandle } from "../src/react/DebateEditor";
import { DebateEditorSettingsSection } from "../src/react/DebateEditorSettingsSection";
import { ReadOnlyPreview } from "../src/react/ReadOnlyPreview";
import Default, {
  EditorContent,
  EditorWithToolbar,
  LexicalEditorWrapper,
  DEBATE_EDITOR_SETTINGS_TABS,
} from "../src/react/index";
import { settings } from "../src/editor/settings";
import { cleanup, click, flush, installDomShims, mount, waitFor } from "./cov-react-dom";

const singleton = vi.hoisted(() => ({
  claim: vi.fn(),
  release: vi.fn(),
  attachTo: vi.fn(),
  isLiveKey: vi.fn(),
  getEngineModule: vi.fn(),
  getBridgeModule: vi.fn(),
}));
const engine = vi.hoisted(() => ({
  fromDocx: vi.fn(),
  toDocx: vi.fn(),
  parseNative: vi.fn(),
  serializeNative: vi.fn(),
}));
const bridge = vi.hoisted(() => ({ docToHtml: vi.fn() }));

vi.mock("../src/react/singleton.js", () => ({ ...singleton, discardSavedState: vi.fn(), savedStateCount: vi.fn(), SAVED_STATES_LIMIT: 1 }));
vi.mock("../src/react/MenuBar.js", () => ({ MenuBar: () => <div data-testid="menubar" /> }));
vi.mock("../src/index.js", () => engine);
vi.mock("../src/react/html-bridge.js", () => ({ ...bridge, htmlToDoc: vi.fn() }));

const bodyHost = () => document.querySelector(".dec-cardmirror-viewport") as HTMLElement;

beforeEach(() => {
  installDomShims();
  for (const fn of Object.values(singleton)) fn.mockReset();
  singleton.claim.mockResolvedValue(undefined);
  singleton.isLiveKey.mockReturnValue(true);
  singleton.getBridgeModule.mockReturnValue(null);
  singleton.getEngineModule.mockReturnValue(null);
  for (const fn of Object.values(engine)) fn.mockReset();
  bridge.docToHtml.mockReset().mockReturnValue("<p>converted</p>");
  settings.set("navPaneVisible", true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DebateEditor", () => {
  it("claims the singleton for its key, attaches to the host and drops the loading note", async () => {
    const onChange = vi.fn();
    mount(<DebateEditor content="<p>hi</p>" contentKey="doc-1" onChange={onChange} className="mine" defaultReadMode />);
    expect(document.body.textContent).toContain("Loading editor…");
    await flush();
    expect(singleton.claim).toHaveBeenCalledWith(
      expect.objectContaining({ key: "doc-1" }),
      "<p>hi</p>",
      { readMode: true },
    );
    expect(singleton.attachTo).toHaveBeenCalledWith(bodyHost());
    expect(document.body.textContent).not.toContain("Loading editor…");
    expect(document.querySelector(".dec-cardmirror-embed")?.className).toContain("mine");
    expect(document.querySelector("[data-testid=menubar]")).not.toBeNull();

    const claimed = singleton.claim.mock.calls[0]![0] as { onChange: (html: string) => void };
    claimed.onChange("<p>edited</p>");
    expect(onChange).toHaveBeenCalledWith("<p>edited</p>");
  });

  it("invokes onShareClick when the ribbon's Share button requests the dialog", async () => {
    const onShareClick = vi.fn();
    mount(<DebateEditor contentKey="share-doc" onShareClick={onShareClick} />);
    await flush();
    act(() => void window.dispatchEvent(new CustomEvent("dec-share-requested")));
    expect(onShareClick).toHaveBeenCalledTimes(1);
  });

  it("falls back to the title, then 'default', for the claim key", async () => {
    mount(<DebateEditor title="My doc" />);
    await flush();
    expect(singleton.claim.mock.calls[0]![0]).toMatchObject({ key: "My doc" });
    cleanup();
    singleton.claim.mockClear();
    mount(<DebateEditor />);
    await flush();
    expect(singleton.claim.mock.calls[0]![0]).toMatchObject({ key: "default" });
  });

  it("omits the menu bar when showToolbar is false", async () => {
    mount(<DebateEditor showToolbar={false} />);
    await flush();
    expect(document.querySelector("[data-testid=menubar]")).toBeNull();
  });

  it("releases its key on unmount", async () => {
    const view = mount(<DebateEditor contentKey="doc-2" />);
    await flush();
    view.unmount();
    expect(singleton.release).toHaveBeenCalledWith("doc-2");
  });

  it("re-claims when the document key changes, releasing the old one", async () => {
    const view = mount(<DebateEditor contentKey="a" />);
    await flush();
    view.rerender(<DebateEditor contentKey="b" />);
    await flush();
    expect(singleton.release).toHaveBeenCalledWith("a");
    expect(singleton.claim.mock.calls.some(([id]) => (id as { key: string }).key === "b")).toBe(true);
  });

  it("pushes same-key content changes into the claimed document", async () => {
    const view = mount(<DebateEditor contentKey="a" content="<p>1</p>" />);
    await flush();
    singleton.claim.mockClear();
    view.rerender(<DebateEditor contentKey="a" content="<p>2</p>" />);
    await flush();
    expect(singleton.claim).toHaveBeenCalledTimes(1);
    expect(singleton.claim).toHaveBeenCalledWith(expect.objectContaining({ key: "a" }), "<p>2</p>");
  });

  it("shows the boot error instead of loading forever", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    singleton.claim.mockRejectedValue(new Error("wasm failed"));
    mount(<DebateEditor contentKey="x" />);
    await flush();
    expect(document.body.textContent).toContain("Couldn't load the editor: wasm failed. Reload the page to try again.");
    expect(singleton.attachTo).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });

  it("stringifies a non-Error boot failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    singleton.claim.mockRejectedValue("offline");
    mount(<DebateEditor contentKey="x" />);
    await flush();
    expect(document.body.textContent).toContain("Couldn't load the editor: offline.");
  });

  it("re-shows the outline when a newly opened document finds the nav pane closed", async () => {
    settings.set("navPaneVisible", false);
    mount(<DebateEditor contentKey="x" />);
    await flush();
    expect(settings.get("navPaneVisible")).toBe(true);
  });

  it("hides the nav pane for hosts with their own sidebar and restores it on unmount", async () => {
    const view = mount(<DebateEditor contentKey="x" defaultNavPaneHidden />);
    await flush();
    expect(settings.get("navPaneVisible")).toBe(false);
    view.unmount();
    await flush();
    expect(settings.get("navPaneVisible")).toBe(true);
  });

  it("does not claim the engine while not live, and renders a read-only preview", async () => {
    const onActivate = vi.fn();
    mount(<DebateEditor live={false} content="<p>static</p>" title="Doc" onActivate={onActivate} />);
    await flush();
    expect(singleton.claim).not.toHaveBeenCalled();
    const preview = document.querySelector<HTMLElement>(".dec-cardmirror-readonly")!;
    expect(preview.innerHTML).toContain("<p>static</p>");
    click(preview);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  describe("imperative handle", () => {
    async function mountWithRef(props: Partial<React.ComponentProps<typeof DebateEditor>> = {}) {
      const ref = createRef<LexicalEditorHandle>();
      const onChange = vi.fn();
      mount(<DebateEditor ref={ref} contentKey="k" content="<p>seed</p>" onChange={onChange} {...props} />);
      await flush();
      return { handle: ref.current!, onChange };
    }

    it("getHTML falls back to the content prop without a live view", async () => {
      const { handle } = await mountWithRef();
      expect(handle.getHTML()).toBe("<p>seed</p>");
      expect(handle.getJSON()).toBeNull();
    });

    it("getHTML and getJSON read the live view when this key owns the engine", async () => {
      const doc = { toJSON: () => ({ type: "doc" }) };
      singleton.getEngineModule.mockReturnValue({ getActiveView: () => ({ state: { doc }, focus: vi.fn() }) });
      singleton.getBridgeModule.mockReturnValue({ docToHtml: () => "<p>live</p>" });
      const { handle } = await mountWithRef();
      expect(handle.getHTML()).toBe("<p>live</p>");
      expect(handle.getJSON()).toEqual({ type: "doc" });
    });

    it("ignores the live view when another document owns the engine", async () => {
      singleton.isLiveKey.mockReturnValue(false);
      singleton.getEngineModule.mockReturnValue({ getActiveView: () => ({ state: { doc: {} } }) });
      singleton.getBridgeModule.mockReturnValue({ docToHtml: () => "<p>other</p>" });
      const { handle } = await mountWithRef();
      expect(handle.getHTML()).toBe("<p>seed</p>");
      expect(handle.getJSON()).toBeNull();
    });

    it("setHTML re-claims with the new HTML and reports the change", async () => {
      const { handle } = await mountWithRef();
      singleton.claim.mockClear();
      handle.setHTML("<p>new</p>");
      expect(singleton.claim).toHaveBeenCalledWith(expect.objectContaining({ key: "k" }), "<p>new</p>", { report: true });
    });

    it("focus focuses the active view, and tolerates there being none", async () => {
      const focus = vi.fn();
      const { handle } = await mountWithRef();
      expect(() => handle.focus()).not.toThrow();
      singleton.getEngineModule.mockReturnValue({ getActiveView: () => ({ focus }) });
      handle.focus();
      expect(focus).toHaveBeenCalledTimes(1);
    });

    it("importDocx converts bytes to HTML and claims it", async () => {
      engine.fromDocx.mockResolvedValue({ docx: true });
      const { handle } = await mountWithRef();
      singleton.claim.mockClear();
      const bytes = new Uint8Array([1, 2]);
      await handle.importDocx(bytes);
      expect(engine.fromDocx).toHaveBeenCalledWith(bytes);
      expect(bridge.docToHtml).toHaveBeenCalledWith({ docx: true });
      expect(singleton.claim).toHaveBeenCalledWith(expect.objectContaining({ key: "k" }), "<p>converted</p>", { report: true });
    });

    it("importCmir parses native bytes and opens the document in read mode", async () => {
      engine.parseNative.mockReturnValue({ doc: { native: true } });
      const { handle } = await mountWithRef();
      singleton.claim.mockClear();
      await handle.importCmir(new Uint8Array([9]));
      expect(bridge.docToHtml).toHaveBeenCalledWith({ native: true });
      expect(singleton.claim).toHaveBeenCalledWith(expect.objectContaining({ key: "k" }), "<p>converted</p>", {
        report: true,
        readMode: true,
      });
    });

    it("exports null without a live view, and the codec output with one", async () => {
      const { handle } = await mountWithRef();
      singleton.isLiveKey.mockReturnValue(false);
      expect(await handle.exportDocx()).toBeNull();
      expect(await handle.exportCmir()).toBeNull();

      singleton.isLiveKey.mockReturnValue(true);
      const doc = { id: "doc" };
      singleton.getEngineModule.mockReturnValue({ getActiveView: () => ({ state: { doc } }) });
      engine.toDocx.mockResolvedValue(new Uint8Array([7]));
      engine.serializeNative.mockReturnValue(new Uint8Array([8]));
      expect(await handle.exportDocx()).toEqual(new Uint8Array([7]));
      expect(engine.toDocx).toHaveBeenCalledWith(doc);
      expect(await handle.exportCmir()).toEqual(new Uint8Array([8]));
      expect(engine.serializeNative).toHaveBeenCalledWith(doc);
    });
  });
});

describe("ReadOnlyPreview", () => {
  it("renders the HTML and an accessible label from the title", () => {
    mount(<ReadOnlyPreview content="<p>body</p>" title="Aff 1AC" className="x" />);
    const el = document.querySelector<HTMLElement>("[role=button]")!;
    expect(el.getAttribute("aria-label")).toBe("Activate editor for Aff 1AC");
    expect(el.className).toContain("x");
    expect(el.querySelector(".pmd-editor-content-readonly")?.innerHTML).toBe("<p>body</p>");
  });

  it("uses a generic label without a title and renders empty content", () => {
    mount(<ReadOnlyPreview />);
    expect(document.querySelector("[role=button]")?.getAttribute("aria-label")).toBe("Activate editor");
    expect(document.querySelector(".pmd-editor-content-readonly")?.innerHTML).toBe("");
  });

  it("activates on click, Enter and Space only", () => {
    const onActivate = vi.fn();
    mount(<ReadOnlyPreview onActivate={onActivate} />);
    const el = document.querySelector<HTMLElement>("[role=button]")!;
    const press = (key: string) =>
      act(() => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    click(el);
    press("Enter");
    press(" ");
    press("a");
    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it("does not throw on keyboard activation without a handler", () => {
    mount(<ReadOnlyPreview />);
    const el = document.querySelector<HTMLElement>("[role=button]")!;
    expect(() =>
      act(() => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      }),
    ).not.toThrow();
  });
});

describe("package entry wrappers", () => {
  it("default export is EditorWithToolbar, with the menu bar", async () => {
    expect(Default).toBe(EditorWithToolbar);
    mount(<EditorWithToolbar contentKey="w1" />);
    await flush();
    expect(document.querySelector("[data-testid=menubar]")).not.toBeNull();
  });

  it("EditorContent leaves the menu bar off by default but honours an override", async () => {
    mount(<EditorContent contentKey="w2" />);
    await flush();
    expect(document.querySelector("[data-testid=menubar]")).toBeNull();
    cleanup();
    mount(<EditorContent contentKey="w3" showToolbar />);
    await flush();
    expect(document.querySelector("[data-testid=menubar]")).not.toBeNull();
  });

  it("LexicalEditorWrapper shows the menu bar and forwards its ref", async () => {
    const ref = createRef<LexicalEditorHandle>();
    mount(<LexicalEditorWrapper ref={ref} contentKey="w4" content="<p>z</p>" />);
    await flush();
    expect(document.querySelector("[data-testid=menubar]")).not.toBeNull();
    expect(ref.current?.getHTML()).toBe("<p>z</p>");
  });

  it("re-exports the settings tab list", () => {
    expect(DEBATE_EDITOR_SETTINGS_TABS.length).toBeGreaterThan(0);
  });
});

describe("DebateEditorSettingsSection", () => {
  const firstTab = DEBATE_EDITOR_SETTINGS_TABS.find((tab) => tab.id === "appearance")!;

  it("lazy-builds the category panel, reports the rendered setting keys and cleans up", async () => {
    const onRowsRendered = vi.fn();
    const view = mount(<DebateEditorSettingsSection category={firstTab.id} onRowsRendered={onRowsRendered} className="sec" />);
    expect(view.container.textContent).toContain("Loading…");
    await waitFor(() => !view.container.textContent!.includes("Loading…"));
    expect(view.container.textContent).not.toContain("Loading…");
    expect(view.container.firstElementChild?.className).toBe("sec");
    expect(view.container.querySelector("[data-setting-key]")).not.toBeNull();
    const keys = onRowsRendered.mock.calls[0]![0] as string[];
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(view.container.querySelector(`[data-setting-key="${key}"]`)).not.toBeNull();

    view.unmount();
    expect(document.querySelector("[data-setting-key]")).toBeNull();
  });

  it("rebuilds the panel for a different category", async () => {
    const other = DEBATE_EDITOR_SETTINGS_TABS.find((tab) => tab.id !== firstTab.id);
    if (!other) return;
    const onRowsRendered = vi.fn();
    const view = mount(<DebateEditorSettingsSection category={firstTab.id} onRowsRendered={onRowsRendered} />);
    await waitFor(() => onRowsRendered.mock.calls.length === 1);
    view.rerender(<DebateEditorSettingsSection category={other.id} onRowsRendered={onRowsRendered} />);
    await waitFor(() => onRowsRendered.mock.calls.length === 2);
    expect(onRowsRendered).toHaveBeenCalledTimes(2);
    expect(onRowsRendered.mock.calls[1]![0]).not.toEqual(onRowsRendered.mock.calls[0]![0]);
  });

  it("works without an onRowsRendered callback", async () => {
    mount(<DebateEditorSettingsSection category={firstTab.id} />);
    await waitFor(() => document.querySelector("[data-setting-key]") !== null);
    expect(document.querySelector("[data-setting-key]")).not.toBeNull();
  });
});
