import { describe, expect, it } from "vite-plus/test";

import { handleCategoryPathRedirect } from "../category-paths";

function redirectFor(url: string): Response | null {
  return handleCategoryPathRedirect(new Request(url));
}

describe("handleCategoryPathRedirect", () => {
  it("permanently redirects an old page to its category path, query intact", () => {
    const response = redirectFor("https://d.ebate.app/cards/coverage?topic=nato");
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe(
      "https://d.ebate.app/research/cards/coverage?topic=nato",
    );
  });

  it("moves lecture categories under /lectures", () => {
    expect(redirectFor("https://d.ebate.app/videos/topic_lectures")?.headers.get("location")).toBe(
      "https://d.ebate.app/lectures/topic_lectures",
    );
  });

  it("moves the dock's research tab from /doc to /research/docs", () => {
    const response = redirectFor("https://d.ebate.app/doc/cp-answer-to-states");
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe("https://d.ebate.app/research/docs/cp-answer-to-states");
    expect(redirectFor("https://d.ebate.app/docs/guides")).toBeNull();
  });

  it("moves the old plural /tournaments pages to /tournament", () => {
    const response = redirectFor("https://d.ebate.app/tournaments/2026/yale-invitational/results?event=pf");
    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe(
      "https://d.ebate.app/tournament/2026/yale-invitational/results?event=pf",
    );
    expect(redirectFor("https://d.ebate.app/tournaments")?.headers.get("location")).toBe(
      "https://d.ebate.app/tournament",
    );
    expect(redirectFor("https://d.ebate.app/tournament/2026/yale-invitational")).toBeNull();
  });

  it("leaves pages that did not move alone", () => {
    expect(redirectFor("https://d.ebate.app/videos/pf")).toBeNull();
    expect(redirectFor("https://d.ebate.app/practice/drills")).toBeNull();
    expect(redirectFor("https://d.ebate.app/coaching")).toBeNull();
    expect(redirectFor("https://d.ebate.app/api/tournaments")).toBeNull();
  });
});
