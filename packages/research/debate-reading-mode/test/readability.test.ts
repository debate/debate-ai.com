import { describe, expect, it } from "vite-plus/test";
import {
  articleReadXpCount,
  countSyllables,
  difficultyBand,
  difficultyOf,
  MIN_WORDS,
  readability,
  readabilityBand,
} from "../src/readability";

const SAMPLE =
  "Playing games has always been thought to be important to the development of well-balanced and creative children; however, what part, if any, they should play in the lives of adults has never been researched that deeply. I believe that playing games is every bit as important for adults as for children. Not only is taking time out to play games with our children and other adults valuable to building interpersonal relationships but is also a wonderful way to release built up tension.";

describe("countSyllables", () => {
  it.each([
    ["the", 1],
    ["games", 1],
    ["always", 2],
    ["table", 2],
    ["little", 2],
    ["created", 2],
    ["important", 3],
    ["development", 4],
    ["interpersonal", 5],
    ["relationships", 3],
    ["tension", 2],
  ])("%s has %i syllables", (word, expected) => {
    expect(countSyllables(word)).toBe(expected);
  });
});

describe("readability", () => {
  const result = readability(SAMPLE);

  it("counts words and sentences of the prose", () => {
    expect(result.words).toBe(82);
    expect(result.sentences).toBe(3);
    expect(result.syllables).toBeGreaterThan(110);
    expect(result.syllables).toBeLessThan(140);
  });

  it("returns a clamped score and matching difficulty", () => {
    expect(result.score).not.toBeNull();
    expect(result.difficulty).toBe(difficultyOf(result.score!));
    expect(result.band).toBe(readabilityBand(result.score!));
    expect(difficultyBand(result.difficulty!)).toBe(result.band);
  });

  it(`returns null scores below ${MIN_WORDS} words`, () => {
    const short = readability("One two three.");
    expect(short.words).toBeLessThan(MIN_WORDS);
    expect(short.score).toBeNull();
    expect(short.difficulty).toBeNull();
  });
});

describe("articleReadXpCount", () => {
  it("maps difficulty bands onto 1–5 XP units", () => {
    expect(articleReadXpCount(undefined)).toBe(1);
    expect(articleReadXpCount(0)).toBe(1);
    expect(articleReadXpCount(19)).toBe(1);
    expect(articleReadXpCount(20)).toBe(2);
    expect(articleReadXpCount(39)).toBe(2);
    expect(articleReadXpCount(40)).toBe(3);
    expect(articleReadXpCount(69)).toBe(3);
    expect(articleReadXpCount(70)).toBe(5);
    expect(articleReadXpCount(100)).toBe(5);
  });
});
