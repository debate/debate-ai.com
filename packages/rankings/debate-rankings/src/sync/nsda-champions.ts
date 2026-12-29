/**
 * @fileoverview NSDA National Tournament (National Speech & Debate
 * Association, formerly NFL) high school champions in Policy
 * (cross-examination), Lincoln-Douglas and Public Forum. School pages count
 * an NSDA title as a championship alongside the TOC, NDCA, Barkley Forum,
 * Cal Invitational, Harvard National and Glenbrooks.
 *
 * Policy is complete from 1931 through 2026, with no champions listed for
 * 1942–1949 ({@link NSDA_NO_CHAMPION_YEARS}). Early Policy teams had 2, 3 or
 * 4 debaters (1931–1941); 1950 onward is a pair, with shared titles in 2005,
 * 2019 and 2024 recorded as co-champions. Lincoln-Douglas is complete from
 * 1980 (the first NSDA LD nationals) and Public Forum from 2003. The NSDA
 * Nationals History page abbreviates some lists; every LD year 1980–2026 and
 * every PF year 2003–2026 is on that page and is recorded here.
 *
 * Sources: Artemis's compilation of
 * {@link NSDA_SOURCE_URL} for Policy and the recent PF/LD years, and the
 * same NSDA history page for the PF and LD years that page had left off the
 * abbreviated tables (PF 2003–2011 and 2015–2018; LD 1980–2011 and
 * 2016–2020). `year` is the calendar year the tournament was held (June, so
 * the season's ending year). School names use the TOC record's canonical
 * spelling where it has the school, so school pages match them the same way;
 * a school with no alias keeps the NSDA spelling.
 * @module sync/nsda-champions
 */

import { matchTocSchool, tocSchoolKey, tocSchoolState } from "./toc-champions"

/** NSDA Nationals History, the official champions lists. */
export const NSDA_SOURCE_URL = "https://www.speechanddebate.org/nationals-history/"

/** Policy years the NSDA history lists no champion. */
export const NSDA_NO_CHAMPION_YEARS: readonly number[] = [1942, 1943, 1944, 1945, 1946, 1947, 1948, 1949]

/** Years with NSDA debate champions on record. */
export const NSDA_YEARS: readonly number[] = [1931, 1932, 1933, 1934, 1935, 1936, 1937, 1938, 1939, 1940, 1941, 1950, 1951, 1952, 1953, 1954, 1955, 1956, 1957, 1958, 1959, 1960, 1961, 1962, 1963, 1964, 1965, 1966, 1967, 1968, 1969, 1970, 1971, 1972, 1973, 1974, 1975, 1976, 1977, 1978, 1979, 1980, 1981, 1982, 1983, 1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]

export interface NsdaResult {
  /** The calendar year the tournament was held (June, so the season's ending year). */
  year: number
  event: "Policy" | "Lincoln-Douglas" | "Public Forum"
  /** A shared title is `"Co-champion"`. */
  place: "Champion" | "Co-champion"
  school: string
  competitors: string
}

/** NSDA National Tournament debate champions, oldest first. */
export const NSDA_RESULTS: NsdaResult[] = [
  { year: 1931, event: "Policy", place: "Champion", school: "Miami (OK)", competitors: "John Williams & Clay DeFord & James I. Tuthill & Jack Yancey" },
  { year: 1932, event: "Policy", place: "Champion", school: "Omaha-North (NE)", competitors: "George Palmer & Esther Howe & Ernest Priesman" },
  { year: 1933, event: "Policy", place: "Champion", school: "Altus (OK)", competitors: "Roy Henry & Marjorie Henry & W.C. Dobbs" },
  { year: 1934, event: "Policy", place: "Champion", school: "Oklahoma City-Central (OK)", competitors: "Alice Sutton & Jack Durland" },
  { year: 1935, event: "Policy", place: "Champion", school: "Sioux Falls (SD)", competitors: "Carl Lundquist & Herbert Shapiro" },
  { year: 1936, event: "Policy", place: "Champion", school: "Du Quoin (IL)", competitors: "James Harper & Dwight Croessmann & Dick Dunn & Ruth Weltge" },
  { year: 1937, event: "Policy", place: "Champion", school: "Oklahoma City-Classen (OK)", competitors: "Warren White & Ned Nedved & George Brown" },
  { year: 1938, event: "Policy", place: "Champion", school: "Elgin (IL)", competitors: "Doris Ollman & John Amott" },
  { year: 1939, event: "Policy", place: "Champion", school: "Oklahoma City-Classen (OK)", competitors: "W.J. Holloway & Marjory Rosen & Eugene Edwards" },
  { year: 1940, event: "Policy", place: "Champion", school: "Bristow (OK)", competitors: "Robert Alcorn & Robert Loeffler & Cyclone Covey" },
  { year: 1941, event: "Policy", place: "Champion", school: "Oklahoma City-Classen (OK)", competitors: "W.J. Holloway & Eugene Edwards & Bruce Scott & Bill Crowe" },
  { year: 1950, event: "Policy", place: "Champion", school: "Dallas-Adamson (TX)", competitors: "Lester Robbins & James Slatton" },
  { year: 1951, event: "Policy", place: "Champion", school: "Oklahoma City-Classen (OK)", competitors: "Rosemary Skinner & Arnold Fagin" },
  { year: 1952, event: "Policy", place: "Champion", school: "Shreveport-Byrd (LA)", competitors: "John Bahcall & Max Nathan" },
  { year: 1953, event: "Policy", place: "Champion", school: "Pueblo-Centennial (CO)", competitors: "Ronald Werner & Vernon Porter" },
  { year: 1954, event: "Policy", place: "Champion", school: "Miami Beach (FL)", competitors: "Richard Masington & Joseph Schwartz" },
  { year: 1955, event: "Policy", place: "Champion", school: "Miami Senior (FL)", competitors: "Fred Berger & Harold Klapper" },
  { year: 1956, event: "Policy", place: "Champion", school: "Seminole (OK)", competitors: "Robert Mitchell & Bill Marty" },
  { year: 1957, event: "Policy", place: "Champion", school: "Louisville (OH)", competitors: "Nancy Myers & David Reisdorf" },
  { year: 1958, event: "Policy", place: "Champion", school: "Seminole (OK)", competitors: "John Spiker & Jim Johns" },
  { year: 1959, event: "Policy", place: "Champion", school: "Seminole (OK)", competitors: "Steve Wanner & Wayne Grisso" },
  { year: 1960, event: "Policy", place: "Champion", school: "Aurora-West (IL)", competitors: "Graham Evans & Scott Whitlock" },
  { year: 1961, event: "Policy", place: "Champion", school: "Springfield-Central (MO)", competitors: "Kent Keller & Keith Kunzler" },
  { year: 1962, event: "Policy", place: "Champion", school: "Gonzaga Prep (WA)", competitors: "Albert Appleton & Joseph Verovsek" },
  { year: 1963, event: "Policy", place: "Champion", school: "Omaha-Benson (NE)", competitors: "Susan Turner & Robert Chandler" },
  { year: 1964, event: "Policy", place: "Champion", school: "Regis High School (NY)", competitors: "Robert Walter & Thomas Kelly" },
  { year: 1965, event: "Policy", place: "Champion", school: "Aquinas Institute (NY)", competitors: "James Hendrick & Thomas Farrell" },
  { year: 1966, event: "Policy", place: "Champion", school: "Edmond (OK)", competitors: "Richard Bernard & Brad Rice" },
  { year: 1967, event: "Policy", place: "Champion", school: "Columbia-Dreher (SC)", competitors: "Dick Fritz & Lyndon Smith" },
  { year: 1968, event: "Policy", place: "Champion", school: "Houston-Bellaire (TX)", competitors: "Lane Heard & Don Peters" },
  { year: 1969, event: "Policy", place: "Champion", school: "Los Angeles-Marshall (CA)", competitors: "Geoff Goodman & Brad Seligman" },
  { year: 1970, event: "Policy", place: "Champion", school: "New Trier-East (IL)", competitors: "John Kilner & Robert Biederman" },
  { year: 1971, event: "Policy", place: "Champion", school: "Toledo-Whitmer (OH)", competitors: "David Poneman & Paul Turner" },
  { year: 1972, event: "Policy", place: "Champion", school: "Toledo-Whitmer (OH)", competitors: "William Groves & Jeffrey Lewis" },
  { year: 1973, event: "Policy", place: "Champion", school: "Los Angeles-Loyola (CA)", competitors: "Bill DeKay & Vince Uzkuraitis" },
  { year: 1974, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Jon Ginsburg & Louis Kaplow" },
  { year: 1975, event: "Policy", place: "Champion", school: "Henry Sibley High School (MN)", competitors: "Helen Fisk & Dwight Rabuse" },
  { year: 1976, event: "Policy", place: "Champion", school: "Pennsbury High School (PA)", competitors: "Steven Meagher & James Poterba" },
  { year: 1977, event: "Policy", place: "Champion", school: "Princeton High School (OH)", competitors: "Steve Mancuso & Scott Fletcher" },
  { year: 1978, event: "Policy", place: "Champion", school: "New Orleans Jesuit High School (LA)", competitors: "Moises Arriaga & Brett Giroir" },
  { year: 1979, event: "Policy", place: "Champion", school: "Houston-Bellaire (TX)", competitors: "Amir Halevy & Ralph Shain" },
  { year: 1980, event: "Lincoln-Douglas", place: "Champion", school: "Omaha Marion High School (NE)", competitors: "Mary Ambrose" },
  { year: 1980, event: "Policy", place: "Champion", school: "LaSalle College High School (PA)", competitors: "Paul Kollmer & John Schmitt" },
  { year: 1981, event: "Lincoln-Douglas", place: "Champion", school: "San Antonio-Churchill (TX)", competitors: "Oscar Cantu" },
  { year: 1981, event: "Policy", place: "Champion", school: "Glenbrook South (IL)", competitors: "Jeffrey Wortman & Mark Koulogeorge" },
  { year: 1982, event: "Lincoln-Douglas", place: "Champion", school: "Marlborough School (CA)", competitors: "Melissa Obegi" },
  { year: 1982, event: "Policy", place: "Champion", school: "Cathedral Preparatory, Erie (PA)", competitors: "Jeffrey Abate & John Bu" },
  { year: 1983, event: "Lincoln-Douglas", place: "Champion", school: "Tulsa-Washington High School (OK)", competitors: "James Kincaid Jr." },
  { year: 1983, event: "Policy", place: "Champion", school: "St. Francis High School (MN)", competitors: "Andrew Charrier & Stephan Florman" },
  { year: 1984, event: "Lincoln-Douglas", place: "Champion", school: "Bronx High School of Science (NY)", competitors: "David Yalof" },
  { year: 1984, event: "Policy", place: "Champion", school: "Huron High School (SD)", competitors: "Mike Cole & Steve O'Brien" },
  { year: 1985, event: "Lincoln-Douglas", place: "Champion", school: "Regis High School (NY)", competitors: "Patrick Bannon" },
  { year: 1985, event: "Policy", place: "Champion", school: "High Point-Andrews High School (NC)", competitors: "Jeff Grizzel & David Bearce" },
  { year: 1986, event: "Lincoln-Douglas", place: "Champion", school: "St. Michael's High School (NM)", competitors: "John Wertheim" },
  { year: 1986, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Brian Kramer & Robert Unikel" },
  { year: 1987, event: "Lincoln-Douglas", place: "Champion", school: "West Charlotte High School (NC)", competitors: "Bailey Irwin" },
  { year: 1987, event: "Policy", place: "Champion", school: "Manchester", competitors: "Sarah S. Gannett & Zachary H. Leber" },
  { year: 1988, event: "Lincoln-Douglas", place: "Champion", school: "Homewood High School", competitors: "Anoop Mishra" },
  { year: 1988, event: "Policy", place: "Champion", school: "The Westminster Schools (GA)", competitors: "David Ball & David Massey" },
  { year: 1989, event: "Lincoln-Douglas", place: "Champion", school: "Battle Ground Academy (TN)", competitors: "Bob Berry" },
  { year: 1989, event: "Policy", place: "Champion", school: "San Antonio-Lee High School (TX)", competitors: "Noah Levine & Don Gibbons" },
  { year: 1990, event: "Lincoln-Douglas", place: "Champion", school: "Newman Smith High School (TX)", competitors: "Shalini Ramanathan" },
  { year: 1990, event: "Policy", place: "Champion", school: "St. Mark's School of Texas (TX)", competitors: "Craig Ackerman & Steven Sklaver" },
  { year: 1991, event: "Lincoln-Douglas", place: "Champion", school: "Chesterton High School (IN)", competitors: "Thomas Marlowe" },
  { year: 1991, event: "Policy", place: "Champion", school: "The Westminster Schools (GA)", competitors: "Charles Henn & Bill Fullilove" },
  { year: 1992, event: "Lincoln-Douglas", place: "Champion", school: "Providence High School (NC)", competitors: "Jay Steed" },
  { year: 1992, event: "Policy", place: "Champion", school: "Vestavia Hills High School (AL)", competitors: "David Reymann & Jonathon Reymann" },
  { year: 1993, event: "Lincoln-Douglas", place: "Champion", school: "San Angelo Central High School (TX)", competitors: "Matthew Whitley" },
  { year: 1993, event: "Policy", place: "Champion", school: "The Kinkaid School (TX)", competitors: "Chad Sachs & Aleem Mawji" },
  { year: 1994, event: "Lincoln-Douglas", place: "Champion", school: "Vestavia Hills High School (AL)", competitors: "Claire Carman" },
  { year: 1994, event: "Policy", place: "Champion", school: "Centerville (OH)", competitors: "Brian Ralston & Rosylyn Rhee" },
  { year: 1995, event: "Lincoln-Douglas", place: "Champion", school: "Newman School (LA)", competitors: "Justin Osofsky" },
  { year: 1995, event: "Policy", place: "Champion", school: "Niles West (IL)", competitors: "Kristin Langwell & Rachel Gressel" },
  { year: 1996, event: "Lincoln-Douglas", place: "Champion", school: "Benilde-St. Margaret's High School (MN)", competitors: "Dan Vukelich" },
  { year: 1996, event: "Policy", place: "Champion", school: "Greenhill School (TX)", competitors: "Dustin Marshall & Lindsay Harrison" },
  { year: 1997, event: "Lincoln-Douglas", place: "Champion", school: "Greenhill School (TX)", competitors: "Marc Wallenstein" },
  { year: 1997, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Ari Meltzer & Andrew Silverman" },
  { year: 1998, event: "Lincoln-Douglas", place: "Champion", school: "Vestavia Hills High School (AL)", competitors: "Allison Pickett" },
  { year: 1998, event: "Policy", place: "Champion", school: "Greenhill School (TX)", competitors: "Andrew Bradt & Caitlin Talmadge" },
  { year: 1999, event: "Lincoln-Douglas", place: "Champion", school: "Des Moines Roosevelt High School (IA)", competitors: "Stephen Davis" },
  { year: 1999, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Shawn Powers & Dan Shalmon" },
  { year: 2000, event: "Lincoln-Douglas", place: "Champion", school: "Monte Vista High School, Danville (CA)", competitors: "Adam Preiss" },
  { year: 2000, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Michael Klinger & Kevin Mazur" },
  { year: 2001, event: "Lincoln-Douglas", place: "Champion", school: "Eagan High School (MN)", competitors: "Maya Babu" },
  { year: 2001, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Stacey Nathan & Michael Klinger" },
  { year: 2002, event: "Lincoln-Douglas", place: "Champion", school: "El Cerrito High School (CA)", competitors: "Oscar Shine" },
  { year: 2002, event: "Policy", place: "Champion", school: "St. Mark's School of Texas (TX)", competitors: "Josh Branson & Michael Martin" },
  { year: 2003, event: "Lincoln-Douglas", place: "Champion", school: "Mountain View High School (AZ)", competitors: "Adam Chilton" },
  { year: 2003, event: "Policy", place: "Champion", school: "The Blake School (MN)", competitors: "Joshua Garen & Ben Meiches" },
  { year: 2003, event: "Public Forum", place: "Champion", school: "Willamette High School (OR)", competitors: "Francis Hatch & Meredith Price" },
  { year: 2004, event: "Lincoln-Douglas", place: "Champion", school: "Edina High School (MN)", competitors: "Jed W. Glickstein" },
  { year: 2004, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Matt Nadel & Adam Stern" },
  { year: 2004, event: "Public Forum", place: "Champion", school: "Springfield Parkview High School (MO)", competitors: "Emma Bentley & Patrick Carver" },
  { year: 2005, event: "Lincoln-Douglas", place: "Champion", school: "Celebration School (FL)", competitors: "Tara Tedrow" },
  { year: 2005, event: "Policy", place: "Co-champion", school: "Montgomery Bell Academy (TN)", competitors: "Alex Lamballe & Tripp Rebrovick" },
  { year: 2005, event: "Policy", place: "Co-champion", school: "Montgomery Bell Academy (TN)", competitors: "Matt Bodnar & Kevin Wieck" },
  { year: 2005, event: "Public Forum", place: "Champion", school: "Neosho High School (MO)", competitors: "James Colston & Audrey Covey" },
  { year: 2006, event: "Lincoln-Douglas", place: "Champion", school: "Dulles High School (TX)", competitors: "Douglas Jeffers" },
  { year: 2006, event: "Policy", place: "Champion", school: "Bellarmine College Preparatory (CA)", competitors: "Matt Grimes & Dylan Groves" },
  { year: 2006, event: "Public Forum", place: "Champion", school: "Bishop Heelan High School (IA)", competitors: "Michelle Schmit & Valerie Hobbs" },
  { year: 2007, event: "Lincoln-Douglas", place: "Champion", school: "Hockaday School (TX)", competitors: "Taarini Vohra" },
  { year: 2007, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Matt Fisher & Stephanie Spies" },
  { year: 2007, event: "Public Forum", place: "Champion", school: "Ransom Everglades Upper School (FL)", competitors: "Amanda Scherker & Emily Scherker" },
  { year: 2008, event: "Lincoln-Douglas", place: "Champion", school: "Strake Jesuit College Preparatory (TX)", competitors: "Todd Liipfert" },
  { year: 2008, event: "Policy", place: "Champion", school: "Colleyville Heritage High School (TX)", competitors: "Evan Defilippis & James Hamraie" },
  { year: 2008, event: "Public Forum", place: "Champion", school: "Pinecrest High School (NC)", competitors: "Caleb Frye & Meredith Potter" },
  { year: 2009, event: "Lincoln-Douglas", place: "Champion", school: "Hockaday School (TX)", competitors: "Shivani Vohra" },
  { year: 2009, event: "Policy", place: "Champion", school: "Damien High School (CA)", competitors: "Sean Hernandez & Reid Ehrlich-Quinn" },
  { year: 2009, event: "Public Forum", place: "Champion", school: "Durham Academy (NC)", competitors: "Josh Zoffer & Robert Kindman" },
  { year: 2010, event: "Lincoln-Douglas", place: "Champion", school: "Harvard-Westlake School (CA)", competitors: "Benjamin Sprung-Keyser" },
  { year: 2010, event: "Policy", place: "Champion", school: "Whitney M. Young Magnet High School (IL)", competitors: "Misael Gonzalez & Kevin Hirn" },
  { year: 2010, event: "Public Forum", place: "Champion", school: "University School (OH)", competitors: "Michael P. DiMino & Bardia R. Rahmani" },
  { year: 2011, event: "Lincoln-Douglas", place: "Champion", school: "Northland Christian (TX)", competitors: "Josh Roberts" },
  { year: 2011, event: "Policy", place: "Champion", school: "George Washington High School (CO)", competitors: "Sam Clark & Miles Owens" },
  { year: 2011, event: "Public Forum", place: "Champion", school: "Delbarton (NJ)", competitors: "James Weldon & Zachary Posess" },
  { year: 2012, event: "Lincoln-Douglas", place: "Champion", school: "Monte Vista High School, Danville (CA)", competitors: "Gabe Bronshteyn" },
  { year: 2012, event: "Policy", place: "Champion", school: "Iowa City West High School (IA)", competitors: "Liam Hancock & Jeffrey Ding" },
  { year: 2012, event: "Public Forum", place: "Champion", school: "The Harker School (CA)", competitors: "Anuj Sharma & Aneesh Chona" },
  { year: 2013, event: "Lincoln-Douglas", place: "Champion", school: "Leland High School (CA)", competitors: "Laith Shakir" },
  { year: 2013, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Nathaniel Sawyer & Natalie Knez" },
  { year: 2013, event: "Public Forum", place: "Champion", school: "Lake Highland Preparatory School (FL)", competitors: "Aishu Bharathidasan & Grant Sinnott" },
  { year: 2014, event: "Lincoln-Douglas", place: "Champion", school: "Bartlesville High School (OK)", competitors: "Lawrence Zhou" },
  { year: 2014, event: "Policy", place: "Champion", school: "Glenbrook South (IL)", competitors: "Christopher W. Callahan & Brent E. Mitchell" },
  { year: 2014, event: "Public Forum", place: "Champion", school: "Hawken School (OH)", competitors: "Tim Perevozchikov & Ron Lubarsky" },
  { year: 2015, event: "Lincoln-Douglas", place: "Champion", school: "Norman High School (OK)", competitors: "Nicky Halterman" },
  { year: 2015, event: "Policy", place: "Champion", school: "Glenbrook North High School (IL)", competitors: "Ryan Spector & Anthony Trufanov" },
  { year: 2015, event: "Public Forum", place: "Champion", school: "Walt Whitman High School (MD)", competitors: "Will Arnesen & Sam Arnesen" },
  { year: 2016, event: "Lincoln-Douglas", place: "Champion", school: "Greenhill School (TX)", competitors: "Bennett R. Eckert" },
  { year: 2016, event: "Policy", place: "Champion", school: "Peninsula High School (CA)", competitors: "Raam Tambe & Jerry Wang" },
  { year: 2016, event: "Public Forum", place: "Champion", school: "Walt Whitman High School (MD)", competitors: "Will Arnesen & Sam Arnesen" },
  { year: 2017, event: "Lincoln-Douglas", place: "Champion", school: "Liberty Senior High School (MO)", competitors: "Natalie Schaller" },
  { year: 2017, event: "Policy", place: "Champion", school: "Peninsula High School (CA)", competitors: "Raam Tambe & Jerry Wang" },
  { year: 2017, event: "Public Forum", place: "Champion", school: "Nova High School (FL)", competitors: "Cornelia Fraser & Rafey Khan" },
  { year: 2018, event: "Lincoln-Douglas", place: "Champion", school: "St. Andrew's Episcopal (MS)", competitors: "Ishan Bhatt" },
  { year: 2018, event: "Policy", place: "Champion", school: "Blue Valley Southwest High School (KS)", competitors: "Stephen Lowe & Danish Khan" },
  { year: 2018, event: "Public Forum", place: "Champion", school: "Mission San Jose High School (CA)", competitors: "Ishan Maunder & Devesh Kodnani" },
  { year: 2019, event: "Lincoln-Douglas", place: "Champion", school: "Liberty Senior High School (MO)", competitors: "Grace Johannes" },
  { year: 2019, event: "Policy", place: "Co-champion", school: "Washburn Rural High School", competitors: "Jake Berry & Jimin Park" },
  { year: 2019, event: "Policy", place: "Co-champion", school: "Washburn Rural High School", competitors: "Raina Peter & Grace Kessler" },
  { year: 2019, event: "Public Forum", place: "Champion", school: "Lincoln-Sudbury Regional High School (MA)", competitors: "Sandeep Shankar & Daniel Cigale" },
  { year: 2020, event: "Lincoln-Douglas", place: "Champion", school: "St. Mary's High School (OR)", competitors: "Jo Spurgeon" },
  { year: 2020, event: "Policy", place: "Champion", school: "Heritage Hall School (OK)", competitors: "Saif-Ullah Salim & Sam Ring" },
  { year: 2020, event: "Public Forum", place: "Champion", school: "Chagrin Falls High School (OH)", competitors: "Sasha Haines & Magge Mills" },
  { year: 2021, event: "Lincoln-Douglas", place: "Champion", school: "George Washington High School (CO)", competitors: "Katie Jack" },
  { year: 2021, event: "Policy", place: "Champion", school: "Bellarmine College Preparatory (CA)", competitors: "Adarsh Hiremath & Surya Midha" },
  { year: 2021, event: "Public Forum", place: "Champion", school: "Richard Montgomery High School (MD)", competitors: "Carina Guo & Jennifer Lin" },
  { year: 2022, event: "Lincoln-Douglas", place: "Champion", school: "Edina High School (MN)", competitors: "Hannah Owens Pierre" },
  { year: 2022, event: "Policy", place: "Champion", school: "Washburn Rural High School", competitors: "Jiyoon Park & Zach Willingham" },
  { year: 2022, event: "Public Forum", place: "Champion", school: "NSU University School (FL)", competitors: "Amanda Frank & Maria Riofrio" },
  { year: 2023, event: "Lincoln-Douglas", place: "Champion", school: "Leland High School (CA)", competitors: "Eshan Velidandla" },
  { year: 2023, event: "Policy", place: "Champion", school: "Shawnee Mission South High School (KS)", competitors: "Clare Bradley & Brooklynn Hato" },
  { year: 2023, event: "Public Forum", place: "Champion", school: "Southlake Carroll (TX)", competitors: "Anbu Subramanian & Bailey Koh" },
  { year: 2024, event: "Lincoln-Douglas", place: "Champion", school: "Mountain View High School (CA)", competitors: "Calista Woo" },
  { year: 2024, event: "Policy", place: "Co-champion", school: "Bellarmine College Preparatory (CA)", competitors: "Andrew Huang & Shae McInnis" },
  { year: 2024, event: "Policy", place: "Co-champion", school: "Bellarmine College Preparatory (CA)", competitors: "Surya Krishnapillai & Rohan Lingam" },
  { year: 2024, event: "Public Forum", place: "Champion", school: "Durham Academy (NC)", competitors: "William Brown & Ben Hodges" },
  { year: 2025, event: "Lincoln-Douglas", place: "Champion", school: "Bellarmine College Preparatory (CA)", competitors: "Elliott Barringer" },
  { year: 2025, event: "Policy", place: "Champion", school: "Taipei American School", competitors: "Jordan Yao & Dylan Liu" },
  { year: 2025, event: "Public Forum", place: "Champion", school: "Monta Vista (CA)", competitors: "Alan Tai & Saanvi Goyal" },
  { year: 2026, event: "Lincoln-Douglas", place: "Champion", school: "Hawken School (OH)", competitors: "Brooke Gemechu" },
  { year: 2026, event: "Policy", place: "Champion", school: "Taipei American School", competitors: "Jordan Yao & Ethan Huang" },
  { year: 2026, event: "Public Forum", place: "Champion", school: "Theodore Roosevelt High School (IA)", competitors: "Nirmal Melam & Parker Magill" },
]

/** A sole champion or a shared title counts as an NSDA title. */
export function isNsdaTitle(result: Pick<NsdaResult, "place">): boolean {
  return result.place === "Champion" || result.place === "Co-champion"
}

/**
 * Every NSDA result of one school, by {@link tocSchoolKey} and
 * {@link matchTocSchool}. Schools that share a key stay apart by state tag
 * (`Mountain View` in CA vs. AZ; `Miami` in OK vs. `Miami Senior` in FL,
 * whose key drops "Senior").
 */
export function findNsdaSchoolResults(
  school: string,
  results: readonly NsdaResult[] = NSDA_RESULTS,
): NsdaResult[] {
  const bySchool = new Map<string, { school: string; results: NsdaResult[] }>()
  for (const result of results) {
    const key = `${tocSchoolKey(result.school)}|${tocSchoolState(result.school) ?? ""}`
    const entry = bySchool.get(key) ?? { school: result.school, results: [] }
    entry.results.push(result)
    bySchool.set(key, entry)
  }
  return matchTocSchool(school, [...bySchool.values()])?.results ?? []
}
