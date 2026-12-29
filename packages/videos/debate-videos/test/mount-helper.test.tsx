// @vitest-environment jsdom
/**
 * @fileoverview The mounting harness unmounts what a test left mounted, so
 * no component can update after its file's jsdom is gone (#3380).
 */

import { useEffect } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { mount, renderHook } from "./helpers/mount";

/** Names whose cleanup ran. A plain array, since Vitest clears mock calls between tests. */
const cleanedUp: string[] = [];

function Probe({ name }: { name: string }) {
  useEffect(() => () => void cleanedUp.push(name), [name]);
  return <p>{name}</p>;
}

// Most files empty the body themselves; the harness has to cope with that.
afterEach(() => {
  document.body.innerHTML = "";
});

// Each pair runs in order: the second test sees what happened after the first.
describe("mount", () => {
  it("leaves two components and a hook mounted", async () => {
    await mount(<Probe name="first" />);
    await mount(<Probe name="second" />);
    await renderHook(() => useEffect(() => () => void cleanedUp.push("hook"), []));
    expect(cleanedUp).toEqual([]);
  });

  it("has unmounted all of them by the next test", () => {
    expect(cleanedUp).toEqual(["first", "second", "hook"]);
    cleanedUp.length = 0;
  });

  it("lets a test unmount for itself", async () => {
    const { container, unmount } = await mount(<Probe name="own" />);
    await unmount();
    expect(cleanedUp).toEqual(["own"]);
    expect(container.isConnected).toBe(false);
  });

  it("does not unmount that one a second time", () => {
    expect(cleanedUp).toEqual(["own"]);
  });
});
