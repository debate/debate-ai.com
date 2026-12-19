/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.search }));

import {
  FAVORITE_REFERENCES_STORAGE_KEY,
  readFavoriteReferences,
  toggleFavoriteReference,
  type FavoriteReference,
} from "@debate-ai/reading-mode/favorites";
import {
  FavoriteReferencesPanel,
  favoriteMatches,
  favoriteMetaLine,
  favoriteSourceHref,
  favoriteStarredOnHref,
} from "../../../src/components/research/FavoriteReferencesPanel";
import { bodyText, button, change, cleanup, click, flush, installDomShims, mount } from "../../helpers/dom";

const HARPERS: FavoriteReference = {
  id: "ref-harpers1",
  citation: "Ackerman, Elliot, et al. “A Letter on Justice and Open Debate.” Harper’s Magazine, July 7, 2020.",
  url: "https://harpers.org/a-letter-on-justice-and-open-debate/",
  title: "A Letter on Justice and Open Debate",
  authors: "Ackerman",
  year: "2020",
  publication: "Harper’s Magazine",
  page: "/docs/guides/free-speech",
  savedAt: 2,
};
const BOOK: FavoriteReference = {
  id: "ref-book1",
  citation: "Afary, Janet, and Kevin B. Anderson. Foucault and the Iranian Revolution. 2005.",
  savedAt: 1,
};

const store = (favorites: FavoriteReference[]) =>
  localStorage.setItem(FAVORITE_REFERENCES_STORAGE_KEY, JSON.stringify(favorites));
const items = () => [...document.querySelectorAll<HTMLLIElement>("li[data-reference-id]")];
const ids = () => items().map((item) => item.dataset.referenceId);

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  mocks.search = new URLSearchParams();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("favorite reference helpers", () => {
  it("link only an http(s) source", () => {
    expect(favoriteSourceHref(HARPERS)).toBe(HARPERS.url);
    expect(favoriteSourceHref({ url: "javascript:alert(1)" })).toBeNull();
    expect(favoriteSourceHref({ url: "/relative" })).toBeNull();
    expect(favoriteSourceHref({})).toBeNull();
  });

  it("link only a same-site docs or journal page it was starred on", () => {
    expect(favoriteStarredOnHref(HARPERS)).toBe("/docs/guides/free-speech");
    expect(favoriteStarredOnHref({ page: "/journal" })).toBe("/journal");
    expect(favoriteStarredOnHref({ page: "//evil.example/docs" })).toBeNull();
    expect(favoriteStarredOnHref({ page: "/docsy" })).toBeNull();
    expect(favoriteStarredOnHref({ page: "https://debate-ai.com/docs" })).toBeNull();
  });

  it("join what the favorite has into its meta line", () => {
    expect(favoriteMetaLine(HARPERS)).toBe("Ackerman · 2020 · Harper’s Magazine");
    expect(favoriteMetaLine({ authors: " ", year: "2005" })).toBe("2005");
    expect(favoriteMetaLine(BOOK)).toBe("");
  });

  it("match every word of a filter across the fields", () => {
    expect(favoriteMatches(HARPERS, "")).toBe(true);
    expect(favoriteMatches(HARPERS, "ackerman 2020")).toBe(true);
    expect(favoriteMatches(HARPERS, "harper’s JUSTICE")).toBe(true);
    expect(favoriteMatches(HARPERS, "ackerman foucault")).toBe(false);
    expect(favoriteMatches(BOOK, "foucault")).toBe(true);
  });
});

describe("FavoriteReferencesPanel", () => {
  it("tells a reader with no favorites how to star one", async () => {
    mount(<FavoriteReferencesPanel />);
    await flush();
    expect(bodyText()).toContain("No favorite references yet");
    expect(document.querySelector('input[type="search"]')).toBeNull();
  });

  it("lists favorites newest first with their links", async () => {
    store([BOOK, HARPERS]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    expect(ids()).toEqual(["ref-harpers1", "ref-book1"]);
    expect(bodyText()).toContain("2 sources");
    const [harpers, book] = items();
    expect(harpers.textContent).toContain("Ackerman · 2020 · Harper’s Magazine");
    const source = harpers.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(source.getAttribute("href")).toBe(HARPERS.url);
    expect(source.rel).toContain("noopener");
    expect(harpers.querySelector('a[href="/docs/guides/free-speech"]')?.textContent).toContain("Starred on");
    // A favorite with no title is headed by its citation, without links it doesn't have.
    expect(book.textContent).toContain("Foucault and the Iranian Revolution");
    expect(book.querySelector("a")).toBeNull();
  });

  it("filters by any field and says when nothing matches", async () => {
    store([HARPERS, BOOK]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    change(input, "foucault");
    expect(ids()).toEqual(["ref-book1"]);
    change(input, "nothing-like-this");
    expect(ids()).toEqual([]);
    expect(bodyText()).toContain("No favorite matches “nothing-like-this”");
  });

  it("removes a favorite from the store and the list", async () => {
    store([HARPERS, BOOK]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    click(document.querySelector('button[aria-label="Remove A Letter on Justice and Open Debate from favorites"]')!);
    await flush();
    expect(readFavoriteReferences().map((favorite) => favorite.id)).toEqual(["ref-book1"]);
    expect(ids()).toEqual(["ref-book1"]);
  });

  it("picks up a favorite starred elsewhere in this tab", async () => {
    mount(<FavoriteReferencesPanel />);
    await flush();
    act(() => {
      toggleFavoriteReference(HARPERS);
    });
    expect(ids()).toEqual(["ref-harpers1"]);
  });

  it("copies a citation", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    store([BOOK]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    click(button("Copy citation"));
    await flush();
    expect(writeText).toHaveBeenCalledWith(BOOK.citation);
    expect(button("Copied")).toBeTruthy();
  });

  it("keeps the button label when the clipboard refuses", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    store([BOOK]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    click(button("Copy citation"));
    await flush();
    expect(bodyText()).not.toContain("Copied");
  });

  it("outlines and scrolls to the favorite a ?reference= link names, whatever the filter", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    mocks.search = new URLSearchParams({ reference: "ref-book1" });
    store([HARPERS, BOOK]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    const linked = items().find((item) => item.dataset.referenceId === "ref-book1")!;
    expect(linked.getAttribute("aria-current")).toBe("true");
    expect(items().filter((item) => item.hasAttribute("aria-current"))).toHaveLength(1);
    expect(scroll).toHaveBeenCalledTimes(1);
    change(document.querySelector<HTMLInputElement>('input[type="search"]')!, "ackerman");
    expect(ids()).toEqual(["ref-book1", "ref-harpers1"]);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("notes a linked favorite that isn't in this browser", async () => {
    store([HARPERS]);
    mount(<FavoriteReferencesPanel linkedReferenceId="ref-gone" />);
    await flush();
    expect(bodyText()).toContain("The linked reference isn't among this browser's favorites");
    expect(items().some((item) => item.hasAttribute("aria-current"))).toBe(false);
  });

  it("ignores a malformed ?reference= value", async () => {
    mocks.search = new URLSearchParams({ reference: "../settings" });
    store([HARPERS]);
    mount(<FavoriteReferencesPanel />);
    await flush();
    expect(bodyText()).not.toContain("The linked reference");
  });
});
