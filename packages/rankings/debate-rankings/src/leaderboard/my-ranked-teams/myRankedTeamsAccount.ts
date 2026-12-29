/**
 * @fileoverview The account side of "My team" ({@link MyRankedTeams}).
 *
 * The value lives in `localStorage` (`my-ranked-teams.ts`) and is sent to
 * `/api/settings` as a whole. A value the account hasn't confirmed (its save
 * failed, or the account hadn't answered yet) is kept here. Without that it
 * would undo itself: the account's copy wins on the next page that reads it,
 * and it still holds the older one.
 *
 * Each entry also records what the account may have held when the change was
 * made (`replaces`). If the account holds something else by the next load,
 * another device has saved since, and that newer value stands. No clocks are
 * compared.
 *
 * Entries are filed by account, so one person's unsaved team isn't sent to the
 * next person who signs in. One saved while signed out belongs to nobody yet:
 * it goes to the next account that loads, but only if that account has no
 * team, because on a shared browser that may be someone else's.
 *
 * `debate-round`'s `state/myTeamProfileAccount.ts` does the same for the round
 * dialog's profile; that package depends on this one, so this can't import it.
 * @module leaderboard/my-ranked-teams/myRankedTeamsAccount
 */

import {
  EMPTY_MY_RANKED_TEAMS,
  fetchAccountMyRankedTeams,
  getMyRankedTeams,
  putAccountMyRankedTeams,
  saveMyRankedTeams,
  validateMyRankedTeams,
  type MyRankedTeams,
} from "./my-ranked-teams"

const PENDING_KEY = "myRankedTeams:pendingAccountChange"

/** Where a change is filed while the account hasn't been read, so its id isn't known. */
const UNKNOWN_ACCOUNT = ""

/** Where a value saved while signed out waits for a sign-in. */
const SIGNED_OUT = "signed-out"

type PendingTeams = {
  value: MyRankedTeams
  /** Every value the account may have held before this one. Absent when the account was never read. */
  replaces?: (MyRankedTeams | null)[]
}

/**
 * How a save ended: `saved` to the account; `signed-out`, so it waits here
 * for a sign-in; `unsent`, kept here to try again; or `refused` by the
 * server for good.
 */
export type MyRankedTeamsSaveResult = "saved" | "signed-out" | "unsent" | "refused"

/** The signed-in account's id, or `null` while it hasn't been read (or there is none). */
let accountId: string | null = null
/** What that account is known to hold. */
let held: MyRankedTeams | null = null
/** Tail of the one-at-a-time request queue, so a load can't bring back what a save just replaced. Never rejects. */
let queue: Promise<unknown> = Promise.resolve()

/** Clears what this page knows about the account, as a reload would. */
export function resetMyRankedTeamsAccountForTests(): void {
  accountId = null
  held = null
  queue = Promise.resolve()
}

/** `raw` as the server would store it, or `null` when it isn't a valid value. */
function normalize(raw: unknown): MyRankedTeams | null {
  const result = validateMyRankedTeams(raw)
  return result.ok ? result.value : null
}

function isSame(a: MyRankedTeams | null, b: MyRankedTeams | null): boolean {
  if (a === null || b === null) return a === b
  const divisions = Object.keys(a.teams) as (keyof MyRankedTeams["teams"])[]
  return (
    a.role === b.role &&
    a.partner === b.partner &&
    divisions.length === Object.keys(b.teams).length &&
    divisions.every((id) => a.teams[id] === b.teams[id])
  )
}

function readPending(): Map<string, PendingTeams> {
  const all = new Map<string, PendingTeams>()
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return all
    for (const [id, stored] of Object.entries(parsed)) {
      const entry = stored as { value?: unknown; replaces?: unknown } | null
      const value = normalize(entry?.value)
      if (!entry || !value) continue
      const replaces = Array.isArray(entry.replaces)
        ? entry.replaces.filter((v): v is MyRankedTeams | null => v === null || normalize(v) !== null)
        : undefined
      all.set(id, { value, ...(replaces ? { replaces } : {}) })
    }
  } catch {
    // Unreadable: nothing pending.
  }
  return all
}

function updatePending(change: (all: Map<string, PendingTeams>) => void): void {
  try {
    const all = readPending()
    change(all)
    if (all.size === 0) localStorage.removeItem(PENDING_KEY)
    else localStorage.setItem(PENDING_KEY, JSON.stringify(Object.fromEntries(all)))
  } catch {
    // Storage full or blocked: the change is still sent once, just not retried.
  }
}

function notePending(value: MyRankedTeams): void {
  updatePending((all) => {
    const id = accountId ?? UNKNOWN_ACCOUNT
    const earlier = all.get(id)
    if (!earlier) {
      all.set(id, { value, ...(accountId === null ? {} : { replaces: [held] }) })
      return
    }
    if (isSame(earlier.value, value)) return
    // The earlier save may have landed without its answer arriving.
    all.set(id, { value, ...(earlier.replaces ? { replaces: [...earlier.replaces, earlier.value] } : {}) })
  })
}

/** Keeps a change made while signed out for the next account; an empty one only takes the last back. */
function refileAsSignedOut(): void {
  updatePending((all) => {
    const unknown = all.get(UNKNOWN_ACCOUNT)
    if (!unknown) return
    all.delete(UNKNOWN_ACCOUNT)
    if (isSame(unknown.value, EMPTY_MY_RANKED_TEAMS)) all.delete(SIGNED_OUT)
    // It may replace nothing, or a cleared form: any team the account already has stands.
    else all.set(SIGNED_OUT, { value: unknown.value, replaces: [null, EMPTY_MY_RANKED_TEAMS] })
  })
}

/** Files changes that belong to no account yet under the one that just loaded. */
function claimUnfiled(id: string): void {
  updatePending((all) => {
    const unknown = all.get(UNKNOWN_ACCOUNT)
    if (unknown && id !== UNKNOWN_ACCOUNT) {
      all.set(id, unknown)
      all.delete(UNKNOWN_ACCOUNT)
    }
    const guest = all.get(SIGNED_OUT)
    // The account's own unsent change comes before a guest's.
    if (guest && !all.has(id)) all.set(id, guest)
    all.delete(SIGNED_OUT)
  })
}

function clearPending(id: string, sent: MyRankedTeams): void {
  updatePending((all) => {
    const entry = all.get(id)
    // A newer value may have been saved while this one was on its way.
    if (entry && isSame(entry.value, sent)) all.delete(id)
  })
}

function enqueue<T>(request: () => Promise<T>): Promise<T> {
  const result = queue.then(request)
  queue = result.catch(() => {})
  return result
}

/** Sends `value` to the account that was last read. */
async function send(value: MyRankedTeams): Promise<MyRankedTeamsSaveResult> {
  const id = accountId ?? UNKNOWN_ACCOUNT
  const status = await putAccountMyRankedTeams(value)
  if (status >= 200 && status < 300) {
    held = value
    clearPending(id, value)
    return "saved"
  }
  if (status === 400) {
    clearPending(id, value)
    return "refused"
  }
  if (status === 401) {
    // The session ended since the load. The change stays filed under its
    // account, and the next save reads whose session it is again.
    accountId = null
    held = null
    return "signed-out"
  }
  return "unsent"
}

/**
 * Reads the account and settles this browser's copy against it, sending a
 * change the account never got. Resolves to how that send ended, or `null`
 * when there was nothing to send. Rejects when the account can't be read.
 */
async function pull(): Promise<MyRankedTeamsSaveResult | null> {
  const remote = await fetchAccountMyRankedTeams()
  if (!remote) {
    accountId = null
    held = null
    refileAsSignedOut()
    return "signed-out"
  }
  const id = remote.accountId ?? UNKNOWN_ACCOUNT
  accountId = id
  held = remote.value
  claimUnfiled(id)

  const pending = readPending().get(id)
  if (pending) {
    const { value, replaces } = pending
    const overtaken = held !== null && replaces !== undefined && !replaces.some((v) => isSame(v, held))
    if (!isSame(held, value) && !overtaken) {
      saveMyRankedTeams(value)
      return send(value)
    }
    clearPending(id, value)
  }
  if (held) saveMyRankedTeams(held)
  return null
}

function retryPending(): void {
  void enqueue(async () => {
    if (readPending().size > 0) await pull()
  }).catch(() => {})
}

/**
 * Brings the account's value into this browser, or sends the account the one
 * it never got. Never rejects: when the account can't be read, or nobody is
 * signed in, this browser's copy stays as it is.
 */
export async function loadMyRankedTeams(): Promise<MyRankedTeams> {
  // Adding the same listener again is a no-op, so this never stacks up.
  window.addEventListener("online", retryPending)
  await enqueue(pull).catch(() => {})
  return getMyRankedTeams()
}

/**
 * Sends the account a value already saved in this browser, and keeps it to
 * try again if it doesn't arrive. Never rejects.
 */
export async function syncMyRankedTeams(next: MyRankedTeams): Promise<MyRankedTeamsSaveResult> {
  // Compared with what the server hands back, so in the form it stores.
  const value = normalize(next) ?? next
  notePending(value)
  return enqueue(async (): Promise<MyRankedTeamsSaveResult> => {
    // Whose account it is isn't known: not read yet, couldn't be, or signed out then.
    if (accountId === null) {
      const settled = await pull()
      if (settled !== null) return settled
    }
    // A load that ran since has already sent it.
    if (isSame(held, value) && !readPending().has(accountId ?? UNKNOWN_ACCOUNT)) return "saved"
    return send(value)
  }).catch(() => "unsent" as const)
}
