import { describe, expect, it } from "vitest";
import {
  EMAIL_TEMPLATES,
  EMAIL_TEMPLATES_BY_ID,
  isEmailTemplateId,
  renderCustomEmail,
  renderEmail,
} from "../src";
import { customSubject } from "../src/templates/CustomEmail";
import { digestSubject } from "../src/templates/DigestEmail";
import { fileInviteSubject } from "../src/templates/FileInviteEmail";
import { roundInviteLabel, roundInviteSubject } from "../src/templates/RoundInviteEmail";
import { welcomeSubject } from "../src/templates/WelcomeEmail";

describe("template registry", () => {
  it("lists each template once, keyed by its own id", () => {
    const ids = EMAIL_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(EMAIL_TEMPLATES_BY_ID).sort()).toEqual([...ids].sort());
    for (const template of EMAIL_TEMPLATES) {
      expect(EMAIL_TEMPLATES_BY_ID[template.id]).toBe(template);
      expect(template.name.trim()).not.toBe("");
      expect(template.description.trim()).not.toBe("");
    }
  });

  it.each(EMAIL_TEMPLATES.map((t) => t.id))("%s has a non-empty subject for its sample props", (id) => {
    const template = EMAIL_TEMPLATES_BY_ID[id];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((template.subject as (p: any) => string)(template.sampleProps).trim()).not.toBe("");
  });

  it.each([
    [undefined, false],
    [null, false],
    [42, false],
    ["", false],
    ["Welcome", false],
    ["__proto__", false],
    ["constructor", false],
    ["hasOwnProperty", false],
    ["digest", true],
    ["coach-features", true],
  ])("isEmailTemplateId(%j) is %s", (value, expected) => {
    expect(isEmailTemplateId(value)).toBe(expected);
  });
});

describe("subjects", () => {
  it("welcome ignores its props", () => {
    expect(welcomeSubject()).toBe("Welcome to Debate AI");
    expect(welcomeSubject({ baseUrl: "https://x.test" })).toBe("Welcome to Debate AI");
  });

  it("digest omits the period when none or empty is given", () => {
    expect(digestSubject()).toBe("What's new on Debate AI");
    expect(digestSubject({ periodLabel: "" })).toBe("What's new on Debate AI");
    expect(digestSubject({ periodLabel: "Week 3" })).toBe("What's new on Debate AI: Week 3");
  });

  it("file invite quotes the title verbatim, even with quotes inside", () => {
    expect(fileInviteSubject({ inviterName: "A", fileTitle: 'The "1AC"' })).toBe('A invited you to collaborate on "The "1AC""');
  });

  it("round invite names only the inviter", () => {
    expect(roundInviteSubject({ inviterName: "Pat", tournamentName: "TOC" })).toBe("Pat invited you to a debate round");
  });

  it("custom subject trims surrounding whitespace only", () => {
    expect(customSubject({ subject: " \t a  b \n", body: "" })).toBe("a  b");
    expect(customSubject({ subject: "   ", body: "" })).toBe("");
  });
});

describe("roundInviteLabel", () => {
  const base = { inviterName: "x", tournamentName: "TOC" };
  it.each([
    [undefined, "TOC"],
    [null, "TOC"],
    ["", "TOC"],
    ["   ", "TOC"],
    ["Finals", "TOC — Finals"],
    ["  Round 3 ", "TOC — Round 3"],
  ])("roundLevel %j gives %j", (roundLevel, expected) => {
    expect(roundInviteLabel({ ...base, roundLevel })).toBe(expected);
  });
});

describe("rendering edge cases", () => {
  it("file invite omits the quote block when the message is empty or null", async () => {
    for (const message of [undefined, null, ""]) {
      const email = await renderEmail("file-invite", { inviterName: "Sam", fileTitle: "1AC", message });
      expect(email.html).not.toContain("“");
      expect(email.text).not.toContain("“");
    }
  });

  it("file invite honours a custom link and escapes the title and message", async () => {
    const email = await renderEmail("file-invite", {
      inviterName: "Sam",
      fileTitle: "<img src=x onerror=1>",
      message: "a & b <i>",
      link: "/editor/abc",
      baseUrl: "https://staging.example.com",
    });
    expect(email.html).toContain('href="https://staging.example.com/editor/abc"');
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).not.toContain("<i>");
    expect(email.text).toContain("a & b");
  });

  it("round invite falls back to /debate when link is missing, null or empty", async () => {
    for (const link of [undefined, null, ""]) {
      const email = await renderEmail("round-invite", { inviterName: "Pat", tournamentName: "TOC", link });
      expect(email.html).toContain('href="https://d.ebate.app/debate"');
    }
  });

  it("round invite shows just the tournament when there is no level", async () => {
    const email = await renderEmail("round-invite", { inviterName: "Pat", tournamentName: "TOC", roundLevel: " " });
    expect(email.text).toContain("TOC");
    expect(email.text).not.toContain("TOC —");
  });

  it("digest greets by first name only and trims whitespace", async () => {
    const email = await renderEmail("digest", { name: "  Morgan   Patel ", videos: [{ title: "v", href: "/v" }] });
    expect(email.html).toContain("Morgan, here&#x27;s what&#x27;s new");
    expect(email.html).not.toContain("Patel");
  });

  it("digest falls back to a generic greeting for a blank name", async () => {
    const email = await renderEmail("digest", { name: "   " });
    expect(email.text).toContain("Here's what's new");
  });

  it("digest with no content still renders the browse and add-more sections", async () => {
    const email = await renderEmail("digest", {});
    expect(email.html).toContain("Browse the library");
    expect(email.html).toContain("Add more emails");
    expect(email.html).not.toContain("New files");
    expect(email.html).not.toContain("New videos");
    expect(email.html).toContain("recently");
  });

  it("digest keeps absolute item URLs and omits empty details", async () => {
    const email = await renderEmail("digest", {
      files: [{ title: "External", href: "https://other.example.org/page?x=1" }],
    });
    expect(email.html).toContain('href="https://other.example.org/page?x=1"');
  });

  it("digest renders every section in a fixed order", async () => {
    const item = (t: string) => [{ title: t, href: "/x" }];
    const email = await renderEmail("digest", {
      drills: item("d"),
      rounds: item("r"),
      videos: item("v"),
      files: item("f"),
    });
    const order = ["New files", "New videos", "New rounds", "Practice drills from these videos"].map((h) => email.html.indexOf(h));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("custom email renders only the unsubscribe layout for an empty body", async () => {
    const email = await renderCustomEmail({ subject: "Hi", body: "" });
    expect(email.html).toContain("Unsubscribe");
    expect(email.subject).toBe("Hi");
  });

  it("custom email resolves site paths against baseUrl but leaves absolute and mailto links alone", async () => {
    const email = await renderCustomEmail({
      subject: "s",
      body: "[a](/p) [b](http://plain.example.com) [c](mailto:x@y.co)\n\n[Btn](/btn?x=1)",
      baseUrl: "https://staging.example.com",
    });
    expect(email.html).toContain('href="https://staging.example.com/p"');
    expect(email.html).toContain('href="http://plain.example.com"');
    expect(email.html).toContain('href="mailto:x@y.co"');
    expect(email.html).toContain('href="https://staging.example.com/btn?x=1"');
  });

  it("custom email never emits protocol-relative or script links", async () => {
    const email = await renderCustomEmail({ subject: "s", body: "[x](//evil.com)\n\n[y](data:text/html,hi)" });
    expect(email.html).not.toContain('href="//evil.com"');
    expect(email.html).not.toContain('href="data:');
  });
});
