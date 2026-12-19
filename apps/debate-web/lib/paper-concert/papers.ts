/**
 * @fileoverview The two Google Doc papers the admin Paper concert keeps in
 * sync with the Synergy Slayer journal. URLs are the source of truth the
 * concert stores; scrape URLs are the public export endpoints QwkSearch reads.
 *
 * @module lib/paper-concert/papers
 */

export interface PaperConcertSection {
  /** Journal page slug without `.mdx`, e.g. `01-concerned-reader-standard`. */
  slug: string;
  /** Numbered heading in the Google Doc body, e.g. `1. The Concerned Reader Standard`. */
  heading: RegExp;
  /** Frontmatter / sidebar title. */
  title: string;
}

export interface PaperConcertPaper {
  id: string;
  title: string;
  /** Canonical Google Doc URL stored by the concert. */
  url: string;
  docId: string;
  /** Journal folder under `/journal/`. */
  paperSlug: string;
  description: string;
  sections: PaperConcertSection[];
}

/** Public export URL QwkSearch can extract (plain text). */
export function googleDocExportUrl(docId: string, format: "txt" | "html" = "txt"): string {
  return `https://docs.google.com/document/d/${docId}/export?format=${format}`;
}

export const PAPER_CONCERT_PAPERS: readonly PaperConcertPaper[] = [
  {
    id: "critical-theory",
    title: "Synergy Slayer of Critical Theory Fields in Debate",
    url: "https://docs.google.com/document/d/1WxTJi2kM9TJYlDCTnDraSyDPaE-RF2-HKEuB8-qqL1M/edit?tab=t.0",
    docId: "1WxTJi2kM9TJYlDCTnDraSyDPaE-RF2-HKEuB8-qqL1M",
    paperSlug: "critical-theory",
    description: "Concerned Readers Consider Theory in Action to Avoid Negligent Distraction by Abstraction",
    sections: [
      {
        slug: "02-rejecting-the-system",
        heading: /^\s*1\.\s+Rejecting the System/i,
        title: "2. Rejecting the System Isolates Debate and Risks Violent Neo-Fascism",
      },
      {
        slug: "03-capitalism-is-not-a-totality",
        heading: /^\s*2\.\s+Capitalism Is Not a Totality/i,
        title: "3. Capitalism Is Not a Totality One Rejects as a Root Cause, But By Debating Solutions",
      },
      {
        slug: "04-security-discourse",
        heading: /^\s*3\.\s+Rejecting Secur/i,
        title: "4. Rejecting Securitization Means Worst-Cases Fill-in, But Debating Specifics is Best",
      },
      {
        slug: "05-heidegger-calculative-thinking",
        heading: /^\s*4\.\s+(Heidegger|Ontological Rejection)/i,
        title: "5. Heidegger’s Ontological Rejection of Calculative Thought Causes Worse Harms",
      },
      {
        slug: "06-biopolitics",
        heading: /^\s*5\.\s+Rethinking Biopolitics/i,
        title: "6. Rethinking Biopolitics Means Debating Case, But Rejection Makes Harms Worse",
      },
      {
        slug: "07-discursive-sound-bite-sophistry",
        heading: /^\s*6\.\s+Discursive Sophistry/i,
        title: "7. Discursive Sophistry of Sound-Bites in Isolation Masks Ignoring Real Harms",
      },
      {
        slug: "08-nietzsche",
        heading: /^\s*7\.\s+Nietzsche/i,
        title: "8. Nietzsche Requires Preventing Extinction and Suffering, Not Rejecting Policy",
      },
      {
        slug: "09-settler-colonialism",
        heading: /^\s*8\.\s+(Settler Colonialism|Decolonize Stolen Land)/i,
        title: "9. Debating Case Specifics is our ᏗᎦᏓᏤᎵᎢ Duty to Decolonize Stolen Land",
      },
    ],
  },
  {
    id: "critiques",
    title: "Synergy Slayer of Critique Decision-Frames in Debate",
    url: "https://docs.google.com/document/d/1rM93BCKJ0PBZr60liLaSly1vlQSNgvplVS4kdQ_xpnY/edit?pli=1&tab=t.0",
    docId: "1rM93BCKJ0PBZr60liLaSly1vlQSNgvplVS4kdQ_xpnY",
    paperSlug: "critiques",
    description: "Concerned Readers Consider Theory in Action to Avoid Negligent Distraction by Abstraction",
    sections: [
      {
        slug: "01-concerned-reader-standard",
        heading: /^\s*1\.\s+The Concerned Reader Standard/i,
        title: "1. The Concerned Reader Standard",
      },
      {
        slug: "02-original-sin",
        heading: /^\s*(1|2)\.\s+Original Sin/i,
        title: "2. Original Sin? The Prior Question Is Why We Need Critiques to Test Assumptions",
      },
      {
        slug: "03-nirvana-fallacy",
        heading: /^\s*(2|3)\.\s+The Nirvana Fallacy/i,
        title: "3. The Nirvana Fallacy and the Feasible-Alternative Requirement",
      },
      {
        slug: "04-equal-epistemic-standing",
        heading: /^\s*(3|4)\.\s+Equal Epistemic Standing/i,
        title: "4. Equal Epistemic Standing Means Verify Empirically, Not “Critique Assumes This”",
      },
      {
        slug: "05-vote-synergy-or-die",
        heading: /^\s*(4|5)\.\s+Vote Synergy/i,
        title: "5. Vote Synergy Or Die: Pluralist Survival Beats Purity Politics",
      },
      {
        slug: "06-theory-into-action",
        heading: /^\s*(5|6)\.\s+The Alternative Should Specify/i,
        title: "6. The Alternative Should Specify Their Agent and Consider Theory In Context",
      },
      {
        slug: "07-rainbow-coalition",
        heading: /^\s*(6|7)\.\s+The Rainbow Coalition/i,
        title: "7. The Rainbow Coalition is Debate's Prism to Enlighten Society's Value to Life",
      },
      {
        slug: "16-duel-critique",
        heading: /^\s*7\.\s+The Duel Critique/i,
        title: "The Duel Critique Wins Every Debate By Definition of Debate Itself",
      },
    ],
  },
];

export function paperConcertPaper(id: string): PaperConcertPaper | undefined {
  return PAPER_CONCERT_PAPERS.find((paper) => paper.id === id);
}
