/** @vitest-environment jsdom */
/**
 * @fileoverview The local-folders tree in the desktop app: it loads the folders
 * the app remembers, reads directories only when they are opened, follows the
 * disk (change events, window focus, Refresh), adds and unlinks folders, and
 * hands file clicks to the caller. The native app is replaced by an in-memory
 * disk behind `window.__TAURI__`.
 */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LocalFolderTree } from "../../../src/docs/local-folders/LocalFolderTree";
import { useLocalFolders } from "../../../src/docs/local-folders/use-local-folders";
import type { LocalEntry, LocalFolderInfo } from "../../../src/lib/local-folders/bridge";
import { allByText, bodyText, cleanup, click, flush, installDomShims, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  delete (window as { __TAURI__?: unknown }).__TAURI__;
  window.localStorage.clear();
});

const file = (name: string, extra: Partial<LocalEntry> = {}): LocalEntry => ({
  name,
  isDir: false,
  isSymlink: false,
  blocked: false,
  size: 100,
  modifiedMs: 1,
  ...extra,
});
const dir = (name: string, extra: Partial<LocalEntry> = {}) => file(name, { isDir: true, size: 0, ...extra });

/** A fake disk keyed by `"<folder id>:<path>"`, and the native commands over it. */
function installNative(initial: { folders: LocalFolderInfo[]; disk: Record<string, LocalEntry[]> }) {
  const state = { folders: [...initial.folders], disk: { ...initial.disk }, pick: null as LocalFolderInfo | null };
  const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
    switch (command) {
      case "local_folders_list":
        return state.folders;
      case "local_folders_add":
        if (state.pick) state.folders.push(state.pick);
        return state.pick;
      case "local_folders_remove":
        state.folders = state.folders.filter((f) => f.id !== args?.id);
        return undefined;
      case "local_folders_read_dir": {
        const listing = state.disk[`${args?.id}:${args?.path}`];
        if (!listing) throw "cannot read the folder: not found";
        const visible = args?.includeHidden ? listing : listing.filter((e) => !e.name.startsWith("."));
        return { entries: visible, truncated: false };
      }
      default:
        return undefined;
    }
  });
  let onChange: ((event: { payload: unknown }) => void) | undefined;
  const listen = vi.fn(async (_name: string, fn: (event: { payload: unknown }) => void) => {
    onChange = fn;
    return () => {
      onChange = undefined;
    };
  });
  (window as { __TAURI__?: unknown }).__TAURI__ = { core: { invoke }, event: { listen } };
  const readDirCalls = () => invoke.mock.calls.filter(([c]) => c === "local_folders_read_dir").map(([, a]) => `${a?.id}:${a?.path}`);
  return { state, invoke, readDirCalls, emitChange: (id: string, path: string) => onChange?.({ payload: { id, path } }) };
}

const CASES: LocalFolderInfo = { id: "f1", name: "Cases", path: "/disk/Cases", available: true };

function Harness({ onOpen = vi.fn(), onOpenExternally = vi.fn() }: { onOpen?: (row: unknown) => void; onOpenExternally?: (row: unknown) => void }) {
  const folders = useLocalFolders();
  return (
    <div>
      {folders.available && (
        <button type="button" onClick={() => void folders.add()}>
          add-folder
        </button>
      )}
      {folders.available && <LocalFolderTree folders={folders} onOpenFile={onOpen} onOpenExternally={onOpenExternally} />}
    </div>
  );
}

const rowByName = (name: string) => allByText(name, "[data-local-row]").at(-1)!;

beforeEach(() => vi.useRealTimers());

describe("outside the desktop app", () => {
  it("renders nothing and never asks for a folder", async () => {
    mount(<Harness />);
    await flush();
    expect(document.querySelector("[data-testid=local-folders]")).toBeNull();
    expect(bodyText()).toBe("");
  });
});

describe("in the desktop app", () => {
  it("offers to add a folder when none has been added", async () => {
    installNative({ folders: [], disk: {} });
    mount(<Harness />);
    await flush();
    expect(bodyText()).toContain("Add local folder");
    expect(bodyText()).toContain("Your files stay where they are");
  });

  it("shows remembered folders opened to their contents, reading only what is open", async () => {
    const native = installNative({
      folders: [CASES],
      disk: { "f1:": [file("notes.txt"), dir("aff"), dir("neg")], "f1:aff": [file("1ac.docx")] },
    });
    mount(<Harness />);
    await flush();
    expect(document.querySelectorAll("[data-local-row]")).toHaveLength(4);
    expect(bodyText()).toContain("Cases");
    expect(native.readDirCalls()).toEqual(["f1:"]);

    click(rowByName("aff"));
    await flush();
    expect(native.readDirCalls()).toEqual(["f1:", "f1:aff"]);
    expect(rowByName("1ac.docx").getAttribute("aria-level")).toBe("3");
    expect(native.invoke).toHaveBeenCalledWith("local_folders_watch", { id: "f1", paths: ["", "aff"] });

    click(rowByName("aff"));
    await flush();
    expect(bodyText()).not.toContain("1ac.docx");
    expect(native.invoke).toHaveBeenLastCalledWith("local_folders_watch", { id: "f1", paths: [""] });
  });

  it("does not read a folder again when it is re-opened", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [dir("aff")], "f1:aff": [file("x.txt")] } });
    mount(<Harness />);
    await flush();
    click(rowByName("aff"));
    await flush();
    click(rowByName("aff"));
    await flush();
    click(rowByName("aff"));
    await flush();
    expect(native.readDirCalls().filter((c) => c === "f1:aff")).toHaveLength(1);
  });

  it("hands a clicked file to the caller", async () => {
    installNative({ folders: [CASES], disk: { "f1:": [file("1ac.docx")] } });
    const onOpen = vi.fn();
    mount(<Harness onOpen={onOpen} />);
    await flush();
    click(rowByName("1ac.docx"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ kind: "file", id: "f1", path: "1ac.docx", name: "1ac.docx" }));
  });

  it("offers the default app for a file the editor imports, but not for one it cannot", async () => {
    installNative({ folders: [CASES], disk: { "f1:": [file("1ac.docx"), file("map.pdf")] } });
    const onOpenExternally = vi.fn();
    mount(<Harness onOpenExternally={onOpenExternally} />);
    await flush();
    expect(document.querySelector("button[aria-label='Open 1ac.docx in its default app']")).not.toBeNull();
    expect(document.querySelector("button[aria-label='Open map.pdf in its default app']")).toBeNull();
    click(document.querySelector("button[aria-label='Open 1ac.docx in its default app']")!);
    expect(onOpenExternally).toHaveBeenCalledWith(expect.objectContaining({ name: "1ac.docx" }));
  });

  it("never opens or expands a symlink that leaves the folder", async () => {
    const native = installNative({
      folders: [CASES],
      disk: { "f1:": [dir("escape", { isSymlink: true, blocked: true }), file("leak.txt", { isSymlink: true, blocked: true })] },
    });
    const onOpen = vi.fn();
    mount(<Harness onOpen={onOpen} />);
    await flush();
    click(rowByName("escape"));
    click(rowByName("leak.txt"));
    await flush();
    expect(onOpen).not.toHaveBeenCalled();
    expect(native.readDirCalls()).toEqual(["f1:"]);
    expect(rowByName("leak.txt").getAttribute("aria-disabled")).toBe("true");
  });

  it("shows why a directory could not be read", async () => {
    installNative({ folders: [CASES], disk: { "f1:": [dir("locked")] } });
    mount(<Harness />);
    await flush();
    click(rowByName("locked"));
    await flush();
    expect(bodyText()).toContain("cannot read the folder: not found");
  });

  it("flags a folder whose drive is not connected", async () => {
    const native = installNative({ folders: [{ ...CASES, available: false }], disk: {} });
    mount(<Harness />);
    await flush();
    expect(bodyText()).toContain("is the drive connected");
    expect(native.readDirCalls()).toEqual([]);
  });

  it("adds a folder from the picker and shows it open", async () => {
    const native = installNative({ folders: [], disk: { "f2:": [file("fresh.txt")] } });
    native.state.pick = { id: "f2", name: "Fresh", path: "/disk/Fresh", available: true };
    mount(<Harness />);
    await flush();
    click(allByText("add-folder", "button")[0]!);
    await flush();
    expect(bodyText()).toContain("Fresh");
    expect(bodyText()).toContain("fresh.txt");
  });

  it("changes nothing when the picker is cancelled", async () => {
    installNative({ folders: [], disk: {} });
    mount(<Harness />);
    await flush();
    click(allByText("add-folder", "button")[0]!);
    await flush();
    expect(document.querySelectorAll("[data-local-row]")).toHaveLength(0);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("shows a picker failure", async () => {
    const native = installNative({ folders: [], disk: {} });
    native.invoke.mockImplementation(async (command: string) => {
      if (command === "local_folders_add") throw "that is not a folder";
      return command === "local_folders_list" ? [] : undefined;
    });
    mount(<Harness />);
    await flush();
    click(allByText("add-folder", "button")[0]!);
    await flush();
    expect(document.querySelector("[role=alert]")?.textContent).toBe("that is not a folder");
  });

  it("unlinks a folder without touching the disk", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [file("a.txt")] } });
    mount(<Harness />);
    await flush();
    const trigger = document.querySelector<HTMLElement>("button[aria-label='Actions for Cases']")!;
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const remove = allByText("Remove from sidebar", "[role=menuitem]")[0]!;
    expect(bodyText()).toContain("Your files on disk are not changed");
    click(remove);
    await flush();
    expect(native.invoke).toHaveBeenCalledWith("local_folders_remove", { id: "f1" });
    expect(native.state.disk["f1:"]).toHaveLength(1);
    expect(document.querySelectorAll("[data-local-row]")).toHaveLength(0);
    expect(bodyText()).toContain("Add local folder");
  });

  it("reloads a directory when the app reports it changed, and ignores directories that are closed", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [file("a.txt")], "f1:closed": [] } });
    mount(<Harness />);
    await flush();
    native.state.disk["f1:"] = [file("a.txt"), file("b.txt")];
    native.emitChange("f1", "closed");
    await flush();
    expect(bodyText()).not.toContain("b.txt");
    native.emitChange("f1", "");
    await flush();
    expect(bodyText()).toContain("b.txt");
  });

  it("refreshes every open directory when the window regains focus and from the Refresh button", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [file("a.txt")] } });
    mount(<Harness />);
    await flush();
    native.state.disk["f1:"] = [file("a.txt"), file("focus.txt")];
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush();
    expect(bodyText()).toContain("focus.txt");

    native.state.disk["f1:"] = [file("a.txt"), file("focus.txt"), file("manual.txt")];
    click(document.querySelector("button[aria-label='Refresh local folders']")!);
    await flush();
    expect(bodyText()).toContain("manual.txt");
  });

  it("keeps showing the listing while a refresh is in flight", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [file("a.txt")] } });
    mount(<Harness />);
    await flush();
    let release!: () => void;
    const original = native.invoke.getMockImplementation()!;
    native.invoke.mockImplementation(async (command, args) => {
      if (command === "local_folders_read_dir") await new Promise<void>((resolve) => (release = resolve));
      return original(command, args);
    });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush(2);
    expect(bodyText()).toContain("a.txt");
    expect(bodyText()).not.toContain("Loading");
    release();
    await flush();
  });

  it("lists hidden files only after they are asked for, and remembers the choice", async () => {
    const native = installNative({ folders: [CASES], disk: { "f1:": [file(".env"), file("a.txt")] } });
    mount(<Harness />);
    await flush();
    expect(bodyText()).not.toContain(".env");
    click(document.querySelector("button[aria-label='Show hidden files']")!);
    await flush();
    expect(bodyText()).toContain(".env");
    expect(native.invoke).toHaveBeenCalledWith("local_folders_read_dir", { id: "f1", path: "", includeHidden: true });
    expect(window.localStorage.getItem("debate-ai:local-folders-show-hidden")).toBe("1");
  });

  it("starts with hidden files shown when the user chose that before", async () => {
    window.localStorage.setItem("debate-ai:local-folders-show-hidden", "1");
    installNative({ folders: [CASES], disk: { "f1:": [file(".env")] } });
    mount(<Harness />);
    await flush();
    // The remembered choice is applied, then the folder is re-read with it.
    expect(bodyText()).toContain(".env");
    expect(document.querySelector("button[aria-label='Hide hidden files']")).not.toBeNull();
  });
});
