"use client"

/**
 * @fileoverview Untitled UI–style marketing mega-menu topbar for the Debate
 * homepage (`/`) only.
 *
 * Logo, desktop nav with Products / Services / Pricing / Resources / About,
 * mega-menu panels (two-column, Resources + featured posts, simple About),
 * Log in / Get started CTAs, and a mobile drawer. Tokens follow the app theme
 * (`background`, `foreground`, `muted-foreground`, `border`, `primary`,
 * `accent`) — not Untitled purple. Destinations come from
 * {@link ./homepage-nav}.
 *
 * Mounted from the features page; returns null on every route except `/` so
 * `/practice/features` and the rest of the app keep their existing chrome.
 *
 * @module components/layout/homepage-header/HomepageHeader
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { ChevronDown, Menu, X } from "lucide-react"

import { DebateAiLogo } from "@debate-ai/icons/brand"
import { APP_LOGO_HEIGHT, APP_LOGO_WIDTH, APP_NAME } from "../../../lib/config/site"
import { openSubscriptionDialog } from "../../../lib/stripe/subscription-dialog"
import { cn } from "../../../ui/lib/utils"
import { Button } from "../../../ui/primitives/button"
import { LoginDialog } from "../auth/LoginDialog"
import {
  HOMEPAGE_NAV,
  type HomepageFeaturedPost,
  type HomepageNavItem,
  type HomepageNavLink,
} from "./homepage-nav"

const TRIGGER_CLASS =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[open=true]:bg-accent data-[open=true]:text-foreground"

const PANEL_CLASS =
  "absolute left-1/2 top-full z-50 mt-2 w-[min(100vw-2rem,42rem)] -translate-x-1/2 rounded-xl border border-border bg-background p-4 shadow-lg"

function NavHref({
  href,
  hardNavigate,
  className,
  children,
  onNavigate,
}: {
  href: string
  hardNavigate?: boolean
  className?: string
  children: ReactNode
  onNavigate?: () => void
}) {
  const external = href.startsWith("http")
  if (external || hardNavigate || href.startsWith("mailto:")) {
    return (
      <a
        href={href}
        target={external ? "_blank" : "_self"}
        rel={external ? "noopener noreferrer" : undefined}
        className={className}
        onClick={onNavigate}
      >
        {children}
      </a>
    )
  }
  return (
    <Link href={href} prefetch={false} className={className} onClick={onNavigate}>
      {children}
    </Link>
  )
}

function IconLinkRow({
  link,
  onNavigate,
  compact,
}: {
  link: HomepageNavLink
  onNavigate?: () => void
  compact?: boolean
}) {
  const Icon = link.icon
  return (
    <NavHref
      href={link.href}
      hardNavigate={link.hardNavigate}
      onNavigate={onNavigate}
      className={cn(
        "group flex gap-3 rounded-lg p-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        compact && "p-2",
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground group-hover:text-foreground">
          {link.title}
        </span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
          {link.description}
        </span>
      </span>
    </NavHref>
  )
}

function FeaturedPostCard({
  post,
  onNavigate,
}: {
  post: HomepageFeaturedPost
  onNavigate?: () => void
}) {
  return (
    <NavHref
      href={post.href}
      hardNavigate={post.hardNavigate}
      onNavigate={onNavigate}
      className="group flex flex-col gap-1 rounded-lg border border-border bg-muted/30 p-3 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {post.category}
      </span>
      <span className="text-sm font-semibold text-foreground">{post.title}</span>
      <span className="text-xs leading-snug text-muted-foreground">{post.description}</span>
    </NavHref>
  )
}

function MegaPanel({
  item,
  onNavigate,
}: {
  item: HomepageNavItem
  onNavigate: () => void
}) {
  if (item.variant === "none" || !item.links) return null

  if (item.variant === "resources" && item.featured) {
    return (
      <div
        className={cn(PANEL_CLASS, "grid gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]")}
        data-testid={`homepage-mega-${item.id}`}
        role="menu"
      >
        <div className="flex flex-col gap-0.5">
          {item.links.map((link) => (
            <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} />
          ))}
        </div>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {item.featured.heading}
            </h3>
            <NavHref
              href={item.featured.viewAllHref}
              hardNavigate={item.featured.viewAllHardNavigate}
              onNavigate={onNavigate}
              className="text-xs font-medium text-foreground underline-offset-2 hover:underline"
            >
              {item.featured.viewAllLabel}
            </NavHref>
          </div>
          <div className="flex flex-col gap-2">
            {item.featured.posts.map((post) => (
              <FeaturedPostCard key={post.href} post={post} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (item.variant === "two-column") {
    return (
      <div
        className={cn(PANEL_CLASS, "w-[min(100vw-2rem,36rem)]")}
        data-testid={`homepage-mega-${item.id}`}
        role="menu"
      >
        <div className="grid gap-0.5 sm:grid-cols-2">
          {item.links.map((link) => (
            <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} />
          ))}
        </div>
        {item.footer ? (
          <div className="mt-3 border-t border-border pt-3">
            <NavHref
              href={item.footer.href}
              hardNavigate={item.footer.hardNavigate}
              onNavigate={onNavigate}
              className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
            >
              {item.footer.label} →
            </NavHref>
          </div>
        ) : null}
      </div>
    )
  }

  // simple — anchor to the trigger (About sits at the right of the nav)
  return (
    <div
      className="absolute right-0 top-full z-50 mt-2 w-[min(100vw-2rem,22rem)] rounded-xl border border-border bg-background p-4 shadow-lg"
      data-testid={`homepage-mega-${item.id}`}
      role="menu"
    >
      <div className="flex flex-col gap-0.5">
        {item.links.map((link) => (
          <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} compact />
        ))}
      </div>
    </div>
  )
}

function DesktopNav({
  openId,
  setOpenId,
  onPricing,
}: {
  openId: string | null
  setOpenId: (id: string | null) => void
  onPricing: () => void
}) {
  const close = useCallback(() => setOpenId(null), [setOpenId])

  return (
    <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Homepage">
      {HOMEPAGE_NAV.map((item) => {
        if (item.variant === "none") {
          return (
            <button
              key={item.id}
              type="button"
              className={TRIGGER_CLASS}
              data-testid={`homepage-nav-${item.id}`}
              onClick={onPricing}
            >
              {item.label}
            </button>
          )
        }

        const open = openId === item.id
        return (
          <div key={item.id} className="relative" data-testid={`homepage-nav-item-${item.id}`}>
            <button
              type="button"
              className={TRIGGER_CLASS}
              data-open={open || undefined}
              data-testid={`homepage-nav-${item.id}`}
              aria-expanded={open}
              aria-haspopup="menu"
              // Open on click or hover. Do not toggle closed on click when the
              // panel is already open (hover opens first, then the click would
              // otherwise immediately close it). Close via outside click,
              // Escape, or leaving the header.
              onClick={() => setOpenId(item.id)}
              onMouseEnter={() => setOpenId(item.id)}
            >
              {item.label}
              <ChevronDown
                aria-hidden
                className={cn("size-4 transition-transform", open && "rotate-180")}
              />
            </button>
            {open ? <MegaPanel item={item} onNavigate={close} /> : null}
          </div>
        )
      })}
    </nav>
  )
}

function MobileAccordion({
  item,
  onNavigate,
  onPricing,
}: {
  item: HomepageNavItem
  onNavigate: () => void
  onPricing: () => void
}) {
  const [open, setOpen] = useState(false)

  if (item.variant === "none") {
    return (
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-base font-semibold text-foreground hover:bg-accent"
        data-testid={`homepage-mobile-nav-${item.id}`}
        onClick={() => {
          onPricing()
          onNavigate()
        }}
      >
        {item.label}
      </button>
    )
  }

  return (
    <div className="border-b border-border last:border-b-0" data-testid={`homepage-mobile-section-${item.id}`}>
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-base font-semibold text-foreground hover:bg-accent"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {item.label}
        <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && item.links ? (
        <div className="flex flex-col gap-0.5 pb-3 pl-1">
          {item.links.map((link) => (
            <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} compact />
          ))}
          {item.variant === "resources" && item.featured
            ? item.featured.posts.map((post) => (
                <FeaturedPostCard key={post.href} post={post} onNavigate={onNavigate} />
              ))
            : null}
          {item.footer ? (
            <NavHref
              href={item.footer.href}
              hardNavigate={item.footer.hardNavigate}
              onNavigate={onNavigate}
              className="px-2.5 py-2 text-sm font-medium underline-offset-2 hover:underline"
            >
              {item.footer.label} →
            </NavHref>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function MobileDrawer({
  open,
  onOpenChange,
  onPricing,
  onLogin,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPricing: () => void
  onLogin: () => void
}) {
  const close = () => onOpenChange(false)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 lg:hidden" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-[71] flex w-[min(100vw,22rem)] flex-col overflow-y-auto border-l border-border bg-background p-4 shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right lg:hidden"
          data-testid="homepage-mobile-drawer"
        >
          <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
          <div className="mb-4 flex items-center justify-between gap-2">
            <a href="/" aria-label={`${APP_NAME} home`} className="inline-block max-w-[128px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={DebateAiLogo}
                alt={APP_NAME}
                width={APP_LOGO_WIDTH}
                height={APP_LOGO_HEIGHT}
                className="h-auto w-full"
              />
            </a>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close menu"
              onClick={close}
            >
              <X className="size-5" />
            </Button>
          </div>
          <div className="flex flex-1 flex-col">
            {HOMEPAGE_NAV.map((item) => (
              <MobileAccordion
                key={item.id}
                item={item}
                onNavigate={close}
                onPricing={onPricing}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" className="w-full" onClick={() => { onLogin(); close() }}>
              Log in
            </Button>
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                onPricing()
                close()
              }}
            >
              Get started
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/**
 * Homepage-only marketing header. Null off `/`.
 */
export function HomepageHeader() {
  const pathname = usePathname()
  const [openId, setOpenId] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const labelId = useId()

  const isHomepage = pathname === "/" || pathname === ""

  useEffect(() => {
    if (!openId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenId(null)
    }
    const onPointer = (event: MouseEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setOpenId(null)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("mousedown", onPointer)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("mousedown", onPointer)
    }
  }, [openId])

  // Close desktop menus when the route changes (e.g. in-place nav).
  useEffect(() => {
    setOpenId(null)
    setMobileOpen(false)
  }, [pathname])

  if (!isHomepage) return null

  const onPricing = () => {
    setOpenId(null)
    openSubscriptionDialog()
  }

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-md"
        data-testid="homepage-header"
        aria-labelledby={labelId}
        onMouseLeave={() => setOpenId(null)}
      >
        <span id={labelId} className="sr-only">
          {APP_NAME} site navigation
        </span>
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
          <a href="/" aria-label={`${APP_NAME} home`} className="shrink-0 max-w-[112px] sm:max-w-[134px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={DebateAiLogo}
              alt={APP_NAME}
              width={APP_LOGO_WIDTH}
              height={APP_LOGO_HEIGHT}
              className="h-auto w-full"
              data-testid="homepage-header-logo"
            />
          </a>

          <div className="min-w-0 flex-1 justify-center lg:flex">
            <DesktopNav openId={openId} setOpenId={setOpenId} onPricing={onPricing} />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
              data-testid="homepage-header-login"
              onClick={() => setLoginOpen(true)}
            >
              Log in
            </Button>
            <Button
              type="button"
              size="sm"
              className="hidden sm:inline-flex"
              data-testid="homepage-header-get-started"
              onClick={onPricing}
            >
              Get started
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open menu"
              data-testid="homepage-header-menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
          </div>
        </div>
      </header>

      <MobileDrawer
        open={mobileOpen}
        onOpenChange={setMobileOpen}
        onPricing={onPricing}
        onLogin={() => setLoginOpen(true)}
      />
      <LoginDialog open={loginOpen} onOpenChange={setLoginOpen} />
    </>
  )
}
