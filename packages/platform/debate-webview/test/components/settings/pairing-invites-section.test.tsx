/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { PairingInvitesSection } from "../../../src/components/settings/sections/PairingInvitesSection";
import { bodyText, button, change, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../../helpers/dom";

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PairingInvitesSection", () => {
  it("asks a signed-out visitor to sign in", () => {
    mount(<PairingInvitesSection signedIn={false} />);
    expect(bodyText()).toContain("Sign in to save the team name");
  });

  it("loads and saves the registered team name", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/settings", respond: { registeredTeamName: null } },
      { method: "PUT", match: "/api/settings", respond: { registeredTeamName: "Westlake SS" } },
    ]);
    mount(<PairingInvitesSection signedIn />);
    await flush();
    const input = document.getElementById("registered-team-name") as HTMLInputElement;
    change(input, "Westlake SS");
    await clickAsync(button("Save team name"));
    expect(calls.some((call) => call.method === "PUT" && (call.body as { registeredTeamName?: string }).registeredTeamName === "Westlake SS")).toBe(true);
    expect(bodyText()).toContain("Saved. Pairings for this team will send debate invites.");
  });
});
