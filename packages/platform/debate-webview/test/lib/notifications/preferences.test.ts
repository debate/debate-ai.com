import { describe, expect, it } from "vite-plus/test";
import {
  NOTIFICATION_CATEGORIES,
  applyNotificationPreferencesPatch,
  categoryForEmailKind,
  categoryForNoticeType,
  defaultNotificationPreferences,
  parseNotificationPreferences,
  serializeNotificationPreferences,
} from "../../../src/lib/notifications/preferences";

describe("notification categories", () => {
  it("has unique ids and never claims a notice type or email kind twice", () => {
    const ids = NOTIFICATION_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const types = NOTIFICATION_CATEGORIES.flatMap((c) => [...c.noticeTypes]);
    const kinds = NOTIFICATION_CATEGORIES.flatMap((c) => [...c.emailKinds]);
    expect(new Set(types).size).toBe(types.length);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it("maps the existing notice types and email kinds, and leaves sign-in out", () => {
    expect(categoryForNoticeType("prediction_market")).toBe("prediction-markets");
    expect(categoryForNoticeType("card_shared")).toBe("shared-cards-contacts");
    expect(categoryForNoticeType("judge_hire")).toBe("judging");
    expect(categoryForNoticeType("brand_new_type")).toBeNull();
    expect(categoryForEmailKind("round-invite")).toBe("round-invites");
    expect(categoryForEmailKind("file-invite")).toBe("shared-cards-contacts");
    expect(categoryForEmailKind("teammate-invite")).toBe("shared-cards-contacts");
    expect(categoryForNoticeType("teammate_invite")).toBe("shared-cards-contacts");
    // Product-update mail (welcome, campaigns, coach tips) and announcement
    // notices are not preference-gated — only the global email unsubscribe applies.
    expect(categoryForEmailKind("welcome")).toBeNull();
    expect(categoryForEmailKind("welcome-digest")).toBeNull();
    expect(categoryForEmailKind("coach-features")).toBeNull();
    expect(categoryForEmailKind("school-setup-prep-drills")).toBeNull();
    expect(categoryForEmailKind("topic-announcement")).toBeNull();
    expect(categoryForEmailKind("campaign")).toBeNull();
    expect(categoryForNoticeType("announcement")).toBeNull();
    expect(categoryForEmailKind("digest")).toBe("digest");
    expect(categoryForEmailKind("sign-in")).toBeNull();
    expect(categoryForEmailKind("magic-link")).toBeNull();
  });
});

describe("digest category", () => {
  it("is an email-only category users can opt out of, on by default", () => {
    const digest = NOTIFICATION_CATEGORIES.find((c) => c.id === "digest");
    expect(digest).toMatchObject({ label: "Digest", noticeTypes: [], emailKinds: ["digest"], emailOnly: true });
    expect(defaultNotificationPreferences().digest).toEqual({ notices: true, emails: true });
    const off = parseNotificationPreferences({ digest: { emails: false } });
    expect(off.digest.emails).toBe(false);
    expect(JSON.parse(serializeNotificationPreferences(off))).toEqual({ digest: { emails: false } });
  });
});

describe("preferences", () => {
  it("defaults everything on and tolerates bad stored data", () => {
    expect(parseNotificationPreferences(null)).toEqual(defaultNotificationPreferences());
    expect(parseNotificationPreferences("{not json")).toEqual(defaultNotificationPreferences());
    expect(parseNotificationPreferences('["x"]')).toEqual(defaultNotificationPreferences());
    expect(parseNotificationPreferences({ rankings: "off", nope: { emails: false } })).toEqual(defaultNotificationPreferences());
  });

  it("round-trips only the switches turned off", () => {
    const prefs = defaultNotificationPreferences();
    prefs.rankings.emails = false;
    prefs.judging.notices = false;
    const json = serializeNotificationPreferences(prefs);
    expect(JSON.parse(json)).toEqual({ judging: { notices: false }, rankings: { emails: false } });
    expect(parseNotificationPreferences(json)).toEqual(prefs);
    expect(serializeNotificationPreferences(defaultNotificationPreferences())).toBe("{}");
  });

  it("applies a patch without mutating the previous value and reports every problem", () => {
    const previous = defaultNotificationPreferences();
    const ok = applyNotificationPreferencesPatch(previous, { rankings: { emails: false } });
    expect(ok.errors).toEqual([]);
    expect(ok.value.rankings).toEqual({ notices: true, emails: false });
    expect(previous.rankings.emails).toBe(true);

    const bad = applyNotificationPreferencesPatch(previous, { zzz: {}, judging: { emails: 1, push: true }, rankings: 3 });
    expect(bad.errors).toHaveLength(4);
    expect(applyNotificationPreferencesPatch(previous, null).errors).toHaveLength(1);
  });
});
