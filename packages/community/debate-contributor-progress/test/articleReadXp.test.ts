/**
 * Debater Level XP when an article is scrolled past 20% in reading mode:
 * paid once per URL on this device, then an `article_read` activity.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ACTIVITY_XP } from "../src/lib/debater-levels";
import {
  ARTICLE_READ_ACTIVITY_KIND,
  ARTICLE_READ_XP_PERCENT,
  PAID_ARTICLE_READ_XP_KEY,
  articleReadXpKey,
  articleScrollPercent,
  hasPaidArticleReadXp,
  maybeAwardArticleReadXp,
  resetPaidArticleReadXp,
} from "../src/state/articleReadXp";
import {
  DEBATER_LEVEL_STORAGE_KEY,
  loadDebaterLevelState,
  resetDebaterLevelState,
} from "../src/state/debaterLevel";

function installLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
}

beforeEach(() => {
  installLocalStorage();
  vi.stubGlobal("window", {
    dispatchEvent: () => true,
  });
  vi.stubGlobal(
    "CustomEvent",
    class CustomEvent<T> extends Event {
      detail: T;
      constructor(type: string, init?: { detail?: T }) {
        super(type);
        this.detail = init?.detail as T;
      }
    },
  );
  resetPaidArticleReadXp();
  resetDebaterLevelState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("articleReadXpKey", () => {
  it("strips hash and trailing slash", () => {
    expect(articleReadXpKey("https://example.com/a/b/#section")).toBe("https://example.com/a/b");
    expect(articleReadXpKey("  https://example.com/a/  ")).toBe("https://example.com/a");
  });

  it("returns empty for blank input", () => {
    expect(articleReadXpKey("")).toBe("");
    expect(articleReadXpKey("   ")).toBe("");
  });
});

describe("articleScrollPercent", () => {
  it("returns 100 when the article fits without scrolling", () => {
    expect(articleScrollPercent({ scrollTop: 0, scrollHeight: 400, clientHeight: 400 })).toBe(100);
  });

  it("maps scrollTop into 0–100", () => {
    expect(articleScrollPercent({ scrollTop: 100, scrollHeight: 1100, clientHeight: 100 })).toBe(10);
    expect(articleScrollPercent({ scrollTop: 200, scrollHeight: 1100, clientHeight: 100 })).toBe(20);
  });
});

describe("maybeAwardArticleReadXp", () => {
  it("records article_read once when percent crosses the threshold", () => {
    expect(maybeAwardArticleReadXp("https://example.com/piece", ARTICLE_READ_XP_PERCENT - 1, 3)).toBe(
      false,
    );
    expect(loadDebaterLevelState().lifetimeCounts.article_read ?? 0).toBe(0);

    expect(
      maybeAwardArticleReadXp("https://example.com/piece#frag", ARTICLE_READ_XP_PERCENT, 3),
    ).toBe(true);
    expect(hasPaidArticleReadXp("https://example.com/piece/")).toBe(true);
    expect(loadDebaterLevelState().lifetimeCounts.article_read).toBe(3);
    expect(loadDebaterLevelState().totalXp).toBe(ACTIVITY_XP[ARTICLE_READ_ACTIVITY_KIND] * 3);

    expect(maybeAwardArticleReadXp("https://example.com/piece", 90, 5)).toBe(false);
    expect(loadDebaterLevelState().lifetimeCounts.article_read).toBe(3);
    expect(localStorage.getItem(PAID_ARTICLE_READ_XP_KEY)).toContain("https://example.com/piece");
    expect(localStorage.getItem(DEBATER_LEVEL_STORAGE_KEY)).toBeTruthy();
  });

  it("ignores empty urls", () => {
    expect(maybeAwardArticleReadXp("", 50, 2)).toBe(false);
  });
});
