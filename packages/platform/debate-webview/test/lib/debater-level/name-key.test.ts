import { describe, expect, it } from "vite-plus/test";
import { claimNameKeysForDisplayName, foldDebaterNameKey, foldSchoolKey } from "../../../src/lib/debater-level/name-key";

describe("foldDebaterNameKey", () => {
  it("folds case, accents, and punctuation", () => {
    expect(foldDebaterNameKey("Kim")).toBe("kim");
    expect(foldDebaterNameKey("O'Neil")).toBe("oneil");
    expect(foldDebaterNameKey("José")).toBe("jose");
  });
});

describe("claimNameKeysForDisplayName", () => {
  it("includes each token and the full name", () => {
    expect(claimNameKeysForDisplayName("Alex Kim").sort()).toEqual(["alex", "alexkim", "kim"].sort());
    expect(claimNameKeysForDisplayName("Kim")).toEqual(["kim"]);
  });
});

describe("foldSchoolKey", () => {
  it("folds school names", () => {
    expect(foldSchoolKey("New Trier")).toBe("newtrier");
  });
});
