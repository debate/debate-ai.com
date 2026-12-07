/**
 * @fileoverview The Harvard National Speech and Debate Tournament (Cambridge,
 * MA; Presidents' Day / mid-February), a high school national in
 * Lincoln-Douglas and Public Forum: champions, co-champions, finalists (the
 * entry that lost the final) and the top speaker. School pages count a Harvard
 * title as a championship alongside the TOC, NDCA, Barkley Forum, Cal
 * Invitational and Glenbrooks. Not the Harvard Round Robin, and not
 * Harvard-Westlake School.
 *
 * Years on record: LD 2014–2024 (plus 2017–2018 co-champions); PF 2007, 2010,
 * 2014–2015, 2017–2025. Sources: Victory Briefs write-ups
 * ({@link HARVARD_SOURCE_URLS}), Extinction.GG / OpenCaselist finals cards, and
 * school news pages. Years without a published source (most of 2006–2013,
 * 2016 PF competitors, 2025 LD finals, 2026) are left out rather than guessed.
 * Policy and speech events aren't recorded. `year` is the calendar year the
 * tournament was held (mid-February, so the season's end year).
 * @module sync/harvard-champions
 */

import { matchTocSchool, tocSchoolKey } from "./toc-champions"

/** Where each year's results come from. */
export const HARVARD_SOURCE_URLS: Readonly<Record<string, string>> = {
  "2025 PF": "https://extinction.gg/HSPF2425/match_history/Plano%20West%20AB%3A%20Appan%20%26%20Bai",
  "2024": "https://victorybriefs.substack.com/p/214-221-ld-and-pf-tournament-results",
  "2023 LD": "https://extinction.gg/HSLD2223/match_history/American%20Heritage%20Broward%20SS%3A%20Swickle",
  "2023 PF": "https://extinction.gg/HSPF2223/match_history/Bergen%20County%20Academies%20MS%3A%20Min%20%26%20Seo",
  "2022 LD": "https://victorybriefs.substack.com/p/zion-dixon-wins-harvard",
  "2022 PF": "https://extinction.gg/HSPF2122/match_history/Richard%20Montgomery%20GS%3A%20Guo%20%26%20Sun",
  "2021 LD": "https://victorybriefs.substack.com/p/ali-ahmad-wins-harvard",
  "2021 PF": "https://extinction.gg/HSPF2021/match_history/Bethesda%20Chevy%20Chase%20GT%3A%20Glickman%20%26%20Tiefer",
  "2020 LD": "https://extinction.gg/HSLD1920/match_history/Success%20Academy%20Manhattan%20TL%3A%20Louree%20Robinson",
  "2020 PF": "https://extinction.gg/HSPF1920/match_history/Plano%20West%20NY%3A%20Nie%20%26%20Yi",
  "2019 LD": "https://victorybriefs.substack.com/p/andrew-garber-wins-harvard",
  "2019 PF": "https://victorybriefs.substack.com/p/poly-prep-reclaims-harvard",
  "2018 LD": "https://victorybriefs.substack.com/p/ishan-bhatt-and-sekou-cisse-co-champion-harvard",
  "2018 PF": "https://victorybriefs.substack.com/p/plano-west-wins-harvard",
  "2017 LD": "https://victorybriefs.substack.com/p/jack-wareham-and-nina-potischman-co-champion-harvard",
  "2017 PF": "https://victorybriefs.substack.com/p/millburn-wins-harvard",
  "2016 LD": "https://extinction.gg/HSLD1516/match_history/West%20Des%20Moines%20Valley%20DR%3A%20Reyes",
  "2015 LD": "https://victorybriefs.substack.com/p/david-branse-wins-the-2015-harvard-invitational",
  "2015 PF": "https://theblackandwhite.net/42467/uncategorized/arnesens-win-harvard-debate-tournament-team-to-return-weds/",
  "2014 LD": "https://victorybriefs.substack.com/p/g4k8xwi11ijbqyfwz4386hxpygeepl",
  "2014 PF": "https://www.da.org/student-experience/speechanddebate/history",
  "2010 PF": "https://www.da.org/student-experience/speechanddebate/history",
  "2007 PF": "https://www.da.org/student-experience/speechanddebate/history",
}

/** Years with Harvard results on record. */
export const HARVARD_YEARS: readonly number[] = [
  2007, 2010, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
]

export interface HarvardResult {
  /** The year the tournament was held (mid-February, so the season's end year). */
  year: number
  event: "Lincoln-Douglas" | "Public Forum"
  /** A close-out (no final contested) is `"Co-champion"`. */
  place: "Champion" | "Co-champion" | "Finalist" | "Top speaker"
  school: string
  competitors: string
  /** The source gives only a team code, so the row credits no named debater. */
  partialNames?: boolean
}

const LD = "Lincoln-Douglas" as const
const PF = "Public Forum" as const

/** Harvard National finals and top speakers on record, oldest first. */
export const HARVARD_RESULTS: HarvardResult[] = [
  // 2007 (Durham Academy program history)
  { year: 2007, event: PF, place: "Champion", school: "Durham Academy (NC)", competitors: "Katherine Buse & Patrick Toomey" },
  // 2010 (Durham Academy program history)
  { year: 2010, event: PF, place: "Champion", school: "Durham Academy (NC)", competitors: "Robert Kindman & Josh Zoffer" },
  // 2014
  { year: 2014, event: LD, place: "Champion", school: "Harrison High School (NY)", competitors: "Danny DeBois" },
  { year: 2014, event: LD, place: "Finalist", school: "University School (FL)", competitors: "David Branse" },
  { year: 2014, event: PF, place: "Champion", school: "Durham Academy (NC)", competitors: "Will Ruff & Justin Katz" },
  // 2015
  { year: 2015, event: LD, place: "Champion", school: "University School (FL)", competitors: "David Branse" },
  { year: 2015, event: LD, place: "Finalist", school: "Cypress Bay High School (FL)", competitors: "Jake Steirn" },
  { year: 2015, event: PF, place: "Champion", school: "Bethesda-Chevy Chase High School (MD)", competitors: "Sam Arnesen & Will Arnesen" },
  { year: 2015, event: PF, place: "Finalist", school: "The Dalton School (NY)", competitors: "Dalton GF", partialNames: true },
  // 2016
  { year: 2016, event: LD, place: "Champion", school: "Valley High School (IA)", competitors: "Danielle Reyes" },
  { year: 2016, event: LD, place: "Finalist", school: "Cambridge Rindge and Latin School (MA)", competitors: "Oliver Sussman" },
  // 2017
  { year: 2017, event: LD, place: "Co-champion", school: "Oakwood High School (OH)", competitors: "Jack Wareham" },
  { year: 2017, event: LD, place: "Co-champion", school: "Hunter College High School (NY)", competitors: "Nina Potischman" },
  { year: 2017, event: LD, place: "Top speaker", school: "American Heritage Plantation (FL)", competitors: "David Min" },
  { year: 2017, event: PF, place: "Champion", school: "Millburn High School (NJ)", competitors: "James Chen & David Yaffe" },
  { year: 2017, event: PF, place: "Finalist", school: "Ardrey Kell High School (NC)", competitors: "Michael Xing & Callan Hazeldine" },
  { year: 2017, event: PF, place: "Top speaker", school: "Oakwood High School (OH)", competitors: "Ella Fanger" },
  // 2018
  { year: 2018, event: LD, place: "Co-champion", school: "St. Andrew's Episcopal School (TX)", competitors: "Ishan Bhatt" },
  { year: 2018, event: LD, place: "Co-champion", school: "Success Academy (NY)", competitors: "Sekou Cisse" },
  { year: 2018, event: LD, place: "Top speaker", school: "Success Academy (NY)", competitors: "Sekou Cisse" },
  { year: 2018, event: PF, place: "Champion", school: "Plano West Senior High School (TX)", competitors: "Jerry Yang & Ranie Lin" },
  { year: 2018, event: PF, place: "Finalist", school: "Stuyvesant High School (NY)", competitors: "Abie Rohrig & Daniel Ju" },
  { year: 2018, event: PF, place: "Top speaker", school: "Walt Whitman High School (MD)", competitors: "Rabhya Mehrotra" },
  // 2019
  { year: 2019, event: LD, place: "Champion", school: "Cambridge Rindge and Latin School (MA)", competitors: "Andrew Garber" },
  { year: 2019, event: LD, place: "Finalist", school: "St. Andrew's Episcopal School (TX)", competitors: "Ishan Bhatt" },
  { year: 2019, event: LD, place: "Top speaker", school: "Valley High School (IA)", competitors: "Animesh Joshi" },
  { year: 2019, event: PF, place: "Champion", school: "Poly Prep Country Day School (NY)", competitors: "Daniel Fernandez & Noah Kaye" },
  { year: 2019, event: PF, place: "Finalist", school: "Bronx High School of Science (NY)", competitors: "Benjamin Oestericher & Elias Silver" },
  { year: 2019, event: PF, place: "Top speaker", school: "Nova High School (FL)", competitors: "Emma Smith" },
  // 2020
  { year: 2020, event: LD, place: "Champion", school: "Success Academy Manhattan (NY)", competitors: "Louree Robinson" },
  { year: 2020, event: LD, place: "Finalist", school: "Montgomery Blair High School (MD)", competitors: "Peter Zhang" },
  { year: 2020, event: PF, place: "Champion", school: "Plano West Senior High School (TX)", competitors: "Alyssa Nie & AJ Yi" },
  { year: 2020, event: PF, place: "Finalist", school: "Thomas S. Wootton High School (MD)", competitors: "Carter Tegen & Kevin Zeng" },
  // 2021
  { year: 2021, event: LD, place: "Champion", school: "Harrison High School (NY)", competitors: "Ali Ahmad" },
  { year: 2021, event: LD, place: "Finalist", school: "Strake Jesuit College Preparatory (TX)", competitors: "Ben Erdmann" },
  { year: 2021, event: LD, place: "Top speaker", school: "Strake Jesuit College Preparatory (TX)", competitors: "Zion Dixon" },
  { year: 2021, event: PF, place: "Champion", school: "Bethesda-Chevy Chase High School (MD)", competitors: "Eli Glickman & Roy Tiefer" },
  { year: 2021, event: PF, place: "Finalist", school: "Hamilton High School", competitors: "Raj Chopra & Arjun Singh" },
  // 2022
  { year: 2022, event: LD, place: "Champion", school: "Strake Jesuit College Preparatory (TX)", competitors: "Zion Dixon" },
  { year: 2022, event: LD, place: "Finalist", school: "Lake Highland Preparatory School (FL)", competitors: "Ayman Badawy" },
  { year: 2022, event: LD, place: "Top speaker", school: "Strake Jesuit College Preparatory (TX)", competitors: "Zion Dixon" },
  { year: 2022, event: PF, place: "Champion", school: "Richard Montgomery High School (MD)", competitors: "Carina Guo & Johnathan Sun" },
  { year: 2022, event: PF, place: "Finalist", school: "Newton South High School (MA)", competitors: "Kaveri Krishnamoorthy & Taban Malihi" },
  // 2023
  { year: 2023, event: LD, place: "Champion", school: "American Heritage Broward (FL)", competitors: "Spencer Swickle" },
  { year: 2023, event: LD, place: "Finalist", school: "Strake Jesuit College Preparatory (TX)", competitors: "Karan Shah" },
  { year: 2023, event: PF, place: "Champion", school: "Bergen County Academies (NJ)", competitors: "Cailyn Min & Christine Seo" },
  { year: 2023, event: PF, place: "Finalist", school: "Poly Prep Country Day School (NY)", competitors: "Jonah Sah & George Tiesi" },
  // 2024
  { year: 2024, event: LD, place: "Champion", school: "Prospect High School (CA)", competitors: "Sophia Tian" },
  { year: 2024, event: LD, place: "Finalist", school: "Lake Highland Preparatory School (FL)", competitors: "Harris Layson" },
  { year: 2024, event: LD, place: "Top speaker", school: "Scripps Ranch High School (CA)", competitors: "Agastya Sridharan" },
  { year: 2024, event: PF, place: "Champion", school: "Delbarton School (NJ)", competitors: "Ezekiel Ehrenberg & Alex Calder" },
  { year: 2024, event: PF, place: "Finalist", school: "Julia R. Masterman Secondary School (PA)", competitors: "Josh Cohen & Henry Anastasi" },
  { year: 2024, event: PF, place: "Top speaker", school: "Ridge High School (NJ)", competitors: "Pranav Mahesh" },
  // 2025
  { year: 2025, event: PF, place: "Champion", school: "Plano West Senior High School (TX)", competitors: "Aayush Appan & Yang Bai" },
  { year: 2025, event: PF, place: "Finalist", school: "Lincoln-Sudbury Regional High School (MA)", competitors: "Tesu Ham & Farhan Khan" },
]

/** A close-out or sole champion counts as a Harvard title. */
export function isHarvardTitle(result: Pick<HarvardResult, "place">): boolean {
  return result.place === "Champion" || result.place === "Co-champion"
}

/** Every Harvard result of one school, by {@link tocSchoolKey} and {@link matchTocSchool}. */
export function findHarvardSchoolResults(
  school: string,
  results: readonly HarvardResult[] = HARVARD_RESULTS,
): HarvardResult[] {
  const bySchool = new Map<string, { school: string; results: HarvardResult[] }>()
  for (const result of results) {
    const key = tocSchoolKey(result.school)
    const entry = bySchool.get(key) ?? { school: result.school, results: [] }
    entry.results.push(result)
    bySchool.set(key, entry)
  }
  return matchTocSchool(school, [...bySchool.values()])?.results ?? []
}
