// @vitest-environment jsdom
/**
 * @fileoverview `DailyBestCardWithIdentity` passes the page's `?comment=` param
 * to `DailyBestCardPanel` as `linkedCommentId` (the link Settings → More saved
 * work → Best-card comments → Manage puts on each row), alongside the
 * signed-in visitor's derived contributor id.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  props: [] as Array<Record<string, unknown>>,
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.params }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: null }) }));
vi.mock("@debate-ai/community", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/community")>()),
  DailyBestCardPanel: (props: Record<string, unknown>) => {
    mocks.props.push(props);
    return null;
  },
}));

let root: Root | null = null;

async function render(search: string) {
  mocks.params = new URLSearchParams(search);
  mocks.props.length = 0;
  const { DailyBestCardWithIdentity } = await import("../../../src/components/research/identity/DailyBestCardWithIdentity");
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root!.render(<DailyBestCardWithIdentity />));
  return mocks.props.at(-1);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe("DailyBestCardWithIdentity", () => {
  it("passes ?comment= through as linkedCommentId", async () => {
    expect(await render("comment=dbc-comment-1")).toMatchObject({ linkedCommentId: "dbc-comment-1" });
  });

  it("passes null without the param", async () => {
    expect(await render("")).toMatchObject({ linkedCommentId: null });
  });
});
