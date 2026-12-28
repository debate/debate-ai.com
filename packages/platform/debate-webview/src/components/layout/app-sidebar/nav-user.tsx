"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Bell, Check, CheckCheck, ChevronsUpDown, Gift, Globe, X, LogIn, LogOut, Monitor, Moon, Palette, Settings, ShieldCheck, Sun } from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "../../../ui/primitives/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../../../ui/primitives/dropdown-menu"
import { useIsMobile } from "../../../ui/hooks/use-mobile"
import { LoginDialog } from "../auth/LoginDialog"
import { useSession } from "../../../lib/hooks/useSession"
import { useSignOut } from "../../../lib/auth/use-sign-out"
import { accountLabel } from "../../../lib/nav/account-label"
import { settingsHrefForPath } from "@debate-ai/qwksearch/lib/settings-paths"
import { cn } from "../../../ui/lib/utils"
import { formatThemeName, themeColors, themeNames, useThemeState } from "../../theme/ThemeDropdown"
import {
  CreateCustomThemeItemContent,
  CustomThemeRowActions,
  useCustomThemeEditor,
} from "../../theme/CustomThemeMenuSection"
import { useAccountNotifications, type UseAccountNotificationsResult } from "@debate-ai/team-collaboration"
import { AccountSwitcherSubmenu, useDeviceAccounts } from "./account-switcher"
import { REFERRAL_REWARD_DOLLARS } from "../../../lib/referrals/constants"
import { openReferralDialog } from "../../../lib/referrals/referral-dialog"
import { NavigationSubmenu, SiteLinkItems } from "../navigation-submenu"
import { useAdminUserCount } from "../../../lib/admin/use-admin-user-count"
import { useStaffAccess } from "../../../lib/admin/use-staff-access"
import { UserCountBadge } from "../../admin/UserCountBadge"

/**
 * The shared dropdown primitive neither sizes nor spaces its icons (its other
 * callers pass `mr-2 h-4 w-4` per icon), so bare lucide icons rendered at 24px
 * flush against their labels. Every row in this menu takes this instead.
 */
/** The account row at the sidebar's foot, beside its hide button. */
const ROW =
  "flex h-12 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"

/** The same row squeezed to its avatar, for the icon rail and the slim strip. */
const COMPACT_ROW =
  "flex size-10 shrink-0 items-center justify-center rounded-md outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"

const ITEM = "cursor-pointer gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"

const MODES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const

/**
 * The account menu's Theme submenu: light/dark/system, then the colour themes
 * with their swatches — the same `useThemeState` the dock's Settings menu
 * drives, so a pick here syncs to the account the same way.
 */
function ThemeSubmenu() {
  const theme = useThemeState()
  const { openCreate, openEdit, dialog: customThemeDialog } = useCustomThemeEditor((saved) => {
    theme.refreshCustomThemes()
    theme.handleThemeChange(saved.id)
  })

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={ITEM}>
        <Palette />
        Theme
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="z-[70] max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] w-56 overflow-y-auto rounded-lg">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Mode</DropdownMenuLabel>
        {MODES.map(({ value, label, Icon }) => (
          <DropdownMenuItem
            key={value}
            className={ITEM}
            onSelect={(e) => { e.preventDefault(); theme.setMode(value) }}
          >
            <Icon />
            {label}
            {theme.mounted && theme.mode === value ? <Check className="ml-auto !text-foreground" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Colour</DropdownMenuLabel>
        {themeNames.map((name) => {
          const colors = themeColors[name]
          const active = theme.colorTheme === name
          return (
            <DropdownMenuItem
              key={name}
              className={cn(ITEM, active && "bg-accent/60")}
              onSelect={(e) => { e.preventDefault(); theme.handleThemeChange(name) }}
              onMouseEnter={() => theme.handleThemePreview(name)}
              onMouseLeave={() => theme.handlePreviewEnd()}
            >
              <span className="flex shrink-0 -space-x-1" aria-hidden>
                <span className="size-3.5 rounded-full border border-border" style={{ backgroundColor: colors?.primary }} />
                <span className="size-3.5 rounded-full border border-border" style={{ backgroundColor: colors?.secondary }} />
              </span>
              <span className="truncate">{formatThemeName(name)}</span>
              {active ? <Check className="ml-auto !text-foreground" /> : null}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Custom</DropdownMenuLabel>
        {(theme.customThemes ?? []).map((custom) => {
          const active = theme.colorTheme === custom.id
          return (
            <DropdownMenuItem
              key={custom.id}
              className={cn(ITEM, active && "bg-accent/60")}
              onSelect={(e) => { e.preventDefault(); theme.handleThemeChange(custom.id) }}
              onMouseEnter={() => theme.handleThemePreview(custom.id)}
              onMouseLeave={() => theme.handlePreviewEnd()}
            >
              <CustomThemeRowActions
                theme={custom}
                selected={active}
                onEdit={() => openEdit(custom)}
                onDelete={() => theme.removeCustomTheme(custom.id)}
              />
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuItem
          className={ITEM}
          onSelect={(e) => {
            e.preventDefault()
            openCreate()
          }}
        >
          <CreateCustomThemeItemContent />
        </DropdownMenuItem>
        {customThemeDialog}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

/** "9+" past nine, so the badge stays one small pill. */
function badgeText(count: number) {
  return count > 9 ? "9+" : String(count)
}

function UnreadBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span
      className={cn(
        "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground",
        className,
      )}
    >
      {badgeText(count)}
    </span>
  )
}

/**
 * The account menu's Notifications submenu: every unread notification (the
 * same `/api/notifications` data the `/notifications` page shows), each
 * opening its link and clearing itself, with an X to clear it without
 * opening it, then Clear all and a link to the full page. "Clear" is the
 * page's mark-as-read; nothing is deleted.
 */
function NotificationsSubmenu({ feed }: { feed: UseAccountNotificationsResult }) {
  const router = useRouter()
  const unread = feed.notifications.filter((n) => !n.readAt)

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={ITEM}>
        <Bell />
        Notifications
        <UnreadBadge count={feed.unreadCount} className="ml-auto" />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="z-[70] max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] w-72 overflow-y-auto rounded-lg">
        {unread.length === 0 ? (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            You&apos;re all caught up.
          </DropdownMenuLabel>
        ) : (
          unread.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="cursor-pointer items-start gap-2"
              onSelect={() => {
                void feed.markRead(n.id)
                if (n.link) router.push(n.link)
              }}
            >
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="line-clamp-2 text-sm">{n.title}</span>
                {n.body ? <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span> : null}
              </div>
              <button
                type="button"
                aria-label="Clear notification"
                title="Clear"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  void feed.markRead(n.id)
                }}
              >
                <X className="size-3.5" />
              </button>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        {unread.length > 0 ? (
          <DropdownMenuItem
            className={ITEM}
            onSelect={(e) => { e.preventDefault(); void feed.markAllRead() }}
          >
            <CheckCheck />
            Clear all
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild className={ITEM}>
          <Link href="/notifications">
            <Bell />
            All notifications
          </Link>
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function UserAvatar({ image, name }: { image?: string | null; name: string }) {
  return (
    <Avatar className="h-8 w-8 rounded-lg">
      {image ? <AvatarImage src={image} alt="" /> : null}
      <AvatarFallback className="rounded-lg text-xs">
        {(name[0] ?? "?").toUpperCase()}
      </AvatarFallback>
    </Avatar>
  )
}

/**
 * The sidebar's account row, on the real session. Signed in, it shows the
 * name and avatar only (never the email address, which is on screen whenever
 * the sidebar is) and opens the account menu: settings, notifications,
 * account switching, organizations, theme, Navigation (Debate / Research /
 * Learn / Site Links) and sign out (the same handler the dock's Settings
 * menu uses, which signs out every account on the browser). Signed out, the
 * row itself is the sign-in button and opens the sign-in dialog in place, so
 * the current page survives, with the site links in a small menu beside it.
 * `compact` shows just the avatar (or the sign-in icon) as the trigger, for
 * the places that are too narrow for the row; the menu it opens is the same.
 */
export function NavUser({ compact = false }: { compact?: boolean } = {}) {
  const isMobile = useIsMobile()
  const { user, isAuthenticated, isLoading } = useSession()
  const signOut = useSignOut()
  const pathname = usePathname()
  const [loginOpen, setLoginOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [addAccountOpen, setAddAccountOpen] = useState(false)
  // Fetched each time the menu opens, for the Switch account submenu.
  const deviceAccounts = useDeviceAccounts(menuOpen && isAuthenticated)
  // The dock's instance is the one that toasts; this one only feeds the badge
  // and the submenu.
  const notifications = useAccountNotifications(isAuthenticated, { toastOnArrival: false })
  const { canEditContent, isAdmin } = useStaffAccess()
  // Moderators see the Admin row too, but the user count is admin-only.
  const userCount = useAdminUserCount(isAdmin)

  if (isLoading) {
    if (compact) {
      return (
        <button type="button" className={COMPACT_ROW} disabled aria-label="Checking session">
          <div className="size-8 shrink-0 rounded-lg bg-accent" />
        </button>
      )
    }
    return (
      <button type="button" className={ROW} disabled>
        <div className="size-8 shrink-0 rounded-lg bg-accent" />
        <span className="truncate text-muted-foreground">Checking session…</span>
      </button>
    )
  }

  if (!isAuthenticated || !user) {
    if (compact) {
      return (
        <>
          <button
            type="button"
            className={COMPACT_ROW}
            aria-label="Sign in"
            title="Sign in"
            onClick={() => setLoginOpen(true)}
          >
            <div className="flex size-8 items-center justify-center rounded-lg border">
              <LogIn className="size-4" />
            </div>
          </button>
          <LoginDialog open={loginOpen} onOpenChange={setLoginOpen} />
        </>
      )
    }
    return (
      <div className="flex items-center gap-1">
        <button type="button" className={ROW} onClick={() => setLoginOpen(true)}>
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border">
            <LogIn className="size-4" />
          </div>
          <span className="truncate font-medium">Sign in</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Site links"
              title="Site links"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Globe className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="z-[70] w-48 rounded-lg" side={isMobile ? "bottom" : "right"} align="end">
            <SiteLinkItems itemClassName={ITEM} />
          </DropdownMenuContent>
        </DropdownMenu>
        <LoginDialog open={loginOpen} onOpenChange={setLoginOpen} />
      </div>
    )
  }

  const name = accountLabel({ name: user.name, email: user.email })

  return (
    <>
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(compact ? COMPACT_ROW : ROW, "data-[state=open]:bg-accent")}
          aria-label={compact ? `Account menu, ${name}` : undefined}
          title={compact ? name : undefined}
        >
          <span className="relative shrink-0">
            <UserAvatar image={user.image} name={name} />
            <UnreadBadge
              count={notifications.unreadCount}
              className="absolute -right-1.5 -top-1.5 ring-2 ring-background"
            />
          </span>
          {!compact && <span className="min-w-0 flex-1 truncate text-left text-sm font-medium">{name}</span>}
          {notifications.unreadCount > 0 ? (
            <span className="sr-only">{`${notifications.unreadCount} unread notifications`}</span>
          ) : null}
          {!compact && <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className={cn("z-[70] min-w-56 rounded-lg", compact ? "w-64" : "w-(--radix-dropdown-menu-trigger-width)")}
        side={isMobile ? "bottom" : "right"}
        align="end"
        sideOffset={4}
      >
        <DropdownMenuLabel className="p-0 font-normal">
          <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
            <UserAvatar image={user.image} name={name} />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{name}</span>
              {user.email ? <span className="truncate text-xs">{user.email}</span> : null}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={settingsHrefForPath(pathname)}>
              <Settings />
              Settings
            </Link>
          </DropdownMenuItem>
          {canEditContent ? (
            <DropdownMenuItem asChild className={ITEM}>
              <Link href="/admin">
                <ShieldCheck />
                Admin
                <UserCountBadge count={userCount} className="ml-auto" />
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            className={ITEM}
            onSelect={() => {
              openReferralDialog()
            }}
          >
            <Gift />
            Referral Earn ${REFERRAL_REWARD_DOLLARS}
          </DropdownMenuItem>
          <NotificationsSubmenu feed={notifications} />
          <AccountSwitcherSubmenu
            itemClassName={ITEM}
            currentUserId={user.id}
            accounts={deviceAccounts.accounts}
            onChanged={() => { void deviceAccounts.refresh() }}
            onAddAccount={() => setAddAccountOpen(true)}
          />
          {/* No Organizations submenu here: Alexa asked to keep it out of the user menu. */}
          <ThemeSubmenu />
          <NavigationSubmenu
            itemClassName={ITEM}
            subContentClassName="z-[70] rounded-lg"
          />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ITEM} onSelect={() => { void signOut() }}>
          <LogOut />
          {deviceAccounts.accounts && deviceAccounts.accounts.length > 1 ? "Sign out of all accounts" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <LoginDialog open={addAccountOpen} onOpenChange={setAddAccountOpen} addAccount />
    </>
  )
}
