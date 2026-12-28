/**
 * @fileoverview The lecture classifier files a video on a shelf from its
 * title, description and channel. The order of its rules matters (format
 * collections beat skill shelves, skills beat the catch-all), so each shelf is
 * pinned with a title that lands there and not on an earlier one.
 */

import { describe, expect, it } from "vite-plus/test"
import {
  EXTEMP_STYLE,
  EXTEMPORANEOUS_CATEGORY,
  INSTRUCTIONAL_LECTURE_TITLE,
  LECTURE_CATEGORIES,
  MOCK_TRIAL_LECTURE_CATEGORY,
  MOCK_TRIAL_STYLE,
  NSDA_LECTURE_CATEGORY,
  PARLI_LECTURE_CATEGORY,
  PARLI_STYLE,
  classifyLecture,
  classifyRoundCollection,
  forcedLectureCategory,
  isAmtaChannel,
  isExtempRound,
  isExtempTitle,
  isLectureCategory,
  isMockTrialChannel,
  isMockTrialRound,
  isNsdaChannel,
  isOutreachDebateChannel,
  isParliLecture,
  isParliRoundTitle,
  lectureCategoryForChannel,
  looksLikeTournamentRoundTitle,
  ruleLectureCategory,
} from "../src/data/lecture-classifier"

describe("isLectureCategory", () => {
  it("accepts every classifier category and nothing else", () => {
    for (const category of LECTURE_CATEGORIES) expect(isLectureCategory(category)).toBe(true)
    expect(isLectureCategory("Made Up Shelf")).toBe(false)
    expect(isLectureCategory(7)).toBe(false)
    expect(isLectureCategory(null)).toBe(false)
  })
})

describe("classifyRoundCollection", () => {
  it("files ACC tournament and congress rounds on their shelves, leaving parli rounds on style 8 only", () => {
    expect(classifyRoundCollection("Final - ACC Debate Tournament 2025")).toBe("ACC")
    expect(classifyRoundCollection("Student Congress finals")).toBe("Congress")
    // Parli rounds use style 8 only — no lecture category, so they stay off `/lectures/parli`.
    expect(classifyRoundCollection("NPTE semifinal")).toBeNull()
    expect(classifyRoundCollection("Parliamentary round 3")).toBeNull()
  })

  it("leaves other rounds unfiled and does not match parliament", () => {
    expect(classifyRoundCollection("Kansas vs Long Beach NDT")).toBeNull()
    expect(classifyRoundCollection("British Parliament debate")).toBeNull()
  })
})

describe("Parli lectures vs rounds", () => {
  const reportedParliLectures: Array<[title: string, channel?: string]> = [
    ["Lay Debate Lecture | Aarav Motivala", "Outreach Debate"],
    ["Prepping in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Lay Debate in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Introduction to Speeches in Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Structure of Parliamentary Debate | Siona Belawat", "Outreach Debate"],
    ["Lay Debate Lecture | Sudeep Vattikuti", undefined],
  ]

  it.each(reportedParliLectures)(
    "classifies reported lecture %j as a Parli lecture and never as a round",
    (title, channel) => {
      expect(PARLI_STYLE).toBe(8)
      expect(PARLI_LECTURE_CATEGORY).toBe("Parli")
      expect(INSTRUCTIONAL_LECTURE_TITLE.test(title)).toBe(true)
      expect(isParliRoundTitle(title)).toBe(false)
      expect(looksLikeTournamentRoundTitle(title)).toBe(false)
      expect(isParliLecture(title, "", channel)).toBe(true)
      expect(classifyLecture(title, "", channel)).toBe("Parli")
      expect(classifyRoundCollection(title, channel)).toBeNull()
    },
  )

  it("separates general Parli lectures from recorded Parli debate rounds", () => {
    expect(isOutreachDebateChannel("Outreach Debate")).toBe(true)
    expect(isOutreachDebateChannel("@OutreachDebate")).toBe(true)
    expect(isOutreachDebateChannel("Victory Briefs")).toBe(false)

    // General Parli lectures
    for (const [title, desc, channel] of [
      ["How to run a parli kritik", "", undefined],
      ["Prepping for Parli Rounds", "", undefined],
      ["Introduction to Parliamentary Debate", "", undefined],
      ["Structure of a Parliamentary Debate Round", "", undefined],
      ["What is NPDA: DebateSensei NPDA S1:E1", "", undefined],
      ["Lay Debate Strategy | Coach Name", "Parliamentary Debate camp workshop", "Outreach Debate"],
      ["Lay Debate Lecture | Guest Coach", "A parliamentary debate curriculum talk", undefined],
    ] as const) {
      expect(isParliRoundTitle(title, desc)).toBe(false)
      expect(isParliLecture(title, desc, channel)).toBe(true)
      expect(classifyLecture(title, desc, channel)).toBe("Parli")
    }

    // Actual Parli debate rounds
    for (const title of [
      "2024 NPDA Finals Rice University RS v. Parli Debate at Berkeley SK (Neg)",
      "NPTE Quarters: Washington vs Oregon",
      "2024 NPDA Parliamentary Final: UoP GG vs Saint Marys MP",
      "Final UChicago APDA",
      "Semis UChicago APDA",
      "Quarters UChicago APDA",
      "2023 NPDL TOC Finals: Harker AB vs Nueva CD",
      "Parliamentary Debate Round 3: Team A vs Team B",
    ]) {
      expect(isParliRoundTitle(title)).toBe(true)
      expect(isParliLecture(title)).toBe(false)
      expect(classifyRoundCollection(title)).toBeNull()
    }

    // Non-Parli Lay Debate lectures stay on their own format shelf
    expect(isParliLecture("Lay Debate Lecture (Public Forum)", "", "Outreach Debate")).toBe(false)
    expect(classifyLecture("Lay Debate Lecture (Public Forum)", "", "Outreach Debate")).toBe("Public Forum")
  })
})

describe("NSDA channel detection", () => {
  it("recognises the NSDA's display name and handle", () => {
    expect(isNsdaChannel("National Speech & Debate Association")).toBe(true)
    expect(isNsdaChannel("National Speech and Debate Association")).toBe(true)
    expect(isNsdaChannel("  @nsdaspeechanddebate ")).toBe(true)
    expect(isNsdaChannel("Debate Drills")).toBe(false)
    expect(isNsdaChannel("")).toBe(false)
    expect(isNsdaChannel(null)).toBe(false)
    expect(isNsdaChannel(undefined)).toBe(false)
  })

  it("does not force a shelf for the NSDA channel (title decides)", () => {
    expect(lectureCategoryForChannel("nsdaspeechanddebate")).toBeNull()
    expect(lectureCategoryForChannel("Somebody Else")).toBeNull()
    expect(lectureCategoryForChannel(undefined)).toBeNull()
  })
})

describe("Mock Trial channel detection", () => {
  it("recognises Mock Trial Masterclass by handle, display name and channel id", () => {
    expect(isMockTrialChannel("Mock Trial Masterclass")).toBe(true)
    expect(isMockTrialChannel("@mocktrialmasterclass")).toBe(true)
    expect(isMockTrialChannel("mocktrialmasterclass")).toBe(true)
    expect(isMockTrialChannel("UCK0SDouUHlod9CIk43RfUhQ")).toBe(true)
    expect(isMockTrialChannel("Victory Briefs")).toBe(false)
    expect(isMockTrialChannel(null)).toBe(false)
  })

  it("forces the Mock Trial shelf for that channel and for mock-trial titles", () => {
    expect(lectureCategoryForChannel("mocktrialmasterclass")).toBe(MOCK_TRIAL_LECTURE_CATEGORY)
    expect(classifyLecture("Hearsay objections", "", "Mock Trial Masterclass")).toBe("Mock Trial")
    expect(classifyLecture("Opening statement tips for mock trial", "", "OJEN")).toBe("Mock Trial")
    expect(classifyLecture("Hearsay objections", "", "Somebody Else")).toBe("Miscellaneous")
  })

  it("recognises AMTA and competitive courtroom rounds", () => {
    expect(isAmtaChannel("American Mock Trial Association (AMTA)")).toBe(true)
    expect(isMockTrialRound("OLT - R1 - Courtroom A", "American Mock Trial Association (AMTA)")).toBe(true)
    expect(isMockTrialRound("One Last Time - Final Round", "American Mock Trial Association (AMTA)")).toBe(true)
    expect(isMockTrialRound("One Last Time - Opening Ceremonies", "American Mock Trial Association (AMTA)")).toBe(false)
    expect(isMockTrialRound("Opening statement tips for mock trial", "OJEN")).toBe(false)
    expect(forcedLectureCategory("OLT - R3 - Courtroom S", "American Mock Trial Association (AMTA)")).toBeNull()
    // Rounds use style 10 only — no lecture category, so they stay off `/lectures/mock_trial`.
    expect(classifyRoundCollection("OLT - R2 - Courtroom B", "American Mock Trial Association (AMTA)")).toBeNull()
    expect(MOCK_TRIAL_STYLE).toBe(10)
  })
})

describe("classifyLecture", () => {
  const cases: Array<[title: string, description: string, shelf: string]> = [
    ["WSD Rebuttals made easy", "", "WSD"],
    ["How world schools debate works", "", "WSD"],
    ["American Congressional Debate rules", "", "ACC"],
    ["Congress speech tips", "", "Congress"],
    ["Parli basics", "", "Parli"],
    ["2024 topic analysis", "", "Topic Lectures"],
    ["Topic prep for the new resolution", "", "Topic Lectures"],
    ["January 2025 Public Forum Debate Topic Lecture", "", "PF Topic Lectures"],
    ["LD Jan/Feb 2024 Topic Lecture Reduce Military Presence", "", "LD Topic Lectures"],
    ["Policy Debate Economic Inequality Topic Lecture 2023-2024", "", "Policy Topic Lectures"],
    ["Intro to policy debate", "", "Novice & Introductory"],
    ["What is Policy Debate?", "", "Novice & Introductory"],
    ["Link- ABC's of Debate", "", "Novice & Introductory"],
    ["Writing a 2AC block", "", "Affirmative Strategy"],
    ["Case writing for PF", "", "Affirmative Strategy"],
    ["The 2NR on the politics disad", "", "Negative Strategy"],
    ["Cap K walkthrough", "", "Critique / Critical Theory"],
    ["Counterplan competition", "", "Counterplans & Theory"],
    ["Theory Group #2 pt 4", "", "Theory"],
    ["Introduction to Theory and Topicality - Debate 101", "", "Theory"],
    ["Disclosure norms lecture", "", "Theory"],
    ["Topicality against the plan", "", "Topicality & Framework"],
    ["Elections DA explained", "", "Disadvantages"],
    ["GDS 2020 - Intro to DAs - O'Gorman", "", "Disadvantages"],
    ["Weighing magnitude and timeframe", "", "Impact Calculus & Evidence"],
    ["Vocal delivery drills", "", "Speaking & Delivery"],
    ["Cross Examination pt 2", "", "Speaking & Delivery"],
    ["How to take a flow", "", "Research & Flowing"],
    ["Final focus mistakes", "", "Public Forum"],
    ["LD value criterion drills", "", "LD Lectures"],
    ["Intro to Phil in LD Lecture | Zayn Charania", "", "LD Lectures"],
    ["Big Questions Debate Final Round - Nationals 2024", "", "Big Questions"],
    ["A sample debate", "", "Demo Debates"],
    ["Judge adaptation", "", "Judge & Tournament Skills"],
    ["Kant for debaters", "", "Philosophy & IR Theory"],
    ["Summer workshop recap", "", "Camp & Coaching Advice"],
    ["A debate documentary", "", "Documentaries & Culture"],
    ["Space Militarization pt 10", "", "Policy Topic Lectures"],
    ["Spanos, Said and Orientalism, Part One", "", "Critique / Critical Theory"],
    ["DebateDrills Academy session one", "", "Affirmative Strategy"],
    ["Debate technique roundup", "", "Affirmative Strategy"],
    ["Original Oratory Crash Course - Intro to OO", "", "Original Oratory"],
    ["Intro to Extemporaneous Speaking w/ Waleed Haider", "", "Extemporaneous"],
    ["Nationals 2017 - Evan Eiglarsh Tammy - Humorous Interp", "", "Interpretation"],
    ["Tips on Informative Speaking from 2x National Champion", "", "Informative Speaking"],
    ["Panama WUDC 2025 Open Semifinals (Oxford, Sydney, UChicago)", "", "Parli"],
    ["Random upload", "", "Miscellaneous"],
  ]

  it("recognises tournament round titles that belong in Rounds", () => {
    expect(looksLikeTournamentRoundTitle("2024 Ivy Street RR - Blake OR v Durham HH")).toBe(true)
    expect(looksLikeTournamentRoundTitle("Greenhill 2017 Semis - Immaculate Heart DD v Klein Oak AG")).toBe(true)
    expect(looksLikeTournamentRoundTitle("2026 Harvard Octofinals- Iowa EW vs Northwestern CY")).toBe(true)
    expect(looksLikeTournamentRoundTitle("2026 Wake Octofinals- UTD HD vs Michigan CS")).toBe(true)
    expect(looksLikeTournamentRoundTitle("2026 Shirley: UTD HD vs Michigan CS")).toBe(true)
    expect(looksLikeTournamentRoundTitle("Greenhill RR: Sacred Heart AT v  Clements RG")).toBe(true)
    expect(looksLikeTournamentRoundTitle("Valley: Evanston EW v Bronx ID")).toBe(true)
    expect(
      looksLikeTournamentRoundTitle(
        "2018 Emory DoubleOctofinals West Broward EM v Law Magnet MG (Neg)",
      ),
    ).toBe(true)
    expect(looksLikeTournamentRoundTitle("Intro to policy debate")).toBe(false)
    expect(
      looksLikeTournamentRoundTitle(
        "Argumentation 101 - Lesson 1 of Debate Basics Unit 1: Fundamentals of Argumentation",
      ),
    ).toBe(false)
    expect(
      looksLikeTournamentRoundTitle(
        "🤖 Round Analysis  🏆 2026 Greenhill LD Finals  ⚖️  Harvard Westlake KM vs Harker SD",
      ),
    ).toBe(false)
  })

  it.each(cases)("files %j on %s", (title, description, shelf) => {
    expect(classifyLecture(title, description)).toBe(shelf)
  })

  it("lets the description decide when the title is silent", () => {
    expect(classifyLecture("Lesson 4", "all about the negative block")).toBe("Negative Strategy")
    expect(classifyLecture("Lesson 5", undefined as unknown as string)).toBe("Miscellaneous")
  })

  it("puts format collections ahead of skill shelves", () => {
    expect(classifyLecture("WSD speaking and delivery", "")).toBe("WSD")
  })

  it("classifies NSDA channel videos by title, with NSDA Speech as residual", () => {
    expect(classifyLecture("Cap K walkthrough", "", "National Speech & Debate Association")).toBe(
      "Critique / Critical Theory",
    )
    expect(
      classifyLecture("JJ Kapur Let's Dance - Original Oratory", "", "National Speech & Debate Association"),
    ).toBe("Original Oratory")
    expect(
      classifyLecture("NSDA Campus Instructions for Judges", "", "National Speech & Debate Association"),
    ).toBe(NSDA_LECTURE_CATEGORY)
    expect(classifyLecture("Cap K walkthrough", "", "Someone Else")).toBe("Critique / Critical Theory")
  })

  it("only ever returns a known category", () => {
    for (const [title, description] of cases) {
      expect(isLectureCategory(classifyLecture(title, description))).toBe(true)
    }
  })
})

describe("Extemp rounds vs Extemp lectures", () => {
  const roundTitles = [
    "International Extemp 2024 National Finalist Rohit Vakkalagadda (2nd place)",
    "International Extemp 2022 National Finalist Majid Shabbeer (3rd place)",
    "National Extemp 2022 - Narang - 2nd place",
    "Extemp Finals @ 2023 Season Championship",
    "EIF Spring Break Special 25 - Extemp Final Round",
    "Tournament of Champions Extemporaneous Speaking Final Round - 2025",
    "2025 Equality in Forensics Extemporaneous Speaking Round Robin",
    "Extemp Speaking Finals - 2022 Middle School National Speech & Debate Tournament",
    "Extemp Speaking Round 2 - Springboard December Capstone 2022",
    "Téa Shouldice - US Extemporaneous Speaking Finals - Nationals 2024",
    "Extemp State Quarterfinals OSDA 2021",
    "Nationals 2015-AWDS29-Carmendale Fernandes United States Extemp",
    "Nationals 2015-AWDS33-President's Bowl in United States Extemp",
    "Nationals 2017 - Olivia Shoemaker - International Extemp",
    "Nationals 2019 - Christopher Maximos - US Extemp",
    "USX Semi 1 - Room 7001",
    "IX Semi 2 - Room 7502",
    "2024 NSDA IX Finals",
  ]

  const lectureTitles = [
    // Speech / round analyses and breakdowns mentioning Finals or Nationals
    "Nationals Final Round International Extemp Speech Analysis w/ Anthony Babu",
    "National Championship US Extemp Speech Analysis w/ Téa Shouldice",
    "2025 NSDA International Extemp Final Round Analysis w/ two-time champion Anthony Babu",
    "Beginner Analysis - US Extemp Performance Breakdown featuring Jacqueline Wei",
    "2x National Speech and Debate Champion McKinley Paltzik Breaks Down Her 2022 Final Round in Extemp",
    // Interviews
    "Interview w/ Robert Zhang (2025 NSDA US Extemp Speaking National Champion)",
    // Lectures, tips, drills, tutorials, outlines, guides, crash courses
    "Developing an Extemp Outline",
    "Researching an Extemp Question",
    "What is Extemp?",
    "Extemp Crash Course - Intro to Extemp",
    "Structuring an Extemp Speech with Miles Saffran",
    "Mastering the Extemp Intro w/ Sasha Morel",
    "Advanced Extemp Substructure w/ Robert Zhang",
    "Soft Skills in Extemp: Handling Tournament Pressure w/ Zoe Becker",
    "Adapting from Local to National Circuit Extemp w/ Jana Schodzinski",
    "IHSFA Coaches Conference 2020: Think Fast - An Extemp Primer",
    "ISSDA Event Guide: Extemporaneous",
    "Top 5 Extemp Tips",
    "Speech and Debate Tips: How To Compete in Extemporaneous Speaking",
    "Extemp Drill: 30-Minute Prep for Final Round",
    "Extemp Tutorial: How to Win Finals",
    "Extemp Practice Speech - Round 2",
    "Extemp Demo Speech (Finals Example)",
  ]

  it("identifies competitive Extemp round recordings and leaves them off lecture shelves", () => {
    expect(EXTEMP_STYLE).toBe(11)
    for (const title of roundTitles) {
      expect(isExtempRound(title), title).toBe(true)
      expect(forcedLectureCategory(title, "National Speech & Debate Association"), title).toBeNull()
      expect(ruleLectureCategory(title, "", "National Speech & Debate Association"), title).toBeNull()
      expect(classifyRoundCollection(title), title).toBeNull()
      expect(looksLikeTournamentRoundTitle(title), title).toBe(true)
    }
  })

  it("keeps Extemp lectures, drills, tutorials, analyses and interviews out of rounds and on Extemp lectures", () => {
    for (const title of lectureTitles) {
      expect(isExtempRound(title), title).toBe(false)
      expect(isExtempTitle(title), title).toBe(true)
      expect(classifyLecture(title, ""), title).toBe(EXTEMPORANEOUS_CATEGORY)
      expect(ruleLectureCategory(title, ""), title).toBe(EXTEMPORANEOUS_CATEGORY)
      expect(looksLikeTournamentRoundTitle(title), title).toBe(false)
    }
  })

  it("rejects instructional descriptions even on a round-looking Extemp title", () => {
    expect(isExtempRound("Extemp Finals", "This video explains how to win Extemp finals.")).toBe(false)
    expect(isExtempRound("USX Semifinals", "An instructional tutorial on semifinal speeches.")).toBe(false)
  })

  it("does not misclassify Extemping, Roman numeral IX, or description-only extemp mentions", () => {
    expect(isExtempTitle("Theory Debate - Extemping Theory 101")).toBe(false)
    expect(isExtempRound("Theory Debate - Extemping Theory 101")).toBe(false)
    expect(classifyLecture("Theory Debate - Extemping Theory 101", "")).toBe("Theory")

    expect(isExtempTitle("Title IX Finals - Policy Topic Analysis")).toBe(false)
    expect(isExtempRound("Title IX Finals - Policy Topic Analysis")).toBe(false)

    expect(
      isExtempRound("June PF Topic Analysis", "We cover PF, LD, Congress, and Extemp finals."),
    ).toBe(false)
    expect(
      classifyLecture("June PF Topic Analysis", "We cover PF, LD, Congress, and Extemp finals."),
    ).toBe("PF Topic Lectures")
  })

  it("keeps Extemp lectures on Extemp lectures even when channel descriptions mention Congress", () => {
    expect(
      classifyLecture(
        "Structuring an Extemp Speech with Miles Saffran",
        "Champion Briefs publishes briefs for Congressional Debate, PF, LD, and Extemp.",
        "Champion Briefs",
      ),
    ).toBe(EXTEMPORANEOUS_CATEGORY)
    expect(
      ruleLectureCategory(
        "Structuring an Extemp Speech with Miles Saffran",
        "Champion Briefs publishes briefs for Congressional Debate, PF, LD, and Extemp.",
        "Champion Briefs",
      ),
    ).toBe(EXTEMPORANEOUS_CATEGORY)
  })
})
