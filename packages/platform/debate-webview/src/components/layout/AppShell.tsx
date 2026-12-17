"use client"

/**
 * @fileoverview The one client component that decides whether this document
 * is the app shell or a page running inside it.
 *
 * The shell owns the chrome — the dock, the tool sidebar, the persistent
 * video player, toasts — and renders the routed page as an ordinary React
 * child in the content column. If some other page frames this app, the
 * framed document renders its page and nothing else: no second dock and no
 * nested sidebar.
 */

import type React from "react"
import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"

import { CategoryDockProvider, PersistentVideoPlayer, SlowSpreadButton } from "@debate-ai/videos"
import { CategoryDock } from "./CategoryDock"
import { AppSidebarShell } from "./AppSidebarShell"
import { DocsAppChrome } from "./DocsAppChrome"
import { PageTransition } from "./PageTransition"
import { ReasonDocsWithSession } from "./providers/ReasonDocsWithSession"
import { OneTap } from "./auth/OneTap"
import { ToolRecordSyncProvider } from "./providers/ToolRecordSyncProvider"
import { DebaterActivityListener } from "./providers/DebaterActivityListener"
import { SignInPromptProvider } from "./auth/SignInPromptProvider"
import { GuestVideoLimitGate } from "./auth/GuestVideoLimitGate"
import { FirstLoginWelcomeProvider } from "./auth/FirstLoginWelcomeProvider"
import { GlobalCommandPalette } from "./command-palette/GlobalCommandPalette"
import { PlanLimitDialog } from "../pricing/PlanLimitDialog"
import { OwnAiKeyDialog } from "../pricing/OwnAiKeyDialog"
import { SubscriptionDialog } from "../pricing/SubscriptionDialog"
import { ReferralDialog } from "../referrals/ReferralDialog"
import { ReferralInviteDialog } from "../referrals/ReferralInviteDialog"
import { ReferralClaimer } from "../referrals/ReferralClaimer"
import { TeammateInviteClaimer } from "../onboarding/TeammateInviteClaimer"
import { DirectMessageDockHost } from "../contacts/DirectMessageDockHost"
import { ServiceWorkerRegistrar } from "./providers/ServiceWorkerRegistrar"
import { DeferredChrome } from "./providers/DeferredChrome"
import { useIsFramedDocument } from "../../lib/layout/use-framed-document"
import { isDocsPath, isMiniPlayerPath } from "../../lib/layout/frame-navigation"
import { managesOwnDockClearance } from "../../lib/layout/dock-clearance"
import { useBackspaceBack } from "../../lib/nav/backspace-back"
import { MixpanelProvider } from "../analytics/MixpanelProvider"
import { ChromeErrorBoundary } from "../../lib/ui/layout/chrome-error-boundary"
import { Toaster } from "sonner"
import { ImpersonationBanner } from "./auth/ImpersonationBanner"

export function AppShell({ children }: { children: React.ReactNode }) {
  const embedded = useIsFramedDocument()
  const pathname = usePathname()

  // Leaving /docs is always a real page load (see `docsExitTarget` in
  // `frame-navigation.ts`). `DocsAppChrome` turns link clicks out of the docs
  // into one; this catches the client-router navigations that are not link
  // clicks (the dock's menus, its Alt+<n> shortcuts), so a document that
  // started as a docs page never renders an app page under the docs' CSS.
  const docsDocument = useRef(isDocsPath(pathname))
  useEffect(() => {
    if (docsDocument.current && !isDocsPath(pathname)) window.location.reload()
  }, [pathname])

  // Backspace (outside a text field) goes back a page. Once per document, and
  // not in a framed page or the mini player window, which share history with
  // the window around them.
  useBackspaceBack(!embedded && !isMiniPlayerPath(pathname))

  // The help docs (`app/docs`, from `debate-help-docs`) bring their own
  // navigation — Fumadocs' header, sidebar and search — and their own
  // stylesheet. They get the app's sidebar beside that (`DocsAppChrome`), but
  // none of the rest of the shell: no player, no floating dock.
  if (isDocsPath(pathname)) return <DocsAppChrome>{children}</DocsAppChrome>

  // The mini player window (`/videos/mini/<id>`, from the watch page's "Pop
  // out mini player") is a whole window for one small video: no dock, no
  // sidebar, and above all no floating player — it would be a second embed.
  if (isMiniPlayerPath(pathname)) return <>{children}</>

  if (embedded) {
    return (
      <CategoryDockProvider>
        <ReasonDocsWithSession>
          {/* body is `overflow: hidden` app-wide, so this column is the
              scroller when another site frames us (video `?embed=1`, etc.).
              Fill the frame (`100dvh` / `min-h-[100vh]`) so chrome under a
              watch-page player stays reachable. */}
          <div
            data-embed-scroll
            className="h-[100dvh] min-h-[100vh] w-full overflow-x-hidden overflow-y-auto"
          >
            {children}
          </div>
          {/* The tool panels run in this document, so the account mirror for
              their localStorage stores has to be switched on here too. */}
          <ChromeErrorBoundary label="ToolRecordSyncProvider">
            <ToolRecordSyncProvider />
          </ChromeErrorBoundary>
          {/* XP events come from tools in this document, so the level store
              has to hear them here too. */}
          <ChromeErrorBoundary label="DebaterActivityListener">
            <DebaterActivityListener />
          </ChromeErrorBoundary>
          {/* And the tool that tells a guest their save is browser-only has to
              be able to open its dialog in this document. */}
          <ChromeErrorBoundary label="SignInPromptProvider">
            <SignInPromptProvider />
          </ChromeErrorBoundary>
          {/* A framed watch page plays its video in this document. */}
          <ChromeErrorBoundary label="GuestVideoLimitGate">
            <GuestVideoLimitGate />
          </ChromeErrorBoundary>
          {/* The first-sign-in welcome rides along with the session
              this document already holds. */}
          <ChromeErrorBoundary label="FirstLoginWelcomeProvider">
            <FirstLoginWelcomeProvider />
          </ChromeErrorBoundary>
          {/* A framed document owns its own keyboard focus, so the Ctrl/Cmd-K
              listener has to live here too. */}
          <ChromeErrorBoundary label="GlobalCommandPalette">
            <GlobalCommandPalette />
          </ChromeErrorBoundary>
          {/* And the AI tools that send the user's own key fetch from here too. */}
          <ChromeErrorBoundary label="PlanLimitDialog">
            <PlanLimitDialog />
          </ChromeErrorBoundary>
          <ChromeErrorBoundary label="OwnAiKeyDialog">
            <OwnAiKeyDialog />
          </ChromeErrorBoundary>
          <ChromeErrorBoundary label="SubscriptionDialog">
            <SubscriptionDialog />
          </ChromeErrorBoundary>
          <ChromeErrorBoundary label="ReferralDialog">
            <ReferralDialog />
          </ChromeErrorBoundary>
          <ChromeErrorBoundary label="ReferralInviteDialog">
            <ReferralInviteDialog />
          </ChromeErrorBoundary>
          <DeferredChrome>
            <ChromeErrorBoundary label="ReferralClaimer">
              <ReferralClaimer />
            </ChromeErrorBoundary>
            <ChromeErrorBoundary label="TeammateInviteClaimer">
              <TeammateInviteClaimer />
            </ChromeErrorBoundary>
            <ChromeErrorBoundary label="DirectMessageDock">
              <DirectMessageDockHost />
            </ChromeErrorBoundary>
            <MixpanelProvider />
          </DeferredChrome>
          <Toaster position="top-center" richColors closeButton />
        </ReasonDocsWithSession>
      </CategoryDockProvider>
    )
  }

  return (
    <CategoryDockProvider>
      {/* The REASON docs tree/tabs live in the sidebar (rendered by
          AppSidebarShell) while the editor that opens them is a page below
          it, so their shared state has to be owned above both. */}
      <ReasonDocsWithSession>
        {/* Below md the bottom padding keeps a scrolling page's end clear of
            the fixed dock bar; a page that fills the viewport itself
            (`/settings`) keeps clear of the bar inside its own box. */}
        {/* `w-full` (not `w-screen` / 100vw): 100vw includes the scrollbar
            gutter, so a page with a vertical bar was a few pixels wider than
            the viewport and forced left-to-right scrolling of the whole
            shell. `min-w-0` keeps flex descendants from pushing past the
            content column. `overflow-x-clip` contains any leftover bleed
            (marquees, absolute bits) without offering a sideways scrollbar. */}
        <div
          data-app-scroller
          className={
            managesOwnDockClearance(pathname)
              ? // `/settings` fills the viewport and scrolls inside its pane;
                // lock outer Y overflow so a tall child cannot open blank
                // page scroll. Below 640px the settings sidebar stacks and
                // the page grows, so outer scroll is allowed again there.
                "h-screen w-full min-w-0 overflow-x-clip overflow-y-hidden max-[640px]:overflow-y-auto"
              : "h-screen w-full min-w-0 overflow-x-clip overflow-y-auto pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-0"
          }
        >
          <ChromeErrorBoundary label="CategoryDock">
            <CategoryDock />
          </ChromeErrorBoundary>
          <AppSidebarShell>
            {/* A short fade between pages, and the orbital loader when the
                next page keeps the reader waiting over a second. Never a delay. */}
            <PageTransition>{children}</PageTransition>
          </AppSidebarShell>
        </div>
        {/* Inside the docs provider so Ctrl/Cmd-K can search the sidebar's
            files as well as the tools. */}
        <ChromeErrorBoundary label="GlobalCommandPalette">
          <GlobalCommandPalette />
        </ChromeErrorBoundary>
      </ReasonDocsWithSession>
      {/* None of the chrome below is what the reader came for, so each piece
          is bounded on its own: a crash in the player, the sign-in prompt or
          the shortcut listener leaves that one piece out rather than taking
          the page and sidebar down with it (see `chrome-error-boundary.tsx`). */}
      {/* "Return to admin", while an admin is impersonating this account. */}
      <ChromeErrorBoundary label="ImpersonationBanner">
        <ImpersonationBanner />
      </ChromeErrorBoundary>
      <div data-app-chrome>
        {/* The slow-the-spread toggle is debate chrome, not part of the player. */}
        <ChromeErrorBoundary label="PersistentVideoPlayer">
          <PersistentVideoPlayer extraControls={<SlowSpreadButton />} />
        </ChromeErrorBoundary>
        <ChromeErrorBoundary label="OneTap">
          <OneTap />
        </ChromeErrorBoundary>
      </div>
      <ChromeErrorBoundary label="ToolRecordSyncProvider">
        <ToolRecordSyncProvider />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="DebaterActivityListener">
        <DebaterActivityListener />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="SignInPromptProvider">
        <SignInPromptProvider />
      </ChromeErrorBoundary>
      {/* Asks a guest to sign in once they have opened ten videos. */}
      <ChromeErrorBoundary label="GuestVideoLimitGate">
        <GuestVideoLimitGate />
      </ChromeErrorBoundary>
      {/* The first-sign-in welcome: key links for a reader whose
          session just landed on this browser. */}
      <ChromeErrorBoundary label="FirstLoginWelcomeProvider">
        <FirstLoginWelcomeProvider />
      </ChromeErrorBoundary>
      {/* Plan-limit refusal overlays the page (upgrade + own-key options). */}
      <ChromeErrorBoundary label="PlanLimitDialog">
        <PlanLimitDialog />
      </ChromeErrorBoundary>
      {/* Sends the user's own AI key, and asks for one when the shared key runs dry. */}
      <ChromeErrorBoundary label="OwnAiKeyDialog">
        <OwnAiKeyDialog />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="SubscriptionDialog">
        <SubscriptionDialog />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="ReferralDialog">
        <ReferralDialog />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="ReferralInviteDialog">
        <ReferralInviteDialog />
      </ChromeErrorBoundary>
      <ChromeErrorBoundary label="ServiceWorkerRegistrar">
        <ServiceWorkerRegistrar />
      </ChromeErrorBoundary>
      {/* Analytics, invite claimers and the DM dock are not first-paint work —
          defer them so older phones paint the route before that JS runs. */}
      <DeferredChrome>
        <ChromeErrorBoundary label="ReferralClaimer">
          <ReferralClaimer />
        </ChromeErrorBoundary>
        <ChromeErrorBoundary label="TeammateInviteClaimer">
          <TeammateInviteClaimer />
        </ChromeErrorBoundary>
        <ChromeErrorBoundary label="DirectMessageDock">
          <DirectMessageDockHost />
        </ChromeErrorBoundary>
        <MixpanelProvider />
      </DeferredChrome>
      {/* Sign-in and sign-out report through toasts; without a mounted
          toaster every one of those messages was dropped silently. */}
      <Toaster position="top-center" richColors closeButton />
    </CategoryDockProvider>
  )
}
