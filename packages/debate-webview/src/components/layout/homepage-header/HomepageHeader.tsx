"use client"

/**
 * @fileoverview Spaceship lf-mega-menu–style marketing topbar for the Debate
 * homepage (`/`) only.
 *
 * Logo, desktop Explore mega (left category rail + right title/description
 * links + optional Apps column), Pricing / About, Log in, and a mobile drawer
 * with category → panel drill-in. Tokens follow the app theme
 * (`background`, `foreground`, `muted-foreground`, `border`, `primary`,
 * `accent`) so light and dark modes stay readable. Destinations come from
 * {@link ./homepage-nav} (Debate / Research / Learn + Apps).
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
import { ChevronDown, ChevronLeft, ChevronRight, Menu, X } from "lucide-react"

import { DebateAiLogo } from "@debate-ai/icons/brand"
import { APP_LOGO_HEIGHT, APP_LOGO_WIDTH, APP_NAME } from "../../../lib/config/site"
import { openSubscriptionDialog } from "../../../lib/stripe/subscription-dialog"
import { cn } from "../../../ui/lib/utils"
import { Button } from "../../../ui/primitives/button"
import { LoginDialog } from "../auth/LoginDialog"
import {
  HOMEPAGE_APPS_LINKS,
  HOMEPAGE_BAR,
  HOMEPAGE_MEGA_CATEGORIES,
  HOMEPAGE_MEGA_DEFAULT_CATEGORY_ID,
  type HomepageBarItem,
  type HomepageMegaCategory,
  type HomepageNavLink,
} from "./homepage-nav"

const TRIGGER_CLASS =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[open=true]:bg-accent data-[open=true]:text-foreground"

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
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-foreground dark:bg-muted/30">
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{link.title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
          {link.description}
        </span>
      </span>
    </NavHref>
  )
}

function CategoryPanel({
  category,
  onNavigate,
  showApps,
}: {
  category: HomepageMegaCategory
  onNavigate: () => void
  showApps: boolean
}) {
  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 gap-4",
        showApps && "lg:grid-cols-[minmax(0,1.35fr)_minmax(12rem,0.65fr)]",
      )}
      data-testid={`homepage-mega-panel-${category.id}`}
    >
      <div className="min-w-0">
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {category.label}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{category.description}</p>
        </div>
        <div className="grid gap-0.5 sm:grid-cols-2">
          {category.links.map((link) => (
            <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} />
          ))}
        </div>
      </div>
      {showApps ? (
        <aside
          className="flex flex-col gap-1 rounded-xl border border-border bg-muted/25 p-3 dark:bg-muted/15"
          data-testid="homepage-mega-apps"
          aria-label="Apps"
        >
          <h4 className="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Apps
          </h4>
          {HOMEPAGE_APPS_LINKS.map((link) => (
            <IconLinkRow key={link.href + link.title} link={link} onNavigate={onNavigate} compact />
          ))}
        </aside>
      ) : null}
    </div>
  )
}

/**
 * Spaceship-style mega: left category rail, right content panel. Category
 * hover/focus switches the panel; active rail row uses accent fill + chevron.
 */
function MegaMenu({
  open,
  categoryId,
  setCategoryId,
  onNavigate,
}: {
  open: boolean
  categoryId: string
  setCategoryId: (id: string) => void
  onNavigate: () => void
}) {
  if (!open) return null

  const active =
    HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === categoryId) ?? HOMEPAGE_MEGA_CATEGORIES[0]!

  return (
    <div
      className="absolute left-1/2 top-full z-50 mt-2 w-[min(100vw-1.5rem,52rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-background shadow-lg dark:shadow-black/40"
      data-testid="homepage-mega-explore"
      role="region"
      aria-label="Explore Debate AI"
    >
      <div className="flex min-h-[20rem]">
        <ul
          className="flex w-[11.5rem] shrink-0 flex-col gap-0.5 border-r border-border bg-muted/30 p-2 dark:bg-muted/20"
          data-testid="homepage-mega-rail"
          role="list"
        >
          {HOMEPAGE_MEGA_CATEGORIES.map((category) => {
            const selected = category.id === active.id
            const Icon = category.icon
            return (
              <li key={category.id} role="none">
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    selected
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border dark:bg-background/80"
                      : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
                  )}
                  data-testid={`homepage-mega-category-${category.id}`}
                  data-active={selected || undefined}
                  aria-current={selected ? "true" : undefined}
                  onMouseEnter={() => setCategoryId(category.id)}
                  onFocus={() => setCategoryId(category.id)}
                  onClick={() => setCategoryId(category.id)}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{category.label}</span>
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-3.5 shrink-0 transition-transform",
                      selected ? "translate-x-0.5 text-foreground" : "text-muted-foreground/70",
                    )}
                  />
                </button>
              </li>
            )
          })}
        </ul>
        <div className="min-w-0 flex-1 p-4 sm:p-5">
          <CategoryPanel category={active} onNavigate={onNavigate} showApps />
        </div>
      </div>
    </div>
  )
}

function AboutPanel({
  item,
  onNavigate,
}: {
  item: HomepageBarItem
  onNavigate: () => void
}) {
  if (!item.links) return null
  return (
    <div
      className="absolute right-0 top-full z-50 mt-2 w-[min(100vw-2rem,22rem)] rounded-xl border border-border bg-background p-4 shadow-lg dark:shadow-black/40"
      data-testid={`homepage-mega-${item.id}`}
      role="region"
      aria-label="About"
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
  categoryId,
  setCategoryId,
  onPricing,
}: {
  openId: string | null
  setOpenId: (id: string | null) => void
  categoryId: string
  setCategoryId: (id: string) => void
  onPricing: () => void
}) {
  const close = useCallback(() => setOpenId(null), [setOpenId])

  return (
    <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Homepage">
      {HOMEPAGE_BAR.map((item) => {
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
              aria-haspopup={item.variant === "mega" ? "true" : "menu"}
              // Open on click or hover. Do not toggle closed on click when already
              // open (hover opens first; a following click must not close).
              onClick={() => setOpenId(item.id)}
              onMouseEnter={() => {
                setOpenId(item.id)
                if (item.variant === "mega") {
                  setCategoryId(HOMEPAGE_MEGA_DEFAULT_CATEGORY_ID)
                }
              }}
            >
              {item.label}
              <ChevronDown
                aria-hidden
                className={cn("size-4 transition-transform", open && "rotate-180")}
              />
            </button>
            {item.variant === "mega" ? (
              <MegaMenu
                open={open}
                categoryId={categoryId}
                setCategoryId={setCategoryId}
                onNavigate={close}
              />
            ) : open ? (
              <AboutPanel item={item} onNavigate={close} />
            ) : null}
          </div>
        )
      })}
    </nav>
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
  const [mobileCategoryId, setMobileCategoryId] = useState<string | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const close = () => {
    onOpenChange(false)
    setMobileCategoryId(null)
    setAboutOpen(false)
  }

  useEffect(() => {
    if (!open) {
      setMobileCategoryId(null)
      setAboutOpen(false)
    }
  }, [open])

  const mobileCategory =
    mobileCategoryId != null
      ? HOMEPAGE_MEGA_CATEGORIES.find((c) => c.id === mobileCategoryId)
      : undefined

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
            {mobileCategory || aboutOpen ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1 px-2"
                data-testid="homepage-mobile-back"
                onClick={() => {
                  setMobileCategoryId(null)
                  setAboutOpen(false)
                }}
              >
                <ChevronLeft className="size-4" />
                Back
              </Button>
            ) : (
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
            )}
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

          {mobileCategory ? (
            <div className="flex flex-1 flex-col" data-testid={`homepage-mobile-section-${mobileCategory.id}`}>
              <CategoryPanel category={mobileCategory} onNavigate={close} showApps={false} />
            </div>
          ) : aboutOpen ? (
            <div className="flex flex-1 flex-col gap-0.5" data-testid="homepage-mobile-section-about">
              {(HOMEPAGE_BAR.find((i) => i.id === "about")?.links ?? []).map((link) => (
                <IconLinkRow key={link.href + link.title} link={link} onNavigate={close} compact />
              ))}
            </div>
          ) : (
            <div className="flex flex-1 flex-col">
              <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Explore
              </p>
              {HOMEPAGE_MEGA_CATEGORIES.map((category) => {
                const Icon = category.icon
                return (
                  <button
                    key={category.id}
                    type="button"
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-base font-semibold text-foreground hover:bg-accent"
                    data-testid={`homepage-mobile-nav-${category.id}`}
                    onClick={() => setMobileCategoryId(category.id)}
                  >
                    <Icon aria-hidden className="size-5 text-muted-foreground" />
                    <span className="flex-1">{category.label}</span>
                    <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                  </button>
                )
              })}
              <div className="my-3 border-t border-border" />
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-base font-semibold text-foreground hover:bg-accent"
                data-testid="homepage-mobile-nav-pricing"
                onClick={() => {
                  onPricing()
                  close()
                }}
              >
                Pricing
              </button>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-base font-semibold text-foreground hover:bg-accent"
                data-testid="homepage-mobile-nav-about"
                onClick={() => setAboutOpen(true)}
              >
                About
                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
              </button>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              data-testid="homepage-mobile-login"
              onClick={() => {
                onLogin()
                close()
              }}
            >
              Log in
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
  const [categoryId, setCategoryId] = useState(HOMEPAGE_MEGA_DEFAULT_CATEGORY_ID)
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
            <DesktopNav
              openId={openId}
              setOpenId={setOpenId}
              categoryId={categoryId}
              setCategoryId={setCategoryId}
              onPricing={onPricing}
            />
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
