/** @vitest-environment jsdom */
/**
 * @fileoverview The Topic Starters sidebar's format/topic pickers and its two
 * dialogs (new folder, organize by argument).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: "/vcx27" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.pathname,
}));

import { OLDER_TOPICS_HREF, TopicDocsPicker } from "../../src/docs/topic-starters/TopicDocsPicker";
import {
  NewTopicFolderDialog,
  OrganizeTopicsDialog,
  type OrganizeState,
} from "../../src/docs/topic-starters/TopicStarterDialogs";
import { PICKER_MIN_YEAR, TOPIC_CATALOG, findTopicByCode, pickerTopicsForFormat } from "../../src/lib/reason-docs/topic-codes";
import { bodyText, button, change, cleanup, click, installDomShims, keyDown, mount } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  nav.push.mockReset();
  nav.pathname = "/vcx27";
});
afterEach(cleanup);

const select = (label: string) => document.querySelector<HTMLSelectElement>(`select[aria-label=${label}]`)!;

describe("TopicDocsPicker", () => {
  it("lists the formats without Big Questions and the open topic's year groups", () => {
    mount(<TopicDocsPicker />);
    const formats = [...select("Format").options].map((o) => o.value);
    expect(formats).toContain("vcx");
    expect(formats).not.toContain("bq");
    expect(select("Format").value).toBe("vcx");
    expect(select("Topic").value).toBe("vcx27");
    expect(select("Topic").title).toBe(findTopicByCode("vcx27")!.text);
    expect([...select("Topic").options].at(-1)!.textContent).toBe("Older topics…");
    const groups = [...select("Topic").querySelectorAll("optgroup")].map((g) => g.label);
    expect(groups).toContain("2027");
    expect(groups.every((g) => g === "Older" || Number(g) >= PICKER_MIN_YEAR)).toBe(true);
  });

  it("opens the chosen topic's address and ignores re-picking the open one", () => {
    mount(<TopicDocsPicker />);
    const other = pickerTopicsForFormat("vcx").find((item) => item.code !== "vcx27")!;
    change(select("Topic"), other.code);
    expect(nav.push).toHaveBeenCalledWith(`/${other.code}`);
    nav.push.mockClear();
    change(select("Topic"), "vcx27");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("sends 'Older topics…' to the statistics page", () => {
    mount(<TopicDocsPicker />);
    change(select("Topic"), "__older-topics__");
    expect(nav.push).toHaveBeenCalledWith(OLDER_TOPICS_HREF);
  });

  it("switching format keeps the year when the new format has it", () => {
    mount(<TopicDocsPicker />);
    const options = [...select("Format").options].map((o) => o.value).filter((v) => v !== "vcx");
    const target = options.find((format) => pickerTopicsForFormat(format as never).some((item) => item.year === 2027));
    expect(target).toBeDefined();
    change(select("Format"), target!);
    const expected = pickerTopicsForFormat(target as never).find((item) => item.year === 2027)!;
    expect(nav.push).toHaveBeenCalledWith(`/${expected.code}`);
  });

  it("falls back to the format's newest topic when it has none for the open legacy year", () => {
    const legacy = TOPIC_CATALOG.find((item) => item.format === "vcx" && item.year < PICKER_MIN_YEAR)!;
    expect(legacy).toBeDefined();
    nav.pathname = `/${legacy.code}`;
    mount(<TopicDocsPicker />);
    expect(select("Topic").value).toBe(legacy.code);
    expect([...select("Topic").querySelectorAll("optgroup")].map((g) => g.label)).toContain("Older");
    change(select("Format"), "ndt");
    expect(nav.push).toHaveBeenCalledWith(`/${pickerTopicsForFormat("ndt")[0].code}`);
  });

  it("falls back to the default topic on a non-topic path", () => {
    nav.pathname = "/somewhere-else";
    mount(<TopicDocsPicker className="extra" />);
    expect(select("Topic").value).toBe("vcx27");
    expect(select("Topic").parentElement!.className).toContain("extra");
  });
});

describe("NewTopicFolderDialog", () => {
  it("creates a folder under the given parent on Create and closes", () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    mount(<NewTopicFolderDialog parentId={4} canEdit onClose={onClose} onCreate={onCreate} />);
    expect(bodyText()).toContain("The folder is added to the public catalogue.");
    expect(button("Create").disabled).toBe(true);
    change(document.querySelector("input[aria-label='Folder name']")!, "  Neg DAs ");
    click(button("Create"));
    expect(onCreate).toHaveBeenCalledWith("Neg DAs", 4);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("submits on Enter, for the top level, with moderator wording for non-editors", () => {
    const onCreate = vi.fn();
    mount(<NewTopicFolderDialog parentId={null} canEdit={false} onClose={() => {}} onCreate={onCreate} />);
    expect(bodyText()).toContain("A moderator reviews the folder before it appears.");
    const input = document.querySelector<HTMLInputElement>("input[aria-label='Folder name']")!;
    keyDown(input, "Enter");
    expect(onCreate).not.toHaveBeenCalled();
    change(input, "Ks");
    keyDown(input, "Enter");
    expect(onCreate).toHaveBeenCalledWith("Ks", null);
    expect(button("Suggest")).toBeDefined();
  });

  it("is closed when parentId is undefined, and Cancel closes", () => {
    const onClose = vi.fn();
    const view = mount(<NewTopicFolderDialog parentId={undefined} canEdit onClose={onClose} onCreate={() => {}} />);
    expect(bodyText()).toBe("");
    view.rerender(<NewTopicFolderDialog parentId={2} canEdit onClose={onClose} onCreate={() => {}} />);
    click(button("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clears the name each time it opens", () => {
    const view = mount(<NewTopicFolderDialog parentId={1} canEdit onClose={() => {}} onCreate={() => {}} />);
    change(document.querySelector("input[aria-label='Folder name']")!, "stale");
    view.rerender(<NewTopicFolderDialog parentId={undefined} canEdit onClose={() => {}} onCreate={() => {}} />);
    view.rerender(<NewTopicFolderDialog parentId={1} canEdit onClose={() => {}} onCreate={() => {}} />);
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Folder name']")!.value).toBe("");
  });
});

describe("OrganizeTopicsDialog", () => {
  const render = (state: OrganizeState, extra: { canEdit?: boolean; sending?: boolean } = {}) => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    mount(<OrganizeTopicsDialog state={state} canEdit={extra.canEdit ?? true} sending={extra.sending ?? false} onClose={onClose} onConfirm={onConfirm} />);
    return { onClose, onConfirm };
  };

  it("stays closed", () => {
    render({ phase: "closed" });
    expect(bodyText()).toBe("");
  });

  it("shows progress while sorting and an error message on failure", () => {
    render({ phase: "loading" });
    expect(bodyText()).toContain("Sorting the files…");
    cleanup();
    render({ phase: "error", error: "AI unavailable" });
    expect(bodyText()).toContain("AI unavailable");
    expect(button("Close")).toBeDefined();
  });

  it("lets a moderator move the files now", () => {
    const { onConfirm } = render({ phase: "ready", summary: "Organize 2 files", moves: 2, hasChange: true });
    expect(bodyText()).toContain("Organize 2 files");
    expect(bodyText()).toContain("Applying moves the files now");
    click(button("Move 2 files"));
    expect(onConfirm).toHaveBeenCalled();
    expect(button("Cancel")).toBeDefined();
  });

  it("uses the singular for one move", () => {
    render({ phase: "ready", summary: "s", moves: 1, hasChange: true });
    expect(button("Move 1 file")).toBeDefined();
  });

  it("sends for approval for non-moderators, and disables the button while sending", () => {
    render({ phase: "ready", summary: "s", moves: 3, hasChange: true }, { canEdit: false, sending: true });
    expect(bodyText()).toContain("Moderators review the reorganization before anything moves.");
    expect(button("Send for approval").disabled).toBe(true);
  });

  it("offers only Close when nothing would change", () => {
    const { onClose } = render({ phase: "ready", summary: "Already organized.", moves: 0, hasChange: false });
    expect(bodyText()).toContain("Already organized.");
    expect(bodyText()).not.toContain("Applying moves");
    expect(document.body.textContent).not.toContain("Send for approval");
    click(button("Close"));
    expect(onClose).toHaveBeenCalled();
  });
});
