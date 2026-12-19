// @vitest-environment jsdom
/**
 * @fileoverview `useLinkedItem`'s `settled` argument: an id that isn't found
 * yet is `pending` (not `missing`) until the panel's account merge settles,
 * and a panel with no merge of its own (the default) behaves as before.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { useLinkedItem, type LinkedItem } from "../src/hooks/useLinkedItem";
import { renderHook, type RenderedHook } from "./helpers/render-hook";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));

let hook: RenderedHook<LinkedItem<HTMLDivElement>> | null = null;

async function linkedItem(search: string, ids: readonly string[] | null, settled?: boolean) {
  nav.params = new URLSearchParams(search);
  hook = await renderHook(() => useLinkedItem<HTMLDivElement>("round", ids, settled));
  return hook.result.current;
}

afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

describe("useLinkedItem settled", () => {
  it("reads an id that isn't here yet as pending while the merge runs", async () => {
    const item = await linkedItem("round=late", ["a"], false);
    expect(item).toMatchObject({ linkedId: "late", pending: true, missing: false });
  });

  it("is pending, not missing, while the ids are still loading and the merge runs", async () => {
    expect(await linkedItem("round=late", null, false)).toMatchObject({ pending: true, missing: false });
  });

  it("reads the same id as missing once the merge has settled", async () => {
    expect(await linkedItem("round=late", ["a"], true)).toMatchObject({ pending: false, missing: true });
  });

  it("is never pending for a found id, or without a param", async () => {
    expect(await linkedItem("round=a", ["a"], false)).toMatchObject({ pending: false, missing: false });
    await hook!.unmount();
    expect(await linkedItem("", ["a"], false)).toMatchObject({ linkedId: null, pending: false, missing: false });
  });

  it("defaults to settled for a panel with no account merge of its own", async () => {
    expect(await linkedItem("round=late", ["a"])).toMatchObject({ pending: false, missing: true });
    await hook!.unmount();
    expect(await linkedItem("round=late", null)).toMatchObject({ pending: false, missing: false });
  });
});
