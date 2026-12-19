import { describe, expect, it } from "vite-plus/test";
import {
  EMAIL_TEMPLATES,
  WELCOME_DIGEST_TEMPLATE_STARTER,
  WELCOME_TEMPLATE_STARTER,
  isEmailTemplateId,
  isSafeEmailHref,
  parseEmailBody,
  renderCustomEmail,
  renderEmail,
  renderEmailPreview,
} from "../src";

describe("email templates", () => {
  it.each(EMAIL_TEMPLATES.map((template) => template.id))("renders %s with its sample data", async (id) => {
    const email = await renderEmailPreview(id, "https://staging.example.com");
    expect(email.subject.length).toBeGreaterThan(0);
    expect(email.html).toMatch(/^<!DOCTYPE html/i);
    expect(email.html).toContain('src="https://staging.example.com/logo.png"');
    expect(email.html).toContain("Unsubscribe");
    expect(email.html).toContain("https://d.ebate.app/unsubscribe");
    // Content links follow the sender's origin. The unsubscribe href is the
    // canonical opt-out page, swapped for a tokenized URL at send time.
    expect(email.html.replaceAll("https://d.ebate.app/unsubscribe", "")).not.toContain("d.ebate.app");
    expect(email.text.length).toBeGreaterThan(50);
    expect(email.text).not.toContain("<");
  });

  it("falls back to the canonical host", async () => {
    const email = await renderEmailPreview("welcome");
    expect(email.html).toContain("https://d.ebate.app/logo.png");
  });

  it("greets a new account with Welcome! and no name", async () => {
    const email = await renderEmail("welcome", {});
    expect(email.html).toContain("Welcome!");
    expect(email.text).toContain("Welcome!");
    expect(email.html).not.toContain("Welcome,");
    expect(email.text).not.toContain("Welcome,");
    expect(email.html).not.toContain("Jordan");
    expect(email.text).not.toContain("Jordan");
    expect(email.text).toContain("is one place for competitive debaters");
  });

  it("shows the alternatives / rebuttal-redos promo image with alt copy", async () => {
    const email = await renderEmail("welcome", { baseUrl: "https://staging.example.com" });
    expect(email.html).toContain('src="https://i.imgur.com/mT2umOx.jpeg"');
    expect(email.html).toContain(
      'alt="Alternatives tab: Aff win chance for the speech as given versus three rebuttal redos"',
    );
    expect(email.html).toContain("Alternative video outcomes and rebuttal redos");
    expect(email.html).toContain('href="https://staging.example.com/videos"');
    expect(email.text).toContain("Alternative video outcomes and rebuttal redos");
  });

  it("combines welcome tools with tip rounds and top files", async () => {
    const email = await renderEmailPreview("welcome-digest", "https://staging.example.com");
    expect(email.subject).toBe("Welcome to Debate AI — here's what's new");
    expect(email.text).toContain("Welcome!");
    expect(email.text).toContain("Here's what's new");
    expect(email.text).toContain("Top files");
    expect(email.text).toContain("Top rounds");
    expect(email.text).toContain("Policy");
    expect(email.text).toContain("Tax Reform Advantage");
    expect(email.text).toContain("TOC Finals");
    expect(email.html).toContain('href="https://staging.example.com/research"');
    expect(email.html).toContain('href="https://staging.example.com/rank"');
  });

  it("fills a round invite from its props and escapes them", async () => {
    const email = await renderEmail("round-invite", {
      inviterName: "Pat <script>",
      tournamentName: "TOC",
      roundLevel: "Finals",
      link: "/debate/toc-finals",
      baseUrl: "https://d.ebate.app",
    });
    expect(email.subject).toBe("Pat <script> invited you to a debate round");
    expect(email.html).toContain("TOC — Finals");
    expect(email.html).toContain('href="https://d.ebate.app/debate/toc-finals"');
    expect(email.html).not.toContain("<script>");
  });

  it("links a file invite to the shared cards tab and quotes the note", async () => {
    const email = await renderEmail("file-invite", {
      inviterName: "Sam",
      fileTitle: "1AC",
      message: "Take a look",
    });
    expect(email.subject).toBe('Sam invited you to collaborate on "1AC"');
    expect(email.html).toContain("https://d.ebate.app/contacts?tab=shared");
    expect(email.text).toContain("Take a look");
  });

  it("lists the research-team tools in the coach email", async () => {
    const email = await renderEmail("coach-features", {});
    expect(email.text).toContain("Manage your research team");
    expect(email.html).toContain("/research?section=routing");
  });

  it("walks through school claim and Practice Drills with optional name and school", async () => {
    const email = await renderEmail("school-setup-prep-drills", {
      name: "Jordan Lee",
      schoolName: "Lincoln High Debate",
      baseUrl: "https://staging.example.com",
    });
    expect(email.subject).toBe("Set up your school on Debate AI and start prep drills");
    expect(email.text).toContain("Jordan, set up your school and start drilling");
    expect(email.text).toContain("Lincoln High Debate");
    expect(email.text).toContain("Set up your school account");
    expect(email.text).toContain("Get started with prep drills");
    expect(email.html).toContain('href="https://staging.example.com/settings?category=my-school"');
    expect(email.html).toContain('href="https://staging.example.com/practice/debates?section=drills"');
    expect(email.html).toContain("/docs/features/team-collaboration#school-pages");
    expect(email.html).toContain("/docs/features/tournaments-debaters#drill-sets");
  });

  it("uses a generic school-setup greeting when no name is given", async () => {
    const email = await renderEmail("school-setup-prep-drills", {});
    expect(email.text).toContain("Set up your school and start drilling");
    expect(email.text).not.toContain("Jordan");
    expect(email.text).not.toContain("Lincoln High Debate");
    expect(email.text).toContain("for the squad.");
  });

  it("announces a topic with season, name and a link to the topic page", async () => {
    const email = await renderEmail("topic-announcement", {
      topic: "National Health Insurance",
      season: "2026–27",
      link: "/topics",
      baseUrl: "https://staging.example.com",
    });
    expect(email.subject).toBe("New 2026–27 debate topic: National Health Insurance");
    expect(email.text).toContain("The 2026–27 topic is out");
    expect(email.text).toContain("National Health Insurance");
    expect(email.html).toContain('href="https://staging.example.com/topics"');
    expect(email.text).toContain("Open the topic");
  });

  it("escapes a topic announcement and falls back to /topics", async () => {
    const email = await renderEmail("topic-announcement", {
      topic: "Arms <script>",
      season: "  ",
      link: "",
    });
    expect(email.subject).toBe("New debate topic: Arms <script>");
    expect(email.text).toContain("A new debate topic is out");
    expect(email.html).toContain("Arms &lt;script&gt;");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain('href="https://d.ebate.app/topics"');
    expect(email.text).not.toContain("2026");
  });

  it("renders the digest with only the formats that have items, linked to the sender's origin", async () => {
    const email = await renderEmail("digest", {
      baseUrl: "https://staging.example.com",
      periodLabel: "Nov 1 – Dec 1",
      formats: [
        {
          id: "policy",
          label: "Policy",
          rounds: [{ title: "A <b>round</b>", href: "/videos/2026/toc/finals", detail: "Policy" }],
          files: [],
        },
      ],
    });
    expect(email.subject).toBe("What's new on Debate AI: Nov 1 – Dec 1");
    expect(email.html).toContain("Policy");
    expect(email.html).toContain("Top rounds");
    expect(email.html).toContain("Rankings");
    expect(email.html).not.toContain("Add more emails");
    expect(email.html).not.toContain("Manage digest emails");
    expect(email.html).not.toContain("coach or teammate");
    expect(email.html).not.toContain("New videos");
    expect(email.html).toContain('href="https://staging.example.com/videos/2026/toc/finals"');
    expect(email.html).not.toContain("<b>round</b>");
    expect(email.text).toContain("Top rounds");
    expect(email.text).toContain("every month");
  });

  it("recognizes template ids", () => {
    expect(isEmailTemplateId("welcome")).toBe(true);
    expect(isEmailTemplateId("toString")).toBe(false);
  });
});

describe("custom (admin-written) emails", () => {
  it("renders headings, paragraphs, links and buttons inside the layout with the unsubscribe footer", async () => {
    const email = await renderCustomEmail({
      subject: "  Hi there ",
      body: "# Big news\n\nRead [the docs](/docs)\nor [email us](mailto:a@b.co).\n\n[Open it](https://example.com/x)",
      baseUrl: "https://staging.example.com",
    });
    expect(email.subject).toBe("Hi there");
    expect(email.html).toContain("Big news");
    expect(email.html).toContain('href="https://staging.example.com/docs"');
    expect(email.html).toContain('href="https://example.com/x"');
    expect(email.html).toContain("https://d.ebate.app/unsubscribe");
    expect(email.text).toContain("Big news");
  });

  it("escapes HTML and drops unsafe link targets", async () => {
    const email = await renderCustomEmail({ subject: "x", body: "<script>alert(1)</script> [bad](javascript:alert(1))" });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain('href="javascript:');
  });

  it("renders the Welcome starter", async () => {
    const email = await renderCustomEmail({ ...WELCOME_TEMPLATE_STARTER });
    expect(email.html).toContain("Research evidence");
    expect(email.html).toContain("https://d.ebate.app/research");
  });

  it("renders the Welcome + digest starter with footer and unsubscribe", async () => {
    const email = await renderCustomEmail({ ...WELCOME_DIGEST_TEMPLATE_STARTER });
    expect(email.subject).toBe(WELCOME_DIGEST_TEMPLATE_STARTER.subject);
    expect(email.html).toContain("Welcome to Debate AI!");
    expect(email.html).toMatch(/Here(?:'|&#x27;)s what(?:'|&#x27;)s new/);
    expect(email.html).toContain("Top files");
    expect(email.html).toContain("Top rounds");
    expect(email.html).toContain("https://d.ebate.app/videos/rounds/toc-finals");
    expect(email.html).toContain("Unsubscribe");
    expect(email.html).toContain("https://d.ebate.app/unsubscribe");
    expect(email.html).not.toMatch(/>Hi\b/);
  });
});

describe("parseEmailBody", () => {
  it("splits blocks on blank lines and keeps line breaks within a paragraph", () => {
    const blocks = parseEmailBody("# Title\n\nline one\nline two\n\n\n[Go](/x)");
    expect(blocks.map((block) => block.type)).toEqual(["heading", "paragraph", "button"]);
    expect(blocks[1]).toMatchObject({ type: "paragraph", lines: [[{ text: "line one" }], [{ text: "line two" }]] });
  });

  it("only links http(s), mailto and site paths", () => {
    expect(isSafeEmailHref("https://a.co")).toBe(true);
    expect(isSafeEmailHref("/docs")).toBe(true);
    expect(isSafeEmailHref("//evil.com")).toBe(false);
    expect(isSafeEmailHref("javascript:alert(1)")).toBe(false);
  });
});
