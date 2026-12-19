// @vitest-environment jsdom
/**
 * `SettingsPanelBody` — category navigation, each setting writing through to
 * the store, and the shortcut recorder (reserved chords, escape, filter,
 * menu-accelerator suspension).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const desk = vi.hoisted(() => ({ on: true }));
vi.mock("../src/lib/update/adapter", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isDesktop: () => desk.on,
}));

const menu = vi.hoisted(() => ({ suspend: vi.fn(), restore: vi.fn() }));
vi.mock("../src/lib/keymap/useDesktopMenu", () => ({
    suspendMenuAccelerators: menu.suspend,
    restoreMenuAccelerators: menu.restore,
}));

vi.mock("../src/components/collab/contacts/ContactList", () => ({ default: () => <div data-testid="contact-list" /> }));
vi.mock("../src/components/collab/contacts/DisplayNameRow", () => ({ default: () => <div data-testid="display-name" /> }));
vi.mock("../src/components/collab/contacts/MyEndpointId", () => ({ default: () => <div data-testid="my-endpoint" /> }));
vi.mock("../src/components/settings/FlowsFolderControl", () => ({ default: () => <div data-testid="flows-folder" /> }));
vi.mock("../src/components/settings/AboutSystemSettings", () => ({ default: () => <div data-testid="about-stub" /> }));
vi.mock("../src/components/settings/UpdateSettings", () => ({ default: () => <div data-testid="update-stub" /> }));

import SettingsPanelBody from "../src/components/settings/SettingsPanelBody";
import { useFlowStore } from "../src/lib/store/useFlowStore";

import { click, flush, key, mount, typeInto, type Mounted } from "./helpers/mount";

let mounted: Mounted | undefined;
const show = async () => {
    mounted = await mount(<SettingsPanelBody />);
    return mounted.container;
};
const q = <T extends Element = HTMLElement>(c: ParentNode, id: string) =>
    c.querySelector<T>(`[data-testid="${id}"]`);
const must = <T extends Element = HTMLElement>(c: ParentNode, id: string): T => {
    const el = q<T>(c, id);
    if (!el) throw new Error(`missing ${id}`);
    return el;
};
const state = () => useFlowStore.getState();

beforeEach(() => {
    desk.on = true;
    localStorage.clear();
    vi.clearAllMocks();
    useFlowStore.setState(useFlowStore.getInitialState(), true);
});

afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = "";
});

describe("navigation", () => {
    it("opens on Appearance and lists the desktop-only categories on desktop", async () => {
        const c = await show();
        expect(c.querySelector("h1")?.textContent).toBe("Appearance");
        for (const id of ["appearance", "grid", "editing", "keyboard", "collaboration", "updates", "system"]) {
            expect(q(c, `settings-nav-${id}`)).not.toBeNull();
        }
        expect(must(c, "settings-nav-appearance").getAttribute("aria-current")).toBe("page");
    });

    it("switches the visible section and heading", async () => {
        const c = await show();
        await click(must(c, "settings-nav-system"));
        expect(c.querySelector("h1")?.textContent).toBe("System");
        expect(q(c, "about-stub")).not.toBeNull();
        await click(must(c, "settings-nav-updates"));
        expect(q(c, "update-stub")).not.toBeNull();
        expect(q(c, "about-stub")).toBeNull();
    });
});

describe("appearance", () => {
    it("changes the theme from the radio group", async () => {
        const c = await show();
        await click(must(c, "theme-dark"));
        expect(state().theme).toBe("dark");
        await click(must(c, "theme-system"));
        expect(state().theme).toBe("system");
    });

    it("toggles tooltips", async () => {
        const c = await show();
        expect(state().tooltips).toBe(true);
        await click(must(c, "tooltips-toggle"));
        expect(state().tooltips).toBe(false);
    });

    it("resets the flow font and the side colors, only enabled when changed", async () => {
        const c = await show();
        expect(must<HTMLButtonElement>(c, "flow-font-reset").disabled).toBe(true);
        expect(must<HTMLButtonElement>(c, "side-colors-reset").disabled).toBe(true);

        await flush(() => state().setFlowFont("serif" as never));
        await flush(() => state().setSideColor("aff", "#112233"));
        expect(must<HTMLButtonElement>(c, "side-colors-reset").disabled).toBe(false);
        expect(must<HTMLInputElement>(c, "side-color-aff").value).toBe("#112233");

        await click(must(c, "side-colors-reset"));
        expect(state().affColor).toBeNull();
        expect(state().negColor).toBeNull();
    });

    it("writes a picked side color to the store", async () => {
        const c = await show();
        await typeInto(must<HTMLInputElement>(c, "side-color-neg"), "#abcdef");
        expect(state().negColor).toBe("#abcdef");
    });
});

describe("flow & grid", () => {
    async function grid() {
        const c = await show();
        await click(must(c, "settings-nav-grid"));
        return c;
    }

    it("commits the default zoom as a clamped fraction on blur", async () => {
        const c = await grid();
        const input = must<HTMLInputElement>(c, "default-zoom-input");
        expect(input.value).toBe(String(Math.round(state().defaultGridZoom * 100)));
        await typeInto(input, "125");
        await flush(() => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
        expect(state().defaultGridZoom).toBeCloseTo(1.25);
    });

    it("commits on Enter by blurring the field", async () => {
        const c = await grid();
        const input = must<HTMLInputElement>(c, "default-zoom-input");
        input.focus();
        await typeInto(input, "90");
        await key(input, { key: "Enter" });
        expect(state().defaultGridZoom).toBeCloseTo(0.9);
    });

    it("restores the stored value when the draft is not a number", async () => {
        const c = await grid();
        const input = must<HTMLInputElement>(c, "default-zoom-input");
        const before = state().defaultGridZoom;
        await typeInto(input, "abc");
        await flush(() => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
        expect(state().defaultGridZoom).toBe(before);
        expect(input.value).toBe(String(Math.round(before * 100)));
    });

    it("toggles scroll zoom, align speeches, insert paste and append mode", async () => {
        const c = await grid();
        const before = {
            scrollZoom: state().scrollZoom,
            alignSpeeches: state().alignSpeeches,
            insertPaste: state().insertPaste,
            appendEdit: state().appendEdit,
        };
        await click(must(c, "scroll-zoom-toggle"));
        await click(must(c, "align-speeches-toggle"));
        await click(must(c, "insert-paste-toggle"));
        await click(must(c, "append-edit-toggle"));
        expect(state().scrollZoom).toBe(!before.scrollZoom);
        expect(state().alignSpeeches).toBe(!before.alignSpeeches);
        expect(state().insertPaste).toBe(!before.insertPaste);
        expect(state().appendEdit).toBe(!before.appendEdit);
        expect(q(c, "flows-folder")).not.toBeNull();
    });
});

describe("editing", () => {
    async function editing() {
        const c = await show();
        await click(must(c, "settings-nav-editing"));
        return c;
    }

    it("toggles vim keybindings", async () => {
        const c = await editing();
        const before = state().rfdVim;
        await click(must(c, "rfd-vim-toggle"));
        expect(state().rfdVim).toBe(!before);
    });

    it("shows the Debate Editor section only on desktop, with its type picker when enabled", async () => {
        const c = await editing();
        expect(q(c, "debate-editor-section")).not.toBeNull();
        await flush(() => state().setCardmirrorEnabled(false));
        expect(q(c, "debate-editor-text-type-select")).toBeNull();
        await click(must(c, "debate-editor-enabled-toggle"));
        expect(state().cardmirrorEnabled).toBe(true);
        expect(q(c, "debate-editor-text-type-select")).not.toBeNull();
    });

    it("hides the Debate Editor section off desktop", async () => {
        const c = await editing();
        desk.on = false;
        await flush(() => state().setRfdVim(!state().rfdVim));
        expect(q(c, "debate-editor-section")).toBeNull();
    });
});

describe("collaboration", () => {
    it("reveals the dependent switches and identity section once enabled", async () => {
        const c = await show();
        await click(must(c, "settings-nav-collaboration"));
        await flush(() => state().setCollabEnabled(false));
        expect(q(c, "collab-relay-toggle")).toBeNull();
        expect(q(c, "contact-list")).toBeNull();

        await click(must(c, "collab-enabled-toggle"));
        expect(state().collabEnabled).toBe(true);
        expect(q(c, "contact-list")).not.toBeNull();
        expect(q(c, "display-name")).not.toBeNull();
        expect(q(c, "my-endpoint")).not.toBeNull();

        const relay = state().collabRelayEnabled;
        const listen = state().collabListenEnabled;
        const viewers = state().collabShowViewers;
        await click(must(c, "collab-relay-toggle"));
        await click(must(c, "collab-listen-toggle"));
        await click(must(c, "collab-show-viewers-toggle"));
        expect(state().collabRelayEnabled).toBe(!relay);
        expect(state().collabListenEnabled).toBe(!listen);
        expect(state().collabShowViewers).toBe(!viewers);
    });
});

describe("keyboard", () => {
    async function keyboard() {
        const c = await show();
        await click(must(c, "settings-nav-keyboard"));
        return c;
    }
    const rows = (c: ParentNode) => Array.from(c.querySelectorAll('li[data-testid^="cmd-"]'));

    it("filters the command list by label and hides collab commands", async () => {
        const c = await keyboard();
        const all = rows(c).length;
        expect(all).toBeGreaterThan(5);
        expect(rows(c).some((li) => li.getAttribute("data-testid")?.startsWith("cmd-collab"))).toBe(false);
        const first = rows(c)[0].textContent ?? "";
        await typeInto(must<HTMLInputElement>(c, "shortcut-filter"), first.slice(0, 4).toUpperCase());
        expect(rows(c).length).toBeGreaterThan(0);
        expect(rows(c).length).toBeLessThanOrEqual(all);
        await typeInto(must<HTMLInputElement>(c, "shortcut-filter"), "zzzz-no-such-command");
        expect(rows(c)).toHaveLength(0);
    });

    it("records a chord into a keymap override and resets it", async () => {
        const c = await keyboard();
        const li = rows(c)[0];
        const id = li.getAttribute("data-testid")!.replace("cmd-", "");
        await click(must(c, `record-${id}`));
        expect(must(c, `chord-${id}`).textContent).toBe("Press a key…");
        expect(must(c, `record-${id}`).textContent).toBe("Cancel");
        await key(li, { key: "j", ctrlKey: true, altKey: true });
        expect(state().keymapOverrides[id as never]).toMatch(/j$/i);
        expect(must<HTMLButtonElement>(c, `reset-${id}`).disabled).toBe(false);
        await click(must(c, `reset-${id}`));
        expect(state().keymapOverrides[id as never]).toBeUndefined();
    });

    it("suspends the native menu accelerators while recording and restores them after", async () => {
        const c = await keyboard();
        const id = rows(c)[0].getAttribute("data-testid")!.replace("cmd-", "");
        await click(must(c, `record-${id}`));
        expect(menu.suspend).toHaveBeenCalledTimes(1);
        await click(must(c, `record-${id}`));
        expect(menu.restore).toHaveBeenCalledTimes(1);
    });

    it("escape cancels recording without saving", async () => {
        const c = await keyboard();
        const li = rows(c)[0];
        const id = li.getAttribute("data-testid")!.replace("cmd-", "");
        await click(must(c, `record-${id}`));
        await key(li, { key: "Escape" });
        expect(must(c, `record-${id}`).textContent).toBe("Record");
        expect(state().keymapOverrides).toEqual({});
    });

    it("ignores bare modifier keys and refuses reserved chords", async () => {
        const c = await keyboard();
        const li = rows(c)[0];
        const id = li.getAttribute("data-testid")!.replace("cmd-", "");
        await click(must(c, `record-${id}`));
        await key(li, { key: "Shift", shiftKey: true });
        expect(must(c, `chord-${id}`).textContent).toBe("Press a key…");
        for (const k of ["a", "c", "v", "x", "q"]) {
            await key(li, { key: k, ctrlKey: true });
        }
        expect(state().keymapOverrides).toEqual({});
        expect(must(c, `chord-${id}`).textContent).toBe("Press a key…");
    });

    it("does nothing on keydown when not recording", async () => {
        const c = await keyboard();
        const li = rows(c)[0];
        await key(li, { key: "j", ctrlKey: true });
        expect(state().keymapOverrides).toEqual({});
    });
});
