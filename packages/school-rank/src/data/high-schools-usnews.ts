/**
 * @fileoverview U.S. News & World Report 2026-2027 Best High Schools,
 * national ranks, released 2026-08-18 (data from the 2023-24 school year).
 *
 * U.S. News ranks only public high schools (charter and magnet schools
 * included), so no private school has a U.S. News rank. The national top
 * 100 is complete here. Beyond 100, only ranks published in regional news
 * articles are bundled:
 *
 * - Ranks 1-100: [HighSchoolTrends](https://highschooltrends.org/rankings)
 *   compilation of the 2026-2027 U.S. News national list (read from U.S. News
 *   state lists, Aug 2026); top 10 match the U.S. News PR Newswire release.
 * - Ranks 187 and 201 (New York): FOX 5 New York, 2026-08-18.
 *
 * Every other public school's U.S. News rank is a gap. Each school also
 * carries its Niche rank (see `high-schools.ts`), which covers the top 1,000
 * public and 800 private schools.
 * @module data/high-schools-usnews
 */

/** Where the high school U.S. News ranks come from. */
export const HIGH_SCHOOL_RANK_SOURCE = {
  list: "U.S. News 2026-2027 Best High Schools",
  edition: "2026-2027",
  published: "2026-08-18",
  url: "https://www.usnews.com/education/best-high-schools/national-rankings",
  via: [
    "https://highschooltrends.org/rankings",
    "https://www.prnewswire.com/news-releases/us-news-reveals-2026-2027-best-high-schools-rankings-302853368.html",
    "https://www.fox5ny.com/news/best-public-high-schools-ny-nj-2026-us-news",
  ],
} as const

/**
 * `[national rank, name, city, state, name on the Niche list]`. City is
 * `null` where no source states it. The last column is set only when the
 * Niche list spells the school differently enough that name matching misses.
 */
export type UsNewsHighSchoolRow = readonly [
  rank: number,
  name: string,
  city: string | null,
  state: string,
  nicheName?: string,
]

/** Every sourced national rank, best first. Ranks 1-100 are complete. */
export const US_NEWS_HIGH_SCHOOL_ROWS: readonly UsNewsHighSchoolRow[] = [
  [1, "Central Magnet School", "Murfreesboro", "TN"],
  [2, "Signature School", "Evansville", "IN"],
  [3, "Julia R. Masterman Secondary School", "Philadelphia", "PA", "Julia R. Masterman Laboratory and Demonstration School"],
  [4, "Davidson Academy", "Reno", "NV", "The Davidson Academy"],
  [5, "School Without Walls High School", "Washington", "DC"],
  [6, "Thomas Jefferson High School for Science and Technology", "Alexandria", "VA", "Thomas Jefferson High School for Science & Technology"],
  [7, "Gwinnett School of Mathematics, Science and Technology", "Lawrenceville", "GA", "Gwinnett School of Mathematics Science & Technology"],
  [8, "The School for the Talented and Gifted (TAG)", "Dallas", "TX", "School for the Talented & Gifted"],
  [9, "Nikola Tesla Stem High School", "Redmond", "WA", "Tesla STEM High School"],
  [10, "Science Academy Stem Magnet", "North Hollywood", "CA"],
  [11, "Whitney High School", "Cerritos", "CA"],
  [12, "International Academy", "Bloomfield Hills", "MI"],
  [13, "Pine View School", "Osprey", "FL"],
  [14, "Aiken Scholars Academy", "Aiken", "SC"],
  [15, "BASIS Oro Valley", "Oro Valley", "AZ"],
  [16, "BASIS Goodyear", "Goodyear", "AZ"],
  [17, "Oxford Academy", "Cypress", "CA"],
  [18, "Hcs Scholars Academy High", "Conway", "SC", "Hcs Scholars Academy High School"],
  [19, "Downingtown STEM Academy", "Downingtown", "PA"],
  [20, "Haas Hall Bentonville", "Bentonville", "AR", "Haas Hall Academy Bentonville"],
  [21, "International Academy of Macomb", "Clinton Twp", "MI"],
  [22, "Metro Academic and Classical High School", "St Louis", "MO", "Metro High School"],
  [23, "Academic Magnet High School", "North Charleston", "SC"],
  [24, "Dr. Richard A. Vladovic Harbor Teacher Preparation Academy", "Wilmington", "CA", "Harbor Teacher Preparation Academy"],
  [25, "Carnegie Vanguard High School", "Houston", "TX"],
  [26, "The Early College at Guilford", "Greensboro", "NC"],
  [27, "Merrol Hyde Magnet School", "Hendersonville", "TN"],
  [28, "High Technology High School", "Lincroft", "NJ"],
  [29, "BASIS Prescott", "Prescott", "AZ"],
  [30, "Northside College Preparatory High School", "Chicago", "IL"],
  [31, "Marine Academy of Science and Technology (MAST@FIU)", "North Miami", "FL"],
  [32, "Hume Fogg Magnet High School", "Nashville", "TN", "Hume-Fogg High School"],
  [33, "Mansfield Frontier High School", "Mansfield", "TX"],
  [34, "Open High School", "Richmond", "VA"],
  [35, "Neocity Academy", "Kissimmee", "FL", "NeoCity Academy"],
  [36, "School Of Science And Engineering", "Dallas", "TX"],
  [37, "Dr. T.J. Owens Gilroy Early College Academy", "Gilroy", "CA", "Dr. TJ Owens Gilroy Early College Academy"],
  [38, "BASIS Chandler", "Chandler", "AZ"],
  [39, "Archimedean Upper Conservatory Charter School", "Miami", "FL", "Archimedean Upper Conservatory (AUC)"],
  [40, "Edison Academy Magnet School", "Edison", "NJ"],
  [41, "International School", "Bellevue", "WA"],
  [42, "BASIS Mesa", "Mesa", "AZ"],
  [43, "Liberal Arts and Science Academy (LASA)", "Austin", "TX", "Liberal Arts & Science Academy"],
  [44, "Boston Latin School", "Boston", "MA"],
  [45, "Irma Lerma Rangel Young Women's Leadership School", "Dallas", "TX"],
  [46, "Eastern Technical High School", "Baltimore", "MD"],
  [47, "West Shore Junior/Senior High School", "Melbourne", "FL"],
  [48, "STEM Early College at N.C. A&T", "Greensboro", "NC"],
  [49, "Judge Barefoot Sanders Law Magnet", "Dallas", "TX", "Judge Barefoot Sanders Law Magnet School"],
  [50, "University High School (Tucson)", "Tucson", "AZ", "University High School"],
  [51, "BASIS Scottsdale", "Scottsdale", "AZ"],
  [52, "BASIS Flagstaff", "Flagstaff", "AZ"],
  [53, "Benjamin Franklin High School", "New Orleans", "LA"],
  [54, "Payton College Preparatory High School", "Chicago", "IL"],
  [55, "Jose Marti Mast 6-12 Academy", "Hialeah", "FL", "Jose Marti MAST 6-12 Academy"],
  [56, "Charter School of Wilmington", "Wilmington", "DE"],
  [57, "BASIS San Antonio- Shavano Campus", "San Antonio", "TX", "BASIS San Antonio Shavano"],
  [58, "BASIS Tucson North", "Tucson", "AZ"],
  [59, "Union County Magnet High School", "Scotch Plains", "NJ"],
  [60, "City High Middle School", "Grand Rapids", "MI"],
  [61, "BASIS Ahwatukee", "Phoenix", "AZ"],
  [62, "BASIS Peoria", "Peoria", "AZ"],
  [63, "Stanton College Preparatory School", "Jacksonville", "FL", "Stanton College Preparatory"],
  [64, "University High School (Fresno)", "Fresno", "CA", "University High School"],
  [65, "Dupont Manual High School", "Louisville", "KY", "DuPont Manual High School"],
  [66, "Haynes Academy School for Advanced Studies", "Metairie", "LA"],
  [67, "Coeur d'Alene Charter Academy School", "Coeur d'Alene", "ID"],
  [68, "Albuquerque Institute of Math and Science", "Albuquerque", "NM"],
  [69, "California Academy of Mathematics and Science", "Carson", "CA"],
  [70, "Columbus High School", "Columbus", "GA"],
  [71, "Haas Hall Academy at the Lane", "Rogers", "AR", "Haas Hall Academy at the Lane (Rogers)"],
  [72, "Biotechnology High School", "Freehold", "NJ"],
  [73, "Brooklyn Latin School", "Brooklyn", "NY"],
  [74, "BASIS Phoenix", "Phoenix", "AZ"],
  [75, "Woodbridge Academy Magnet School", "Woodbridge", "NJ"],
  [76, "Walnut Hills High School", "Cincinnati", "OH"],
  [77, "International School of Beaverton", "Beaverton", "OR"],
  [78, "Bergen County Academies", "Hackensack", "NJ"],
  [79, "Gilbert Classical Academy High School", "Gilbert", "AZ"],
  [80, "Lane Technical High School", "Chicago", "IL", "Lane Tech College Prep High School"],
  [81, "Suncoast Community High School", "Riviera Beach", "FL"],
  [82, "Pacific Collegiate Charter", "Santa Cruz", "CA", "Pacific Collegiate Charter School"],
  [83, "Academy for Information Technology", "Scotch Plains", "NJ"],
  [84, "Bergen County Technical High School - Teterboro", "Teterboro", "NJ"],
  [85, "Martin Luther King Jr. Magnet School", "Nashville", "TN", "Martin Luther King Jr. Magnet High School"],
  [86, "I Preparatory Academy", "Miami", "FL"],
  [87, "Terra Environmental Research Institute", "Miami", "FL"],
  [88, "Illinois Mathematics and Science Academy", "Aurora", "IL"],
  [89, "Onslow Early College", "Jacksonville", "NC", "Onslow Early College High School"],
  [90, "Collegiate School Of Medicine and Bioscience", "St. Louis", "MO"],
  [91, "DeBakey High School for Health Professions", "Houston", "TX", "Debakey H.S. for Health Prof"],
  [92, "Lynbrook High School", "San Jose", "CA"],
  [93, "Millennium 6-12 Collegiate Academy", "Tamarac", "FL"],
  [94, "Edgewood Jr/Sr High School", "Merritt Island", "FL", "Edgewood Junior/Senior High School"],
  [95, "Patrick F. Taylor Science and Technology Academy", "Avondale", "LA"],
  [96, "Design and Architecture Senior High School", "Miami", "FL"],
  [97, "Richards School for Young Women Leaders", "Austin", "TX"],
  [98, "Mission San Jose High School", "Fremont", "CA"],
  [99, "Jones College Prep High School", "Chicago", "IL"],
  [100, "Young Women's Leadership Academy", "San Antonio", "TX"],
  [187, "City Honors School", "Buffalo", "NY", "P.S. 195 - City Honors School"],
  [201, "Baccalaureate School for Global Education", null, "NY"],
]
