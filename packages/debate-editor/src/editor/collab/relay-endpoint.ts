/** The relay endpoint for BROWSER hosts — isolated so the LITE build
 *  aliases this to the empty variant (relay-endpoint-lite).
 *
 *  debate-ai.com: the app's own relay, on the same origin, authorized by
 *  the signed-in account (apps/debate-web/lib/collab-relay; see
 *  `account-sync.ts`) instead of the Debate Decoded relay and its paid
 *  membership. */
export const WEB_DEFAULT_RELAY_URL = '/api/collab-relay';
