/** @vitest-environment jsdom */
import { act, useContext } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AppRouter, resolveRoute } from "../../src/host/AppRouter";
import { navigate } from "../../src/host/history";
import { NotFoundSignal, RedirectSignal, RouteParamsContext } from "../../src/host/route-context";
import type { AppRoute } from "../../src/routes";
import { button, click, cleanup, flush, installDomShims, mount } from "../helpers/dom";

const page = (name: string) => ({ default: () => <p data-testid="page">{name}</p> });
const route = (pattern: string, name = pattern, layout?: AppRoute["layout"]): AppRoute => ({
  pattern,
  load: async () => page(name),
  ...(layout ? { layout } : {}),
});

function ParamsPage() {
  const params = useContext(RouteParamsContext);
  return <p data-testid="page">{JSON.stringify(params)}</p>;
}

const shown = () => document.querySelector("[data-testid=page]")?.textContent ?? null;
const setHash = (hash: string) => {
  window.location.hash = hash;
};

beforeAll(() => installDomShims());
beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("resolveRoute", () => {
  const routes = [route("/videos/[category]", "dynamic"), route("/videos/live", "static"), route("/[...rest]", "catch-all")];

  it("returns null when nothing matches", () => {
    expect(resolveRoute([route("/a")], "/b")).toBeNull();
  });

  it("binds the dynamic segments of the matching pattern", () => {
    const match = resolveRoute(routes, "/videos/debate")!;
    expect(match.route.pattern).toBe("/videos/[category]");
    expect(match.params).toEqual({ category: "debate" });
  });

  it("prefers the more specific pattern", async () => {
    const match = resolveRoute(routes, "/videos/live")!;
    expect(match.route.pattern).toBe("/videos/live");
    expect(resolveRoute(routes, "/anything/else")!.route.pattern).toBe("/[...rest]");
  });
});

describe("AppRouter", () => {
  it("renders the page the fragment names, defaulting to /", async () => {
    mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
    await flush();
    expect(shown()).toBe("home");
    act(() => navigate("/about"));
    await flush();
    expect(shown()).toBe("about");
  });

  it("follows the browser's hash changes", async () => {
    mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
    await flush();
    act(() => {
      setHash("#/about");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await flush();
    expect(shown()).toBe("about");
  });

  it("hands the route's params to the page", async () => {
    mount(<AppRouter routes={[{ pattern: "/videos/[category]/[id]", load: async () => ({ default: ParamsPage }) }]} />);
    act(() => navigate("/videos/policy/42?x=1"));
    await flush();
    expect(JSON.parse(shown()!)).toEqual({ category: "policy", id: "42" });
  });

  it("shows a not-found view with a way back for an unknown address", async () => {
    mount(<AppRouter routes={[route("/", "home")]} />);
    act(() => navigate("/nope"));
    await flush();
    expect(document.body.textContent).toContain("Page not found");
    expect(document.querySelector("a")!.getAttribute("href")).toBe("#/videos");
  });

  it("wraps the page in its layout", async () => {
    const layout: AppRoute["layout"] = async () => ({
      default: ({ children }: { children: React.ReactNode }) => <section data-testid="layout">{children}</section>,
    });
    mount(<AppRouter routes={[route("/", "home", layout)]} />);
    await flush();
    expect(document.querySelector("[data-testid=layout] [data-testid=page]")!.textContent).toBe("home");
  });

  it("loads each page module once however often it is shown", async () => {
    const load = vi.fn(async () => page("a"));
    const routes: AppRoute[] = [{ pattern: "/a", load }, route("/b")];
    mount(<AppRouter routes={routes} />);
    act(() => navigate("/a"));
    await flush();
    act(() => navigate("/b"));
    await flush();
    act(() => navigate("/a"));
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
  });

  describe("error boundary", () => {
    const throwing = (error: unknown): AppRoute => ({
      pattern: "/boom",
      load: async () => ({
        default: () => {
          throw error;
        },
      }),
    });

    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it("renders the not-found view for notFound()", async () => {
      mount(<AppRouter routes={[throwing(new NotFoundSignal())]} />);
      act(() => navigate("/boom"));
      await flush();
      expect(document.body.textContent).toContain("Page not found");
    });

    it("renders nothing for redirect()", async () => {
      const view = mount(<AppRouter routes={[throwing(new RedirectSignal("/elsewhere"))]} />);
      act(() => navigate("/boom"));
      await flush();
      expect(view.container.innerHTML).toBe("");
    });

    it("shows the crash message with a retry that re-renders the page", async () => {
      let broken = true;
      const routes: AppRoute[] = [
        {
          pattern: "/boom",
          load: async () => ({
            default: () => {
              if (broken) throw new Error("kaboom");
              return <p data-testid="page">fixed</p>;
            },
          }),
        },
      ];
      mount(<AppRouter routes={routes} />);
      act(() => navigate("/boom"));
      await flush();
      expect(document.body.textContent).toContain("Something went wrong");
      expect(document.body.textContent).toContain("kaboom");
      broken = false;
      click(button("Try again"));
      await flush();
      expect(shown()).toBe("fixed");
    });

    it("stringifies a thrown non-error", async () => {
      mount(<AppRouter routes={[throwing("plain string")]} />);
      act(() => navigate("/boom"));
      await flush();
      expect(document.body.textContent).toContain("plain string");
    });

    it("clears the error when navigating to another page", async () => {
      mount(<AppRouter routes={[throwing(new Error("bad")), route("/ok", "fine")]} />);
      act(() => navigate("/boom"));
      await flush();
      expect(document.body.textContent).toContain("Something went wrong");
      act(() => navigate("/ok"));
      await flush();
      expect(shown()).toBe("fine");
    });
  });

  describe("in-app anchors", () => {
    // Registered after the router's own listener, so it sees whether the
    // router handled the click, then keeps jsdom from following the link.
    function click1(el: Element, init: MouseEventInit = {}) {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
      let routerHandled = false;
      document.addEventListener(
        "click",
        (e) => {
          routerHandled = e.defaultPrevented;
          e.preventDefault();
        },
        { once: true },
      );
      act(() => {
        el.dispatchEvent(event);
      });
      return { defaultPrevented: routerHandled };
    }

    function setup(anchorProps: Record<string, string> = { href: "/about" }) {
      const container = document.createElement("div");
      container.innerHTML = `<a id="link" ${Object.entries(anchorProps)
        .map(([k, v]) => `${k}="${v}"`)
        .join(" ")}>go</a>`;
      document.body.appendChild(container);
      return container.querySelector("a")!;
    }

    it("routes a hand-written absolute-path anchor through the app", async () => {
      mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
      await flush();
      const link = setup();
      const event = click1(link);
      await flush();
      expect(shown()).toBe("about");
      expect(window.location.hash).toBe("#/about");
      expect(event.defaultPrevented).toBe(true);
      link.parentElement!.remove();
    });

    it.each([
      ["a modified click", { metaKey: true }],
      ["a middle click", { button: 1 }],
      ["a ctrl click", { ctrlKey: true }],
      ["a shift click", { shiftKey: true }],
      ["an alt click", { altKey: true }],
    ])("leaves %s alone", async (_label, init) => {
      mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
      await flush();
      const link = setup();
      click1(link, init);
      await flush();
      expect(shown()).toBe("home");
      link.parentElement!.remove();
    });

    it.each([
      ["an external URL", { href: "https://example.com/x" }],
      ["a protocol-relative URL", { href: "//example.com/x" }],
      ["a relative href", { href: "about" }],
      ["a new-tab link", { href: "/about", target: "_blank" }],
      ["a download link", { href: "/about", download: "" }],
    ])("leaves %s to the browser", async (_label, props) => {
      mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
      await flush();
      const link = setup(props);
      click1(link);
      await flush();
      expect(shown()).toBe("home");
      link.parentElement!.remove();
    });

    it("stops intercepting once unmounted", async () => {
      const view = mount(<AppRouter routes={[route("/", "home"), route("/about", "about")]} />);
      await flush();
      view.unmount();
      const link = setup();
      const event = click1(link);
      expect(window.location.hash).toBe("");
      expect(event.defaultPrevented).toBe(false);
      link.parentElement!.remove();
    });
  });
});
