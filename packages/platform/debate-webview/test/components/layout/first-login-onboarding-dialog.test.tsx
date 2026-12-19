/**
 * @fileoverview Pins signup onboarding copy: reward blurb and the welcome
 * links that remain the final onboarding step.
 */

/** @vitest-environment jsdom */

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

vi.mock("../../../src/lib/auth/client", () => ({
  authClient: { organization: { create: vi.fn(async () => ({ error: null })) } },
}))
vi.mock("../../../src/lib/onboarding/api", async () => {
  const actual = await vi.importActual<typeof import("../../../src/lib/onboarding/api")>(
    "../../../src/lib/onboarding/api",
  )
  return {
    ...actual,
    searchOnboardingSchools: vi.fn(async () => []),
    saveOnboardingSchoolOrTeam: vi.fn(async () => true),
    sendTeammateInvites: vi.fn(async () => null),
  }
})

import { renderToStaticMarkup } from "react-dom/server"
import {
  FirstLoginWelcomeDialog,
  WELCOME_LINKS,
  WelcomeLinkList,
} from "../../../src/components/layout/auth/FirstLoginWelcomeDialog"
import { onboardingRewardCopy } from "../../../src/lib/onboarding/api"
import { cleanup, flush, installDomShims, mount } from "../../helpers/dom"

beforeAll(() => installDomShims())
afterEach(() => cleanup())

describe("FirstLoginWelcomeDialog onboarding", () => {
  it("opens on the school/team step with search copy", async () => {
    mount(<FirstLoginWelcomeDialog open onOpenChange={() => {}} name="Alex Chen" />)
    await flush()
    const text = document.body.textContent ?? ""
    expect(text).toContain("Welcome to")
    expect(text).toContain("Alex")
    expect(text).toContain("School or team name")
    expect(text).toContain("search schools, or type your own team name")
  })

  it("keeps the welcome link list for the final step", () => {
    const html = renderToStaticMarkup(<WelcomeLinkList />)
    for (const link of WELCOME_LINKS) {
      expect(html).toContain(link.label)
    }
  })

  it("states the referral and teammate XP rewards in shared copy", () => {
    expect(onboardingRewardCopy()).toMatch(/earn \$5 for referrals/)
    expect(onboardingRewardCopy()).toMatch(/\+100 XP/)
    expect(onboardingRewardCopy()).toMatch(/up to 10/)
  })
})
