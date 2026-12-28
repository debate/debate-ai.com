// @vitest-environment jsdom
/**
 * @fileoverview Render tests for `ForumNewsVoteButton`: optimistic voting,
 * server reconciliation, rollback on error, and signed-out prompt handling.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ForumNewsVoteButton } from "../../../src/forums/ui/ForumNewsVoteButton";
import { cleanup, click, mount } from "../../helpers/mount";

const mockToggleVote = vi.fn();

vi.mock("../../../src/forums/news-client", () => ({
  toggleForumNewsVote: (...args: unknown[]) => mockToggleVote(...args),
}));

describe("ForumNewsVoteButton", () => {
  afterEach(async () => {
    await cleanup();
    mockToggleVote.mockReset();
  });

  it("renders initial vote count and pressed state", async () => {
    const { container } = await mount(
      <ForumNewsVoteButton
        storyId="s1"
        storyTitle="Topic memo"
        voteCount={7}
        viewerHasVoted={true}
        canVote={true}
      />,
    );
    const btn = container.querySelector("button")!;
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.getAttribute("data-voted")).toBe("true");
    expect(btn.textContent).toContain("7");
  });

  it("toggles upvote optimistically and reports settled server state", async () => {
    mockToggleVote.mockResolvedValueOnce({ storyId: "s1", voted: true, voteCount: 5 });
    const onChange = vi.fn();
    const { container } = await mount(
      <ForumNewsVoteButton
        storyId="s1"
        storyTitle="Topic memo"
        voteCount={4}
        viewerHasVoted={false}
        canVote={true}
        onChange={onChange}
      />,
    );

    await click(container.querySelector("button")!);
    const btn = container.querySelector("button")!;
    expect(mockToggleVote).toHaveBeenCalledWith("s1");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.textContent).toContain("5");
    expect(onChange).toHaveBeenCalledWith({ storyId: "s1", voted: true, voteCount: 5 });
  });

  it("rolls back to the prior state when voting fails", async () => {
    mockToggleVote.mockRejectedValueOnce(new Error("Vote service busy"));
    const { container } = await mount(
      <ForumNewsVoteButton
        storyId="s1"
        storyTitle="Topic memo"
        voteCount={4}
        viewerHasVoted={false}
        canVote={true}
      />,
    );

    await click(container.querySelector("button")!);
    const btn = container.querySelector("button")!;
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.textContent).toContain("4");
    expect(btn.getAttribute("title")).toBe("Vote service busy");
  });

  it("prompts for sign-in without sending a request when signed out", async () => {
    const onRequireAuth = vi.fn();
    const { container } = await mount(
      <ForumNewsVoteButton
        storyId="s1"
        storyTitle="Topic memo"
        voteCount={4}
        viewerHasVoted={false}
        canVote={false}
        onRequireAuth={onRequireAuth}
      />,
    );

    await click(container.querySelector("button")!);
    expect(mockToggleVote).not.toHaveBeenCalled();
    expect(onRequireAuth).toHaveBeenCalledTimes(1);
    expect(container.querySelector("button")!.getAttribute("title")).toBe("Sign in to vote on stories.");
  });
});
