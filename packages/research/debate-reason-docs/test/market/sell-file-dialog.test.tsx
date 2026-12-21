/** @vitest-environment jsdom */
/**
 * @fileoverview "Sell…" dialog: the free outline preview, price validation,
 * listing and delisting, and the signed-out state.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const hoisted = vi.hoisted(() => ({
  sellFile: vi.fn(),
  stopSelling: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  session: { isAuthenticated: true, user: { id: "u1" } } as Record<string, unknown>,
  docs: [] as Array<Record<string, unknown>>,
  loadStoredCmir: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: hoisted.toast }));
vi.mock("@debate-ai/file-market/client", () => ({ sellFile: hoisted.sellFile, stopSelling: hoisted.stopSelling }));
vi.mock("../../src/session", () => ({ useReasonSession: () => hoisted.session }));
vi.mock("../../src/docs/ReasonDocsProvider", () => ({ useReasonDocs: () => ({ documents: hoisted.docs }) }));
vi.mock("../../src/lib/debate-editor/lazy-stored-cmir", () => ({ loadStoredCmir: hoisted.loadStoredCmir }));

import { SellFileDialog } from "../../src/market/SellFileDialog";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mockFetch, mount } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  hoisted.sellFile.mockReset();
  hoisted.stopSelling.mockReset();
  hoisted.loadStoredCmir.mockReset();
  hoisted.toast.success.mockReset();
  hoisted.toast.error.mockReset();
  hoisted.session = { isAuthenticated: true, user: { id: "u1" } };
  hoisted.docs = [{ id: 3, title: "Space aff", content: "<h1>Pocket Space</h1><h2>Hat Launch</h2><p>card</p>", format: "html" }];
  mockFetch([{ match: "/api/market/listings", respond: { listing: null } }]);
});
afterEach(cleanup);

const priceInput = () => document.querySelector<HTMLInputElement>("input[aria-label='Price in US dollars']")!;

describe("SellFileDialog", () => {
  it("previews the file's headings and lists it at the default price", async () => {
    hoisted.sellFile.mockResolvedValue({ listing: { id: "l1", title: "Space aff", priceCents: 500 } });
    const onClose = vi.fn();
    mount(<SellFileDialog documentId={3} onClose={onClose} />);
    await flush();

    expect(bodyText()).toContain("Sell “Space aff”");
    expect(bodyText()).toContain("Pocket Space");
    expect(bodyText()).toContain("Hat Launch");
    expect(priceInput().value).toBe("5.00");
    expect(button(/^Sell/).textContent).toContain("Sell for $5.00");

    click(button(/^Sell/));
    await flush();

    expect(hoisted.sellFile).toHaveBeenCalledWith({
      documentId: 3,
      priceCents: 500,
      outline: expect.arrayContaining([expect.objectContaining({ text: "Pocket Space" })]),
    });
    expect(hoisted.toast.success.mock.calls[0][0]).toBe('"Space aff" is for sale at $5.00.');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("offers a copy-link action that writes the listing URL to the clipboard", async () => {
    hoisted.sellFile.mockResolvedValue({ listing: { id: "l1", title: "Space aff", priceCents: 500 } });
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    click(button(/^Sell/));
    await flush();
    const action = (hoisted.toast.success.mock.calls[0][1] as { action: { onClick: () => void } }).action;
    action.onClick();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain("l1");
    vi.unstubAllGlobals();
  });

  it("blocks an invalid price and shows why", async () => {
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    change(priceInput(), "0.01");
    expect(priceInput().getAttribute("aria-invalid")).toBe("true");
    expect(button(/^Sell/).disabled).toBe(true);
    expect(hoisted.sellFile).not.toHaveBeenCalled();
    change(priceInput(), "12");
    expect(button(/^Sell/).textContent).toContain("Sell for $12.00");
    expect(button(/^Sell/).disabled).toBe(false);
  });

  it("shows an existing listing, reprices it, and can stop selling", async () => {
    mockFetch([{ match: "/api/market/listings?documentId=3", respond: { listing: { id: "l7", priceCents: 1250 } } }]);
    hoisted.stopSelling.mockResolvedValue(undefined);
    const onClose = vi.fn();
    mount(<SellFileDialog documentId={3} onClose={onClose} />);
    await flush();
    expect(priceInput().value).toBe("12.50");
    expect(bodyText()).toContain("Already for sale at $12.50");
    expect(document.querySelector<HTMLAnchorElement>("a.underline")?.getAttribute("href")).toContain("l7");
    expect(button(/Update listing/).textContent).toContain("Update listing for $12.50");

    click(button("Stop selling"));
    await flush();
    expect(hoisted.stopSelling).toHaveBeenCalledWith("l7");
    expect(hoisted.toast.success).toHaveBeenCalledWith("No longer for sale. Anyone who bought it keeps it.");
    expect(onClose).toHaveBeenCalled();
  });

  it("reports failures to sell and to stop selling", async () => {
    mockFetch([{ match: "/api/market/listings?documentId=3", respond: { listing: { id: "l7", priceCents: 800 } } }]);
    hoisted.sellFile.mockRejectedValueOnce(new Error("Wallet closed")).mockRejectedValueOnce("x");
    hoisted.stopSelling.mockRejectedValueOnce(new Error("Gone")).mockRejectedValueOnce(42);
    const onClose = vi.fn();
    mount(<SellFileDialog documentId={3} onClose={onClose} />);
    await flush();

    click(button(/Update listing/));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Wallet closed");
    click(button(/Update listing/));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Could not list that file for sale.");

    click(button("Stop selling"));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Gone");
    click(button("Stop selling"));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Could not stop selling that file.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("treats a failed or erroring listing lookup as not for sale", async () => {
    mockFetch([{ match: "/api/market/listings", respond: { error: "no" }, status: 500 }]);
    const view = mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).not.toContain("Already for sale");
    view.unmount();

    globalThis.fetch = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).not.toContain("Already for sale");
    expect(priceInput().value).toBe("5.00");
  });

  it("asks a signed-out visitor to sign in and never looks up a listing", async () => {
    hoisted.session = { isAuthenticated: false, user: null };
    const { fn } = mockFetch([]);
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Sign in to sell your files.");
    expect(fn).not.toHaveBeenCalled();
    expect(button(/^Sell/).disabled).toBe(true);
  });

  it("stays closed without a document id", async () => {
    const { fn } = mockFetch([]);
    mount(<SellFileDialog documentId={null} onClose={() => {}} />);
    await flush();
    expect(fn).not.toHaveBeenCalled();
    expect(bodyText()).toBe("");
  });

  it("previews an impact file with short cites only", async () => {
    hoisted.docs = [
      {
        id: 3,
        title: "impact Util Good preseason.docx",
        content:
          "<h1>Util</h1><h4>Ratner 84 – Professor of Law, USC (Leonard, 12 Hofstra L. Rev. 723, AG)</h4><p>Card text</p>",
        format: "html",
      },
    ];
    hoisted.sellFile.mockResolvedValue({
      listing: { id: "l1", title: "impact Util Good preseason.docx", priceCents: 500 },
    });
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Ratner 84");
    expect(bodyText()).not.toContain("Hofstra");
    expect(bodyText()).not.toContain("Professor of Law");
    click(button(/^Sell/));
    await flush();
    expect(hoisted.sellFile).toHaveBeenCalledWith({
      documentId: 3,
      priceCents: 500,
      outline: [
        { level: 1, text: "Util" },
        { level: 4, text: "Ratner 84" },
      ],
    });
  });

  it("reads the headings of a stored .cmir through the editor engine", async () => {
    hoisted.docs = [{ id: 3, title: "", content: "AAAA", format: "cmir" }];
    hoisted.loadStoredCmir.mockResolvedValue({ storedContentToHtml: () => "<h1>From CMIR</h1>" });
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Sell “Untitled”");
    expect(bodyText()).toContain("From CMIR");
  });

  it("falls back to an empty preview when the engine cannot load", async () => {
    hoisted.docs = [{ id: 3, title: "Broken", content: "AAAA", format: "cmir" }];
    hoisted.loadStoredCmir.mockRejectedValue(new Error("chunk failed"));
    hoisted.sellFile.mockResolvedValue({ listing: { id: "l1", title: "Broken", priceCents: 500 } });
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).not.toContain("Reading the file's headings");
    click(button(/^Sell/));
    await flush();
    expect(hoisted.sellFile).toHaveBeenCalledWith({ documentId: 3, priceCents: 500, outline: [] });
  });

  it("keeps the Sell button off until the outline is read", async () => {
    let resolve!: (value: unknown) => void;
    hoisted.docs = [{ id: 3, title: "Slow", content: "AAAA", format: "cmir" }];
    hoisted.loadStoredCmir.mockReturnValue(new Promise((r) => (resolve = r)));
    mount(<SellFileDialog documentId={3} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Reading the file's headings");
    expect(button(/^Sell/).disabled).toBe(true);
    resolve({ storedContentToHtml: () => "<h1>Done</h1>" });
    await flush();
    expect(button(/^Sell/).disabled).toBe(false);
  });
});
