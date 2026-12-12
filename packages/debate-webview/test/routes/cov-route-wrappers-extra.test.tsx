import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string | string[] | undefined>,
  pathname: "/",
  search: new URLSearchParams(),
  session: { user: null as null | { id?: string | null; name?: string | null; image?: string | null }, isAuthenticated: false },
  videoPath: false,
  replace: vi.fn(),
  tournamentProps: null as null | Record<string, unknown>,
  addNote: vi.fn(),
  panelProps: null as null | Record<string, unknown>,
  following: {
    items: [] as Array<{ id: string }>,
    follows: [] as Array<{ kind: string; slug: string; name: string }>,
    loading: false,
    signedIn: false,
  },
  siteNews: [] as Array<{ id: string }>,
  newsPanelProps: null as null | Record<string, unknown>,
}))

class NotFound extends Error {}

vi.mock("next/navigation", () => ({
  useParams: () => mocks.params,
  usePathname: () => mocks.pathname,
  useSearchParams: () => mocks.search,
  useRouter: () => ({ replace: mocks.replace }),
  notFound: () => {
    throw new NotFound("not found")
  },
}))
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => <a href={href}>{children}</a>,
}))
vi.mock("../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }))
vi.mock("../../src/components/tools/ToolPageHeader", () => ({
  ToolPage: ({ children }: { children?: ReactNode }) => <main>{children}</main>,
  ToolPageHeader: ({ children, actions, title }: { children?: ReactNode; actions?: ReactNode; title?: string }) => (
    <header data-title={title}>
      {actions}
      {children}
    </header>
  ),
}))
vi.mock("../../src/components/coach/CoachingWorkspace", () => ({
  CoachingWorkspace: ({ initialSection }: { initialSection?: string }) => <i data-coach={initialSection ?? "none"} />,
}))
vi.mock("../../src/components/news/NewsAndForums", () => ({
  NewsAndForums: ({ initialSection }: { initialSection?: string }) => <i data-news={initialSection ?? "none"} />,
}))
vi.mock("../../src/components/practice/PracticeDebates", () => ({
  PracticeDebates: ({ initialSection }: { initialSection?: string }) => <i data-practice={initialSection ?? "none"} />,
}))
vi.mock("../../src/components/research/ExtensionPromo", () => ({
  ExtensionFeatures: () => <i data-features />,
  ExtensionInstallLink: () => <i data-install />,
}))
vi.mock("../../src/components/research/ResearchHub", () => ({
  ResearchHub: ({ initialSection }: { initialSection?: string }) => <i data-research={initialSection ?? "none"} />,
}))
vi.mock("../../src/components/schools/SchoolProfileView", () => ({
  SchoolProfileView: ({ slug }: { slug: string }) => <i data-school={slug} />,
}))
vi.mock("../../src/components/practice/PracticeVsAiSections", () => ({
  PracticeVsAiSections: (props: Record<string, unknown>) => <i data-vs={JSON.stringify(props)} />,
}))
vi.mock("../../src/components/research/identity/ContributorProfileWithIdentity", () => ({
  ContributorProfileWithIdentity: ({ contributorId }: { contributorId: string }) => <i data-contributor={contributorId} />,
}))
vi.mock("../../src/components/round/ViewerDebateFlowPage", () => ({
  ViewerDebateFlowPage: () => <i data-flow />,
}))
vi.mock("@debate-ai/rankings/leaderboard", () => ({
  ProfileHandlePage: ({ slug, school }: { slug: string; school: ReactNode }) => (
    <section data-handle={slug}>{school}</section>
  ),
  ProfileTeamMarketsProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
  ProfileVideosProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))
vi.mock("@debate-ai/predictions/ui", () => ({ TeamRelatedMarkets: () => null }))
vi.mock("@debate-ai/videos", () => ({
  ProfileVideos: () => null,
  LiveRoundPage: ({ streamId }: { streamId: string }) => <i data-stream={streamId} />,
  useFollowingNews: () => mocks.following,
}))
vi.mock("@debate-ai/videos/src/lib/video-topic-path", () => ({ isVideoRoundPath: () => mocks.videoPath }))
vi.mock("../../src/routes/_client/VideoWatchRoute", () => ({ default: () => <i data-video-watch /> }))
vi.mock("@debate-ai/reason-docs/editor/ReasonEditorScreen", () => ({ ReasonEditorScreen: () => <i data-editor /> }))
vi.mock("@debate-ai/file-market/ui", () => ({
  ListingView: ({ id, editorHref }: { id: string; editorHref: (id: string) => string }) => (
    <i data-listing={id} data-href={editorHref("doc-1")} />
  ),
  PublisherView: ({ slug, editorHref }: { slug: string; editorHref: (id: string) => string }) => (
    <i data-publisher={slug} data-href={editorHref("doc-2")} />
  ),
}))
vi.mock("@debate-ai/comments/forums/ui", () => ({
  ForumThreadView: ({ threadId, isAuthenticated }: { threadId: string; isAuthenticated: boolean }) => (
    <i data-thread={threadId} data-auth={String(isAuthenticated)} />
  ),
}))
vi.mock("../../src/lib/tournaments/enrichment", () => ({
  createTeamRatingLookup: () => () => null,
  createJudgeParadigmLookup: () => () => null,
}))
vi.mock("../../src/lib/tournaments/EntryHoverCard", () => ({ EntryHoverCard: () => null }))
vi.mock("@debate-ai/tournaments/judge-paradigms/client", () => ({
  PARADIGM_EDITOR_PATH: "/paradigm",
  createJudgeProfileLookup: () => () => null,
}))
vi.mock("@debate-ai/tournaments/ui", () => ({
  TournamentsApp: (props: Record<string, unknown>) => {
    mocks.tournamentProps = props
    return <i data-tournaments />
  },
}))
vi.mock("@debate-ai/practice-rounds", () => ({
  FlowSummariesPanel: (props: Record<string, unknown>) => {
    mocks.panelProps = props
    return <i data-summaries />
  },
}))
vi.mock("@debate-ai/team-collaboration/src/state/prepNotes", () => ({ addRoundPrepNote: mocks.addNote }))
vi.mock("@debate-ai/research-evidence", () => ({
  deriveContributorIdFromSessionIdentity: (user: { name?: string } | null) => user?.name ?? "",
}))
vi.mock("@debate-ai/community", () => ({
  NewsStreamPanel: (props: Record<string, unknown>) => {
    mocks.newsPanelProps = props
    return <i data-news-panel />
  },
}))
vi.mock("@debate-ai/rankings/src/leaderboard/follows/profile-follows", () => ({
  followHref: (follow: { slug: string }) => `/follow/${follow.slug}`,
}))
vi.mock("../../src/lib/hooks/useNewsStreamSync", () => ({ useNewsStreamSync: () => "sync" }))
vi.mock("../../src/lib/hooks/useSiteNews", () => ({ useSiteNews: () => mocks.siteNews }))

import CoachPage, { CoachingPage } from "../../src/routes/coach/page"
import NewsPage, { NewsAndForumsPage } from "../../src/routes/news/page"
import PracticeDebatesRoute, { PracticeDebatesPage } from "../../src/routes/practice-debates/page"
import ResearchPage, { ResearchWorkspacePage } from "../../src/routes/research/page"
import SchoolProfile from "../../src/routes/schools/[school]/page"
import TeamProfile from "../../src/routes/teams/[team]/page"
import FileListingPage from "../../src/routes/market/[id]/page"
import ResearchPublisherPage from "../../src/routes/market/publishers/[slug]/page"
import ForumThreadPage from "../../src/routes/forums/[threadId]/page"
import LiveRoundRoute from "../../src/routes/_client/LiveRoundRoute"
import VersusAiRoute from "../../src/routes/_client/VersusAiRoute"
import Tournaments from "../../src/routes/tournament/[[...slug]]/page"
import { FlowSummariesPanelWithPrepNotes } from "../../src/routes/summaries/FlowSummariesPanelWithPrepNotes"
import PersonalDocsPage from "../../src/routes/personal-docs/[username]/[...path]/page"
import ContributorProfilePage from "../../src/routes/cards/leaderboard/[contributorId]/page"
import DebateRoundPage from "../../src/routes/debate/[tournament]/[teams]/page"
import TeamResearchRoute, { TeamResearchPage } from "../../src/routes/research/team/page"
import PracticePartnersPage from "../../src/routes/practice-partners/page"
import { NewsPageContent } from "../../src/routes/news/NewsPageContent"

const html = (node: ReactNode) => renderToStaticMarkup(<>{node}</>)

beforeEach(() => {
  mocks.params = {}
  mocks.pathname = "/"
  mocks.search = new URLSearchParams()
  mocks.session = { user: null, isAuthenticated: false }
  mocks.videoPath = false
  mocks.tournamentProps = null
  mocks.panelProps = null
  mocks.newsPanelProps = null
  mocks.following = { items: [], follows: [], loading: false, signedIn: false }
  mocks.siteNews = []
  vi.clearAllMocks()
})

describe("tool page wrappers", () => {
  it("renders each workspace with and without an initial section", () => {
    expect(html(<CoachPage />)).toContain('data-research="none"')
    expect(html(<CoachingPage initialSection={"programs" as never} />)).toContain('data-research="programs"')
    expect(html(<NewsPage />)).toContain('data-news="none"')
    expect(html(<NewsAndForumsPage initialSection={"forums" as never} />)).toContain('data-news="forums"')
    expect(html(<PracticeDebatesRoute />)).toContain('data-practice="none"')
    expect(html(<PracticeDebatesPage initialSection={"drills" as never} />)).toContain('data-practice="drills"')
    expect(html(<ResearchPage />)).toContain('data-research="none"')
    expect(html(<ResearchWorkspacePage initialSection={"cards" as never} />)).toContain('data-research="cards"')
    expect(html(<PracticePartnersPage />)).toContain('data-practice="partners"')
  })

  it("mounts the right tab for the old team research address", () => {
    expect(html(<TeamResearchRoute />)).toContain('data-research="none"')
    expect(html(<TeamResearchPage initialSection="partners" />)).toContain('data-practice="partners"')
    expect(html(<TeamResearchPage initialSection={"cards" as never} />)).toContain("data-research=")
  })
})

describe("param-driven pages", () => {
  it("passes route params through, defaulting to an empty string", () => {
    mocks.params = { school: "harvard", team: "michigan", id: "7", slug: "pub", threadId: "t1" }
    expect(html(<SchoolProfile />)).toContain('data-school="harvard"')
    expect(html(<TeamProfile />)).toContain('data-handle="michigan"')
    expect(html(<FileListingPage />)).toContain('data-listing="7"')
    expect(html(<ResearchPublisherPage />)).toContain('data-publisher="pub"')
    expect(html(<ForumThreadPage />)).toContain('data-thread="t1"')

    mocks.params = {}
    expect(html(<SchoolProfile />)).toContain('data-school=""')
    expect(html(<TeamProfile />)).toContain('data-handle=""')
    expect(html(<FileListingPage />)).toContain('data-listing=""')
    expect(html(<ResearchPublisherPage />)).toContain('data-publisher=""')
    expect(html(<ForumThreadPage />)).toContain('data-thread=""')
  })

  it("builds editor hrefs and the forum auth flag", () => {
    mocks.params = { id: "1", slug: "p", threadId: "t" }
    mocks.session = { user: null, isAuthenticated: true }
    expect(html(<FileListingPage />)).toMatch(/data-href="[^"]+"/)
    expect(html(<ResearchPublisherPage />)).toMatch(/data-href="[^"]+"/)
    expect(html(<ForumThreadPage />)).toContain('data-auth="true"')
  })

  it("renders a live round only when it has an id", () => {
    mocks.params = { id: "live-1" }
    expect(html(<LiveRoundRoute />)).toContain('data-stream="live-1"')
    mocks.params = {}
    expect(html(<LiveRoundRoute />)).toBe("")
  })

  it("404s a missing contributor or debate slug", () => {
    mocks.params = { contributorId: "  " }
    expect(() => html(<ContributorProfilePage />)).toThrow(NotFound)
    mocks.params = {}
    expect(() => html(<ContributorProfilePage />)).toThrow(NotFound)
    mocks.params = { tournament: "ndt" }
    expect(() => html(<DebateRoundPage />)).toThrow(NotFound)
    mocks.params = { teams: "a-b" }
    expect(() => html(<DebateRoundPage />)).toThrow(NotFound)
  })

  it("renders contributors, decoding double-encoded ids and keeping malformed ones", () => {
    mocks.params = { contributorId: "Ada%20L" }
    expect(html(<ContributorProfilePage />)).toContain('data-contributor="Ada L"')
    mocks.params = { contributorId: "100%" }
    expect(html(<ContributorProfilePage />)).toContain('data-contributor="100%"')
  })

  it("renders the round flow for a full slug", () => {
    mocks.params = { tournament: "ndt", teams: "a-b" }
    expect(html(<DebateRoundPage />)).toContain("data-flow")
  })
})

describe("versus AI route", () => {
  it("passes the signed-in user and a numeric debate id", () => {
    mocks.session = { user: { id: "u1", name: "Ada", image: "a.png" }, isAuthenticated: true }
    mocks.search = new URLSearchParams({ debate: "42" })
    const props = html(<VersusAiRoute />)
    expect(props).toContain("&quot;userId&quot;:&quot;u1&quot;")
    expect(props).toContain("&quot;historyDebateId&quot;:&quot;42&quot;")
  })

  it("drops a non-numeric debate id and anonymous fields", () => {
    mocks.search = new URLSearchParams({ debate: "abc" })
    expect(html(<VersusAiRoute />)).not.toContain("historyDebateId")
    mocks.session = { user: { id: null, name: null, image: null }, isAuthenticated: true }
    mocks.search = new URLSearchParams()
    expect(html(<VersusAiRoute />)).not.toContain("userId")
  })
})

describe("tournaments route", () => {
  it("passes slug segments and routes replace through the router", () => {
    mocks.params = { slug: ["ndt", "2026"] }
    html(<Tournaments />)
    expect(mocks.tournamentProps?.segments).toEqual(["ndt", "2026"])
    ;(mocks.tournamentProps?.replace as (href: string) => void)("/tournament")
    expect(mocks.replace).toHaveBeenCalledWith("/tournament")
    mocks.params = {}
    html(<Tournaments />)
    expect(mocks.tournamentProps?.segments).toEqual([])
  })
})

describe("flow summaries wrapper", () => {
  it("prefills the signed-in contributor and files notes", () => {
    mocks.session = { user: { name: "Ada" }, isAuthenticated: true }
    html(<FlowSummariesPanelWithPrepNotes />)
    expect(mocks.panelProps?.signedInContributorId).toBe("Ada")
    ;(mocks.panelProps?.onSendToPrepNotes as (input: unknown) => void)({ id: 1 })
    expect(mocks.addNote).toHaveBeenCalledWith({ id: 1 })
    mocks.session = { user: null, isAuthenticated: false }
    html(<FlowSummariesPanelWithPrepNotes />)
    expect(mocks.panelProps?.signedInContributorId).toBeUndefined()
  })
})

describe("personal docs route", () => {
  it("renders the editor, or the video watch page for a round path", () => {
    expect(html(<PersonalDocsPage />)).toContain("data-editor")
    mocks.videoPath = true
    expect(html(<PersonalDocsPage />)).not.toContain("data-editor")
  })
})

describe("news page content", () => {
  it("merges site news with follows, skipping rounds a follow already posted", () => {
    mocks.following = {
      items: [{ id: "follow-round-1" }, { id: "follow-research-2" }, { id: "plain" }],
      follows: [
        { kind: "team", slug: "a", name: "Team A" },
        { kind: "school", slug: "b", name: "School B" },
      ],
      loading: true,
      signedIn: true,
    }
    mocks.siteNews = [{ id: "round-1" }, { id: "file-2" }, { id: "round-3" }]
    const out = html(<NewsPageContent />)
    expect(out).toContain("Team A")
    expect(out).toContain("School B")
    expect(out).toContain("loading their updates")
    expect(out).toContain('href="/follow/a"')
    expect((mocks.newsPanelProps?.extraItems as Array<{ id: string }>).map((i) => i.id)).toEqual([
      "round-3",
      "follow-round-1",
      "follow-research-2",
      "plain",
    ])
  })

  it("shows the follow hint when signed in, and nothing when not", () => {
    mocks.following = { items: [], follows: [], loading: false, signedIn: true }
    expect(html(<NewsPageContent />)).toContain("Follow a team or school")
    mocks.following = { items: [], follows: [{ kind: "team", slug: "a", name: "A" }], loading: false, signedIn: false }
    expect(html(<NewsPageContent />)).not.toContain("loading their updates")
    mocks.following = { items: [], follows: [], loading: false, signedIn: false }
    expect(html(<NewsPageContent />)).not.toContain("Follow a team")
  })
})
