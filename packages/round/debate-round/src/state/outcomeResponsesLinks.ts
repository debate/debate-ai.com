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
 * round or flow has synced to. The run itself reopens from that round's timer
 * menu, which reads the stored run instead of re-running the simulation.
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

/** `/debate?roundId=<id>` for a round-scoped run, `/debate?flowId=<id>` for a flow-scoped one. */
export function buildOutcomeResponsesOpenHref(scope: OutcomeResponsesScope): string {
  return scope.kind === "round" ? `/debate?roundId=${scope.id}` : `/debate?flowId=${scope.id}`;
}
