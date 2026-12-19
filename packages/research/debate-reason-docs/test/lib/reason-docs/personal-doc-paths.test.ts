import { describe, expect, it } from "vite-plus/test"
import {
  isPersonalDocPath,
  isReservedUsername,
  isUsername,
  parsePersonalDocPath,
  personalDocHref,
  pickUsername,
  usernameBase,
} from "../../../src/lib/reason-docs/personal-doc-paths"

describe("usernameBase", () => {
  it("joins the name into lowercase letters and digits", () => {
    expect(usernameBase("Alex Gul")).toBe("alexgul")
    expect(usernameBase("José Núñez")).toBe("josenunez")
    expect(usernameBase("Team 42")).toBe("team42")
  })

  it("falls back to the email, then to user", () => {
    expect(usernameBase("", "debater.one@x.com")).toBe("debaterone")
    expect(usernameBase("—", null)).toBe("user")
    expect(usernameBase(null)).toBe("user")
  })

  it("caps the length", () => {
    expect(usernameBase("a".repeat(80))).toHaveLength(30)
  })
})

describe("pickUsername", () => {
  it("keeps a free base and numbers a taken one from 2", () => {
    expect(pickUsername("alexgul", () => false)).toBe("alexgul")
    const taken = new Set(["alexgul", "alexgul2"])
    expect(pickUsername("alexgul", (h) => taken.has(h))).toBe("alexgul3")
  })

  it("treats page names as taken", () => {
    expect(pickUsername("admin", () => false)).toBe("admin2")
    expect(pickUsername("videos", () => false)).toBe("videos2")
  })

  it("never hands out a topic code's shape, whose /<code>/… is a Topic Starter", () => {
    expect(pickUsername(usernameBase("VCX 27"), () => false)).toBe("vcx272")
    expect(pickUsername("lda27", () => false)).toBe("lda272")
    expect(pickUsername("bq27", () => false)).toBe("bq272")
    // `vcx2`'s numbers would run through `vcx22`…`vcx29`, all topic codes.
    expect(pickUsername("vcx2", (h) => h === "vcx2")).toBe("vcx210")
    expect(pickUsername("ld27", (h) => h === "ld27")).toBe("ld272")
  })
})

describe("isUsername", () => {
  it("accepts handles and rejects page names and other shapes", () => {
    expect(isUsername("alexgul")).toBe(true)
    expect(isUsername("alexgul2")).toBe(true)
    for (const s of ["docs", "settings", "reason-editor", "@harker", "Alex", "a.b", "", null, undefined]) {
      expect(isUsername(s)).toBe(false)
    }
  })

  it("rejects every topic-code shape, old letter-last LD / PF codes included", () => {
    for (const s of ["vcx27", "vcx1928", "ndt26", "lda27", "lda1999", "pfb27", "bq27", "ld21b", "pf24a"]) {
      expect(isUsername(s), s).toBe(false)
    }
    // Close, but not a topic code: still a handle.
    for (const s of ["vcx", "vcx2", "vcx272", "vcx2027", "ld27", "pf2", "bq2027"]) {
      expect(isUsername(s), s).toBe(true)
    }
  })
})

describe("personalDocHref", () => {
  it("builds /<username>/<folder path>/<slug>", () => {
    expect(personalDocHref("alexgul", "aff/k-aff-answers")).toBe("/alexgul/aff/k-aff-answers")
    expect(personalDocHref("alexgul", "k-aff-answers")).toBe("/alexgul/k-aff-answers")
  })
})

describe("parsePersonalDocPath", () => {
  it("reads the username and the whole path below it", () => {
    expect(parsePersonalDocPath("/alexgul/aff/k-aff-answers")).toEqual({
      username: "alexgul",
      path: "aff/k-aff-answers",
    })
    expect(parsePersonalDocPath("/alexgul/k-aff-answers/?x=1#y")).toEqual({
      username: "alexgul",
      path: "k-aff-answers",
    })
  })

  it("returns null for pages, profiles and a bare username", () => {
    for (const p of ["/", "/alexgul", "/alexgul/", "/docs/vcx27/aff/case", "/vcx27/aff/case", "/lda27/neg", "/reason-editor/foo", "/@harker/x", "/videos/a/b", "", null]) {
      expect(parsePersonalDocPath(p)).toBeNull()
    }
  })

  it("parses what it builds", () => {
    for (const path of ["aff/k-aff-answers", "impacts/warming-1ac", "case"]) {
      expect(parsePersonalDocPath(personalDocHref("alexgul", path))).toEqual({ username: "alexgul", path })
    }
  })
})

describe("isPersonalDocPath", () => {
  it("is true only on personal-file addresses", () => {
    expect(isPersonalDocPath("/alexgul/aff/k-aff-answers")).toBe(true)
    expect(isPersonalDocPath("/alexgul")).toBe(false)
    expect(isPersonalDocPath("/settings/preferences")).toBe(false)
  })
})

describe("a username shaped like a video topic code", () => {
  it("is refused, since /<code>/… is a round video's address", () => {
    for (const handle of ["cpd27", "cpd06", "vcx24", "ldb23", "pfa27"]) {
      expect(isReservedUsername(handle), handle).toBe(true)
      expect(isUsername(handle), handle).toBe(false)
    }
    expect(isUsername("cpd")).toBe(true)
    expect(isUsername("cpd2027")).toBe(true)
    expect(isUsername("alexgul")).toBe(true)
  })
})
