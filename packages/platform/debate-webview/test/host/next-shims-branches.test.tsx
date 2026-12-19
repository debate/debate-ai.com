/** @vitest-environment jsdom */
import { act, createRef } from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import Image from "../../src/next/image"
import Link from "../../src/next/link"
import {
  RedirectType,
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
  useSelectedLayoutSegment,
  useSelectedLayoutSegments,
} from "../../src/next/navigation"
import { RouteParamsContext, NotFoundSignal, RedirectSignal } from "../../src/host/route-context"
import { currentHref, navigate, resolveHref, splitHref, subscribe, toFragmentHref } from "../../src/host/history"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement

async function render(ui: React.ReactNode) {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root!.render(ui))
}

beforeEach(() => {
  window.scrollTo = () => {}
  window.history.replaceState(null, "", "/options.html#/videos/ndt?event=ndt")
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = null
  document.body.innerHTML = ""
  vi.restoreAllMocks()
})

describe("history helpers", () => {
  it("falls back to the root when the fragment is not an app path", () => {
    window.history.replaceState(null, "", "/options.html#other")
    expect(currentHref()).toBe("/")
    window.history.replaceState(null, "", "/options.html")
    expect(currentHref()).toBe("/")
  })

  it("splits paths with and without queries and hashes", () => {
    expect(splitHref("/a?x=1#h")).toEqual({ pathname: "/a", search: "x=1" })
    expect(splitHref("/a")).toEqual({ pathname: "/a", search: "" })
    expect(splitHref("?x=1")).toEqual({ pathname: "/", search: "x=1" })
  })

  it("resolves relative hrefs and tolerates a missing scrollTo", () => {
    expect(resolveHref("/abs")).toBe("/abs")
    expect(resolveHref("../up?x=1")).toBe("/up?x=1")
    expect(toFragmentHref("mailto:a@b.c")).toBe("mailto:a@b.c")
    expect(toFragmentHref("//cdn.example/x")).toBe("//cdn.example/x")
    expect(toFragmentHref("/x")).toBe("#/x")
    ;(window as { scrollTo?: unknown }).scrollTo = undefined
    expect(() => navigate("/quiet")).not.toThrow()
  })

  it("subscribes and unsubscribes listeners", () => {
    const listener = vi.fn()
    const off = subscribe(listener)
    navigate("/one")
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    navigate("/two", { replace: true })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe("#/two")
  })
})

describe("next/navigation shim", () => {
  it("reads params, segments and drives the router", async () => {
    const seen: Record<string, unknown> = {}
    function Probe() {
      seen.params = useParams()
      seen.segments = useSelectedLayoutSegments()
      seen.segment = useSelectedLayoutSegment()
      seen.path = usePathname()
      seen.router = useRouter()
      seen.search = useSearchParams().get("event")
      return null
    }
    await render(
      <RouteParamsContext.Provider value={{ tournament: "ndt" }}>
        <Probe />
      </RouteParamsContext.Provider>,
    )
    expect(seen.params).toEqual({ tournament: "ndt" })
    expect(seen.segments).toEqual(["videos", "ndt"])
    expect(seen.segment).toBe("videos")
    expect(seen.search).toBe("ndt")

    const router = seen.router as ReturnType<typeof useRouter>
    await act(async () => router.push("/pushed"))
    expect(window.location.hash).toBe("#/pushed")
    await act(async () => router.replace("/replaced"))
    expect(window.location.hash).toBe("#/replaced")
    expect(seen.path).toBe("/replaced")
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {})
    const forward = vi.spyOn(window.history, "forward").mockImplementation(() => {})
    router.back()
    router.forward()
    router.refresh()
    router.prefetch("/x")
    expect(back).toHaveBeenCalled()
    expect(forward).toHaveBeenCalled()
  })

  it("reports no segment at the root", async () => {
    window.history.replaceState(null, "", "/options.html")
    const seen: { segment?: string | null } = {}
    function Probe() {
      seen.segment = useSelectedLayoutSegment()
      return null
    }
    await render(<Probe />)
    expect(seen.segment).toBeNull()
  })

  it("redirects by navigating and throwing a signal", () => {
    expect(() => redirect("/to")).toThrow(RedirectSignal)
    expect(window.location.hash).toBe("#/to")
    expect(() => redirect("/push", RedirectType.push)).toThrow(RedirectSignal)
    expect(() => permanentRedirect("/perm")).toThrow(RedirectSignal)
    expect(window.location.hash).toBe("#/perm")
    expect(() => notFound()).toThrow(NotFoundSignal)
  })
})

describe("next/link branches", () => {
  async function clickLink(init: MouseEventInit, props: Partial<React.ComponentProps<typeof Link>> = {}) {
    const onClick = vi.fn()
    await render(
      <Link href="/target" onClick={onClick} {...props}>
        go
      </Link>,
    )
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init })
    await act(async () => {
      container.querySelector("a")!.dispatchEvent(event)
    })
    return { onClick, event }
  }

  it("formats url objects with arrays, nulls, string queries and hashes", () => {
    const html = renderToStaticMarkup(
      <Link
        href={{
          pathname: "/x",
          query: { a: ["1", 2], b: null, c: true },
          hash: "#frag",
        }}
      >
        x
      </Link>,
    )
    expect(html).toContain('href="#/x?a=1&amp;a=2&amp;c=true#frag"')
    expect(renderToStaticMarkup(<Link href={{ pathname: "/x", query: "?q=1" }}>x</Link>)).toContain("#/x?q=1")
    expect(renderToStaticMarkup(<Link href={{ query: { q: "1" }, hash: "h" }}>x</Link>)).toContain("?q=1#h")
    expect(renderToStaticMarkup(<Link href={{}}>x</Link>)).toContain('href="#/videos/ndt?event=ndt"')
  })

  it("navigates on a plain click and honours replace", async () => {
    const { onClick, event } = await clickLink({}, { replace: true })
    expect(onClick).toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
    expect(window.location.hash).toBe("#/target")
  })

  it("lets the browser handle modified, non-primary and targeted clicks", async () => {
    for (const init of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) {
      const { event } = await clickLink(init)
      expect(event.defaultPrevented).toBe(false)
      act(() => root!.unmount())
      root = null
    }
    const blank = await clickLink({}, { target: "_blank" })
    expect(blank.event.defaultPrevented).toBe(false)
    act(() => root!.unmount())
    root = null
    const self = await clickLink({}, { target: "_self" })
    expect(self.event.defaultPrevented).toBe(true)
  })

  it("does not intercept external links or clicks a handler already prevented", async () => {
    const external = await clickLink({}, { href: "https://example.com/" })
    expect(external.event.defaultPrevented).toBe(false)
    act(() => root!.unmount())
    root = null

    const onClick = (e: React.MouseEvent) => e.preventDefault()
    await render(<Link href="/never" onClick={onClick}>go</Link>)
    window.history.replaceState(null, "", "/options.html#/start")
    await act(async () => {
      container.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(window.location.hash).toBe("#/start")
  })

  it("works without an onClick and forwards refs", async () => {
    const ref = createRef<HTMLAnchorElement>()
    await render(<Link href="/plain" ref={ref}>go</Link>)
    expect(ref.current?.tagName).toBe("A")
    await act(async () => {
      ref.current!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }))
    })
    expect(window.location.hash).toBe("#/plain")
  })
})

describe("next/image branches", () => {
  it("uses static image dimensions, overrides and priority", () => {
    const html = renderToStaticMarkup(
      <Image src={{ src: "/s.png", width: 5, height: 6 }} alt="" priority overrideSrc="/o.png" />,
    )
    expect(html).toContain('src="/o.png"')
    expect(html).toContain('width="5"')
    expect(html).toContain('height="6"')
    expect(html).toContain('loading="eager"')
    expect(renderToStaticMarkup(<Image src="/p.png" alt="" loading="eager" />)).toContain('loading="eager"')
    expect(renderToStaticMarkup(<Image src="/p.png" alt="" />)).toContain('loading="lazy"')
    expect(renderToStaticMarkup(<Image src="/p.png" alt="" fill style={{ opacity: 0.5 }} />)).toContain("opacity:0.5")
  })
})
