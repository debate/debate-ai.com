import { describe, expect, it } from "vite-plus/test"
import {
  DEFAULT_RECORDING_PRIVACY,
  RECORDING_RELEASE_VERSION,
  firstNameAndInitial,
  parseRecordingPrivacy,
  publicCreditName,
  validateDeletionRequest,
  validateDeletionStatusUpdate,
  validateRecordingPrivacyPatch,
  type RecordingPrivacy,
} from "../../../src/lib/privacy/recording-release"

const VALID = {
  release: "released",
  media: "audio-only",
  credit: "real-name",
  realNameFormat: "full",
  username: "  ada_l  ",
  releaseVersion: 1,
  releasedAt: "2026-01-02T03:04:05.000Z",
}

describe("parseRecordingPrivacy", () => {
  it("reads every valid field", () => {
    expect(parseRecordingPrivacy(VALID)).toEqual({ ...VALID, username: "ada_l" })
    expect(parseRecordingPrivacy(JSON.stringify(VALID)).media).toBe("audio-only")
  })

  it("falls back per field on junk", () => {
    expect(
      parseRecordingPrivacy({
        release: 1,
        media: "x",
        credit: null,
        realNameFormat: {},
        username: 5,
        releaseVersion: 1.5,
        releasedAt: "nope",
      }),
    ).toEqual(DEFAULT_RECORDING_PRIVACY)
    expect(parseRecordingPrivacy({ releaseVersion: "1", releasedAt: 3, username: "bad<>" })).toEqual(
      DEFAULT_RECORDING_PRIVACY,
    )
  })

  it("returns defaults for unparsable strings and non-objects", () => {
    expect(parseRecordingPrivacy("{bad")).toEqual(DEFAULT_RECORDING_PRIVACY)
    expect(parseRecordingPrivacy(null)).toEqual(DEFAULT_RECORDING_PRIVACY)
    expect(parseRecordingPrivacy(4)).toEqual(DEFAULT_RECORDING_PRIVACY)
    expect(parseRecordingPrivacy("null")).toEqual(DEFAULT_RECORDING_PRIVACY)
  })
})

describe("validateRecordingPrivacyPatch", () => {
  const base: RecordingPrivacy = { ...DEFAULT_RECORDING_PRIVACY }
  const now = new Date("2026-05-06T07:08:09.000Z")

  it("rejects a non-object body", () => {
    expect(validateRecordingPrivacyPatch(null, base).errors).toHaveLength(1)
    expect(validateRecordingPrivacyPatch("x", base).value).toBe(base)
  })

  it("applies valid fields and stamps the release", () => {
    const { value, errors } = validateRecordingPrivacyPatch(
      {
        release: "released",
        media: "audio-only",
        credit: "real-name",
        realNameFormat: "full",
        username: " Ada ",
      },
      base,
      now,
    )
    expect(errors).toEqual([])
    expect(value).toMatchObject({
      release: "released",
      media: "audio-only",
      credit: "real-name",
      realNameFormat: "full",
      username: "Ada",
      releaseVersion: RECORDING_RELEASE_VERSION,
      releasedAt: now.toISOString(),
    })
  })

  it("reports an error for every invalid field", () => {
    const { errors } = validateRecordingPrivacyPatch(
      { release: "x", media: "x", credit: "x", realNameFormat: "x", username: 3 },
      base,
    )
    expect(errors).toHaveLength(5)
  })

  it("rejects overlong and illegal usernames", () => {
    expect(validateRecordingPrivacyPatch({ username: "a".repeat(41) }, base).errors).toHaveLength(1)
    expect(validateRecordingPrivacyPatch({ username: "a<b" }, base).errors).toHaveLength(1)
  })

  it("requires a username when credited by it", () => {
    expect(validateRecordingPrivacyPatch({ credit: "username" }, base).errors).toEqual([
      "Choose a username to be credited by it.",
    ])
    expect(validateRecordingPrivacyPatch({ credit: "username", username: "bob" }, base).errors).toEqual([])
  })

  it("keeps the original stamp when an agreed release is unchanged", () => {
    const agreed: RecordingPrivacy = {
      ...base,
      release: "released",
      releaseVersion: RECORDING_RELEASE_VERSION,
      releasedAt: "2020-01-01T00:00:00.000Z",
    }
    expect(validateRecordingPrivacyPatch({ media: "audio-only" }, agreed, now).value.releasedAt).toBe(
      "2020-01-01T00:00:00.000Z",
    )
    const stale = { ...agreed, releaseVersion: 0 }
    expect(validateRecordingPrivacyPatch({}, stale, now).value.releasedAt).toBe(now.toISOString())
    const fresh = validateRecordingPrivacyPatch({ release: "not-released" }, agreed).value
    expect(fresh.releaseVersion).toBeNull()
    expect(fresh.releasedAt).toBeNull()
  })

  it("stamps with the current time by default", () => {
    const { value } = validateRecordingPrivacyPatch({ release: "released" }, base)
    expect(Date.parse(value.releasedAt!)).not.toBeNaN()
  })
})

describe("credit names", () => {
  it("formats first name and initial", () => {
    expect(firstNameAndInitial("  ")).toBe("")
    expect(firstNameAndInitial("Ada")).toBe("Ada")
    expect(firstNameAndInitial("Ada Byron lovelace")).toBe("Ada L.")
  })

  it("falls back to anonymous when there is nothing to show", () => {
    const real: RecordingPrivacy = { ...DEFAULT_RECORDING_PRIVACY, credit: "real-name" }
    expect(publicCreditName(real, {})).toBe("Anonymous contributor")
    expect(publicCreditName(real, { name: null })).toBe("Anonymous contributor")
    expect(publicCreditName(real, { name: "Ada Lovelace" })).toBe("Ada L.")
    expect(publicCreditName({ ...real, realNameFormat: "full" }, { name: " Ada Lovelace " })).toBe("Ada Lovelace")
    expect(publicCreditName({ ...DEFAULT_RECORDING_PRIVACY, credit: "username" }, {})).toBe("Anonymous contributor")
    expect(publicCreditName({ ...DEFAULT_RECORDING_PRIVACY, credit: "username", username: "bob" }, {})).toBe("bob")
    expect(publicCreditName(DEFAULT_RECORDING_PRIVACY, { name: "X Y" })).toBe("Anonymous contributor")
  })
})

describe("validateDeletionRequest", () => {
  it("rejects non-objects and bad scopes", () => {
    expect(validateDeletionRequest(null).value).toBeNull()
    expect(validateDeletionRequest({ scope: "x" }).errors[0]).toMatch(/scope/)
  })

  it("accepts all-scope and clears its categories", () => {
    expect(validateDeletionRequest({ scope: "all", categories: ["flows"], details: " hi " }).value).toEqual({
      scope: "all",
      categories: [],
      details: "hi",
    })
    expect(validateDeletionRequest({ scope: "all" }).value).toEqual({ scope: "all", categories: [], details: "" })
  })

  it("rejects bad categories, duplicates and non-list values", () => {
    expect(validateDeletionRequest({ scope: "part", categories: "flows" }).errors[0]).toMatch(/categories/)
    expect(validateDeletionRequest({ scope: "part", categories: ["nope"] }).errors[0]).toMatch(/categories/)
    expect(validateDeletionRequest({ scope: "part", categories: ["flows", "flows"] }).value?.categories).toEqual([
      "flows",
    ])
  })

  it("validates details", () => {
    expect(validateDeletionRequest({ scope: "part", categories: ["flows"], details: 4 }).errors).toEqual([
      "details must be text.",
    ])
    expect(
      validateDeletionRequest({ scope: "part", categories: ["flows"], details: "a".repeat(4001) }).errors[0],
    ).toMatch(/at most/)
  })

  it("requires something to delete for a partial request", () => {
    expect(validateDeletionRequest({ scope: "part" }).errors[0]).toMatch(/Pick what/)
    expect(validateDeletionRequest({ scope: "part", details: "my docs" }).value).toEqual({
      scope: "part",
      categories: [],
      details: "my docs",
    })
    expect(validateDeletionRequest({ scope: "part", categories: ["flows", "account"] }).value?.categories).toEqual([
      "flows",
      "account",
    ])
  })
})

describe("validateDeletionStatusUpdate", () => {
  it("rejects non-objects", () => {
    expect(validateDeletionStatusUpdate(null).value).toBeNull()
  })

  it("rejects bad ids, statuses and notes", () => {
    for (const id of ["1", 1.5, 0, -2]) {
      expect(validateDeletionStatusUpdate({ id, status: "done" }).errors[0]).toMatch(/id/)
    }
    expect(validateDeletionStatusUpdate({ id: 1, status: "x" }).errors[0]).toMatch(/status/)
    expect(validateDeletionStatusUpdate({ id: 1, status: "done", note: 3 }).errors).toEqual(["note must be text."])
    expect(validateDeletionStatusUpdate({ id: 1, status: "done", note: "a".repeat(1001) }).errors[0]).toMatch(
      /at most/,
    )
  })

  it("accepts string, missing and null notes", () => {
    expect(validateDeletionStatusUpdate({ id: 2, status: "declined", note: " no " }).value).toEqual({
      id: 2,
      status: "declined",
      note: "no",
    })
    expect(validateDeletionStatusUpdate({ id: 2, status: "done" }).value?.note).toBe("")
    expect(validateDeletionStatusUpdate({ id: 2, status: "pending", note: null }).value?.note).toBe("")
  })
})
