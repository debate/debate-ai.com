/**
 * @fileoverview The Worker's entry for the digest cron: wires the real
 * database and renderer into `runMonthlyDigest`. Sending stays off until an
 * admin turns it on, so a deploy with this cron changes nothing by itself.
 */

import { getDBFromContext } from "@/lib/database/context";
import { renderEmail } from "@/lib/emails/render";
import { runMonthlyDigest, type DigestRunOutcome } from "./run";

export { DIGEST_CRON } from "./schedule";

export async function runScheduledDigest(): Promise<DigestRunOutcome> {
  const outcome = await runMonthlyDigest({
    db: await getDBFromContext(),
    render: (props) => renderEmail("digest", props),
  });
  if (outcome.status === "failed") console.error("Scheduled digest failed:", outcome.error);
  return outcome;
}
