import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { FullLegalTerms, LegalSummary } from "legal-terms-privacy-policy/react";

import { PrivacyDocument } from "../../../src/routes/legal/privacy/privacy-document";
import { TermsDocument } from "../../../src/routes/legal/terms/terms-document";

const props = {
  appName: "Debate AI",
  contactEmail: "support@debate-ai.com",
  lastRevisedDate: "2026-12-09",
  homeUrl: "/",
};

type Variant = "full" | "summary";

const terms = (variant: Variant = "full") =>
  renderToStaticMarkup(<TermsDocument {...props} defaultVariant={variant} />);
const privacy = (variant: Variant = "full") =>
  renderToStaticMarkup(<PrivacyDocument {...props} defaultVariant={variant} />);

/**
 * The heading, paragraph and list-item text of a page, in order, with what
 * legitimately differs between the combined page and the split ones taken out:
 * heading numbers and "section N," cross-references.
 */
function blocks(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/<(h[123]|p|li)[ >][\s\S]*?<\/\1>/g)) {
    const text = match[0]
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\d+(?:\.\d+)?\. (?=\D)/, "")
      .replace(/^\d+\.\d+ /, "")
      .replace(/\bsections? \d+,/g, "section #,");
    if (text) out.push(text);
  }
  return out;
}

/**
 * Text the shared document carries that Debate AI deliberately leaves out, so
 * the drift check below does not demand it back.
 *
 * Feedback is omitted site-wide. The shared package's shorter AI ethics clause
 * (and its plain-language twin) are replaced by Debate AI's Acceptable Use
 * Policy in `terms-text.tsx`.
 */
const OMITTED_ON_PURPOSE = new Set([
  "Feedback",
  "If you provide Feedback to us, you agree that we may use the Feedback however we choose without any obligation or payment to you.",
  "Feedback you send us, we may use without owing you anything for it.",
  "Artificial Intelligence Ethical Use Policy",
  "Trust, But Verify Outputs",
  "Artificial intelligence and large language models (LLMs) are frontier technologies that are still improving in accuracy, reliability and safety. When you use our Services, you acknowledge and agree:",
  "Outputs may not always be accurate and may contain material inaccuracies even if they appear accurate because of their level of detail or specificity.",
  "You should not rely on any Outputs without independently confirming their accuracy.",
  "Privacy Protection",
  "Don&#x27;t compromise the privacy of others, including:",
  "Collecting, processing, disclosing, inferring or generating personal data without complying with applicable legal requirements",
  "Using biometric systems for identification or assessment, including facial recognition",
  "Facilitating spyware, communications surveillance, or unauthorized monitoring of individuals",
  "Safety and Rights Protection",
  "Don&#x27;t perform or facilitate activities that may significantly impair the safety, wellbeing, or rights of others, including:",
  "Providing tailored legal, medical/health, or financial advice without review by a qualified professional and disclosure of the use of AI assistance and its potential limitations",
  "Making high-stakes automated decisions in domains that affect an individual&#x27;s safety, rights or well-being",
  "Facilitating real money gambling or payday lending",
  "Engaging in political campaigning or lobbying, including generating campaign materials personalized to or targeted at specific demographics",
  "Deterring people from participation in democratic processes",
  "Truthfulness and Transparency",
  "Don&#x27;t misuse our platform to cause harm by intentionally deceiving or misleading others, including:",
  "Engaging in or promoting academic dishonesty",
  "Using AI responsibly",
  "AI output can be wrong while sounding confident and specific. Verify anything you intend to rely on.",
  "Don&#x27;t use Debate AI to erode other people&#x27;s privacy: no processing personal data in breach of the law, no facial recognition or other biometric identification, no spyware or surveillance.",
  "Don&#x27;t use it where a wrong answer harms someone: tailored legal, medical or financial advice without a qualified professional reviewing it and disclosing the AI&#x27;s involvement, high-stakes automated decisions about people, real-money gambling, payday lending, political campaigning and lobbying, or anything that discourages people from taking part in democracy.",
  "Don&#x27;t use it to deceive: no disinformation or fake engagement, no impersonating people or organizations, no academic dishonesty, and tell people when they are talking to an AI unless that is already obvious.",
]);

const sharedBlocks = (variant: Variant) =>
  blocks(
    renderToStaticMarkup(
      variant === "full" ? (
        <FullLegalTerms appName={props.appName} contactEmail={props.contactEmail} />
      ) : (
        <LegalSummary appName={props.appName} contactEmail={props.contactEmail} />
      ),
    ),
  );

/** Debate AI–owned Acceptable Use Policy blocks (and related titles/dates). */
function isDebateAiOwnedBlock(block: string): boolean {
  const ownTitles = [
    "Debate AI Terms of Service &amp; AI Ethical Use Policy",
    "Debate AI Privacy Policy",
    "Revised Date: 2026-12-09",
  ];
  if (ownTitles.includes(block)) return true;
  if (/^(7\. )?School [Nn]ames|^All school and university names|^Debate AI is an independent service/.test(block)) {
    return true;
  }
  // AUP headings and body that replace the shared AI ethics clause.
  if (
    /^(Acceptable [Uu]se|Trust, But Verify|Comply with the Law|Do Not Harm People|Respect Guardrails|Debate Community Integrity)/.test(
      block,
    )
  ) {
    return true;
  }
  if (
    /Acceptable Use Policy|AUP|caselist|rankings|AI coaching|debate files|red-team|broker-dealer|guardrails|good human|Outputs may not always be accurate|independently confirming their accuracy|Detrimentally impacting|Causing harm or abusive|Not complying with laws|critical harm|bioweapons|academic dishonesty|biometric|disinformation|Impersonating another|Failing to ensure that automated|Respect others|manipulate caselist|Use AI coaching|Violating our policies|You are free to use our Services|maximize your control|For example, don|Do not use the Services to cause|Do not circumvent safeguards|When you use .* for competitive debate|Verify anything you intend to rely on|Don.?t attack or abuse|Don.?t use Debate AI for critical|Don.?t bypass safeguards|Respect team prep/.test(
      block,
    )
  ) {
    return true;
  }
  return false;
}

describe("the Terms of Service page", () => {
  it("has its own title, heading and revised date", () => {
    const html = terms();
    expect(html).toContain("<h1>Debate AI Terms of Service &amp; AI Ethical Use Policy</h1>");
    expect(html).not.toContain("Privacy Policy</h1>");
    expect(html).toContain("Revised Date: 2026-12-09");
    expect(html).toContain('href="/" class="legal-terms-back"');
  });

  it("carries the terms sections and none of the privacy ones", () => {
    const html = terms();
    for (const heading of [
      "1. Introduction",
      "2. Changes to These Terms",
      "3. Acceptable Use Policy",
      "4. Account Creation and Access",
      "5. Use of Our Services",
      "6. Prompts, Outputs, and Materials",
      "7. School Names, Logos, and Trademarks",
      "8. Disclaimer of Warranties and Limitations of Liability",
      "9. Termination",
      "10. How to Contact Us",
    ]) {
      expect(html, heading).toContain(`<h2>${heading}</h2>`);
    }
    const order = [...html.matchAll(/<h2>(\d+)\. /g)].map((match) => Number(match[1]));
    expect(order).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const heading of [
      "Information You Provide to Us",
      "Cookies and Other Tracking Technologies",
      "Disclosure of Your Information",
      "Data Security and Retention",
      "California Residents",
    ]) {
      expect(html, heading).not.toContain(heading);
    }
    expect(html).not.toContain("This document also describes how");
  });

  it("publishes Debate AI's Acceptable Use Policy in section 3", () => {
    const html = terms();
    expect(html).toContain("Acceptable Use Policy (&quot;AUP&quot;)");
    expect(html).toContain("students, coaches, schools, developers, and businesses");
    expect(html).toContain("3.2 Comply with the Law");
    expect(html).toContain("3.3 Do Not Harm People or Property");
    expect(html).toContain("3.4 Respect Guardrails");
    expect(html).toContain("3.5 Debate Community Integrity");
    expect(html).toContain("caselist");
    expect(html).toContain("AI coaching");
    expect(html).toContain("broker-dealer");
    expect(html).not.toContain("SpaceXSI");
    expect(html).not.toContain("Artificial Intelligence Ethical Use Policy</h2>");
  });

  it("has no Feedback clause", () => {
    for (const variant of ["full", "summary"] as const) {
      expect(terms(variant)).not.toMatch(/Feedback/);
    }
  });

  it("places the school trademarks section as section 7, between Prompts and Disclaimer of Warranties", () => {
    const html = terms();
    expect(html).toContain('<section id="school-trademarks"><h2>7. School Names, Logos, and Trademarks</h2>');
    expect(html.indexOf("7. School Names")).toBeGreaterThan(html.indexOf("6. Prompts, Outputs, and Materials"));
    expect(html.indexOf("7. School Names")).toBeLessThan(html.indexOf("8. Disclaimer of Warranties"));
    expect(html).toContain("displayed on Debate AI are the property of their respective owners");
    expect(html).toContain("Debate AI is an independent service and is not affiliated with");
    expect(html).not.toContain("[App Name]");
  });

  it("splits the plain-language summary the same way", () => {
    const html = terms("summary");
    expect(html).toContain("The agreement");
    expect(html).toContain("Acceptable use");
    expect(html).toContain("Your account and what you submit");
    expect(html).toContain("School names and logos");
    expect(html).toContain("The Services come with no warranties");
    expect(html).not.toContain("What we collect");
    expect(html).not.toContain("Your choices");
    expect(html).not.toContain("Under-13s may not use the Services");
    expect(html).not.toContain("7. School Names");
    expect(html.indexOf("School names and logos")).toBeGreaterThan(html.indexOf("Your account and what you submit"));
    expect(html.indexOf("School names and logos")).toBeLessThan(html.indexOf("The Services come with no warranties"));
  });
});

describe("the Privacy Policy page", () => {
  it("has its own title, heading and revised date", () => {
    const html = privacy();
    expect(html).toContain("<h1>Debate AI Privacy Policy</h1>");
    expect(html).not.toContain("Terms of Service</h1>");
    expect(html).toContain("Revised Date: 2026-12-09");
    expect(html).toContain('href="/" class="legal-terms-back"');
  });

  it("carries the privacy sections and none of the terms ones", () => {
    const html = privacy();
    expect(html).toContain("<h2>1. Introduction</h2>");
    expect(html).toContain("<h2>2. Privacy Policy</h2>");
    expect(html).toContain("<h2>3. Cookies and Other Tracking Technologies</h2>");
    expect(html).toContain("<h2>4. Disclosure of Your Information</h2>");
    expect(html).toContain("<h2>5. Social Features</h2>");
    expect(html).toContain("<h2>6. Third Party Websites and Links</h2>");
    expect(html).toMatch(/<h2>7\. Children(&#x27;|')s Privacy<\/h2>/);
    expect(html).toContain("<h2>8. Data Security and Retention</h2>");
    expect(html).toContain("<h2>9. California Residents</h2>");
    expect(html).toContain("<h2>10. How to Contact Us</h2>");
    for (const heading of [
      "Changes to These Terms",
      "Acceptable Use Policy",
      "Artificial Intelligence Ethical Use Policy",
      "Account Creation and Access",
      "Prompts, Outputs, and Materials",
      "Disclaimer of Warranties",
      "Termination",
      "School Names, Logos, and Trademarks",
    ]) {
      expect(html, heading).not.toContain(heading);
    }
    expect(html).not.toContain("These Terms of Service (");
  });

  it("points its cross-references at the privacy page's own section numbers", () => {
    const html = privacy();
    expect(html).toContain("section 3, Cookies and Other Tracking Technologies");
    expect(html).toContain("section 6, Third Party Websites and Links");
    expect(html).toContain("section 2, Collection and Use Your Information");
    expect(html).toContain("section 8, Data Security and Retention");
  });

  it("splits the plain-language summary the same way", () => {
    const html = privacy("summary");
    expect(html).toContain("What we collect");
    expect(html).toContain("What we do with it");
    expect(html).toContain("Your choices");
    expect(html).toContain("Under-13s may not use the Services");
    expect(html).not.toContain("Using AI responsibly");
    expect(html).not.toContain("Acceptable use");
    expect(html).not.toContain("School names and logos");
    expect(html).not.toContain("The Services come with no warranties");
  });
});

describe("splitting the shared document", () => {
  // `legal-terms-privacy-policy` publishes one combined document. These pages
  // reproduce its text, so a wording change upstream has to be carried over:
  // these fail until the split text in `routes/legal/*/*-text.tsx` matches.
  // Debate AI deliberately replaces the shared AI ethics clause with its AUP.
  for (const variant of ["full", "summary"] as const) {
    it(`keeps every ${variant} block of the shared text, word for word, on a page`, () => {
      const onPages = new Set([...blocks(terms(variant)), ...blocks(privacy(variant))]);
      for (const block of sharedBlocks(variant).filter((b) => !OMITTED_ON_PURPOSE.has(b))) {
        expect(onPages.has(block), `missing from both pages: ${block.slice(0, 80)}`).toBe(true);
      }
    });

    it(`adds no ${variant} block of its own besides titles, school section, and AUP`, () => {
      const shared = new Set(sharedBlocks(variant));
      for (const block of [...blocks(terms(variant)), ...blocks(privacy(variant))]) {
        expect(
          shared.has(block) || isDebateAiOwnedBlock(block),
          block,
        ).toBe(true);
      }
    });
  }

  it("repeats only the contact section (and the heading \"Introduction\") on both pages", () => {
    const onTerms = new Set(blocks(terms()));
    const onBoth = blocks(privacy()).filter((block) => onTerms.has(block));
    expect(onBoth).toEqual([
      "Revised Date: 2026-12-09",
      "Introduction",
      "How to Contact Us",
      "Should you have any questions about our privacy practices, these Terms of Service, or this document, please email us at support@debate-ai.com",
    ]);
  });
});
