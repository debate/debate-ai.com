// @vitest-environment jsdom
/**
 * The React host's collab bridge: reading the live share, starting and joining
 * sessions through the engine's registered seams, and seeding the display name.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  activeCollabShare,
  anyCollabSessionLive,
  collabAvailable,
  collabSeamsReady,
  joinCollabShare,
  seedCollabDisplayName,
  startCollabSession,
} from "../src/react/collab-bridge";
import {
  setCollabInviteJoiner,
  setCollabInviteLinkGetter,
  setCollabSessionStarter,
  setCollabShareCodeGetter,
} from "../src/editor/collab/collab-hooks";
import { buildJoinLink } from "../src/editor/collab/join-link";
import { settings } from "../src/editor/settings";

const gate = vi.hoisted(() => ({ enabled: true, throws: false }));
vi.mock("../src/editor/collab/collab-gate.js", () => ({
  collabEnabled: () => {
    if (gate.throws) throw new Error("no host");
    return gate.enabled;
  },
}));

const SHARE = "cmshare1.room.key";

beforeEach(() => {
  gate.enabled = true;
  gate.throws = false;
  settings.set("pairingEnabled", false);
  settings.set("pairingDisplayName", "");
});

afterEach(() => {
  setCollabInviteJoiner(null);
  setCollabSessionStarter(null);
  setCollabShareCodeGetter(null);
  setCollabInviteLinkGetter(null);
  vi.restoreAllMocks();
});

describe("collabAvailable", () => {
  it("follows the collab gate, and is false when the gate cannot be read", () => {
    expect(collabAvailable()).toBe(true);
    gate.enabled = false;
    expect(collabAvailable()).toBe(false);
    gate.throws = true;
    expect(collabAvailable()).toBe(false);
  });
});

describe("activeCollabShare", () => {
  it("is null when the focused document has no session", () => {
    expect(activeCollabShare()).toBeNull();
  });

  it("carries the share code, invite link and the guest pass parsed from the link", () => {
    const link = buildJoinLink({ shareCode: SHARE, guestPass: "pass-1" });
    setCollabShareCodeGetter(() => SHARE);
    setCollabInviteLinkGetter(() => link);
    expect(activeCollabShare()).toEqual({ shareCode: SHARE, guestPass: "pass-1", inviteLink: link });
  });

  it("has a null guest pass without an invite link, or with a link that carries none", () => {
    setCollabShareCodeGetter(() => SHARE);
    expect(activeCollabShare()).toEqual({ shareCode: SHARE, guestPass: null, inviteLink: null });
    const link = buildJoinLink({ shareCode: SHARE, guestPass: null });
    setCollabInviteLinkGetter(() => link);
    expect(activeCollabShare()?.guestPass).toBeNull();
  });
});

describe("collabSeamsReady and anyCollabSessionLive", () => {
  it("is ready only once both the joiner and the starter are registered", () => {
    expect(collabSeamsReady()).toBe(false);
    setCollabInviteJoiner(async () => true);
    expect(collabSeamsReady()).toBe(false);
    setCollabSessionStarter(async () => undefined);
    expect(collabSeamsReady()).toBe(true);
  });

  it("reports no live sessions when none were started", () => {
    expect(anyCollabSessionLive()).toBe(false);
  });
});

describe("startCollabSession", () => {
  it("does nothing where collaboration is unavailable", async () => {
    const starter = vi.fn();
    setCollabSessionStarter(starter);
    gate.enabled = false;
    expect(await startCollabSession()).toBeNull();
    expect(starter).not.toHaveBeenCalled();
  });

  it("returns the existing share without starting another session", async () => {
    const starter = vi.fn();
    setCollabSessionStarter(starter);
    setCollabShareCodeGetter(() => SHARE);
    expect(await startCollabSession()).toMatchObject({ shareCode: SHARE });
    expect(starter).not.toHaveBeenCalled();
  });

  it("is null before the engine has registered its starter", async () => {
    expect(await startCollabSession()).toBeNull();
  });

  it("turns collaboration on, runs the starter and returns the new share", async () => {
    let code: string | null = null;
    setCollabShareCodeGetter(() => code);
    const starter = vi.fn(async () => {
      code = SHARE;
    });
    setCollabSessionStarter(starter);
    expect(await startCollabSession()).toMatchObject({ shareCode: SHARE });
    expect(starter).toHaveBeenCalledTimes(1);
    expect(settings.get("pairingEnabled")).toBe(true);
  });

  it("resolves null when the user declines (the starter leaves no share)", async () => {
    setCollabSessionStarter(async () => undefined);
    expect(await startCollabSession()).toBeNull();
  });

  it("still starts when the settings store throws", async () => {
    vi.spyOn(settings, "get").mockImplementation(() => {
      throw new Error("store gone");
    });
    const starter = vi.fn();
    setCollabSessionStarter(starter);
    await startCollabSession();
    expect(starter).toHaveBeenCalledTimes(1);
  });
});

describe("joinCollabShare", () => {
  it("is false where collaboration is unavailable or the joiner is not registered", async () => {
    expect(await joinCollabShare(SHARE, null)).toBe(false);
    const joiner = vi.fn(async () => true);
    setCollabInviteJoiner(joiner);
    gate.enabled = false;
    expect(await joinCollabShare(SHARE, null)).toBe(false);
    expect(joiner).not.toHaveBeenCalled();
  });

  it("enables collaboration and hands the code and guest pass to the joiner", async () => {
    const joiner = vi.fn(async () => true);
    setCollabInviteJoiner(joiner);
    expect(await joinCollabShare(SHARE, "pass-9")).toBe(true);
    expect(joiner).toHaveBeenCalledWith(SHARE, { guestPass: "pass-9" });
    expect(settings.get("pairingEnabled")).toBe(true);
  });

  it("passes through a refused join", async () => {
    setCollabInviteJoiner(async () => false);
    expect(await joinCollabShare(SHARE, null)).toBe(false);
  });

  it("still joins when the settings store throws", async () => {
    vi.spyOn(settings, "get").mockImplementation(() => {
      throw new Error("store gone");
    });
    const joiner = vi.fn(async () => true);
    setCollabInviteJoiner(joiner);
    expect(await joinCollabShare(SHARE, null)).toBe(true);
  });
});

describe("seedCollabDisplayName", () => {
  it("writes the trimmed account name when the user has not set one", () => {
    expect(seedCollabDisplayName("  Alex Kim ")).toBe(true);
    expect(settings.get("pairingDisplayName")).toBe("Alex Kim");
  });

  it("never overwrites a name the user chose", () => {
    settings.set("pairingDisplayName", "Coach A");
    expect(seedCollabDisplayName("Alex Kim")).toBe(false);
    expect(settings.get("pairingDisplayName")).toBe("Coach A");
  });

  it("ignores a blank name", () => {
    expect(seedCollabDisplayName("   ")).toBe(false);
    expect(settings.get("pairingDisplayName")).toBe("");
  });

  it("returns false when the settings store throws", () => {
    vi.spyOn(settings, "get").mockImplementation(() => {
      throw new Error("store gone");
    });
    expect(seedCollabDisplayName("Alex")).toBe(false);
  });
});
