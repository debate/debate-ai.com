/**
 * @fileoverview Where a saved AI Outcome Responses run (`state/outcomeResponsesHistory.ts`,
 * synced to the account as the `aiOutcomeResponses` tool-record collection)
 * opens from Settings → Saved data → **AI Outcome Responses** → **Manage**.
 * Free of browser access, so the app's server-side saved-data list can import it.
 *
 * A run is stored under `id` = `${scope}:${SPEECH}`, where the scope is
 * `speechDocLinkScope`'s (`state/speechDocLinks.ts`): `round-<roundId>` when the flow belongs to a
 * round, else `flow-<flowId>`. Both ids are the `Date.now()`-based client ids
 * `/api/rounds` and `/api/flows` key by, so the link opens the run's round
 * (`/debate?roundId=<id>`) or flow (`/debate?flowId=<id>`) on any device the
 * round or flow has synced to. When the run names its speech, the link also
 * carries `&outcomeResponses=<SPEECH>`: that speech's timer menu
 * (`useAiOutcomeResponsesAction`) opens the dialog on the stored run once the
 * round or flow is selected — never a fresh, paid simulation — and drops the
 * param so a reload doesn't reopen it. Without the param the run reopens
 * from the timer menu by hand.
 *
 * @module state/outcomeResponsesLinks
 */

/** A parsed run scope: the round or the flow it was run for. */
export type OutcomeResponsesScope = { kind: "round" | "flow"; id: number };

/** `round-<digits>` or `flow-<digits>`, nothing else. */
const SCOPE_PATTERN = /^(round|flow)-(\d{1,16})$/;

/**
 * Reads a run scope (`round-<id>` / `flow-<id>`). Accepts the record's own
 * `scope`, or its `id` / row client id (`${scope}:${SPEECH}`), whose scope is
 * everything before the last `:`.
 *
 * @returns The scope, or `null` when `value` isn't a string naming a round or
 *   flow by a positive safe-integer id.
 */
export function parseOutcomeResponsesScope(value: unknown): OutcomeResponsesScope | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const colon = trimmed.lastIndexOf(":");
  const scope = colon === -1 ? trimmed : trimmed.slice(0, colon);
  const match = SCOPE_PATTERN.exec(scope);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { kind: match[1] === "round" ? "round" : "flow", id };
}

/** The `/debate` query param naming the speech whose saved run opens on load. */
export const OUTCOME_RESPONSES_PARAM = "outcomeResponses";

/** A speech name as runs store it: 1–32 letters, digits, spaces, `-` or `/`, not starting with a space. */
const SPEECH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 /-]{0,31}$/;

/**
 * Reads a run's speech name, upper-cased as `outcomeResponsesId` stores it.
 * Accepts the record's own `speechName`, or a run id (`${scope}:${SPEECH}`),
 * whose speech is everything after the last `:`.
 *
 * @returns The speech, or `null` when `value` isn't a plausible speech name
 *   (a bare `round-<id>` / `flow-<id>` scope isn't one).
 */
export function parseOutcomeResponsesSpeech(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const colon = trimmed.lastIndexOf(":");
  const speech = (colon === -1 ? trimmed : trimmed.slice(colon + 1)).trim();
  // A bare scope (`round-5`) is a run id missing its speech, not a speech.
  if (!SPEECH_PATTERN.test(speech) || SCOPE_PATTERN.test(speech)) return null;
  return speech.toUpperCase();
}

/**
 * `/debate?roundId=<id>` for a round-scoped run, `/debate?flowId=<id>` for a
 * flow-scoped one, plus `&outcomeResponses=<SPEECH>` when `speechName` is a
 * usable speech name, so the dialog opens on that speech's run.
 */
export function buildOutcomeResponsesOpenHref(scope: OutcomeResponsesScope, speechName?: string | null): string {
  const base = scope.kind === "round" ? `/debate?roundId=${scope.id}` : `/debate?flowId=${scope.id}`;
  const speech = parseOutcomeResponsesSpeech(speechName);
  return speech === null ? base : `${base}&${OUTCOME_RESPONSES_PARAM}=${encodeURIComponent(speech)}`;
}

/**
 * Whether a page's query string asks to open `speechName`'s saved run in the
 * round or flow `scope` (the open flow's `speechDocLinkScope`): its
 * `outcomeResponses` names the speech (any case), and its `roundId` /
 * `flowId` names the same round or flow as `scope`. A link whose round or
 * flow isn't selected yet doesn't match, so the dialog waits for it.
 */
export function matchesOutcomeResponsesLink(search: string, scope: string | null, speechName: string): boolean {
  const params = new URLSearchParams(search);
  const speech = parseOutcomeResponsesSpeech(params.get(OUTCOME_RESPONSES_PARAM));
  if (speech === null || speech !== parseOutcomeResponsesSpeech(speechName)) return false;
  const current = parseOutcomeResponsesScope(scope);
  if (current === null) return false;
  const linked = params.get(current.kind === "round" ? "roundId" : "flowId");
  return linked !== null && /^\d{1,16}$/.test(linked.trim()) && Number(linked.trim()) === current.id;
}

/** `href` without its `outcomeResponses` param, keeping every other param and the hash. */
export function withoutOutcomeResponsesParam(href: string): string {
  const url = new URL(href, "http://local.invalid");
  url.searchParams.delete(OUTCOME_RESPONSES_PARAM);
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ""}${url.hash}`;
}
