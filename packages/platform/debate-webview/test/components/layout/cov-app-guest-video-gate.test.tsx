/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  session: { isAuthenticated: false, isLoading: false },
  push: vi.fn(),
  send: vi.fn(),
  dialog: { current: null as null | { open: boolean; onOpenChange: (o: boolean) => void; title?: string; description?: string } },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("@debate-ai/videos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/videos")>()),
  sendYouTubeCommand: mocks.send,
}));
vi.mock("../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: (props: NonNullable<typeof mocks.dialog.current>) => {
    mocks.dialog.current = props;
    return <div data-testid="login-dialog">{props.title}</div>;
  },
}));
vi.mock("../../../src/lib/videos/guest-watch-beacon", () => ({
  reportGuestVideoWatch: vi.fn(),
}));

import { useVideoPlayerStore } from "@debate-ai/videos";
import { GuestVideoLimitGate } from "../../../src/components/layout/auth/GuestVideoLimitGate";
import { GUEST_VIDEO_LIMIT, GUEST_VIDEOS_KEY } from "../../../src/lib/videos/guest-video-limit";
import { cleanup, installDomShims, mount } from "../../helpers/dom";

const dialog = () => document.querySelector("[data-testid=login-dialog]");

function seed(count: number) {
  localStorage.setItem(GUEST_VIDEOS_KEY, JSON.stringify(Array.from({ length: count }, (_, i) => `seen-${i}`)));
}

function play(state: { activeVideoId?: string | null; theaterVideoId?: string | null }) {
  act(() => {
    useVideoPlayerStore.setState(state);
  });
}

beforeAll(() => installDomShims());
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  mocks.session = { isAuthenticated: false, isLoading: false };
  mocks.dialog.current = null;
  useVideoPlayerStore.setState({ activeVideoId: null, theaterVideoId: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("GuestVideoLimitGate", () => {
  it("renders nothing while videos are under the limit and counts each distinct one", () => {
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "a" });
    play({ activeVideoId: "b" });
    play({ activeVideoId: "a" });
    expect(dialog()).toBeNull();
    expect(JSON.parse(localStorage.getItem(GUEST_VIDEOS_KEY)!)).toEqual(["a", "b"]);
  });

  it("blocks the video past the limit, naming the limit in the dialog, and pauses it on a loop", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "one-too-many" });
    expect(dialog()?.textContent).toBe("Sign in to keep watching");
    expect(mocks.dialog.current?.description).toContain(`${GUEST_VIDEO_LIMIT} videos as a guest`);
    expect(mocks.send).toHaveBeenCalledWith("pauseVideo");
    const first = mocks.send.mock.calls.length;
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(mocks.send.mock.calls.length).toBe(first + 3);
  });

  it("lets an already-watched video play at the limit", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "seen-3" });
    expect(dialog()).toBeNull();
  });

  it("checks the watch-page video as well as the popout", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ theaterVideoId: "new-theater" });
    expect(dialog()).not.toBeNull();
  });

  it("waits for the session before counting anything", () => {
    mocks.session = { isAuthenticated: false, isLoading: true };
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "new" });
    expect(dialog()).toBeNull();
    expect(JSON.parse(localStorage.getItem(GUEST_VIDEOS_KEY)!)).toHaveLength(GUEST_VIDEO_LIMIT);
  });

  it("never counts or blocks a signed-in viewer", () => {
    mocks.session = { isAuthenticated: true, isLoading: false };
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "new" });
    expect(dialog()).toBeNull();
  });

  it("clears the block and stops pausing once the guest signs in", () => {
    seed(GUEST_VIDEO_LIMIT);
    const view = mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "new" });
    expect(dialog()).not.toBeNull();
    mocks.session = { isAuthenticated: true, isLoading: false };
    view.rerender(<GuestVideoLimitGate />);
    expect(dialog()).toBeNull();
    mocks.send.mockClear();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("closes the popout when the guest dismisses the dialog", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "popout" });
    act(() => mocks.dialog.current!.onOpenChange(false));
    expect(dialog()).toBeNull();
    expect(useVideoPlayerStore.getState().activeVideoId).toBeNull();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("leaves the watch page for /videos when dismissed there", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ theaterVideoId: "watching" });
    act(() => mocks.dialog.current!.onOpenChange(false));
    expect(mocks.push).toHaveBeenCalledWith("/videos");
  });

  it("ignores the dialog opening itself", () => {
    seed(GUEST_VIDEO_LIMIT);
    mount(<GuestVideoLimitGate />);
    play({ activeVideoId: "x" });
    act(() => mocks.dialog.current!.onOpenChange(true));
    expect(dialog()).not.toBeNull();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
