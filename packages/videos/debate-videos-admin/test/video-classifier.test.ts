// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { isRound } from "../src/sync/youtube/parsers/video-classifier";
import {
  classifyLecture,
  classifyRoundCollection,
  forcedLectureCategory,
  isCongressDebateLecture,
  isNsdaChannel,
  isSuperDebateVideo,
  lectureCategoryForChannel,
  LECTURE_CATEGORIES,
  ruleLectureCategory,
} from "@debate-ai/videos/src/data/lecture-classifier";

describe("isRound", () => {
  it("accepts a video with both teams and a round level", () => {
    expect(
      isRound("TOC Finals: Michigan KM vs Northwestern BC", "Full round video"),
    ).toBe(true);
  });

  it("accepts a team matchup when the description records a decision", () => {
    expect(
      isRound(
        "Berkeley: Michigan KM vs Northwestern BC",
        "3-0 for the affirmative",
      ),
    ).toBe(true);
  });

  it("rejects instructional videos even when they name two teams", () => {
    expect(isRound("Lecture: Michigan KM vs Northwestern BC", "")).toBe(false);
    expect(isRound("Demo round: Michigan KM vs Northwestern BC", "")).toBe(false);
    expect(isRound("Critique Analysis: Michigan KM vs Northwestern BC", "")).toBe(
      false,
    );
  });

  it("rejects a video with no team matchup at all", () => {
    expect(isRound("Impact Calculus Finals", "")).toBe(false);
  });

  it("rejects instructional descriptions", () => {
    expect(
      isRound("Finals: A vs B", "This video teaches you impact calculus"),
    ).toBe(false);
  });
});

describe("classifyLecture", () => {
  it("routes topic analysis videos to Topic Lectures", () => {
    expect(classifyLecture("2024 Topic Analysis", "")).toBe("Topic Lectures");
  });

  it("routes format intros to the format shelf, and true beginner overviews to Novice", () => {
    // "Intro to Public Forum" names the event — Public Forum wins over Novice.
    expect(classifyLecture("Intro to Public Forum", "")).toBe("Public Forum");
    expect(classifyLecture("Intro to Policy Debate", "")).toBe(
      "Novice & Introductory",
    );
  });

  it("classifies aff and neg strategy lectures", () => {
    expect(classifyLecture("Writing a 1AC", "")).toBe("Affirmative Strategy");
    expect(classifyLecture("Block writing for the 2NC", "")).toBe(
      "Negative Strategy",
    );
  });

  it("files World Schools and ACC titles under their own collections", () => {
    expect(classifyLecture("WSD Rebuttals: Weighing Clash", "")).toBe("WSD");
    expect(classifyLecture("Intro to World Schools Debate", "")).toBe("WSD");
    expect(classifyLecture("acc lecture | Speaking in the chamber", "")).toBe("ACC");
    expect(classifyLecture("American Congressional Debate basics", "")).toBe("ACC");
  });

  it("does not read ACC inside other words or WSD from the description", () => {
    expect(classifyLecture("Accent and delivery drills", "")).toBe("Speaking & Delivery");
    expect(classifyLecture("Access to evidence", "")).not.toBe("ACC");
    expect(classifyLecture("Writing a 1AC", "a WSD coach explains")).toBe("Affirmative Strategy");
  });

  it("always returns a non-empty category", () => {
    expect(classifyLecture("Some unrelated debate video", "").length).toBeGreaterThan(
      0,
    );
  });
});

describe("classifyRoundCollection", () => {
  it("files ACC Debate Tournament rounds under ACC", () => {
    expect(
      classifyRoundCollection("2022 ACC Debate Tournament - Final Round - Wake Forest(A) vs Miami (N)"),
    ).toBe("ACC");
    expect(classifyRoundCollection("acc debate tournament 2026 Final - SMU vs Boston College")).toBe("ACC");
  });

  it("leaves other rounds without a collection", () => {
    expect(classifyRoundCollection("TOC FINALS - GBN CR vs MBA HL")).toBeNull();
    expect(classifyRoundCollection("Accent Debate Tournament Finals")).toBeNull();
  });
});

describe("parliamentary debate", () => {
  const reportedParliLectures: Array<[title: string, channel?: string]> = [
    ["Lay Debate Lecture | Aarav Motivala", "Outreach Debate"],
    ["Prepping in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Lay Debate in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Introduction to Speeches in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Structure of Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Lay Debate Lecture | Sudeep Vattikuti", undefined],
  ];

  it("reads a parli final with a \"v.\" matchup as a round", () => {
    expect(isRound("2024 NPDA Finals Rice University RS v. Parli Debate at Berkeley SK (Neg)", "")).toBe(true);
    expect(isRound("NPTE Quarters: Washington vs Oregon", "")).toBe(true);
    expect(isRound("2023 NPDL TOC Finals: Harker AB vs Nueva CD", "")).toBe(true);
    expect(isRound("Parliamentary Debate Round 3: Team A vs Team B", "")).toBe(true);
  });

  it("keeps parli rounds off the lecture shelf and files parli lectures under Parli", () => {
    // Parli rounds use style 8 only — no lecture category so `/lectures/parli` stays lectures-only.
    expect(classifyRoundCollection("2024 NPDA Finals Rice RS v. Berkeley SK")).toBeNull();
    expect(classifyRoundCollection("NPTE Quarters: Washington vs Oregon")).toBeNull();
    expect(classifyLecture("What is NPDA: DebateSensei NPDA S1:E1", "")).toBe("Parli");
    expect(classifyLecture("How to run a parli kritik", "")).toBe("Parli");
  });

  it.each(reportedParliLectures)(
    "treats reported Outreach Debate / Parli lecture %j as a Parli lecture, not a round",
    (title, channel) => {
      expect(isRound(title, "", channel)).toBe(false);
      expect(classifyLecture(title, "", channel)).toBe("Parli");
    },
  );

  it("rejects general instructional Parli titles as rounds even if they mention vs or round words", () => {
    expect(isRound("Lay Debate Lecture: Tech vs Lay | Aarav Motivala", "", "Outreach Debate")).toBe(false);
    expect(isRound("Prepping for Round 1 in Parliamentary Debate | Siona Belawat", "", "Outreach Debate")).toBe(false);
    expect(isRound("Introduction to Speeches in Parliamentary Debate: PMC vs PMR", "", "Outreach Debate")).toBe(false);
    expect(isRound("Structure of Parliamentary Debate Round 1", "", "Outreach Debate")).toBe(false);
    expect(isRound("Parliamentary Debate Tips for Finals", "")).toBe(false);
    // Actual tournament round on Outreach Debate still counts as a round.
    expect(isRound("Outreach Debate Summer Camp Tournament Finals: Team A vs Team B", "", "Outreach Debate")).toBe(true);
  });

  it("keeps ACC tournament rounds and non-parli words where they were", () => {
    expect(classifyRoundCollection("2024 ACC Debate Tournament - Notre Dame vs Georgia Tech")).toBe("ACC");
    expect(classifyRoundCollection("Parlay strategy at the Parliament of Canada")).toBeNull();
    expect(classifyRoundCollection("TOC Finals: Michigan KM vs Northwestern BC")).toBeNull();
  });
});

describe("congressional debate", () => {
  it("files Congress rounds and lectures on the Congress shelf", () => {
    expect(classifyRoundCollection("2024 Congress Finals - Bellaire vs Harvard")).toBe("Congress");
    expect(classifyRoundCollection("Congress Semis: Greenhill vs Bronx")).toBe("Congress");
    expect(classifyLecture("Congress legislation strategy", "")).toBe("Congress");
  });

  it("keeps ACC congressional lectures and other rounds where they were", () => {
    expect(classifyLecture("American Congressional Debate lecture", "")).toBe("ACC");
    expect(classifyRoundCollection("2024 ACC Debate Tournament - Notre Dame vs Georgia Tech")).toBe("ACC");
    expect(classifyRoundCollection("TOC Finals: Michigan KM vs Northwestern BC")).toBeNull();
  });
});

describe("Mock Trial shelf", () => {
  it("files Mock Trial Masterclass lectures under Mock Trial, whatever the title", () => {
    expect(classifyLecture("Intro to objections", "", "Mock Trial Masterclass")).toBe("Mock Trial");
    expect(classifyLecture("WSD Rebuttals", "", "mocktrialmasterclass")).toBe("Mock Trial");
    expect(ruleLectureCategory("Random upload", "", "@mocktrialmasterclass")).toBe("Mock Trial");
  });

  it("files titles that name mock trial under Mock Trial", () => {
    expect(classifyLecture("Competitive Mock Trial Resource Videos: Judge Tips", "", "OJEN")).toBe("Mock Trial");
    expect(ruleLectureCategory("Judicial Mock Trial day 1", "")).toBe("Mock Trial");
  });

  it("does not force AMTA courtroom rounds into the lecture shelf", () => {
    expect(ruleLectureCategory("OLT - R1 - Courtroom A", "", "American Mock Trial Association (AMTA)")).toBeNull();
    expect(isRound("OLT - R1 - Courtroom A", "", "American Mock Trial Association (AMTA)")).toBe(true);
    expect(isRound("One Last Time - Opening Ceremonies", "", "American Mock Trial Association (AMTA)")).toBe(false);
  });
});

describe("Extemp rounds vs Extemp lectures", () => {
  it("recognises competitive Extemp round recordings as rounds", () => {
    expect(isRound("Tournament of Champions Extemporaneous Speaking Final Round - 2025", "")).toBe(true);
    expect(isRound("Téa Shouldice - US Extemporaneous Speaking Finals - Nationals 2024", "")).toBe(true);
    expect(isRound("USX Semi 1 - Room 7001", "", "National Speech & Debate Association")).toBe(true);
    expect(isRound("IX Semi 2 - Room 7502", "", "National Speech & Debate Association")).toBe(true);
    expect(isRound("2025 Equality in Forensics Extemporaneous Speaking Round Robin", "")).toBe(true);
    expect(ruleLectureCategory("USX Semi 1 - Room 7001", "", "National Speech & Debate Association")).toBeNull();
  });

  it("keeps Extemp lectures, drills, tutorials, analyses and interviews out of rounds", () => {
    expect(isRound("Developing an Extemp Outline", "")).toBe(false);
    expect(isRound("Extemp Drill: 30-Minute Prep for Final Round", "")).toBe(false);
    expect(isRound("Extemp Tutorial: US vs International Finals", "")).toBe(false);
    expect(isRound("Nationals Final Round International Extemp Speech Analysis w/ Anthony Babu", "")).toBe(false);
    expect(
      isRound("2x National Speech and Debate Champion McKinley Paltzik Breaks Down Her 2022 Final Round in Extemp", ""),
    ).toBe(false);
    expect(isRound("Interview w/ Robert Zhang (2025 NSDA US Extemp Speaking National Champion)", "")).toBe(false);
    expect(ruleLectureCategory("Developing an Extemp Outline", "")).toBe("Extemporaneous");
    expect(
      ruleLectureCategory("Nationals Final Round International Extemp Speech Analysis w/ Anthony Babu", ""),
    ).toBe("Extemporaneous");
  });
});

describe("NSDA Speech shelf", () => {
  it("classifies NSDA channel lectures by title, with NSDA Speech as residual", () => {
    expect(classifyLecture("Intro to Policy Debate", "", "National Speech & Debate Association")).toBe(
      "Novice & Introductory",
    );
    expect(classifyLecture("WSD Rebuttals", "", "National Speech and Debate Association")).toBe("WSD");
    expect(classifyLecture("Original Oratory Crash Course", "", "National Speech & Debate Association")).toBe(
      "Original Oratory",
    );
    // Unmatched org content (and judge training that does not hit another shelf first).
    expect(classifyLecture("Will It Be You?", "", "nsdaspeechanddebate")).toBe("NSDA Speech");
  });

  it("leaves other channels to the title", () => {
    expect(classifyLecture("Intro to Policy Debate", "", "Victory Briefs")).toBe("Novice & Introductory");
    expect(classifyLecture("Intro to Policy Debate", "")).toBe("Novice & Introductory");
  });

  it("recognises the NSDA channel only and does not force its shelf from the channel alone", () => {
    expect(isNsdaChannel("National Speech & Debate Association")).toBe(true);
    expect(isNsdaChannel("@nsdaspeechanddebate")).toBe(true);
    expect(isNsdaChannel("Indiana Speech and Debate")).toBe(false);
    expect(isNsdaChannel("")).toBe(false);
    expect(lectureCategoryForChannel("nsdaspeechanddebate")).toBeNull();
    expect(lectureCategoryForChannel(null)).toBeNull();
  });
});

describe("Open Super Debates shelf", () => {
  it("is one of the categories a person can pick", () => {
    expect(LECTURE_CATEGORIES).toContain("Open Super Debates");
  });

  it("files the queued Super Debate lectures under it, whatever their keywords", () => {
    expect(classifyLecture("Chicago Super Debate Night 1 Recap", "", "SuperDebate")).toBe("Open Super Debates");
    expect(
      classifyLecture("Will AI Eliminate More Jobs Than It Creates? Martin Ford vs. Pedro Domingos", "research on jobs", "SuperDebate"),
    ).toBe("Open Super Debates");
    expect(classifyLecture("Welcome to our live show!", "", "SuperDebate")).toBe("Open Super Debates");
  });

  it("matches the channel in any spelling", () => {
    for (const channel of ["Super Debate", "SuperDebate", "Super Debater", "@SuperDebate", "SUPER DEBATERS", "super-debate"]) {
      expect(classifyLecture("Welcome to our live show!", "", channel)).toBe("Open Super Debates");
      expect(isSuperDebateVideo("Welcome", channel)).toBe(true);
    }
  });

  it("matches a title containing Super Debate in any case, on any channel", () => {
    expect(classifyLecture("Intro to the SUPER DEBATE format", "", "Victory Briefs")).toBe("Open Super Debates");
    expect(classifyLecture("highlights from super debate 3", "")).toBe("Open Super Debates");
    expect(classifyLecture("Super Debater finals", "", null)).toBe("Open Super Debates");
  });

  it("wins over the NSDA channel and the other collections", () => {
    expect(classifyLecture("Super Debate: Congress edition", "", "National Speech & Debate Association")).toBe(
      "Open Super Debates",
    );
    expect(classifyRoundCollection("Super Debate Night: ACC Debate Tournament Final")).toBe("Open Super Debates");
    expect(classifyRoundCollection("TOC Finals: A vs B", "SuperDebate")).toBe("Open Super Debates");
  });

  it("only reads the title and channel, not the description or similar words", () => {
    expect(classifyLecture("Intro to Policy Debate", "from the super debate series", "Victory Briefs")).toBe(
      "Novice & Introductory",
    );
    expect(isSuperDebateVideo("Super duper debate", "Superb Debaters Club")).toBe(false);
    expect(forcedLectureCategory("Intro to Policy Debate", "Victory Briefs")).toBeNull();
    expect(lectureCategoryForChannel("SuperDebate")).toBe("Open Super Debates");
  });
});

describe("Congress shelf", () => {
  it("files Congressional Debate lectures under Congress", () => {
    const titles = [
      "Congressional Debate Basics: How to Give an Authorship Speech",
      "Student Congress: presiding officer tips",
      "How to write Congress legislation",
      "Congress bills and docket strategy",
      "NSDA Congress prelims explained",
      "Precedence and recency in Congressional Debate",
    ];
    for (const title of titles) {
      expect(isCongressDebateLecture(title, "")).toBe(true);
      expect(classifyLecture(title, "", "Victory Briefs")).toBe("Congress");
      expect(ruleLectureCategory(title, "", "Victory Briefs")).toBe("Congress");
    }
  });

  it("reads the description and the channel", () => {
    expect(
      isCongressDebateLecture(
        "Lecture 4",
        "In Congressional Debate the presiding officer calls on speakers by precedence and recency.",
      ),
    ).toBe(true);
    expect(isCongressDebateLecture("Weekly session", "", "Student Congress Network")).toBe(true);
  });

  it("does not file the US Congress as a topic", () => {
    const titles = [
      "Congress passes the new infrastructure bill",
      "Should Congress ban TikTok? Topic analysis",
      "Congress and the war powers resolution: aff ground",
      "Politics DA: will the bill pass Congress?",
    ];
    for (const title of titles) {
      expect(isCongressDebateLecture(title, "")).toBe(false);
      expect(ruleLectureCategory(title, "", "Victory Briefs")).toBeNull();
    }
    expect(classifyLecture("Should Congress ban TikTok? Topic analysis", "", "Victory Briefs")).toBe("Topic Lectures");
  });

  it("keeps Super Debates on their shelf and files NSDA Congress lectures under Congress", () => {
    expect(ruleLectureCategory("Super Debate: Congress edition", "", "SuperDebate")).toBe("Open Super Debates");
    expect(ruleLectureCategory("Congressional Debate Basics", "", "National Speech & Debate Association")).toBe(
      "Congress",
    );
  });
});

describe("Miscellaneous shelf", () => {
  it("is a category a person can pick, and the classifier's fallback", () => {
    expect(LECTURE_CATEGORIES).toContain("Miscellaneous");
    expect(classifyLecture("Random upload", "")).toBe("Miscellaneous");
    expect(ruleLectureCategory("Random upload", "")).toBeNull();
  });
});
