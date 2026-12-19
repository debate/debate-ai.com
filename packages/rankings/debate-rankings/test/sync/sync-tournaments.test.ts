import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grabMock = vi.fn();
vi.mock("grab-url", () => ({ default: (...args: unknown[]) => grabMock(...args) }));

const { getTournamentNames } = await import("../../src/sync/sync-tournaments");

const link = (id: number, label: string) => `<a class="x" href="/index/tourn/index.mhtml?tourn_id=${id}">${label}</a>`;

describe("getTournamentNames", () => {
  beforeEach(() => {
    grabMock.mockReset();
    delete process.env.TABROOM_API_KEY;
  });
  afterEach(() => {
    delete process.env.TABROOM_API_KEY;
  });

  it("extracts, cleans and de-duplicates the names of tournament links", async () => {
    grabMock.mockResolvedValue({
      data: [
        link(1, "Harvard   Invitational"),
        link(2, "<span>Yale</span> Classic"),
        link(3, "Harvard Invitational"),
        link(4, "Tab"),
        link(5, "Home"),
        link(6, "see http://x.test"),
        '<a href="/other">Not a tournament</a>',
      ].join("\n"),
    });
    expect(await getTournamentNames()).toEqual(["Harvard Invitational", "Yale Classic"]);
  });

  it("caps the list at 100 names", async () => {
    grabMock.mockResolvedValue({
      data: Array.from({ length: 150 }, (_, i) => link(i, `Tournament number ${i}`)).join(""),
    });
    expect(await getTournamentNames()).toHaveLength(100);
  });

  it("sends the Tabroom cookie only when a key is configured", async () => {
    grabMock.mockResolvedValue({ data: "" });
    await getTournamentNames();
    expect(grabMock.mock.calls[0][1].headers).toBeUndefined();

    process.env.TABROOM_API_KEY = "secret";
    await getTournamentNames();
    expect(grabMock.mock.calls[1][1].headers.Cookie).toContain("TabroomToken=secret");
  });

  it("returns an empty list on an empty page or a failed request", async () => {
    grabMock.mockResolvedValueOnce({});
    expect(await getTournamentNames()).toEqual([]);
    grabMock.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    expect(await getTournamentNames()).toEqual([]);
  });
});
