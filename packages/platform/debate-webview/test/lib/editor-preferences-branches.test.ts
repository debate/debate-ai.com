import { describe, expect, it } from "vite-plus/test"
import {
  EDITOR_PREFERENCE_KEYS,
  mergeEditorPreferences,
  normalizeEditorPreferencesPatch,
  parseEditorPreferences,
  serializeEditorPreferences,
} from "../../src/lib/editor-preferences"

const key = [...EDITOR_PREFERENCE_KEYS][0] as string

describe("normalizeEditorPreferencesPatch", () => {
  it("accepts undefined as an empty patch", () => {
    expect(normalizeEditorPreferencesPatch(undefined)).toEqual({ valid: {}, errors: [] })
  })

  it("rejects non-objects, null and arrays", () => {
    for (const input of ["x", null, [1], 3]) {
      expect(normalizeEditorPreferencesPatch(input).errors).toEqual(['"editorPreferences" must be a JSON object.'])
    }
  })

  it("keeps known keys and reports unknown ones", () => {
    const result = normalizeEditorPreferencesPatch({ [key]: 1, bogus: 2 })
    expect(result.valid).toEqual({ [key]: 1 })
    expect(result.errors).toEqual(['"bogus" is not a known editor preference.'])
  })

  it("rejects an oversized patch", () => {
    const result = normalizeEditorPreferencesPatch({ [key]: "x".repeat(100_001) })
    expect(result).toEqual({ valid: {}, errors: ["Editor preferences patch is too large."] })
  })
})

describe("serialise, parse and merge", () => {
  it("serialises empty patches as null", () => {
    expect(serializeEditorPreferences({})).toBeNull()
    expect(serializeEditorPreferences({ a: 1 })).toBe('{"a":1}')
  })

  it("parses defensively", () => {
    expect(parseEditorPreferences(null)).toEqual({})
    expect(parseEditorPreferences(undefined)).toEqual({})
    expect(parseEditorPreferences("")).toEqual({})
    expect(parseEditorPreferences("{bad")).toEqual({})
    expect(parseEditorPreferences("[1]")).toEqual({})
    expect(parseEditorPreferences("null")).toEqual({})
    expect(parseEditorPreferences("3")).toEqual({})
    expect(parseEditorPreferences(JSON.stringify({ [key]: 2, bogus: 3 }))).toEqual({ [key]: 2 })
  })

  it("merges with the patch winning", () => {
    expect(mergeEditorPreferences({ a: 1, b: 2 }, { b: 3 })).toEqual({ a: 1, b: 3 })
  })
})
