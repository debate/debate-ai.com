// @vitest-environment jsdom
/** @fileoverview Debate History's **Open as doc**: save an expanded round to My Files and open it. */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  listDebateHistoryPage: vi.fn(),
  deleteDebateFromHistory: vi.fn(),
  saveRoundAsDoc: vi.fn(),
  linkRoundDoc: vi.fn(),
}));
vi.mock("../src/client", () => ({
  listDebateHistoryPage: (...args: unknown[]) => client.listDebateHistoryPage(...args),
  deleteDebateFromHistory: (...args: unknown[]) => client.deleteDebateFromHistory(...args),
  saveRoundAsDoc: (...args: unknown[]) => client.saveRoundAsDoc(...args),
  linkRoundDoc: (...args: unknown[]) => client.linkRoundDoc(...args),
  reasonDocHref: (id: number) => `/reason-editor?doc=${id}`,
}));

const { DebateHistory } = await import("../src/ui/DebateHistory");

const record = (id: string, topic: string, extra: Record<string, unknown> = {}) => ({
  id,
  topic,
  ...extra,
  botName: "Bot",
  stance: "for",
  outcome: "",
  createdAt: 1_700_000_000,
  history: [{ sender: "User", text: `my case on ${topic}` }],
});

const buttonNamed = (m: Mounted, name: string) =>
  [...m.container.querySelectorAll("button")].find((button) => button.textContent?.trim() === name) ?? null;

let mounted: Mounted | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.clearAllMocks();
});

async function mountExpanded(
  props: { onOpenDoc?: (href: string) => void; docsUrl?: string; apiBaseUrl?: string } = {},
  first: Record<string, unknown> = {},
) {
  client.listDebateHistoryPage.mockResolvedValue({ debates: [record("1", "Tariffs", first), record("2", "Nukes")] });
  client.linkRoundDoc.mockResolvedValue(true);
  mounted = await mount(<DebateHistory onBack={() => {}} initialExpandedId="1" {...props} />);
  return mounted;
}

describe("DebateHistory Open as doc", () => {
  it("only shows the button on the expanded round", async () => {
    const m = await mountExpanded();
    const buttons = [...m.container.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Open as doc");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute("aria-label")).toBe("Open “Tariffs” as a doc in the REASON editor");
  });

  it("saves the round as an HTML doc and opens the editor on it", async () => {
    const onOpenDoc = vi.fn();
    client.saveRoundAsDoc.mockResolvedValue({ id: 9, href: "/reason-editor?doc=9" });
    const m = await mountExpanded({ onOpenDoc, docsUrl: "/api/doc/documents" });

    await click(buttonNamed(m, "Open as doc")!);

    expect(client.saveRoundAsDoc).toHaveBeenCalledTimes(1);
    const [doc, options] = client.saveRoundAsDoc.mock.calls[0] as [{ title: string; html: string }, { docsUrl?: string }];
    expect(doc.title).toBe("Practice round: Tariffs");
    expect(doc.html).toContain('<h1 class="pmd-pocket">Tariffs</h1>');
    expect(doc.html).toContain("my case on Tariffs");
    expect(doc.html).not.toContain("my case on Nukes");
    expect(options).toEqual({ docsUrl: "/api/doc/documents" });
    expect(onOpenDoc).toHaveBeenCalledWith("/reason-editor?doc=9");
    expect(m.container.textContent).toContain("Saved “Tariffs” to your files. Opening it…");
  });

  it("shows the reason under the round and stays put when saving fails", async () => {
    const onOpenDoc = vi.fn();
    client.saveRoundAsDoc.mockRejectedValue(
      new Error("Couldn't save this round to your files: Sign in to save this to your files."),
    );
    const m = await mountExpanded({ onOpenDoc });

    await click(buttonNamed(m, "Open as doc")!);

    expect(onOpenDoc).not.toHaveBeenCalled();
    const alert = m.container.querySelector('[data-testid="debate-history-remove"] [role="alert"]');
    expect(alert?.textContent).toBe("Couldn't save this round to your files: Sign in to save this to your files.");
    // The button is usable again for a retry, and a success clears the error.
    client.saveRoundAsDoc.mockResolvedValue({ id: 3, href: "/reason-editor?doc=3" });
    await click(buttonNamed(m, "Open as doc")!);
    expect(onOpenDoc).toHaveBeenCalledWith("/reason-editor?doc=3");
    expect(m.container.querySelector('[data-testid="debate-history-remove"] [role="alert"]')).toBeNull();
  });

  it("disables the button while saving so a double click makes one doc", async () => {
    let finish!: (value: { id: number; href: string }) => void;
    client.saveRoundAsDoc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onOpenDoc = vi.fn();
    const m = await mountExpanded({ onOpenDoc });

    await click(buttonNamed(m, "Open as doc")!);
    const busy = buttonNamed(m, "Saving…")!;
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    await click(busy);
    expect(client.saveRoundAsDoc).toHaveBeenCalledTimes(1);

    await flush(() => finish({ id: 5, href: "/reason-editor?doc=5" }));
    expect(onOpenDoc).toHaveBeenCalledTimes(1);
    // Linked now, so the round offers its saved doc, enabled again.
    expect(buttonNamed(m, "Open saved doc")!.disabled).toBe(false);
  });

  it("links the new doc to the round, then offers Open saved doc instead of another save", async () => {
    const onOpenDoc = vi.fn();
    client.saveRoundAsDoc.mockResolvedValue({ id: 9, href: "/reason-editor?doc=9" });
    const m = await mountExpanded({ onOpenDoc, apiBaseUrl: "/api/vsbot" });

    await click(buttonNamed(m, "Open as doc")!);

    expect(client.linkRoundDoc).toHaveBeenCalledWith("1", 9, { baseUrl: "/api/vsbot" });
    expect(buttonNamed(m, "Open as doc")).toBeNull();
    await click(buttonNamed(m, "Open saved doc")!);
    expect(client.saveRoundAsDoc).toHaveBeenCalledTimes(1);
    expect(onOpenDoc).toHaveBeenLastCalledWith("/reason-editor?doc=9");
    expect(m.container.textContent).toContain("Opening the doc saved from “Tariffs”…");
  });

  it("opens a round's saved doc without making a new file", async () => {
    const onOpenDoc = vi.fn();
    const m = await mountExpanded({ onOpenDoc }, { savedDocId: 42 });

    expect(buttonNamed(m, "Open as doc")).toBeNull();
    const open = buttonNamed(m, "Open saved doc")!;
    expect(open.getAttribute("aria-label")).toBe("Open the doc saved from “Tariffs” in the REASON editor");
    await click(open);

    expect(client.saveRoundAsDoc).not.toHaveBeenCalled();
    expect(client.linkRoundDoc).not.toHaveBeenCalled();
    expect(onOpenDoc).toHaveBeenCalledWith("/reason-editor?doc=42");
  });

  it("Save new copy saves another doc and re-links the round to it", async () => {
    const onOpenDoc = vi.fn();
    client.saveRoundAsDoc.mockResolvedValue({ id: 50, href: "/reason-editor?doc=50" });
    const m = await mountExpanded({ onOpenDoc }, { savedDocId: 42 });

    await click(buttonNamed(m, "Save new copy")!);

    expect(client.saveRoundAsDoc).toHaveBeenCalledTimes(1);
    expect(client.linkRoundDoc).toHaveBeenCalledWith("1", 50, { baseUrl: undefined });
    expect(onOpenDoc).toHaveBeenCalledWith("/reason-editor?doc=50");
    await click(buttonNamed(m, "Open saved doc")!);
    expect(onOpenDoc).toHaveBeenLastCalledWith("/reason-editor?doc=50");
  });

  it("still opens the new doc when linking it fails, and keeps Open as doc", async () => {
    const onOpenDoc = vi.fn();
    client.saveRoundAsDoc.mockResolvedValue({ id: 7, href: "/reason-editor?doc=7" });
    const m = await mountExpanded({ onOpenDoc });
    client.linkRoundDoc.mockRejectedValue(new Error("Couldn't link this round to its doc"));

    await click(buttonNamed(m, "Open as doc")!);

    expect(onOpenDoc).toHaveBeenCalledWith("/reason-editor?doc=7");
    expect(buttonNamed(m, "Open as doc")).not.toBeNull();
    expect(m.container.querySelector('[data-testid="debate-history-remove"] [role="alert"]')).toBeNull();
  });

  it("keeps Open as doc when the store keeps no link (linked: false)", async () => {
    client.saveRoundAsDoc.mockResolvedValue({ id: 8, href: "/reason-editor?doc=8" });
    const m = await mountExpanded({ onOpenDoc: vi.fn() });
    client.linkRoundDoc.mockResolvedValue(false);

    await click(buttonNamed(m, "Open as doc")!);

    expect(buttonNamed(m, "Open saved doc")).toBeNull();
  });
});
