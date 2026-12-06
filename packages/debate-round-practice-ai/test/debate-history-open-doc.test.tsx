// @vitest-environment jsdom
/** @fileoverview Debate History's **Open as doc**: save an expanded round to My Files and open it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const client = vi.hoisted(() => ({
  listDebateHistoryPage: vi.fn(),
  deleteDebateFromHistory: vi.fn(),
  saveRoundAsDoc: vi.fn(),
}));
vi.mock("../src/client", () => ({
  listDebateHistoryPage: (...args: unknown[]) => client.listDebateHistoryPage(...args),
  deleteDebateFromHistory: (...args: unknown[]) => client.deleteDebateFromHistory(...args),
  saveRoundAsDoc: (...args: unknown[]) => client.saveRoundAsDoc(...args),
}));

const { DebateHistory } = await import("../src/ui/DebateHistory");

const record = (id: string, topic: string) => ({
  id,
  topic,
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

async function mountExpanded(props: { onOpenDoc?: (href: string) => void; docsUrl?: string } = {}) {
  client.listDebateHistoryPage.mockResolvedValue({ debates: [record("1", "Tariffs"), record("2", "Nukes")] });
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
    expect(buttonNamed(m, "Open as doc")!.disabled).toBe(false);
  });
});
