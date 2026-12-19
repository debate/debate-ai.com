/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { bodyText, cleanup, installDomShims, mount } from "../../helpers/dom"

const state = vi.hoisted(() => ({
  search: new URLSearchParams(),
  authenticated: true,
  incoming: [] as unknown[],
  unopened: 0,
  push: vi.fn(),
  cardSharesOptions: undefined as undefined | { onOpen: (share: { id: string }) => void },
  panelProps: {} as Record<string, Record<string, unknown>>,
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  useSearchParams: () => state.search,
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ isAuthenticated: state.authenticated }) }))
vi.mock("@debate-ai/team-collaboration", () => ({
  useContacts: () => ({ incoming: state.incoming, contacts: ["c1"] }),
  useCardShares: (_enabled: boolean, options: { onOpen: (share: { id: string }) => void }) => {
    state.cardSharesOptions = options
    return { unopenedCount: state.unopened }
  },
  ContactsPanel: (props: Record<string, unknown>) => {
    state.panelProps.contacts = props
    return <div>contacts-panel</div>
  },
  SharedCardsPanel: (props: Record<string, unknown>) => {
    state.panelProps.shared = props
    return <div>shared-panel</div>
  },
}))

import { ContactsHub } from "../../../src/components/contacts/ContactsHub"

beforeAll(installDomShims)
beforeEach(() => {
  state.search = new URLSearchParams()
  state.authenticated = true
  state.incoming = []
  state.unopened = 0
  state.push.mockClear()
  state.panelProps = {}
})
afterEach(cleanup)

describe("ContactsHub", () => {
  it("opens on the contacts tab with no badges", () => {
    mount(<ContactsHub />)
    expect(bodyText()).toContain("contacts-panel")
    expect(bodyText()).not.toContain("shared-panel")
    expect(document.querySelectorAll(".rounded-full.bg-primary")).toHaveLength(0)
  })

  it("badges incoming requests and unopened shares", () => {
    state.incoming = [{}, {}]
    state.unopened = 3
    mount(<ContactsHub />)
    const badges = [...document.querySelectorAll(".rounded-full.bg-primary")].map((el) => el.textContent)
    expect(badges).toEqual(["2", "3"])
  })

  it("lands on the shared tab for ?tab=shared and wires the open handler", () => {
    state.search = new URLSearchParams("tab=shared")
    state.authenticated = false
    mount(<ContactsHub />)
    expect(bodyText()).toContain("shared-panel")
    expect(state.panelProps.shared).toMatchObject({ enabled: false, contacts: ["c1"] })
    ;(state.panelProps.shared.onOpen as (share: { id: string }) => void)({ id: "s1" })
    expect(state.push).toHaveBeenCalledWith("/reason-editor?share=s1")
    state.cardSharesOptions!.onOpen({ id: "s2" })
    expect(state.push).toHaveBeenCalledWith("/reason-editor?share=s2")
  })

  it("routes a share-with request to the editor with the contact encoded", () => {
    mount(<ContactsHub />)
    ;(state.panelProps.contacts.onShareWith as (contact: { user: { id: string } }) => void)({ user: { id: "a b" } })
    expect(state.push).toHaveBeenCalledWith("/reason-editor?shareWith=a%20b")
  })
})
