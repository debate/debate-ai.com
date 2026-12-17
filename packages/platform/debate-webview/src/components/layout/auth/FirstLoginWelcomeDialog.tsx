"use client"

/**
 * @fileoverview First-sign-in onboarding: school/team name, teammate invites
 * (with referral / XP reward copy), then the key product links.
 *
 * The provider (`FirstLoginWelcomeProvider`) decides when to show it; this
 * owns the multi-step content. Link rows stay their own component so tests
 * can pin them without a portal.
 *
 * @module components/layout/auth/FirstLoginWelcomeDialog
 */

import { useCallback, useEffect, useId, useState, type FormEvent } from "react"
import Link from "next/link"
import {
  BookOpen,
  Bot,
  Loader2,
  PlayCircle,
  School,
  Swords,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "../../../ui/primitives/dialog"
import { Button } from "../../../ui/primitives/button"
import { Input } from "../../../ui/primitives/input"
import { Label } from "../../../ui/primitives/label"
import { APP_NAME } from "../../../lib/config/site"
import { authClient } from "../../../lib/auth/client"
import { slugifyOrganizationName } from "../../../lib/nav/organization-slug"
import { ORGANIZATION_CHANGED_EVENT } from "@debate-ai/team-collaboration"
import {
  onboardingRewardCopy,
  saveOnboardingSchoolOrTeam,
  searchOnboardingSchools,
  sendTeammateInvites,
  type SchoolSearchHit,
} from "../../../lib/onboarding/api"
import {
  ONBOARDING_REFERRAL_REWARD_DISPLAY,
  TEAMMATE_INVITE_MAX,
  TEAMMATE_SIGNUP_XP,
  TEAMMATE_SIGNUP_XP_MAX,
} from "../../../lib/onboarding/constants"

export interface WelcomeLink {
  /** In-app path the row follows. */
  href: string
  /** Row title. */
  label: string
  /** One line under the title. */
  description: string
  icon: LucideIcon
  /**
   * Forces a full page load for an in-app-looking URL. `/docs`
   * carries its own stylesheet and navigation, so it is handed
   * to the browser rather than the client router (same rule as
   * `SiteFooter`'s docs row).
   */
  hardNavigate?: boolean
  /** The suggested first stop, rendered highlighted. */
  featured?: boolean
}

/**
 * The key links the notification outlines, in display order.
 *
 * The NDT 2015 Finals row points at the featured round's
 * stable slug (`/debate/<slug>` builds the round for a reader
 * who has never opened it — see `round/featured-rounds.ts`).
 */
export const WELCOME_LINKS: readonly WelcomeLink[] = [
  {
    href: "/docs",
    label: "Explore the docs",
    description: "Guides for every tool, from cutting cards to flowing rounds",
    icon: BookOpen,
    hardNavigate: true,
  },
  {
    href: "/debate",
    label: "Practice debates",
    description: "Flow a round with the smart timer, or open a real one",
    icon: Swords,
  },
  {
    href: "/videos",
    label: "Watch videos",
    description: "NDT, Public Forum and LD rounds plus coaching lectures",
    icon: PlayCircle,
  },
  {
    href: "/debate/2015-ndt/northwestern-mv-michigan-ap",
    label: "NDT 2015 Finals practice debate",
    description:
      "Northwestern MV vs Michigan AP — the final round with its speech docs",
    icon: Trophy,
    featured: true,
  },
  {
    href: "/practice/versus-ai",
    label: "Debate vs AI",
    description: "Argue a full round against an AI opponent, any format",
    icon: Bot,
  },
]

/**
 * The link rows, outside the dialog chrome.
 *
 * @param links - The rows to render. Defaults to {@link WELCOME_LINKS}.
 */
export function WelcomeLinkList({ links = WELCOME_LINKS }: { links?: readonly WelcomeLink[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {links.map(({ href, label, description, icon: Icon, hardNavigate, featured }) => {
        const contents = (
          <>
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-md ${
                featured ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{label}</span>
              <span className="block truncate text-xs text-muted-foreground">{description}</span>
            </span>
          </>
        )
        const className = `flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:bg-accent/50 ${
          featured ? "border-primary/30 bg-primary/5" : "border-border"
        }`
        // `/docs` needs the real page load; every other row is an
        // in-app route the client router follows in place.
        return hardNavigate ? (
          <li key={href}>
            <a href={href} target="_self" className={className}>
              {contents}
            </a>
          </li>
        ) : (
          <li key={href}>
            <Link href={href} prefetch={false} className={className}>
              {contents}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

type OnboardingStep = "school" | "invites" | "links"

export interface FirstLoginWelcomeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The signed-in reader's display name, for a personal welcome. */
  name?: string | null
}

/**
 * First-sign-in onboarding: pick a school or team, invite teammates, then
 * the key product links.
 */
export function FirstLoginWelcomeDialog({
  open,
  onOpenChange,
  name,
}: FirstLoginWelcomeDialogProps) {
  const firstName = name?.trim().split(/\s+/)[0]
  const [step, setStep] = useState<OnboardingStep>("school")
  const [schoolOrTeamName, setSchoolOrTeamName] = useState("")
  const [schoolQuery, setSchoolQuery] = useState("")
  const [hits, setHits] = useState<SchoolSearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [inviteEmails, setInviteEmails] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const schoolInputId = useId()
  const inviteInputId = useId()

  useEffect(() => {
    if (!open) {
      setStep("school")
      setSchoolOrTeamName("")
      setSchoolQuery("")
      setHits([])
      setInviteEmails("")
      setError(null)
      setBusy(false)
    }
  }, [open])

  useEffect(() => {
    const q = schoolQuery.trim()
    if (q.length < 1) {
      setHits([])
      return
    }
    let cancelled = false
    setSearching(true)
    const handle = window.setTimeout(() => {
      void searchOnboardingSchools(q).then((results) => {
        if (cancelled) return
        setHits(results)
        setSearching(false)
      })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [schoolQuery])

  const pickSchool = useCallback((hit: SchoolSearchHit) => {
    setSchoolOrTeamName(hit.name)
    setSchoolQuery(hit.name)
    setHits([])
    setError(null)
  }, [])

  async function submitSchool(event: FormEvent) {
    event.preventDefault()
    const trimmed = (schoolOrTeamName || schoolQuery).trim()
    if (!trimmed) {
      setError("Enter or choose a school or team name.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const saved = await saveOnboardingSchoolOrTeam(trimmed)
      if (!saved) {
        setError("Could not save your school or team. Try again.")
        return
      }
      // Create an organization so the name shows in the account team switcher.
      // A slug collision is non-fatal — the school name is already on the account.
      const { error: createError } = await authClient.organization.create({
        name: trimmed,
        slug: slugifyOrganizationName(trimmed),
      })
      if (!createError && typeof window !== "undefined") {
        window.dispatchEvent(new Event(ORGANIZATION_CHANGED_EVENT))
      }
      setSchoolOrTeamName(trimmed)
      setStep("invites")
    } catch {
      setError("Could not save your school or team. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function submitInvites(event: FormEvent) {
    event.preventDefault()
    const emails = inviteEmails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean)
      .slice(0, TEAMMATE_INVITE_MAX)
    setBusy(true)
    setError(null)
    try {
      if (emails.length > 0) {
        const result = await sendTeammateInvites(emails, schoolOrTeamName)
        if (!result) {
          setError("Could not send invites. You can skip and invite later.")
          return
        }
      }
      setStep("links")
    } catch {
      setError("Could not send invites. You can skip and invite later.")
    } finally {
      setBusy(false)
    }
  }

  const rewardCopy = onboardingRewardCopy(
    ONBOARDING_REFERRAL_REWARD_DISPLAY,
    TEAMMATE_SIGNUP_XP,
    TEAMMATE_SIGNUP_XP_MAX,
    TEAMMATE_INVITE_MAX,
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {step === "school" ? (
          <form onSubmit={submitSchool} className="grid gap-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <School className="size-5 text-muted-foreground" aria-hidden />
                Welcome to {APP_NAME}
                {firstName ? `, ${firstName}` : ""}
              </DialogTitle>
              <DialogDescription>
                Create a school or team name — search schools, or type your own team name.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={schoolInputId}>School or team name</Label>
              <Input
                id={schoolInputId}
                value={schoolQuery}
                onChange={(e) => {
                  setSchoolQuery(e.target.value)
                  setSchoolOrTeamName(e.target.value)
                }}
                placeholder="Search schools or type a team name"
                autoFocus
                autoComplete="organization"
                maxLength={200}
              />
              {searching ? (
                <p className="text-xs text-muted-foreground">Searching…</p>
              ) : null}
              {hits.length > 0 ? (
                <ul className="max-h-40 overflow-y-auto rounded-md border">
                  {hits.map((hit) => (
                    <li key={`${hit.source}-${hit.name}`}>
                      <button
                        type="button"
                        className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-accent/50"
                        onClick={() => pickSchool(hit)}
                      >
                        <span className="font-medium">{hit.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {hit.source === "academic"
                            ? [hit.level === "college" ? "College" : "High school", hit.state]
                                .filter(Boolean)
                                .join(" · ")
                            : "Debate rankings"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy || !(schoolOrTeamName || schoolQuery).trim()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Continue
              </Button>
            </DialogFooter>
          </form>
        ) : null}

        {step === "invites" ? (
          <form onSubmit={submitInvites} className="grid gap-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Users className="size-5 text-muted-foreground" aria-hidden />
                Invite teammates
              </DialogTitle>
              <DialogDescription>
                Invite teammates at {schoolOrTeamName || "your school"} by email. {rewardCopy}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={inviteInputId}>Email addresses</Label>
              <Input
                id={inviteInputId}
                value={inviteEmails}
                onChange={(e) => setInviteEmails(e.target.value)}
                placeholder="partner@school.edu, coach@school.edu"
                autoFocus
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Separate emails with commas. Up to {TEAMMATE_INVITE_MAX} invites.
              </p>
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setStep("links")
                }}
              >
                Skip for now
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {inviteEmails.trim() ? "Send invites" : "Continue"}
              </Button>
            </DialogFooter>
          </form>
        ) : null}

        {step === "links" ? (
          <>
            <DialogHeader>
              <DialogTitle>
                You&apos;re set
                {firstName ? `, ${firstName}` : ""}
              </DialogTitle>
              <DialogDescription>
                Start here — the key links to get the most out of the app:
              </DialogDescription>
            </DialogHeader>
            <WelcomeLinkList />
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" className="w-full sm:w-auto">
                  Start exploring
                </Button>
              </DialogClose>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export default FirstLoginWelcomeDialog
