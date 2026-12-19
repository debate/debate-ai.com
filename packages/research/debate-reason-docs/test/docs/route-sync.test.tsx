/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { cleanup, flush, mount } from "../helpers/dom";
import { ReasonDocsRouteSync } from "../../src/docs/ReasonDocsRouteSync";

const nav = vi.hoisted(() => ({ pathname: "/reason-editor", search: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
}));

const docs = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../src/docs/ReasonDocsProvider", () => ({ useReasonDocs: () => docs.value }));

const user = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("../../src/docs/use-personal-username", () => ({ usePersonalUsername: () => user.name }));

const row = (id: number, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  parentId: null,
  isFolder: false,
  ...extra,
});

function setDocs(overrides: Record<string, unknown> = {}) {
  docs.value = {
    documents: [row(1, "Aff Answers"), row(2, "Neg Block")],
    topicItems: [row(-5, "Topic Starter", { topicCode: "core" })],
    activeId: null,
    topicDocument: null,
    loaded: true,
    openDocument: vi.fn(),
    selectTopicDocument: vi.fn(),
    openPublicByRef: vi.fn(async () => true),
    ...overrides,
  };
  return docs.value as {
    openDocument: ReturnType<typeof vi.fn>;
    selectTopicDocument: ReturnType<typeof vi.fn>;
    openPublicByRef: ReturnType<typeof vi.fn>;
  };
}

function visit(path: string, search = "") {
  nav.pathname = path;
  nav.search = new URLSearchParams(search);
  window.history.replaceState(null, "", path + (search ? `?${search}` : ""));
}

beforeEach(() => {
  user.name = null;
  visit("/reason-editor");
});
afterEach(() => {
  cleanup();
});

describe("ReasonDocsRouteSync", () => {
  it("renders nothing", () => {
    setDocs();
    const { container } = mount(<ReasonDocsRouteSync />);
    expect(container.innerHTML).toBe("");
  });

  it("waits for the documents to load before resolving the address", async () => {
    visit("/reason-editor", "doc=aff-answers");
    const api = setDocs({ loaded: false });
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openDocument).not.toHaveBeenCalled();
    expect(api.openPublicByRef).not.toHaveBeenCalled();
  });

  it("opens the owned document the query names, once", async () => {
    visit("/reason-editor", "doc=aff-answers");
    const api = setDocs();
    const view = mount(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openDocument).toHaveBeenCalledWith(1);
    view.rerender(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openDocument).toHaveBeenCalledTimes(1);
  });

  it("opens a public topic starter by its ?topic= name", async () => {
    visit("/reason-editor", "topic=topic-starter");
    const api = setDocs();
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(api.selectTopicDocument).toHaveBeenCalledWith(expect.objectContaining({ id: -5 }));
    expect(api.openDocument).not.toHaveBeenCalled();
  });

  it("opens a bare /<topic code> with no file selected", async () => {
    visit("/vcx27");
    const api = setDocs();
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(api.selectTopicDocument).not.toHaveBeenCalled();
    expect(api.openDocument).not.toHaveBeenCalled();
    expect(api.openPublicByRef).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/vcx27");
  });

  it("asks the server once for a name it cannot place, and does not repeat a miss", async () => {
    visit("/reason-editor", "doc=unknown-file");
    const api = setDocs({ openPublicByRef: vi.fn(async () => false) });
    const view = mount(<ReasonDocsRouteSync />);
    await flush();
    view.rerender(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openPublicByRef).toHaveBeenCalledTimes(1);
    expect(api.openPublicByRef).toHaveBeenCalledWith("unknown-file");
    // Once the lookup misses, the URL falls through to the first of the reader's files.
    expect(api.openDocument).toHaveBeenCalledTimes(1);
    expect(api.openDocument).toHaveBeenCalledWith(1);
  });

  it("does not drag the reader back to the URL's file after they open another", async () => {
    visit("/reason-editor", "doc=aff-answers");
    const api = setDocs();
    const view = mount(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openDocument).toHaveBeenCalledTimes(1);
    setDocs({ ...docs.value, activeId: 2, openDocument: api.openDocument });
    view.rerender(<ReasonDocsRouteSync />);
    await flush();
    expect(api.openDocument).toHaveBeenCalledTimes(1);
  });

  it("writes the open document's name into the address bar", async () => {
    visit("/reason-editor", "doc=1");
    setDocs({ activeId: 2 });
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(window.location.search).toContain("neg-block");
    expect(window.location.search).not.toContain("doc=1");
  });

  it("names a topic starter at its topic address", async () => {
    setDocs({ topicDocument: row(-5, "Topic Starter") });
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(window.location.pathname).toContain("topic-starter");
  });

  it("leaves other pages' addresses alone", async () => {
    visit("/videos");
    setDocs({ activeId: 2 });
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(window.location.pathname).toBe("/videos");
    expect(window.location.search).toBe("");
  });

  it("leaves the address alone while nothing is open", async () => {
    visit("/reason-editor", "x=1");
    setDocs();
    mount(<ReasonDocsRouteSync />);
    await flush();
    expect(window.location.search).toBe("?x=1");
  });
});
