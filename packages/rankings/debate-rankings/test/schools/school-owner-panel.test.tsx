// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SchoolPageData } from "../../src/schools/school-claims";
import { click, flush, mount, renderHook, type Mounted } from "../helpers/mount";

const api = vi.hoisted(() => ({ fetchSchoolPage: vi.fn(), fetchSchoolMessages: vi.fn() }));
vi.mock("../../src/schools/school-claims", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/schools/school-claims")>()),
  fetchSchoolPage: api.fetchSchoolPage,
}));
vi.mock("../../src/schools/school-messages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/schools/school-messages")>()),
  fetchSchoolMessages: api.fetchSchoolMessages,
}));

const { SchoolOwnerPanel, useSchoolPageData } = await import("../../src/schools/ui/SchoolOwnerPanel");

const page = (over: Partial<SchoolPageData> = {}): SchoolPageData => ({
  slug: "nueva",
  name: "Nueva School",
  logo: null,
  owners: [],
  members: [],
  canManage: false,
  ...over,
});

let view: Mounted | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});
beforeEach(() => {
  api.fetchSchoolPage.mockReset();
  api.fetchSchoolMessages.mockReset();
  api.fetchSchoolMessages.mockResolvedValue([]);
});

describe("SchoolOwnerPanel", () => {
  it("renders nothing until the data loads", async () => {
    view = await mount(<SchoolOwnerPanel data={null} />);
    expect(view.container.innerHTML).toBe("");
  });

  it("invites visitors to claim an unclaimed school", async () => {
    view = await mount(<SchoolOwnerPanel data={page()} />);
    const link = view.container.querySelector("a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/settings?category=my-school");
    expect(view.container.textContent).toContain("Coach here? Claim this school.");
  });

  it.each([
    ["has a logo", { logo: "data:image/png;base64,AAAA" }],
    ["has an owner", { owners: [{ name: "Pat", role: "coach" as const }] }],
    ["has roster members", { members: [{ id: "1", kind: "team" as const, name: "AW" }] }],
  ])("shows nothing once the school %s", async (_label, over) => {
    view = await mount(<SchoolOwnerPanel data={page(over as Partial<SchoolPageData>)} />);
    expect(view.container.innerHTML).toBe("");
  });

  it("shows the coach message inbox when the viewer can manage the school", async () => {
    api.fetchSchoolMessages.mockResolvedValue([
      {
        id: 1,
        body: "Looking for a novice coach.",
        senderName: "Alex",
        senderId: "u1",
        createdAt: Date.UTC(2026, 0, 15, 12),
        readAt: null,
      },
    ]);
    view = await mount(<SchoolOwnerPanel data={page({ canManage: true })} />);
    await flush();
    expect(api.fetchSchoolMessages).toHaveBeenCalledWith("nueva");
    const inbox = view.container.querySelector('[data-testid="school-messages-inbox"]');
    expect(inbox?.textContent).toContain("Messages for coaches");
    expect(inbox?.textContent).toContain("Looking for a novice coach.");
    expect(inbox?.textContent).toContain("Alex");
  });

  it("says the inbox failed to load, not that it is empty, and loads it on Try again", async () => {
    api.fetchSchoolMessages.mockRejectedValueOnce(new Error("The server is busy."));
    view = await mount(<SchoolOwnerPanel data={page({ canManage: true })} />);
    await flush();
    expect(view.container.textContent).toContain("The server is busy.");
    expect(view.container.textContent).not.toContain("No messages yet.");
    const retry = [...view.container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    await click(retry);
    await flush();
    expect(api.fetchSchoolMessages).toHaveBeenCalledTimes(2);
    expect(view.container.textContent).toContain("No messages yet.");
    expect(view.container.textContent).not.toContain("The server is busy.");
  });
});

describe("useSchoolPageData", () => {
  it("loads the page and reloads, clearing stale data, when the slug changes", async () => {
    api.fetchSchoolPage.mockImplementation(async (slug: string) => page({ slug }));
    const seen: (string | undefined)[] = [];
    function Harness({ slug }: { slug: string }) {
      const [data] = useSchoolPageData(slug);
      seen.push(data?.slug);
      return <span>{data?.slug ?? "none"}</span>;
    }
    view = await mount(<Harness slug="nueva" />);
    await flush();
    expect(view.container.textContent).toBe("nueva");
    await view.rerender(<Harness slug="carlmont" />);
    await flush();
    expect(api.fetchSchoolPage).toHaveBeenLastCalledWith("carlmont");
    expect(view.container.textContent).toBe("carlmont");
    // The previous school's data is cleared while the next one loads.
    expect(seen).toContain(undefined);
    expect(seen.indexOf("carlmont")).toBeGreaterThan(seen.lastIndexOf(undefined));
  });

  it("ignores a response that arrives after unmount and swallows failures", async () => {
    let resolve!: (v: SchoolPageData) => void;
    api.fetchSchoolPage.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const hook = await renderHook(() => useSchoolPageData("nueva")[0]);
    await hook.unmount();
    resolve(page());
    await flush();
    expect(hook.result.current).toBeNull();

    api.fetchSchoolPage.mockRejectedValueOnce(new Error("404"));
    const failing = await renderHook(() => useSchoolPageData("missing")[0]);
    await flush();
    expect(failing.result.current).toBeNull();
    await failing.unmount();
  });
});
